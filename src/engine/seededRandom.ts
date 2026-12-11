/**
 * Reproducible in-game spawn randomness. This is NOT cryptographically secure
 * and is NOT an anti-cheat mechanism or authoritative server-generated run ID.
 */
export function createSeededRandom(seed: number): () => number {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError('Seed must be a 32-bit unsigned integer.');
  }
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh local seed per run; non-secure fallback is for older browsers. */
export function generateLocalRunSeed(): number {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * 4294967296);
}

export function getDevRunSeed(search: string): number | null {
  if (!import.meta.env.DEV) return null;
  const text = new URLSearchParams(search).get('debugSeed');
  if (text === null || !/^(?:0|[1-9][0-9]{0,9})$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value <= 0xffffffff ? value : null;
}
