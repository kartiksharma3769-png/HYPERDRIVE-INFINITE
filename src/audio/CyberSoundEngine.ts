import { clampAudioLevel, musicGainForLevel } from './audioMix';
import { sectorPitchMultiplier } from './sectorSound';
import type { MapId } from '../types/game';

export type SoundtrackMode = 'MENU' | 'FLIGHT' | 'PAUSED' | 'GAMEOVER';

/** Original synthesized music, without licensed samples or tracks. */
const SOUNDTRACK_CHORDS = [
  [110, 164.81, 220, 261.63],
  [98, 146.83, 196, 246.94],
  [87.31, 130.81, 174.61, 220],
  [103.83, 155.56, 207.65, 261.63],
] as const;

export class CyberSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private engineOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private subGain: GainNode | null = null;
  private soundtrackGain: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private musicLevel = 0.8;
  private effectsLevel = 0.85;
  private soundtrackInterval: number | null = null;
  private soundtrackMode: SoundtrackMode = 'MENU';
  private soundtrackStep = 0;
  private activeSector: MapId = 'CYBER_GRID';

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.effectsBus = this.ctx.createGain();
    this.effectsBus.gain.value = this.muted ? 0 : this.effectsLevel;
    this.effectsBus.connect(this.ctx.destination);

    this.engineOsc = this.ctx.createOscillator();
    this.subOsc = this.ctx.createOscillator();
    this.engineGain = this.ctx.createGain();
    this.subGain = this.ctx.createGain();

    this.engineOsc.type = 'sawtooth';
    this.subOsc.type = 'triangle';
    this.engineOsc.frequency.value = 65;
    this.subOsc.frequency.value = 32.5;

    this.engineGain.gain.value = 0.0001;
    this.subGain.gain.value = 0.0001;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    this.engineOsc.connect(filter);
    this.subOsc.connect(filter);
    filter.connect(this.engineGain);
    filter.connect(this.subGain);
    this.engineGain.connect(this.effectsBus);
    this.subGain.connect(this.effectsBus);

    this.engineOsc.start();
    this.subOsc.start();

    this.soundtrackGain = this.ctx.createGain();
    this.soundtrackGain.gain.value = this.muted ? 0 : musicGainForLevel(this.musicLevel);
    this.soundtrackGain.connect(this.ctx.destination);
    this.setMusicMode(this.soundtrackMode);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setSectorTheme(sector: MapId): void {
    this.activeSector = sector;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.updateMixGains();
    return this.muted;
  }

  setMix(musicLevel: number, effectsLevel: number): void {
    this.musicLevel = clampAudioLevel(musicLevel);
    this.effectsLevel = clampAudioLevel(effectsLevel);
    this.updateMixGains();
  }

  private updateMixGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.soundtrackGain?.gain.setTargetAtTime(
      this.muted ? 0 : musicGainForLevel(this.musicLevel), now, 0.05,
    );
    this.effectsBus?.gain.setTargetAtTime(this.muted ? 0 : this.effectsLevel, now, 0.05);
  }

  /** Start/switch only after a browser user gesture unlocks the AudioContext. */
  setMusicMode(mode: SoundtrackMode): void {
    if (this.soundtrackInterval !== null) {
      window.clearInterval(this.soundtrackInterval);
      this.soundtrackInterval = null;
    }
    this.soundtrackMode = mode;
    if (!this.ctx || !this.soundtrackGain || mode === 'PAUSED' || mode === 'GAMEOVER') return;
    const intervalMs = mode === 'FLIGHT' ? 320 : 575;
    this.soundtrackInterval = window.setInterval(() => this.playSoundtrackNote(), intervalMs);
    this.playSoundtrackNote();
  }

  private playSoundtrackNote(): void {
    if (!this.ctx || !this.soundtrackGain || this.muted) return;
    const now = this.ctx.currentTime;
    const step = this.soundtrackStep++;
    const chord = SOUNDTRACK_CHORDS[Math.floor(step / 8) % SOUNDTRACK_CHORDS.length];
    const index = [0, 2, 1, 3, 2, 1, 0, 1][step % 8];
    const frequency = chord[index];
    const flying = this.soundtrackMode === 'FLIGHT';
    const duration = flying ? 0.25 : 0.48;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const noteGain = this.ctx.createGain();
    osc.type = flying ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(frequency * sectorPitchMultiplier(this.activeSector), now);
    filter.type = 'lowpass';
    filter.frequency.value = flying ? 900 : 650;
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.exponentialRampToValueAtTime(flying ? 0.085 : 0.11, now + 0.035);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(this.soundtrackGain);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      noteGain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Stop and disconnect all one-shot Web Audio nodes when playback finishes. */
  private playOneShot(osc: OscillatorNode, gain: GainNode, now: number, duration: number): void {
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration);
  }

  setEngineTelemetry(speedNorm: number, isBoosting: boolean, active: boolean): void {
    if (!this.ctx || this.muted || !this.engineGain || !this.subGain || !this.engineOsc || !this.subOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.subGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }
    const baseFreq = 62 + speedNorm * 95 + (isBoosting ? 55 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineGain.gain.setTargetAtTime(isBoosting ? 0.065 : 0.035, now, 0.08);
    this.subGain.gain.setTargetAtTime(isBoosting ? 0.08 : 0.04, now, 0.08);
  }

  playJump(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.22);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.25);
  }

  playPickup(type: 'core' | 'shield' | 'portal' | 'buy' = 'core'): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const f1 = type === 'portal' ? 520 : type === 'shield' ? 440 : type === 'buy' ? 587 : 660;
    const f2 = f1 * 1.5;
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.setValueAtTime(f2, now + 0.07);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.26);
  }

  playNearMiss(combo = 1): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const base = 320 + Math.min(combo, 10) * 45;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.14);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.17);
  }

  playAbility(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.4);
  }

  /** Two-tone short warning before dense two-lane formations. */
  /** Original warp arrival cue, layered safely on the existing effects bus. */
  playSectorShift(): void {
    if (!this.ctx || this.muted || !this.effectsBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.36);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);
    osc.connect(gain);
    gain.connect(this.effectsBus);
    this.playOneShot(osc, gain, now, 0.4);
  }

  playWarning(): void {
    if (!this.ctx || this.muted || !this.effectsBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.setValueAtTime(660, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.008, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
    osc.connect(gain);
    gain.connect(this.effectsBus);
    this.playOneShot(osc, gain, now, 0.33);
  }

  playShieldShatter(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.32);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.36);
  }

  playCrash(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(gain);
    gain.connect(this.effectsBus!);
    this.playOneShot(osc, gain, now, 0.6);
  }

  dispose(): void {
    if (this.soundtrackInterval !== null) {
      window.clearInterval(this.soundtrackInterval);
      this.soundtrackInterval = null;
    }
    try {
      this.engineOsc?.stop();
      this.subOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.soundtrackGain?.disconnect();
    this.effectsBus?.disconnect();
    this.effectsBus = null;
    this.soundtrackGain = null;
    this.ctx = null;
  }
}
