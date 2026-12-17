import { useEffect, useRef } from 'react';
import { nextPlaybackDate, playbackStepMs, type PlaybackSpeed } from '../domain/timeline';

interface Options {
  dates: readonly string[];
  selected: string;
  playing: boolean;
  speed: PlaybackSpeed;
  onSelect: (date: string) => void;
  onStop: () => void;
}

/**
 * Step through the available dates while playing; stop at the last one. Starting at the last date restarts
 * from the first. Only dates the source has are shown: nothing is interpolated between them.
 */
export function usePlayback({ dates, selected, playing, speed, onSelect, onStop }: Options): void {
  const cb = useRef({ onSelect, onStop });
  cb.current = { onSelect, onStop };
  const started = useRef(false);

  useEffect(() => {
    if (!playing) {
      started.current = false;
      return;
    }
    if (!started.current) {
      started.current = true;
      if (selected === dates[dates.length - 1] && dates[0] !== undefined && dates.length > 1) {
        cb.current.onSelect(dates[0]);
        return;
      }
    }
    const timer = window.setTimeout(() => {
      const next = nextPlaybackDate(dates, selected);
      if (next === null) cb.current.onStop();
      else cb.current.onSelect(next);
    }, playbackStepMs(speed));
    return () => window.clearTimeout(timer);
  }, [playing, selected, speed, dates]);
}
