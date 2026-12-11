import type { MapId } from '../types/game';

/**
 * Actual sector gameplay modifiers. Dynamic Warp uses its resolved active biome,
 * so every warp changes gameplay as well as scenery.
 */
export interface SectorMechanics {
  speedMultiplier: number;
  handlingMultiplier: number;
  nitroBurnMultiplier: number;
  nitroRegenMultiplier: number;
  obstacleSpacingMultiplier: number;
}

const DEFAULT: Readonly<SectorMechanics> = Object.freeze({
  speedMultiplier: 1,
  handlingMultiplier: 1,
  nitroBurnMultiplier: 1,
  nitroRegenMultiplier: 1,
  obstacleSpacingMultiplier: 1,
});

export function getSectorMechanics(mapId: MapId): Readonly<SectorMechanics> {
  switch (mapId) {
    case 'CRIMSON_FOUNDRY':
      // Dense, hot industrial debris fields.
      return { ...DEFAULT, obstacleSpacingMultiplier: 0.92 };
    case 'CRYO_GLACIER':
      // Slippery controls, improved cryogenic nitro recovery.
      return { ...DEFAULT, handlingMultiplier: 0.88, nitroRegenMultiplier: 1.2 };
    case 'SOLAR_CORONA':
      // Solar wind boosts pace, overheats the afterburner.
      return { ...DEFAULT, speedMultiplier: 1.06, nitroBurnMultiplier: 1.2 };
    case 'QUANTUM_VOID':
      // Fast but more difficult singularity approach.
      return { ...DEFAULT, speedMultiplier: 1.1, obstacleSpacingMultiplier: 0.96 };
    case 'CYBER_GRID':
    case 'DYNAMIC_WARP':
    default:
      return DEFAULT;
  }
}
