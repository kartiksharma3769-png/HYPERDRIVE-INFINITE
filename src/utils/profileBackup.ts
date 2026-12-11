import { SHIPS_CATALOG, MAPS_CATALOG, ABILITIES_CATALOG, LIVERIES_CATALOG, ACHIEVEMENTS_CATALOG } from '../data/catalogs';
import type { PlayerProfile, UpgradeId, ContractItem } from '../types/game';

export const PROFILE_BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 64 * 1024;
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const finite = (v: unknown, fallback: number, cap: number) => typeof v === 'number' &&
  Number.isFinite(v) && v >= 0 ? Math.min(v, cap) : fallback;
const unlocks = <T extends string>(raw: unknown, allowed: readonly T[], defaults: readonly T[]): T[] =>
  [...new Set([...defaults, ...(Array.isArray(raw)
    ? raw.filter((id): id is T => typeof id === 'string' && allowed.includes(id as T))
    : [])])];
const selected = <T extends string>(raw: unknown, valid: T[], fallback: T): T =>
  typeof raw === 'string' && valid.includes(raw as T) ? raw as T : fallback;

export function encodeProfileBackup(profile: PlayerProfile): string {
  return JSON.stringify({
    game: 'HYPERDRIVE-INFINITE', version: PROFILE_BACKUP_VERSION,
    exportedAt: new Date().toISOString(), profile,
  }, null, 2);
}

export function normalizeProfileObject(raw: unknown, defaults: PlayerProfile): PlayerProfile {
  if (!object(raw)) throw Error('Invalid player profile');
  const ships = unlocks(raw.unlockedShips, SHIPS_CATALOG.map(x => x.id), defaults.unlockedShips);
  const maps = unlocks(raw.unlockedMaps, MAPS_CATALOG.map(x => x.id), defaults.unlockedMaps);
  const liveries = unlocks(raw.unlockedLiveries, LIVERIES_CATALOG.map(x => x.id), defaults.unlockedLiveries);
  const abilities = unlocks(raw.unlockedAbilities, ABILITIES_CATALOG.map(x => x.id), defaults.unlockedAbilities);
  const upgradeData = object(raw.upgrades) ? raw.upgrades : {};
  const upgrades = { ...defaults.upgrades };
  for (const id of Object.keys(upgrades) as UpgradeId[]) {
    const level = upgradeData[id];
    if (typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 5) upgrades[id] = level;
  }
  const permittedAchievements = ACHIEVEMENTS_CATALOG.map(x => x.id);
  const validContracts = Array.isArray(raw.contracts) && raw.contracts.length === 3 &&
    raw.contracts.every((c: unknown) => object(c) &&
      ['distance','nearmiss','cores','portals','ability'].includes(String(c.type)) &&
      typeof c.title === 'string' && c.title.length <= 90 &&
      Number.isInteger(c.target) && (c.target as number) >= 1 && (c.target as number) <= 100000 &&
      Number.isInteger(c.reward) && (c.reward as number) >= 0 && (c.reward as number) <= 10000 &&
      typeof c.progress === 'number' && Number.isFinite(c.progress) && c.progress >= 0);
  const contracts = validContracts
    ? (raw.contracts as ContractItem[]).map(c => ({ ...c, progress: Math.min(c.progress, c.target) }))
    : defaults.contracts.map(c => ({ ...c }));
  const controls = ['JOYSTICK', 'SLIDE', 'GYRO'] as const;
  return {
    ...defaults,
    credits: Math.floor(finite(raw.credits, defaults.credits, 1_000_000_000)),
    highScore: Math.floor(finite(raw.highScore, defaults.highScore, 1_000_000_000)),
    totalDistance: Math.floor(finite(raw.totalDistance, defaults.totalDistance, 1_000_000_000)),
    unlockedShips: ships, selectedShip: selected(raw.selectedShip, ships, defaults.selectedShip),
    unlockedMaps: maps, selectedMap: selected(raw.selectedMap, maps, defaults.selectedMap),
    unlockedLiveries: liveries, selectedLivery: selected(raw.selectedLivery, liveries, defaults.selectedLivery),
    unlockedAbilities: abilities, selectedAbility: selected(raw.selectedAbility, abilities, defaults.selectedAbility),
    upgrades, contracts,
    controlScheme: controls.includes(raw.controlScheme as typeof controls[number])
      ? raw.controlScheme as PlayerProfile['controlScheme'] : defaults.controlScheme,
    sensitivity: typeof raw.sensitivity === 'number' && Number.isFinite(raw.sensitivity)
      ? Math.max(0.5, Math.min(1.8, raw.sensitivity)) : defaults.sensitivity,
    musicVolume: typeof raw.musicVolume === 'number' && Number.isFinite(raw.musicVolume)
      ? Math.max(0, Math.min(1, raw.musicVolume)) : defaults.musicVolume,
    sfxVolume: typeof raw.sfxVolume === 'number' && Number.isFinite(raw.sfxVolume)
      ? Math.max(0, Math.min(1, raw.sfxVolume)) : defaults.sfxVolume,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : defaults.haptics,
    nitroToggleMode: typeof raw.nitroToggleMode === 'boolean' ? raw.nitroToggleMode : defaults.nitroToggleMode,
    showTouchHud: typeof raw.showTouchHud === 'boolean' ? raw.showTouchHud : defaults.showTouchHud,
    claimedAchievements: unlocks(raw.claimedAchievements, permittedAchievements, defaults.claimedAchievements),
    lastDailyClaim: Math.floor(finite(raw.lastDailyClaim, defaults.lastDailyClaim, 1000000)),
    starterGrantClaimed: raw.starterGrantClaimed === true,
    tutorialCompleted: raw.tutorialCompleted === true,
  };
}

export function decodeProfileBackup(input: string, defaults: PlayerProfile): PlayerProfile {
  if (new TextEncoder().encode(input).byteLength > MAX_BACKUP_BYTES) throw Error('Backup too large');
  let value: unknown;
  try { value = JSON.parse(input); } catch { throw Error('Invalid JSON'); }
  if (!object(value) || value.game !== 'HYPERDRIVE-INFINITE' ||
      value.version !== PROFILE_BACKUP_VERSION || !object(value.profile)) {
    throw Error('Unsupported backup format');
  }
  const raw = value.profile;
  return normalizeProfileObject(value.profile, defaults);
}
