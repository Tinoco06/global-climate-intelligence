import { describe, expect, it } from 'vitest';
import { fakeGl } from '../../__fixtures__/gl';
import { createProgram } from './gpu';

/** Questions that make the browser wait until the graphics driver has finished compiling. */
const WAITS = ['getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getUniformLocation', 'getAttribLocation'];

/** A graphics card that keeps the names of what it is asked; `fails` is the shader that does not compile. */
function context(fails?: string) {
  const sources = new Map<object, string>();
  const card = fakeGl({
    shaderSource: (shader: object, source: string) => void sources.set(shader, source),
    getProgramParameter: () => fails === undefined,
    getShaderParameter: (shader: object) => sources.get(shader) !== fails,
    getShaderInfoLog: (shader: object) => `error in ${sources.get(shader)}`,
  });
  return { ...card, names: () => card.calls.map(([name]) => name) };
}

describe('createProgram', () => {
  it('leaves the compiling to the browser and waits for it only when the program is first used', () => {
    const { gl, names } = context();
    const program = createProgram(gl, 'vertex', 'fragment');
    expect(names()).toContain('linkProgram');
    expect(names().filter((c) => WAITS.includes(c))).toEqual([]);
    program.use();
    expect(names().filter((c) => c === 'getProgramParameter' || c === 'useProgram')).toEqual(['getProgramParameter', 'useProgram']);
  });

  it('checks the program and points its samplers at their units once', () => {
    const { gl, names, uniform } = context();
    const program = createProgram(gl, 'vertex', 'fragment', { u_ramp: 2 });
    program.use();
    expect(uniform('u_ramp')).toBe(2);
    const used = names().length;
    program.use();
    expect(names().slice(used)).toEqual(['useProgram']);
  });

  it('says which shader did not compile, each time it is used', () => {
    const { gl } = context('fragment');
    const program = createProgram(gl, 'vertex', 'fragment');
    expect(() => program.use()).toThrow('error in fragment');
    expect(() => program.use()).toThrow('error in fragment');
  });
});
