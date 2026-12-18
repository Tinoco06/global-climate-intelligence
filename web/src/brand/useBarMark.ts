import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MARK_TIMING, barMarkState, isMapBusy, nextPulseToken, type MarkState, type PulseToken } from './markTiming';

/** The map stage's own `data-map` attribute says whether the map is being prepared; no stage means not busy. */
function readMapBusy(): boolean {
  return isMapBusy(document.querySelector('.mapstage')?.getAttribute('data-map'));
}

/**
 * The top-bar mark's state (ADR-0022 §3-4). It is alive for the first seconds and then rests. It turns while the map
 * is being prepared, and it pulses once after `pulseKey` (the source and the date on the map) changes.
 */
export function useBarMark(pulseKey: string | undefined): { state: MarkState; pulse: PulseToken } {
  const [alive, setAlive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState<{ token: PulseToken; pulsing: boolean }>({ token: null, pulsing: false });
  const last = useRef<{ key: string | undefined; token: PulseToken }>({ key: pulseKey, token: null });
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const id = setTimeout(() => setAlive(false), MARK_TIMING.aliveMs);
    return () => clearTimeout(id);
  }, []);

  // The stage may mount late, remount or go away, so insertions and removals are watched as well as the attribute.
  // A layout effect reads the stage before the first paint, so the mark lands from its flight already turning.
  useLayoutEffect(() => {
    const sync = () => setBusy(readMapBusy());
    sync();
    const watcher = new MutationObserver(sync);
    watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-map'] });
    return () => watcher.disconnect();
  }, []);

  // Every change restarts the pulse, which ends MARK_TIMING.pulseMs after the last change; the first value never pulses.
  useEffect(() => {
    const token = nextPulseToken(last.current.key, pulseKey, last.current.token);
    const changed = token !== last.current.token;
    last.current = { key: pulseKey, token };
    if (!changed) return;
    setPulse({ token, pulsing: true });
    clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse((p) => ({ ...p, pulsing: false })), MARK_TIMING.pulseMs);
  }, [pulseKey]);

  useEffect(() => () => clearTimeout(pulseTimer.current), []);

  const elapsedMs = alive ? 0 : MARK_TIMING.aliveMs;
  return { state: barMarkState({ elapsedMs, busy, pulsing: pulse.pulsing }), pulse: pulse.token };
}
