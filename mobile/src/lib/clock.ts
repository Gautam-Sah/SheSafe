/** Phone clocks can be wrong, so recorded times are corrected to match the server. */
let offsetMs = 0;

export function setClockOffset(value: number): void {
  if (Number.isFinite(value)) offsetMs = value;
}

export function getClockOffset(): number {
  return offsetMs;
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}
