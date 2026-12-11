import type { MapId } from '../types/game';

/** Original synthesized per-sector melodic variations (frequency multipliers).
 * No samples, soundtrack copies, bundled third-party recordings or assets.
 */
export function sectorPitchMultiplier(sector: MapId): number {
  switch (sector) {
    case 'CYBER_GRID': return 1;
    case 'CRIMSON_FOUNDRY': return 0.8909;
    case 'CRYO_GLACIER': return 1.12246;
    case 'SOLAR_CORONA': return 1.33484;
    case 'QUANTUM_VOID': return 0.74915;
    case 'DYNAMIC_WARP': return 1;
    default: return 1;
  }
}
