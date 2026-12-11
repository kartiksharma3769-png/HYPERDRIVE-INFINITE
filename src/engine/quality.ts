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

// Rendering budget: fewer drawn scene props and stars on slower devices.
export function environmentPropBudget(quality: QualityPreset): number {
  return quality === 'LOW' ? 10 : quality === 'HIGH' ? 16 : 20;
}

export function starVertexBudget(quality: QualityPreset): number {
  return quality === 'LOW' ? 300 : quality === 'HIGH' ? 500 : 700;
}

/** Conservative one-way quality reductions. Never override explicit user selection. */
export class AdaptiveQualityGuard {
  private warmupSeconds = 0;
  private slowSeconds = 0;
  private cooldownSeconds = 0;

  reset(): void {
    this.warmupSeconds = 0;
    this.slowSeconds = 0;
    this.cooldownSeconds = 0;
  }

  observe(
    quality: QualityPreset,
    fps: number,
    elapsedSeconds: number,
    allowed: boolean,
  ): QualityPreset | null {
    if (!allowed || quality === 'LOW' || !Number.isFinite(fps) ||
        !Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0 || elapsedSeconds > 2) {
      this.slowSeconds = 0;
      return null;
    }
    this.warmupSeconds += elapsedSeconds;
    this.cooldownSeconds = Math.max(0, this.cooldownSeconds - elapsedSeconds);
    if (this.warmupSeconds < 6 || this.cooldownSeconds > 0) return null;
    if (fps > 0 && fps < 28) {
      this.slowSeconds += elapsedSeconds;
    } else {
      this.slowSeconds = Math.max(0, this.slowSeconds - elapsedSeconds * 2);
    }
    if (this.slowSeconds < 8) return null;
    this.slowSeconds = 0;
    this.cooldownSeconds = 18;
    return quality === 'ULTRA' ? 'HIGH' : 'LOW';
  }
}
