'use client';

import { useSyncExternalStore } from 'react';

const STEP = 15_000;
const everyStep = (tick: () => void) => {
  const id = setInterval(tick, STEP);
  return () => clearInterval(id);
};
const serverNow = () => null;

/** The time now, read again every quarter of a minute; null on the server, which has no "now" to agree on. */
export const useNow = (): number | null => useSyncExternalStore(everyStep, () => Math.floor(Date.now() / STEP) * STEP, serverNow);
