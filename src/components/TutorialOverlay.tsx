import React from 'react';
import { TUTORIAL_ACTIONS } from '../utils/tutorial';

const MESSAGES = [
  'STEER: drag the left joystick, swipe, tilt your phone, or press A/D.',
  'JUMP: tap JUMP, swipe up or press SPACE to clear low hazards.',
  'BOOST: hold NITRO, toggle it, or press SHIFT to accelerate.',
  'TACTICAL TECH: tap TECH or press E to activate your ability.',
] as const;

interface TutorialOverlayProps {
  visible: boolean;
  step: number;
  onSkip: () => void;
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({ visible, step, onSkip }) => {
  if (!visible || step >= TUTORIAL_ACTIONS.length) return null;
  return (
    <div className="fixed top-[max(6rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[40] w-[min(92vw,400px)] pointer-events-none" role="status" aria-live="polite">
      <div className="hud-glass border border-cyan-400/60 shadow-[0_0_25px_rgba(0,243,255,0.15)] rounded-2xl px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-orbitron text-[10px] font-bold tracking-wider text-cyan-300">
            PILOT TRAINING {step + 1}/4
          </span>
          <button
            type="button"
            className="pointer-events-auto min-h-[34px] px-2 text-[10px] font-orbitron font-bold text-slate-300 hover:text-white"
            onClick={onSkip}
          >
            SKIP
          </button>
        </div>
        <p className="text-xs font-semibold leading-snug text-white">{MESSAGES[step]}</p>
        <div className="flex gap-1" aria-hidden="true">
          {TUTORIAL_ACTIONS.map((action, index) => (
            <div key={action} className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-cyan-400' : 'bg-slate-700'}`} />
          ))}
        </div>
      </div>
    </div>
  );
};
