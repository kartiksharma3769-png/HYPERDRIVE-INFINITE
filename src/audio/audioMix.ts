/** Reject invalid audio preferences; 0 means fully silent. */
export function clampAudioLevel(input: number, fallback = 0.8): number {
  return Number.isFinite(input) ? Math.max(0, Math.min(1, input)) : fallback;
}
export function musicGainForLevel(level: number): number {
  return 0.3 * clampAudioLevel(level);
}
