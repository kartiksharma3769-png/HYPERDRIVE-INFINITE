export type TutorialAction = 'steer' | 'jump' | 'nitro' | 'ability';
export const TUTORIAL_ACTIONS: readonly TutorialAction[] = ['steer', 'jump', 'nitro', 'ability'];

export function advanceTutorialProgress(step: number, action: TutorialAction): number {
  if (!Number.isInteger(step) || step < 0 || step >= TUTORIAL_ACTIONS.length) return 4;
  return TUTORIAL_ACTIONS[step] === action ? step + 1 : step;
}
