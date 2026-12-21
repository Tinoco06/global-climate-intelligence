import { describe, expect, it } from 'vitest';
import { ARC_TURN, settleEasing, settlePlan, turnTravelled } from './arcTurn';
import { MARK_ARCS } from './geometry';
import { MARK_TIMING } from './markTiming';

describe('turnTravelled', () => {
  it('reads the computed rotate value in the arc’s own direction, within one turn', () => {
    expect(turnTravelled('none', 1)).toBe(0);
    expect(turnTravelled('90deg', 1)).toBe(90);
    expect(turnTravelled('-90deg', -1)).toBe(90);
    expect(turnTravelled('450deg', 1)).toBe(90);
    expect(turnTravelled('-30deg', 1)).toBe(330);
    expect(turnTravelled('0 0 1 45.5deg', 1)).toBe(45.5);
  });
  it('treats a value it cannot read as no turn', () => {
    expect(turnTravelled('', 1)).toBe(0);
    expect(turnTravelled('1turn', 1)).toBe(0);
  });
});

describe('settlePlan', () => {
  it('needs no settling for an arc at rest or almost home', () => {
    expect(settlePlan(0, 2200)).toBeNull();
    expect(settlePlan(0.2, 2200)).toBeNull();
    expect(settlePlan(359.8, 2200)).toBeNull();
  });
  it('slows evenly to a stop when the arc is close to rest', () => {
    const plan = settlePlan(300, 2200);
    expect(plan?.durationMs).toBeCloseTo((2 * 60 * 2200) / 360, 6);
    expect(plan?.startSlope).toBeCloseTo(2, 9);
  });
  for (const { name } of MARK_ARCS) {
    const { turnMs } = ARC_TURN[name];
    it(`keeps the ${name} arc’s speed at the start, takes at most settleMs and never turns back`, () => {
      for (let travelled = 1; travelled < 360; travelled += 1) {
        const plan = settlePlan(travelled, turnMs);
        expect(plan).not.toBeNull();
        if (!plan) continue;
        const startSpeed = (plan.startSlope * (360 - travelled)) / plan.durationMs;
        expect(startSpeed).toBeCloseTo(360 / turnMs, 9);
        expect(plan.durationMs).toBeLessThanOrEqual(MARK_TIMING.settleMs);
        expect(plan.startSlope).toBeGreaterThan(0);
        expect(plan.startSlope).toBeLessThanOrEqual(2);
      }
    });
  }
});

describe('settleEasing', () => {
  it('starts with the given slope and ends at rest', () => {
    expect(settleEasing(2)).toBe('cubic-bezier(0.3333, 0.6667, 0.6667, 1)');
    expect(settleEasing(0.6)).toBe('cubic-bezier(0.3333, 0.2, 0.6667, 1)');
  });
});
