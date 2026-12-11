/** Prevent duplicate local credit settlement on rapid exit taps.
 * This is local accounting, NOT an authoritative online wallet.
 */
export function consumeFlightCredits(
  mode: string,
  currentRunCredits: number,
): { payout: number; remaining: number } {
  if ((mode !== 'PLAYING' && mode !== 'PAUSED') ||
      !Number.isFinite(currentRunCredits) || currentRunCredits <= 0) {
    return { payout: 0, remaining: Math.max(0, Number.isFinite(currentRunCredits) ? currentRunCredits : 0) };
  }
  return { payout: Math.floor(currentRunCredits), remaining: 0 };
}
