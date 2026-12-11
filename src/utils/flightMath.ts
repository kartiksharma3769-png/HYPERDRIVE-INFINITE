/** Normalize a ship's nitro reserve into a HUD progress percentage. */
export function nitroFillPercent(current: number, max: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(100, Math.max(0, (current / max) * 100));
}
