export const PREFERENCE_SCHEMA_VERSION = 1;
const schemes = new Set(['JOYSTICK', 'SLIDE', 'GYRO']);
const keys = new Set([
  'controlScheme','sensitivity','haptics','nitroToggleMode','showTouchHud',
  'musicVolume','sfxVolume',
]);

/** Strict allowlist: wallets, purchases, ship unlocks, scores and claims cannot
 * enter the cloud database through a client-controlled save request.
 */
export function validatePreferences(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Expected preferences object');
  }
  if (Object.keys(input).some(key => !keys.has(key))) {
    throw new TypeError('Unsupported or economic progress field');
  }
  if (Object.hasOwn(input, 'controlScheme') && !schemes.has(input.controlScheme)) {
    throw new TypeError('Invalid controlScheme');
  }
  for (const k of ['musicVolume','sfxVolume']) {
    if (Object.hasOwn(input,k) && (typeof input[k] !== 'number' || !Number.isFinite(input[k]) ||
        input[k] < 0 || input[k] > 1)) throw new TypeError('Invalid '+k);
  }
  if (Object.hasOwn(input,'sensitivity') && (typeof input.sensitivity !== 'number' ||
      !Number.isFinite(input.sensitivity) || input.sensitivity < 0.5 || input.sensitivity > 1.8)) {
    throw new TypeError('Invalid sensitivity');
  }
  for (const k of ['haptics','nitroToggleMode','showTouchHud']) {
    if (Object.hasOwn(input,k) && typeof input[k] !== 'boolean') {
      throw new TypeError('Invalid '+k);
    }
  }
  return { ...input };
}
