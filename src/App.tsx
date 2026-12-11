import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { CyberSoundEngine } from './audio/CyberSoundEngine';
import { GameOverModal } from './components/GameOverModal';
import { HudOverlay } from './components/HudOverlay';
import { MobileLobbyShell } from './components/MobileLobbyShell';
import { PauseModal } from './components/PauseModal';
import { PlayStoreModal } from './components/PlayStoreModal';
import { SettingsModal } from './components/SettingsModal';
import {
  ABILITIES_CATALOG,
  ACHIEVEMENTS_CATALOG,
  createContract,
  LIVERIES_CATALOG,
  MAPS_CATALOG,
  SHIPS_CATALOG,
  UPGRADES_CATALOG,
} from './data/catalogs';
import { HyperdriveEngine } from './engine/HyperdriveEngine';
import type {
  AbilityId,
  CalloutMessage,
  ContractType,
  ControlScheme,
  GameMode,
  HudTelemetry,
  LiveryId,
  LobbyTab,
  MapId,
  PlayerProfile,
  QualityPreset,
  ShipId,
  UpgradeId,
} from './types/game';
import {
  claimStarterGrant,
  claimDailyCrate,
  DAILY_CRATE_CREDITS,
  MYSTERY_POD_COST,
  purchaseMysteryPod,
  STARTER_GRANT_CREDITS,
} from './utils/rewards';
import { createDefaultProfile, loadProfile, saveProfile, triggerHaptic } from './utils/storage';
import { decodeProfileBackup, encodeProfileBackup, MAX_BACKUP_BYTES } from './utils/profileBackup';
import { DeviceQaRecorder } from './utils/deviceQaRecorder';
import { advanceTutorialProgress, type TutorialAction } from './utils/tutorial';
import { TutorialOverlay } from './components/TutorialOverlay';

const INITIAL_TELEMETRY: HudTelemetry = {
  mode: 'MENU',
  gameMode: 'ENDLESS',
  cameraMode: 'CHASE',
  quality: 'ULTRA',
  score: 0,
  distance: 0,
  runCredits: 0,
  speedKmh: 452,
  fps: 0,
  frameP95Ms: 0,
  frameP99Ms: 0,
  frameOver50MsPercent: 0,
  combo: 1,
  comboTimer: 0,
  nitro: 100,
  maxNitro: 100,
  threatLevel: 1,
  isBoosting: false,
  isCloaked: false,
  shieldCharges: 1,
  maxShieldCharges: 1,
  timeRemaining: 60,
  abilityCooldown: 0,
  abilityMaxCooldown: 14,
  abilityActiveTimer: 0,
  activeBiomeName: 'NEO-CYBER GRID',
  sectorIndex: 1,
  endReason: 'HULL INTEGRITY COMPROMISED',
  isNewRecord: false,
  gyroAngle: 0,
  isNitroLatched: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HyperdriveEngine | null>(null);
  const soundRef = useRef<CyberSoundEngine | null>(null);
  const deviceQaRecorderRef = useRef(new DeviceQaRecorder());

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const profileRef = useRef<PlayerProfile>(profile);
  const [tutorialStep, setTutorialStep] = useState(0);
  const tutorialStepRef = useRef(0);

  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('LOBBY');
  const [previewShipId, setPreviewShipId] = useState<ShipId>(profile.selectedShip);
  const [muted, setMuted] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playStoreOpen, setPlayStoreOpen] = useState(false);
  const [lastMysteryResult, setLastMysteryResult] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [callouts, setCallouts] = useState<CalloutMessage[]>([]);
  const calloutSeqRef = useRef(0);

  const turntableDraggingRef = useRef(false);
  const prevDragXRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2400);
  }, []);

  const pushCallout = useCallback((text: string, colorClass: string) => {
    const id = ++calloutSeqRef.current;
    setCallouts((prev) => [...prev.slice(-4), { id, text, colorClass }]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((item) => item.id !== id));
    }, 1200);
  }, []);

  const commitProfile = useCallback(
    (updater: (prev: PlayerProfile) => PlayerProfile) => {
      // The ref is the single synchronous transaction source, including within rapid touch events.
      // Avoid persistence and engine mutations inside a React state updater (may be replayed).
      const previous = profileRef.current;
      const next = updater(previous);
      if (next === previous) return;
      profileRef.current = next;
      saveProfile(next);
      engineRef.current?.updateProfile(next);
      setProfile(next);
    },
    [],
  );

  const advanceTutorial = useCallback((action: TutorialAction) => {
    if (profileRef.current.tutorialCompleted) return;
    const next = advanceTutorialProgress(tutorialStepRef.current, action);
    if (next === tutorialStepRef.current) return;
    tutorialStepRef.current = next;
    setTutorialStep(next);
    if (next === 4) {
      const completed = { ...profileRef.current, tutorialCompleted: true };
      profileRef.current = completed;
      setProfile(completed);
      saveProfile(completed);
      engineRef.current?.updateProfile(completed);
      showToast('FLIGHT TRAINING COMPLETE!');
    }
  }, [showToast]);

  const handleSkipTutorial = () => {
    tutorialStepRef.current = 4;
    setTutorialStep(4);
    commitProfile((prev) => ({ ...prev, tutorialCompleted: true }));
    showToast('FLIGHT TRAINING SKIPPED');
  };

  // Mount Three.js Engine & Web Audio Synthesizer once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const sound = new CyberSoundEngine();
    soundRef.current = sound;

    const engine = new HyperdriveEngine(mount, profileRef.current, sound, {
      onTelemetry: (next) => {
        setTelemetry(next);
      },
      onCallout: (text, colorClass) => {
        pushCallout(text, colorClass);
      },
      onContractAdvance: (type: ContractType, amount: number) => {
        const cur = profileRef.current;
        let completedReward = 0;
        let updatedAny = false;
        const nextContracts = cur.contracts.map((c) => {
          if (c.type !== type) return c;
          updatedAny = true;
          const nextProg = c.progress + amount;
          if (nextProg >= c.target) {
            completedReward += c.reward;
            return createContract(Math.floor(Math.random() * 10));
          }
          return { ...c, progress: nextProg };
        });

        if (!updatedAny) return;

        const nextProfile: PlayerProfile = {
          ...cur,
          credits: cur.credits + completedReward,
          contracts: nextContracts,
        };
        profileRef.current = nextProfile;
        setProfile(nextProfile);

        if (completedReward > 0) {
          saveProfile(nextProfile);
          sound.playPickup('buy');
          pushCallout(`CONTRACT COMPLETE! +₡ ${completedReward}`, 'text-amber-300 neon-text-gold');
        }
        engineRef.current?.updateProfile(nextProfile);
      },
      onRunComplete: ({ score, distance, runCredits, isNewRecord }) => {
        commitProfile((prev) => ({
          ...prev,
          credits: prev.credits + runCredits,
          totalDistance: prev.totalDistance + distance,
          highScore: isNewRecord ? score : prev.highScore,
        }));
      },
      onContextLostChange: (lost) => {
        setContextLost(lost);
      },
    });

    engineRef.current = engine;

    // Expose read-only diagnostics to local automated tests, never to production builds.
    const debugWindow = window as Window & {
      __hyperdriveDiagnostics?: () => ReturnType<HyperdriveEngine['getDiagnostics']>;
      __hyperdriveSoakControls?: {
        selectMap: (mapId: MapId) => void;
        setQuality: (quality: QualityPreset) => void;
        setDistance: (distance: number) => void;
        setControlScheme: (scheme: ControlScheme) => void;
        previewShip: (shipId: ShipId) => void;
      };
    };
    if (import.meta.env.DEV && new URLSearchParams(location.search).get('debugSoak') === '1') {
      debugWindow.__hyperdriveDiagnostics = () => engine.getDiagnostics();
      debugWindow.__hyperdriveSoakControls = {
        selectMap: (mapId) => {
          if (!MAPS_CATALOG.some((map) => map.id === mapId)) {
            throw new RangeError('Unknown QA map.');
          }
          // Isolated QA browser only. Never persist synthetic sector selection.
          const next = { ...profileRef.current, selectedMap: mapId };
          profileRef.current = next;
          engine.updateProfile(next);
        },
        setQuality: (quality) => {
          if (!(['LOW', 'HIGH', 'ULTRA'] as QualityPreset[]).includes(quality)) {
            throw new RangeError('Unknown QA graphics preset.');
          }
          engine.applyQuality(quality, true);
        },
        setDistance: (distance) => engine.setDebugDistanceForSoak(distance),
        setControlScheme: (scheme) => {
          if (!(['JOYSTICK', 'SLIDE', 'GYRO'] as ControlScheme[]).includes(scheme)) {
            throw new RangeError('Invalid QA steering mode');
          }
          engine.recenterGyro();
          const next = { ...profileRef.current, controlScheme: scheme };
          profileRef.current = next;
          engine.updateProfile(next);
        },
        previewShip: (shipId) => {
          if (!SHIPS_CATALOG.some((ship) => ship.id === shipId)) {
            throw new RangeError('Unknown QA preview ship');
          }
          engine.setPreviewShip(shipId);
        },
      };
    }

    return () => {
      delete debugWindow.__hyperdriveDiagnostics;
      delete debugWindow.__hyperdriveSoakControls;
      engine.dispose();
      sound.dispose();
      engineRef.current = null;
      soundRef.current = null;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [commitProfile, pushCallout]);

  // Opt-in QA mode samples actual in-browser frame pacing; no telemetry upload.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debugFps') !== '1') return;
    const timer = window.setInterval(() => {
      const engine = engineRef.current;
      if (engine) deviceQaRecorderRef.current.record(engine.getDiagnostics(), performance.now() / 1000);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Apply saved volume levels even when audio has not yet been unlocked.
  useEffect(() => {
    soundRef.current?.setMix(profile.musicVolume, profile.sfxVolume);
  }, [profile.musicVolume, profile.sfxVolume]);

  // Music follows active game state; browser audio is initialized only after a user gesture.
  useEffect(() => {
    const mode = telemetry.mode === 'PLAYING' ? 'FLIGHT' : telemetry.mode;
    soundRef.current?.setMusicMode(mode);
  }, [telemetry.mode]);

  // Keyboard Flight Controls (also works when playing on tablets / external keyboards)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const engine = engineRef.current;
      if (!engine) return;

      if (code === 'ArrowLeft' || code === 'KeyA') {
        engine.setKey('left', true);
        if (telemetry.mode === 'PLAYING') advanceTutorial('steer');
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        engine.setKey('right', true);
        if (telemetry.mode === 'PLAYING') advanceTutorial('steer');
      }
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (telemetry.mode === 'PLAYING') {
          e.preventDefault();
          engine.triggerJump();
          advanceTutorial('jump');
        }
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        engine.setKey('nitro', true);
        if (telemetry.mode === 'PLAYING') advanceTutorial('nitro');
      }
      if (code === 'KeyE') {
        engine.triggerAbility();
        if (telemetry.mode === 'PLAYING') advanceTutorial('ability');
      }
      if (code === 'KeyC') engine.cycleCamera();
      if (code === 'Escape' || code === 'KeyP') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else if (playStoreOpen) {
          setPlayStoreOpen(false);
        } else if (telemetry.mode === 'PLAYING') {
          engine.pauseGame();
        } else if (telemetry.mode === 'PAUSED') {
          engine.resumeGame();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const engine = engineRef.current;
      if (!engine) return;
      if (code === 'ArrowLeft' || code === 'KeyA') engine.setKey('left', false);
      if (code === 'ArrowRight' || code === 'KeyD') engine.setKey('right', false);
      if (code === 'ShiftLeft' || code === 'ShiftRight') engine.setKey('nitro', false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [advanceTutorial, playStoreOpen, settingsOpen, telemetry.mode]);

  // Device Orientation Gyroscope Handler
  useEffect(() => {
    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (profileRef.current.controlScheme !== 'GYRO') return;
      const rawAngle = window.innerWidth > window.innerHeight ? e.beta : e.gamma;
      // Missing orientation sensor data must not masquerade as a neutral 0°.
      if (rawAngle === null || !Number.isFinite(rawAngle)) return;
      engineRef.current?.setGyroInput(rawAngle);
      if (Math.abs(rawAngle) > 10) advanceTutorial('steer');
    };
    window.addEventListener('deviceorientation', onDeviceOrientation);
    return () => window.removeEventListener('deviceorientation', onDeviceOrientation);
  }, [advanceTutorial]);

  // 360° Turntable Drag Listeners on Canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (telemetry.mode !== 'MENU') return;
    turntableDraggingRef.current = true;
    prevDragXRef.current = e.clientX;
  };

  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!turntableDraggingRef.current) return;
      const dx = e.clientX - prevDragXRef.current;
      prevDragXRef.current = e.clientX;
      engineRef.current?.addTurntableDrag(dx);
    };
    const onWindowPointerUp = () => {
      turntableDraggingRef.current = false;
    };
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
    };
  }, []);

  // Mobile Tab & Navigation Handlers
  const handleSelectLobbyTab = (tab: LobbyTab) => {
    soundRef.current?.init();
    triggerHaptic(profile.haptics, 10);
    setLobbyTab(tab);

    if (tab === 'GARAGE') {
      setPreviewShipId(profileRef.current.selectedShip);
      engineRef.current?.setMenuView('MARKETPLACE');
      engineRef.current?.setPreviewShip(profileRef.current.selectedShip);
    } else {
      engineRef.current?.setMenuView('MAIN');
      engineRef.current?.setPreviewShip(profileRef.current.selectedShip);
    }
  };

  const handleToggleMute = () => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.init();
    const isNowMuted = sound.toggleMute();
    setMuted(isNowMuted);
  };

  const handleExportQaReport = () => {
    const recorder = deviceQaRecorderRef.current;
    if (recorder.count === 0) {
      showToast('NO FLIGHT SAMPLES YET — PLAY FOR AT LEAST 5 SECONDS');
      return;
    }
    const blob = new Blob([JSON.stringify(recorder.report(), null, 2)],
      { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hyperdrive-device-qa-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('LOCAL DEVICE QA REPORT EXPORTED');
  };

  const handleExportSave = () => {
    const url = URL.createObjectURL(new Blob([encodeProfileBackup(profileRef.current)],
      { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'hyperdrive-save-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('LOCAL SAVE EXPORTED — KEEP BACKUP PRIVATE');
  };

  const handleImportSave = async (file: File) => {
    try {
      if (file.size > MAX_BACKUP_BYTES) throw Error('Oversized save');
      const loaded = decodeProfileBackup(await file.text(), createDefaultProfile());
      if (!window.confirm('Replace your existing local progress with this save backup?')) return;
      commitProfile(() => loaded);
      setPreviewShipId(loaded.selectedShip);
      engineRef.current?.setPreviewShip(loaded.selectedShip);
      engineRef.current?.setLivery(loaded.selectedLivery);
      showToast('LOCAL BACKUP RESTORED — NOT CLOUD SYNC');
    } catch {
      showToast('INVALID OR UNSUPPORTED GAME SAVE');
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleLaunchGame = () => {
    soundRef.current?.init();
    triggerHaptic(profile.haptics, 18);
    setLobbyTab('LOBBY');
    engineRef.current?.startGame();
  };

  const handleReturnToLobby = () => {
    if (telemetry.mode === 'PLAYING' || telemetry.mode === 'PAUSED') {
      const earned = engineRef.current?.getCurrentRunCredits() || 0;
      if (earned > 0) {
        commitProfile((prev) => ({
          ...prev,
          credits: prev.credits + earned,
        }));
      }
    }
    setLobbyTab('LOBBY');
    setPreviewShipId(profileRef.current.selectedShip);
    engineRef.current?.returnToMenu('MAIN');
  };

  const handleOpenGarageFromGameOver = () => {
    setLobbyTab('GARAGE');
    setPreviewShipId(profileRef.current.selectedShip);
    engineRef.current?.returnToMenu('MARKETPLACE');
    engineRef.current?.setPreviewShip(profileRef.current.selectedShip);
  };

  const handleSelectQuality = (q: QualityPreset) => {
    engineRef.current?.applyQuality(q, true);
    showToast(`GRAPHICS PRESET: ${q}`);
  };

  const handleCycleQuality = () => {
    const next = engineRef.current?.cycleQuality();
    if (next) showToast(`GRAPHICS PRESET: ${next}`);
  };

  const handleSelectGameMode = (gm: GameMode) => {
    triggerHaptic(profile.haptics, 10);
    engineRef.current?.setGameMode(gm);
  };

  const handlePreviewShip = (shipId: ShipId) => {
    setPreviewShipId(shipId);
    engineRef.current?.setPreviewShip(shipId);
  };

  const handleSelectOrBuyShip = (shipId: ShipId) => {
    soundRef.current?.init();
    const ship = SHIPS_CATALOG.find((s) => s.id === shipId);
    if (!ship) return;
    setPreviewShipId(shipId);

    const current = profileRef.current;
    if (current.unlockedShips.includes(shipId)) {
      commitProfile((prev) => ({ ...prev, selectedShip: shipId }));
      engineRef.current?.setPreviewShip(shipId);
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 15);
      showToast(`${ship.name} EQUIPPED!`);
    } else if (current.credits >= ship.cost) {
      commitProfile((prev) => ({
        ...prev,
        credits: prev.credits - ship.cost,
        unlockedShips: [...prev.unlockedShips, shipId],
        selectedShip: shipId,
      }));
      engineRef.current?.setPreviewShip(shipId);
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, [18, 25, 18]);
      showToast(`UNLOCKED ${ship.name}!`);
    } else {
      showToast('INSUFFICIENT CREDITS — EARN MORE IN FLIGHT OR SUPPLY');
    }
  };

  const handleBuyUpgrade = (upgradeId: UpgradeId) => {
    soundRef.current?.init();
    const u = UPGRADES_CATALOG.find((item) => item.id === upgradeId);
    if (!u) return;
    const current = profileRef.current;
    const tier = current.upgrades[upgradeId] || 1;
    if (tier >= 5) return;
    const cost = u.baseCost * tier;
    if (current.credits >= cost) {
      commitProfile((prev) => ({
        ...prev,
        credits: prev.credits - cost,
        upgrades: { ...prev.upgrades, [upgradeId]: tier + 1 },
      }));
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 15);
      showToast(`${u.name} UPGRADED TO TIER ${tier + 1}!`);
    } else {
      showToast('INSUFFICIENT QUANTUM CREDITS');
    }
  };

  const handleSelectOrBuyMap = (mapId: MapId) => {
    soundRef.current?.init();
    const m = MAPS_CATALOG.find((item) => item.id === mapId);
    if (!m) return;
    const current = profileRef.current;
    if (current.unlockedMaps.includes(mapId)) {
      commitProfile((prev) => ({ ...prev, selectedMap: mapId }));
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 12);
      showToast(`SECTOR SET TO ${m.name}`);
    } else if (current.credits >= m.cost) {
      commitProfile((prev) => ({
        ...prev,
        credits: prev.credits - m.cost,
        unlockedMaps: [...prev.unlockedMaps, mapId],
        selectedMap: mapId,
      }));
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 20);
      showToast(`SECTOR UNLOCKED: ${m.name}`);
    } else {
      showToast('INSUFFICIENT QUANTUM CREDITS');
    }
  };

  const handleSelectOrBuyLivery = (liveryId: LiveryId) => {
    soundRef.current?.init();
    const l = LIVERIES_CATALOG.find((item) => item.id === liveryId);
    if (!l) return;
    const current = profileRef.current;
    if (current.unlockedLiveries.includes(liveryId)) {
      commitProfile((prev) => ({ ...prev, selectedLivery: liveryId }));
      engineRef.current?.setLivery(liveryId);
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 12);
      showToast(`LIVERY APPLIED: ${l.name}`);
    } else if (current.credits >= l.cost) {
      commitProfile((prev) => ({
        ...prev,
        credits: prev.credits - l.cost,
        unlockedLiveries: [...prev.unlockedLiveries, liveryId],
        selectedLivery: liveryId,
      }));
      engineRef.current?.setLivery(liveryId);
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 18);
      showToast(`UNLOCKED LIVERY: ${l.name}`);
    } else {
      showToast('INSUFFICIENT QUANTUM CREDITS');
    }
  };

  const handleSelectOrBuyAbility = (abilityId: AbilityId) => {
    soundRef.current?.init();
    const a = ABILITIES_CATALOG.find((item) => item.id === abilityId);
    if (!a) return;
    const current = profileRef.current;
    if (current.unlockedAbilities.includes(abilityId)) {
      commitProfile((prev) => ({ ...prev, selectedAbility: abilityId }));
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 12);
      showToast(`TECH EQUIPPED: ${a.name}`);
    } else if (current.credits >= a.cost) {
      commitProfile((prev) => ({
        ...prev,
        credits: prev.credits - a.cost,
        unlockedAbilities: [...prev.unlockedAbilities, abilityId],
        selectedAbility: abilityId,
      }));
      soundRef.current?.playPickup('buy');
      triggerHaptic(profile.haptics, 18);
      showToast(`UNLOCKED TECH: ${a.name}`);
    } else {
      showToast('INSUFFICIENT QUANTUM CREDITS');
    }
  };

  // Supply & Trophies Handlers
  const handleClaimInstantGrant = () => {
    if (profileRef.current.starterGrantClaimed) {
      showToast('STARTER GRANT ALREADY CLAIMED');
      return;
    }
    soundRef.current?.init();
    // Idempotent updater prevents repeated credit awards from rapid clicks.
    commitProfile(claimStarterGrant);
    soundRef.current?.playPickup('buy');
    triggerHaptic(profileRef.current.haptics, 20);
    showToast(`+₡ ${STARTER_GRANT_CREDITS.toLocaleString()} ONE-TIME STARTER GRANT CLAIMED!`);
  };

  const handleClaimDailyCrate = () => {
    const utcDay = Math.floor(Date.now() / 86_400_000);
    const next = claimDailyCrate(profileRef.current, utcDay);
    if (next === profileRef.current) {
      showToast('DAILY STIPEND ALREADY CLAIMED TODAY');
      return;
    }
    // Immediately update the canonical profile before another touch event can fire.
    profileRef.current = next;
    setProfile(next);
    saveProfile(next);
    engineRef.current?.updateProfile(next);
    soundRef.current?.init();
    soundRef.current?.playPickup('buy');
    triggerHaptic(next.haptics, 25);
    showToast(`DAILY SUPPLY CRATE CLAIMED (+₡ ${DAILY_CRATE_CREDITS.toLocaleString()})!`);
  };

  const handleOpenMysteryPod = () => {
    // Read and update the latest profile synchronously so rapid taps cannot overspend.
    const result = purchaseMysteryPod(profileRef.current, Math.random());
    if (!result) {
      showToast(`NEED ₡ ${MYSTERY_POD_COST.toLocaleString()} — EARN MORE CREDITS IN FLIGHT!`);
      return;
    }

    profileRef.current = result.profile;
    saveProfile(result.profile);
    engineRef.current?.updateProfile(result.profile);
    setProfile(result.profile);

    soundRef.current?.init();
    soundRef.current?.playPickup('portal');
    triggerHaptic(result.profile.haptics, [20, 30, 20]);
    const net = result.netCredits >= 0
      ? `NET +₡ ${result.netCredits.toLocaleString()}`
      : `NET -₡ ${Math.abs(result.netCredits).toLocaleString()}`;
    const rewardText = `${result.drop.tier} DROP: ₡ ${result.drop.rewardCredits.toLocaleString()} PAYOUT (${net})`;
    setLastMysteryResult(rewardText);
    showToast(rewardText);
  };

  const handleClaimTrophy = (achId: string) => {
    const ach = ACHIEVEMENTS_CATALOG.find((a) => a.id === achId);
    const current = profileRef.current;
    if (!ach || current.claimedAchievements.includes(achId) || !ach.check(current)) return;
    commitProfile((prev) => ({
      ...prev,
      claimedAchievements: [...prev.claimedAchievements, achId],
      credits: prev.credits + ach.reward,
    }));
    soundRef.current?.playPickup('buy');
    triggerHaptic(profile.haptics, 20);
    showToast(`TROPHY CLAIMED: +₡ ${ach.reward}!`);
  };

  const handleClaimAllTrophies = () => {
    soundRef.current?.init();
    const current = profileRef.current;
    const ready = ACHIEVEMENTS_CATALOG.filter(
      (a) => a.check(current) && !current.claimedAchievements.includes(a.id),
    );
    if (ready.length === 0) {
      showToast('NO UNCLAIMED TROPHIES READY YET');
      return;
    }
    const totalReward = ready.reduce((sum, a) => sum + a.reward, 0);
    const readyIds = ready.map((a) => a.id);
    commitProfile((prev) => ({
      ...prev,
      claimedAchievements: [...prev.claimedAchievements, ...readyIds],
      credits: prev.credits + totalReward,
    }));
    soundRef.current?.playPickup('buy');
    triggerHaptic(profile.haptics, [20, 25, 20]);
    showToast(`CLAIMED ${ready.length} TROPHIES (+₡ ${totalReward.toLocaleString()})!`);
  };

  // Mobile Settings Handlers
  const handleSelectControlScheme = (scheme: ControlScheme) => {
    engineRef.current?.recenterGyro();
    commitProfile((prev) => ({ ...prev, controlScheme: scheme }));
    triggerHaptic(profile.haptics, 12);
  };

  const handleMusicVolume = (volume: number) => {
    commitProfile(prev => ({ ...prev, musicVolume: volume }));
  };

  const handleSfxVolume = (volume: number) => {
    commitProfile(prev => ({ ...prev, sfxVolume: volume }));
  };

  const handleChangeSensitivity = (sens: number) => {
    const clamped = Math.max(0.5, Math.min(1.8, sens));
    commitProfile((prev) => ({ ...prev, sensitivity: clamped }));
  };

  const handleToggleHaptics = () => {
    const next = !profile.haptics;
    commitProfile((prev) => ({ ...prev, haptics: next }));
    if (next) triggerHaptic(true, 22);
    showToast(`HAPTIC VIBRATION ${next ? 'ENABLED' : 'DISABLED'}`);
  };

  const handleToggleNitroMode = () => {
    const next = !profile.nitroToggleMode;
    engineRef.current?.setNitroLatched(false);
    engineRef.current?.setKey('nitro', false);
    commitProfile((prev) => ({ ...prev, nitroToggleMode: next }));
    showToast(`NITRO MODE: ${next ? 'ONE-TAP TOGGLE' : 'PRESS & HOLD'}`);
  };

  const handleToggleTouchHud = () => {
    const next = !profile.showTouchHud;
    commitProfile((prev) => ({ ...prev, showTouchHud: next }));
    showToast(`ARCADE TOUCH PAD ${next ? 'VISIBLE' : 'HIDDEN'}`);
  };

  const handleRequestGyroPermission = async () => {
    try {
      const doe = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<string>;
      };
      if (typeof doe?.requestPermission === 'function') {
        const res = await doe.requestPermission();
        if (res === 'granted') {
          engineRef.current?.recenterGyro();
          showToast('GYRO SENSOR AUTHORIZED');
        } else {
          showToast('MOTION PERMISSION DENIED');
        }
      } else {
        engineRef.current?.recenterGyro();
        showToast('GYRO SENSOR ACTIVE');
      }
    } catch {
      showToast('MOTION PERMISSION DENIED');
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#030409]">
      {/* Isolated 3D WebGL Viewport Container */}
      <div
        ref={canvasMountRef}
        onPointerDown={handleCanvasPointerDown}
        className="fixed inset-0 w-full h-full z-[1]"
      />

      {/* WebGL Context Loss Fallback Banner */}
      {contextLost && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 p-6 text-center">
          <div className="hud-glass max-w-md rounded-2xl p-6 border border-amber-400/50 space-y-2">
            <h2 className="font-orbitron text-lg font-black text-amber-300">
              WEBGL RENDERER SUSPENDED
            </h2>
            <p className="text-sm text-slate-300">
              Graphics context was paused by the browser. Restoring 3D viewport automatically...
            </p>
          </div>
        </div>
      )}

      {/* Atmospheric Scanlines */}
      <div className="fixed inset-0 pointer-events-none z-[5] scanlines opacity-35" />

      {/* Mobile Toast Notification Banner */}
      <div
        className={`fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[60] pointer-events-none transition-all duration-300 max-w-[92vw] ${
          toastMsg ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-3'
        }`}
      >
        <div className="hud-glass px-4 py-2 rounded-full border border-amber-400/60 text-amber-300 font-orbitron text-[11px] font-bold tracking-wider shadow-[0_0_20px_rgba(255,170,0,0.35)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{toastMsg || ''}</span>
        </div>
      </div>

      {/* Unmount flight controls outside active play: no invisible touch targets beneath dialogs. */}
      {telemetry.mode === 'PLAYING' && (
      <HudOverlay
        visible={true}
        telemetry={telemetry}
        profile={profile}
        muted={muted}
        callouts={callouts}
        onCycleCamera={() => engineRef.current?.cycleCamera()}
        onRecenterGyro={() => {
          engineRef.current?.recenterGyro();
          showToast('GYRO HORIZON RE-CENTERED');
        }}
        onToggleMute={handleToggleMute}
        onPause={() => engineRef.current?.pauseGame()}
        onJump={() => {
          engineRef.current?.triggerJump();
          if (telemetry.mode === 'PLAYING') advanceTutorial('jump');
        }}
        onTriggerAbility={() => {
          engineRef.current?.triggerAbility();
          if (telemetry.mode === 'PLAYING') advanceTutorial('ability');
        }}
        onAnalogSteer={(val) => {
          engineRef.current?.setAnalogSteer(val);
          if (telemetry.mode === 'PLAYING' && Math.abs(val) > 0.35) advanceTutorial('steer');
        }}
        onNitroHold={(active) => {
          engineRef.current?.setKey('nitro', active);
          if (active && telemetry.mode === 'PLAYING') advanceTutorial('nitro');
        }}
        onNitroToggle={() => {
          engineRef.current?.toggleNitroLatch();
          if (telemetry.mode === 'PLAYING') advanceTutorial('nitro');
        }}
      />
      )}

      <TutorialOverlay
        visible={telemetry.mode === 'PLAYING' && !profile.tutorialCompleted}
        step={tutorialStep}
        onSkip={handleSkipTutorial}
      />

      {/* Persistent Mobile Game Lobby Shell (LOBBY | GARAGE | MISSIONS | SUPPLY) */}
      {telemetry.mode === 'MENU' && (
        <MobileLobbyShell
          lobbyTab={lobbyTab}
          profile={profile}
          previewShipId={previewShipId}
          quality={telemetry.quality}
          gameMode={telemetry.gameMode}
          muted={muted}
          lastMysteryResult={lastMysteryResult}
          onSelectTab={handleSelectLobbyTab}
          onCycleQuality={handleCycleQuality}
          onSelectGameMode={handleSelectGameMode}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenPlayStore={() => setPlayStoreOpen(true)}
          onLaunchGame={handleLaunchGame}
          onPreviewShip={handlePreviewShip}
          onSelectOrBuyShip={handleSelectOrBuyShip}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectOrBuyMap={handleSelectOrBuyMap}
          onSelectOrBuyLivery={handleSelectOrBuyLivery}
          onSelectOrBuyAbility={handleSelectOrBuyAbility}
          onClaimInstantGrant={handleClaimInstantGrant}
          onClaimDailyCrate={handleClaimDailyCrate}
          onOpenMysteryPod={handleOpenMysteryPod}
          onClaimTrophy={handleClaimTrophy}
          onClaimAllTrophies={handleClaimAllTrophies}
        />
      )}

      {/* Mobile Pause Bottom-Sheet */}
      <PauseModal
        visible={telemetry.mode === 'PAUSED'}
        profile={profile}
        quality={telemetry.quality}
        onSelectControlScheme={handleSelectControlScheme}
        onChangeSensitivity={handleChangeSensitivity}
        onSelectQuality={handleSelectQuality}
        onResume={() => engineRef.current?.resumeGame()}
        onOpenSettings={() => setSettingsOpen(true)}
        onRestart={handleLaunchGame}
        onReturnMainMenu={handleReturnToLobby}
      />

      {/* Mobile Game Over Bottom-Sheet */}
      <GameOverModal
        visible={telemetry.mode === 'GAMEOVER'}
        telemetry={telemetry}
        profile={profile}
        onRestart={handleLaunchGame}
        onOpenGarage={handleOpenGarageFromGameOver}
        onReturnLobby={handleReturnToLobby}
      />

      {/* Mobile & Flight Settings Bottom-Sheet */}
      <SettingsModal
        open={settingsOpen}
        profile={profile}
        onClose={() => setSettingsOpen(false)}
        onSelectControlScheme={handleSelectControlScheme}
        onChangeSensitivity={handleChangeSensitivity}
        onToggleHaptics={handleToggleHaptics}
        onToggleNitroMode={handleToggleNitroMode}
        onToggleTouchHud={handleToggleTouchHud}
        onRequestGyroPermission={handleRequestGyroPermission}
        onChangeMusicVolume={handleMusicVolume}
        onChangeSfxVolume={handleSfxVolume}
        onExportSave={handleExportSave}
        onImportSave={handleImportSave}
        showQaReport={new URLSearchParams(window.location.search).get('debugFps') === '1'}
        onExportQaReport={handleExportQaReport}
        onSaveAndApply={() => {
          setSettingsOpen(false);
          showToast('MOBILE FLIGHT CONFIG SAVED');
        }}
      />

      {/* Google Play APK & iOS App Store Build Kit Bottom-Sheet */}
      <PlayStoreModal
        open={playStoreOpen}
        onClose={() => setPlayStoreOpen(false)}
        onCopySuccess={() => showToast('CAPACITOR BUILD COMMANDS COPIED!')}
      />
    </div>
  );
}
