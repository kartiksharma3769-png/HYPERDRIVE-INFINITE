/** Stateless animations of existing sector props. No geometry or texture allocations.
 * Absolute time avoids rotation/bobbing drift after long sessions or slow frames.
 */
export interface SectorPropPose {
  bob: number;
  yaw: number;
  roll: number;
  pitch: number;
  scale: number;
}

export function getSectorPropPose(
  sector: string | null,
  index: number,
  timeSeconds: number,
): SectorPropPose {
  const t = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  const i = Number.isInteger(index) && index >= 0 ? index : 0;
  const offset = i * 0.73;
  switch (sector) {
    case 'CRIMSON_FOUNDRY':
      return {
        bob: 0.32 * Math.sin(t * 1.7 + offset),
        yaw: 0.045 * Math.sin(t * 0.75 + offset),
        roll: 0, pitch: 0,
        scale: 1 + 0.025 * Math.sin(t * 1.7 + offset),
      };
    case 'CRYO_GLACIER':
      return {
        bob: 0.16 * Math.sin(t * 0.44 + offset),
        yaw: 0.045 * Math.sin(t * 0.33 + offset),
        roll: 0, pitch: 0,
        scale: 1 + 0.008 * Math.sin(t * 0.5 + offset),
      };
    case 'SOLAR_CORONA':
      return {
        bob: 0.6 * Math.sin(t * 0.93 + offset),
        yaw: t * 0.13,
        roll: t * 0.19 * (i % 2 === 0 ? -1 : 1),
        pitch: 0,
        scale: 1 + 0.055 * Math.sin(t * 1.2 + offset),
      };
    case 'QUANTUM_VOID':
      return {
        bob: 0.42 * Math.sin(t * 0.68 + offset),
        yaw: t * 0.3 * (i % 2 === 0 ? -1 : 1),
        roll: t * 0.12,
        pitch: t * 0.075,
        scale: 1 + 0.03 * Math.sin(t * 0.8 + offset),
      };
    default:
      return {
        bob: 0.06 * Math.sin(t * 0.42 + offset),
        yaw: 0, roll: 0, pitch: 0, scale: 1,
      };
  }
}
