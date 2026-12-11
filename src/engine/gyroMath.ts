/** Portrait gamma / landscape beta tilt mapped to a bounded steering command.
 * The centre dead zone avoids drift from normal hand shake and sensor noise.
 */
export function getTiltSteering(
  rawDegrees: number,
  baselineDegrees: number,
  sensitivity: number,
): { deltaDegrees: number; steering: number } {
  if (![rawDegrees, baselineDegrees, sensitivity].every(Number.isFinite)) {
    return { deltaDegrees: 0, steering: 0 };
  }
  const delta = Math.max(-50, Math.min(50, rawDegrees - baselineDegrees));
  const deadZone = 2.5;
  // Avoid a negative zero result from Math.sign(-delta) * 0:
  // dead-zone steering must be exactly the neutral value.
  if (Math.abs(delta) <= deadZone) return { deltaDegrees: delta, steering: 0 };
  const magnitude = (Math.abs(delta) - deadZone) / (24 - deadZone);
  const normalized = Math.sign(delta) * Math.min(1, magnitude);
  return {
    deltaDegrees: delta,
    steering: Math.max(-1.25, Math.min(1.25, normalized * Math.max(0.5, Math.min(1.8, sensitivity)))),
  };
}
