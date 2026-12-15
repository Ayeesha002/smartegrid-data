export const RECONNECT_BASE_DELAY_MS = 1_000;
export const RECONNECT_MAX_DELAY_MS = 15_000;

export function reconnectDelay(
  attempt: number,
  base = RECONNECT_BASE_DELAY_MS,
  maximum = RECONNECT_MAX_DELAY_MS,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(maximum, base * (2 ** (safeAttempt - 1)));
}
