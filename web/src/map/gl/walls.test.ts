import { describe, expect, it } from 'vitest';
import type { Ring } from '../geometry';
import { eyeOf, toMercator, WALL_STRIDE, wallGeometry as build, wallRings } from './walls';

const flat = () => 0;
const wallGeometry = (rings: readonly Ring[]) => build(wallRings(rings), flat);

/** A small square around [lon, lat], in the given turning order. */
const square = (lon: number, lat: number, d: number, clockwise: boolean): Ring => {
  const corners: [number, number][] = [
    [lon - d, lat + d],
    [lon + d, lat + d],
    [lon + d, lat - d],
    [lon - d, lat - d],
  ];
  const ring = clockwise ? corners : [...corners].reverse();
  return [...ring, ring[0]!];
};

const vertex = (g: ReturnType<typeof wallGeometry>, i: number) => Array.from(g.vertices.slice(i * WALL_STRIDE, (i + 1) * WALL_STRIDE));

describe('wallGeometry', () => {
  it('puts a bottom and a top vertex on every point, without the closing copy', () => {
    const g = wallGeometry([square(-86, 15, 0.5, true)]);
    expect(g.vertices.length).toBe(4 * 2 * WALL_STRIDE);
    expect(g.indices.length).toBe(4 * 6);
    expect(vertex(g, 0)[4]).toBe(0);
    expect(vertex(g, 1)[4]).toBe(1);
  });

  it('points every normal away from the inside, whichever way the ring turns', () => {
    for (const clockwise of [true, false]) {
      const g = wallGeometry([square(-86, 15, 0.5, clockwise)]);
      const [cx, cy] = toMercator([-86, 15]);
      for (let i = 0; i < g.vertices.length / WALL_STRIDE; i++) {
        const [x, y, nx, ny] = vertex(g, i) as [number, number, number, number];
        expect(nx * (x - cx) + ny * (y - cy)).toBeGreaterThan(0);
        expect(Math.hypot(nx, ny)).toBeCloseTo(1, 6);
      }
    }
  });

  it('closes each wall and keeps the rings apart', () => {
    const g = wallGeometry([square(-86, 15, 0.5, true), square(-84, 16, 0.1, false)]);
    const first = Array.from(g.indices.slice(18, 24));
    expect(first).toEqual([6, 0, 1, 6, 1, 7]); // the last edge of the first ring comes back to its first point
    expect(Math.min(...Array.from(g.indices.slice(24)))).toBe(8);
  });

  it('carries the ground elevation at each point, never below sea level', () => {
    const [cx] = toMercator([-86, 15]);
    const g = build(wallRings([square(-86, 15, 0.5, true)]), (x) => (x < cx ? 1200 : -40));
    const metres = Array.from({ length: g.vertices.length / WALL_STRIDE }, (_, i) => vertex(g, i)[5]);
    expect(metres).toEqual([1200, 1200, 0, 0, 0, 0, 1200, 1200]);
  });

  it('follows the ground between points that are far apart, without changing the light along the wall', () => {
    const ring = wallRings([square(-86, 15, 0.5, true)]);
    const [cx] = toMercator([-86, 15]);
    const ridge = (x: number) => Math.max(0, 1000 - Math.abs(x - cx) * 1e6); // over the middle of the north and south sides
    const top = (g: ReturnType<typeof build>) => Array.from({ length: g.vertices.length / WALL_STRIDE / 2 }, (_, i) => vertex(g, 2 * i + 1));
    const side = 1 / 360; // of the square, in mercator units: a degree of longitude
    const [corners, fine] = [top(build(ring, ridge)), top(build(ring, ridge, side / 8))];
    expect(corners.every(([, , , , , metres]) => metres === 0)).toBe(true);
    expect(Math.max(...fine.map((v) => v[5]!))).toBeCloseTo(1000, 0);
    // the corners stay, and no two points are further apart than asked
    for (const c of corners) expect(fine).toContainEqual(c);
    fine.forEach((a, i) => {
      const b = fine[(i + 1) % fine.length]!;
      expect(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)).toBeLessThan(side / 8 + 1e-6);
    });
    // half way along the first side, the normal is half way between those of its corners, as the light ran before
    const half = fine[4]!;
    expect(half[2]).toBeCloseTo((corners[0]![2]! + corners[1]![2]!) / 2, 6);
    expect(half[3]).toBeCloseTo((corners[0]![3]! + corners[1]![3]!) / 2, 6);
  });

  it('skips rings too small to hold a wall and measures the outline', () => {
    const g = wallGeometry([[[-86, 15], [-86, 15], [-85, 15]], square(-86, 15, 0.5, true)]);
    expect(g.vertices.length).toBe(4 * 2 * WALL_STRIDE);
    const [w, n] = toMercator([-86.5, 15.5]);
    const [e, s] = toMercator([-85.5, 14.5]);
    expect(g.bounds[0]).toBeCloseTo(w, 9);
    expect(g.bounds[1]).toBeCloseTo(n, 9);
    expect(g.bounds[2]).toBeCloseTo(e, 9);
    expect(g.bounds[3]).toBeCloseTo(s, 9);
  });
});

/** Column-major product a·b of 4×4 matrices. */
const multiply = (a: number[], b: number[]): number[] =>
  Array.from({ length: 16 }, (_, i) => {
    const [c, r] = [Math.floor(i / 4), i % 4];
    return [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + r]! * b[c * 4 + k]!, 0);
  });

const perspective = (fov: number, aspect: number, near: number, far: number): number[] => {
  const f = 1 / Math.tan(fov / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
};

const rotateX = (a: number): number[] => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const translate = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

describe('eyeOf', () => {
  it('finds the camera of a tilted perspective view', () => {
    const eye: [number, number, number] = [0.27, 0.46, 0.03];
    const view = multiply(rotateX(-0.9), translate(-eye[0], -eye[1], -eye[2]));
    const found = eyeOf(multiply(perspective(0.64, 1.6, 0.001, 10), view));
    expect(found).not.toBeNull();
    found!.forEach((v, i) => expect(v).toBeCloseTo(eye[i]!, 9));
  });

  it('answers null for a matrix that sends nothing to infinity', () => {
    expect(eyeOf(translate(1, 2, 3))).toBeNull();
  });
});
