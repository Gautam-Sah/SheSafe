import { useEffect, useState } from 'react';
import { serverNow } from '../lib/clock';

/** The current time, refreshed regularly so "last seen" text stays correct on screen. */
export function useNow(intervalMs = 5_000): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
