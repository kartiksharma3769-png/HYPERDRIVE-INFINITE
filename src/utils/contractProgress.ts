import type { ContractItem, ContractType, PlayerProfile } from '../types/game';

export interface ContractAdvanceResult {
  profile: PlayerProfile;
  reward: number;
  updated: boolean;
}

/** Single immutable progression transaction. Input events cannot award negative
 * or non-finite progress; replacements are created only after a completed goal.
 */
export function advanceContractProgress(
  profile: PlayerProfile,
  type: ContractType,
  amount: number,
  nextContract: () => ContractItem,
): ContractAdvanceResult {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { profile, reward: 0, updated: false };
  }
  const boundedAmount = Math.min(amount, 100_000);
  let reward = 0;
  let updated = false;
  const contracts = profile.contracts.map((contract) => {
    if (contract.type !== type) return contract;
    updated = true;
    const progress = Math.max(0, contract.progress) + boundedAmount;
    if (progress >= contract.target) {
      reward += Math.max(0, contract.reward);
      return nextContract();
    }
    return { ...contract, progress };
  });
  if (!updated) return { profile, reward: 0, updated: false };
  return {
    profile: { ...profile, contracts, credits: profile.credits + reward },
    reward, updated: true,
  };
}
