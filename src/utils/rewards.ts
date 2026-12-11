import type { PlayerProfile } from '../types/game';

export const STARTER_GRANT_CREDITS = 2500;

/** Apply the one-time starter grant without mutating the supplied profile. */
export function claimStarterGrant(profile: PlayerProfile): PlayerProfile {
  if (profile.starterGrantClaimed) return profile;
  return {
    ...profile,
    credits: profile.credits + STARTER_GRANT_CREDITS,
    starterGrantClaimed: true,
  };
}
