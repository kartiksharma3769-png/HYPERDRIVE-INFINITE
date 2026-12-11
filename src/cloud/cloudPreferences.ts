import type { PlayerProfile } from '../types/game';

export interface CloudPreferences {
  controlScheme?: PlayerProfile['controlScheme'];
  sensitivity?: number;
  haptics?: boolean;
  nitroToggleMode?: boolean;
  showTouchHud?: boolean;
  musicVolume?: number;
  sfxVolume?: number;
}
export interface CloudSave {
  schemaVersion: 1;
  revision: number;
  updatedAt: string | null;
  preferences: CloudPreferences;
}

export class CloudSaveError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** This allowlist is deliberate. Never sync credits, claimed rewards, unlocks,
 * purchases, local high scores or gameplay progress as trusted server data.
 */
export function profileToCloudPreferences(profile: PlayerProfile): CloudPreferences {
  return {
    controlScheme: profile.controlScheme,
    sensitivity: profile.sensitivity,
    haptics: profile.haptics,
    nitroToggleMode: profile.nitroToggleMode,
    showTouchHud: profile.showTouchHud,
    musicVolume: profile.musicVolume,
    sfxVolume: profile.sfxVolume,
  };
}

function endpoint(apiBase: string): string {
  const url = new URL(apiBase);
  if (!['https:', 'http:'].includes(url.protocol) ||
      (url.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(url.hostname))) {
    throw new Error('Cloud API must use HTTPS outside localhost');
  }
  return new URL('/v1/me/save',url).toString();
}

/** No token persistence; caller must supply an OIDC-verified access token.
 * Do not automatically retry 412 conflicts or overwrite server revisions.
 */
export async function getCloudPreferences(
  apiBase: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CloudSave> {
  if (!token) throw new Error('OIDC access token required');
  const response = await fetchImpl(endpoint(apiBase),{
    method:'GET',headers:{Authorization:`Bearer ${token}`},
    credentials:'omit',cache:'no-store',
  });
  if (!response.ok) throw new CloudSaveError('Cloud save download failed',response.status);
  return response.json() as Promise<CloudSave>;
}

export async function putCloudPreferences(
  apiBase: string,
  token: string,
  revision: number,
  profile: PlayerProfile,
  requestKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CloudSave> {
  if (!token) throw new Error('OIDC access token required');
  if (!Number.isSafeInteger(revision) || revision < 0) throw new RangeError('Invalid save revision');
  if (!/^[A-Za-z0-9_-]{12,100}$/.test(requestKey)) throw new Error('Valid idempotency key required');
  const response = await fetchImpl(endpoint(apiBase),{
    method:'PUT',credentials:'omit',cache:'no-store',
    headers:{
      Authorization:`Bearer ${token}`,
      'Content-Type':'application/json',
      'If-Match':String(revision),
      'Idempotency-Key':requestKey,
    },
    body:JSON.stringify({schemaVersion:1,preferences:profileToCloudPreferences(profile)}),
  });
  if (!response.ok) {
    if(response.status===412) throw new CloudSaveError('Cloud revision conflict — refresh before saving',412);
    throw new CloudSaveError('Cloud save upload failed',response.status);
  }
  return response.json() as Promise<CloudSave>;
}

/** Merge only non-economic user settings. Server is not trusted to grant local credits. */
export function applyCloudPreferences(profile: PlayerProfile, result: CloudSave): PlayerProfile {
  if (result.schemaVersion !== 1 || !result.preferences || typeof result.preferences !== 'object') {
    throw new Error('Invalid cloud save schema');
  }
  const p=result.preferences;
  const volume=(n:unknown,fallback:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1?n:fallback;
  const controlScheme=['JOYSTICK','SLIDE','GYRO'].includes(String(p.controlScheme))
    ? p.controlScheme as PlayerProfile['controlScheme'] : profile.controlScheme;
  return {
    ...profile,controlScheme,
    sensitivity:typeof p.sensitivity==='number'&&Number.isFinite(p.sensitivity)
      ? Math.max(0.5,Math.min(1.8,p.sensitivity)) : profile.sensitivity,
    musicVolume:volume(p.musicVolume,profile.musicVolume),
    sfxVolume:volume(p.sfxVolume,profile.sfxVolume),
    haptics:typeof p.haptics==='boolean'?p.haptics:profile.haptics,
    nitroToggleMode:typeof p.nitroToggleMode==='boolean'?p.nitroToggleMode:profile.nitroToggleMode,
    showTouchHud:typeof p.showTouchHud==='boolean'?p.showTouchHud:profile.showTouchHud,
  };
}
