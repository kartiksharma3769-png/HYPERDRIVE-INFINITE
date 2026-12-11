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

export const MYSTERY_POD_COST = 500;

export type MysteryPodTier = 'COMMON' | 'UNCOMMON' | 'RARE' | 'JACKPOT';

export interface MysteryPodDrop {
  tier: MysteryPodTier;
  rewardCredits: number;
  oddsPercent: number;
}

/**
 * Weighted rewards: 50% common, 32% uncommon, 15% rare, 3% jackpot.
 * The expected payout is ₡479 on a ₡500 purchase (not a guaranteed-profit loop).
 * These odds apply only to virtual, locally stored credits.
 */
export const MYSTERY_POD_DROPS: readonly MysteryPodDrop[] = [
  { tier: 'COMMON', rewardCredits: 250, oddsPercent: 50 },
  { tier: 'UNCOMMON', rewardCredits: 450, oddsPercent: 32 },
  { tier: 'RARE', rewardCredits: 900, oddsPercent: 15 },
  { tier: 'JACKPOT', rewardCredits: 2500, oddsPercent: 3 },
];

export function rollMysteryPodDrop(randomValue: number): MysteryPodDrop {
  if (!Number.isFinite(randomValue) || randomValue < 0 || randomValue >= 1) {
    throw new RangeError('Mystery pod random value must be within [0, 1).');
  }

  const percentile = randomValue * 100;
  let cumulativePercent = 0;
  for (const drop of MYSTERY_POD_DROPS) {
    cumulativePercent += drop.oddsPercent;
    if (percentile < cumulativePercent) return drop;
  }
  // With 100% total odds, a valid random value never falls through.
  return MYSTERY_POD_DROPS[MYSTERY_POD_DROPS.length - 1];
}

export interface MysteryPodPurchase {
  profile: PlayerProfile;
  drop: MysteryPodDrop;
  netCredits: number;
}

/** Atomic, immutable credit deduction and reward. Null means insufficient credits. */
export function purchaseMysteryPod(profile: PlayerProfile, randomValue: number): MysteryPodPurchase | null {
  if (!Number.isFinite(profile.credits) || profile.credits < MYSTERY_POD_COST) return null;
  const drop = rollMysteryPodDrop(randomValue);
  const netCredits = drop.rewardCredits - MYSTERY_POD_COST;
  return {
    profile: { ...profile, credits: profile.credits + netCredits },
    drop,
    netCredits,
  };
}

export const DAILY_CRATE_CREDITS = 1500;

export function claimDailyCrate(profile: PlayerProfile, utcDay: number): PlayerProfile {
  if (!Number.isInteger(utcDay) || utcDay <= 0 || profile.lastDailyClaim >= utcDay) return profile;
  return {
    ...profile,
    lastDailyClaim: utcDay,
    credits: profile.credits + DAILY_CRATE_CREDITS,
  };
}
