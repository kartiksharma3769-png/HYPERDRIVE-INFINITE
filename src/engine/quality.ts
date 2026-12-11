import type { QualityPreset } from '../types/game';

export interface HardwareHints {
  softwareRenderer: boolean;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
}

/** Choose a conservative start quality; player can override from the lobby. */
export function recommendInitialQuality(hints: HardwareHints): QualityPreset {
  if (hints.softwareRenderer) return 'LOW';
  const mobile = Math.min(hints.viewportWidth, hints.viewportHeight) < 700;
  if (!mobile) return 'ULTRA';

  // Browser hints are advisory; missing values should not imply a fast device.
  if (hints.deviceMemoryGb !== undefined && hints.deviceMemoryGb <= 2) return 'LOW';
  if (hints.hardwareConcurrency !== undefined && hints.hardwareConcurrency <= 2) return 'LOW';
  if (hints.deviceMemoryGb !== undefined && hints.deviceMemoryGb >= 8 &&
      hints.hardwareConcurrency !== undefined && hints.hardwareConcurrency >= 8) return 'ULTRA';
  return 'HIGH';
}
