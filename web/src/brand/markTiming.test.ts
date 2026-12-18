import { describe, expect, it } from 'vitest';
import { MARK_TIMING, barMarkState, holdBeforeReady, isMapBusy, nextPulseToken } from './markTiming';

describe('holdBeforeReady (ADR-0022 §2)', () => {
  it('waits for the rest of the drawing when the package is ready early', () => {
    expect(holdBeforeReady(1000, 1200)).toBe(1200);
  });
  it('does not wait once the drawing is over', () => {
    expect(holdBeforeReady(1000, 2400)).toBe(0);
    expect(holdBeforeReady(1000, 9000)).toBe(0);
  });
  it('never waits longer than the drawing, even if the clock goes back', () => {
    expect(holdBeforeReady(1000, 900)).toBe(1400);
  });
  it('does not wait when the loading screen time is unknown', () => {
    expect(holdBeforeReady(null, 5)).toBe(0);
  });
  it('keeps the drawing inside the 1.5 s cap', () => {
    expect(MARK_TIMING).toEqual({
      drawMs: 1400,
      maxHoldMs: 1500,
      flightMs: 600,
      aliveMs: 5000,
      pulseMs: 1200,
      settleMs: 1200,
    });
    expect(MARK_TIMING.drawMs).toBeLessThanOrEqual(MARK_TIMING.maxHoldMs);
  });
});

describe('barMarkState (ADR-0022 §3-4)', () => {
  it('is alive during the first 5 s, then rests', () => {
    expect(barMarkState({ elapsedMs: 0, busy: false, pulsing: false })).toBe('alive');
    expect(barMarkState({ elapsedMs: 4999, busy: false, pulsing: false })).toBe('alive');
    expect(barMarkState({ elapsedMs: 5000, busy: false, pulsing: false })).toBe('rest');
  });
  it('turns while the map is being prepared, whatever else happens', () => {
    expect(barMarkState({ elapsedMs: 100, busy: true, pulsing: true })).toBe('busy');
    expect(barMarkState({ elapsedMs: 60000, busy: true, pulsing: false })).toBe('busy');
  });
  it('pulses after a change', () => {
    expect(barMarkState({ elapsedMs: 60000, busy: false, pulsing: true })).toBe('pulse');
    expect(barMarkState({ elapsedMs: 100, busy: false, pulsing: true })).toBe('pulse');
  });
});

describe('isMapBusy', () => {
  it('reads the map stage attribute; no stage is not busy', () => {
    expect(isMapBusy('loading')).toBe(true);
    expect(isMapBusy('ready')).toBe(false);
    expect(isMapBusy(null)).toBe(false);
    expect(isMapBusy(undefined)).toBe(false);
  });
});

describe('nextPulseToken', () => {
  it('does not pulse on the first value or when the key goes away', () => {
    expect(nextPulseToken(undefined, 'chirps|2026-12-11', null)).toBeNull();
    expect(nextPulseToken('k', undefined, 'a')).toBe('a');
  });
  it('keeps the token while the key is the same', () => {
    expect(nextPulseToken('k', 'k', 'a')).toBe('a');
  });
  it('alternates on every change, so each change restarts the pulse', () => {
    expect(nextPulseToken('k1', 'k2', null)).toBe('a');
    expect(nextPulseToken('k2', 'k3', 'a')).toBe('b');
    expect(nextPulseToken('k3', 'k4', 'b')).toBe('a');
  });
});
