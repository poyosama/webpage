// Reloj del reproductor (posición/duración) fuera del estado de App:
// se actualiza 4 veces por segundo y solo redibuja la barrita y el tiempo, no toda la app.
import { useSyncExternalStore } from "react";

export type PlayClock = { currentSec: number; durationSec: number };

let state: PlayClock = { currentSec: 0, durationSec: 174 };
const subs = new Set<() => void>();

export const playClock = {
  get: () => state,
  set(next: PlayClock | ((prev: PlayClock) => PlayClock)) {
    const value = typeof next === "function" ? next(state) : next;
    if (value === state) return;
    state = value;
    subs.forEach((fn) => fn());
  },
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  },
};

export function usePlayClock(): PlayClock {
  return useSyncExternalStore(playClock.subscribe, playClock.get, playClock.get);
}
