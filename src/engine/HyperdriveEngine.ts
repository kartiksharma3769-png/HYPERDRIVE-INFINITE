import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CyberSoundEngine } from '../audio/CyberSoundEngine';
import {
  ABILITIES_CATALOG,
  CAMERA_MODES,
  CONFIG,
  getActiveShipStats,
  resolveActiveSector,
} from '../data/catalogs';
import type {
  ContractType,
  GameMode,
  HudTelemetry,
  LiveryId,
  MapId,
  MapSpec,
  MenuView,
  PlayerProfile,
  PlayMode,
  QualityPreset,
  ShipId,
} from '../types/game';
import { triggerHaptic } from '../utils/storage';
import { getSpeedAdjustedObstacleSpacing, getThreatLevel, pickHazardType, type HazardType } from './difficulty';
import { AdaptiveQualityGuard, environmentPropBudget, recommendInitialQuality, starVertexBudget } from './quality';
import { chooseHazardFormation, describeClearLane } from './patterns';
import { sweptHazardContact } from './collision';
import { FrameTimeWindow } from './frameMetrics';
import { getTiltSteering } from './gyroMath';
import { acceptsFlightInput, clampAnalogSteer } from './inputGuard';
import { getSectorMechanics } from './sectorMechanics';
import { getSectorPropPose } from './sectorVisuals';
import { consumeFlightCredits } from './runSettlement';
import { applyAtmosphereQuality, buildSectorAtmosphere } from './sectorAtmosphere';
import { createSeededRandom, generateLocalRunSeed, getDevRunSeed } from './seededRandom';
import { disposeSceneResources } from './sceneDisposal';
import {
  applyLiveryColors,
  buildPlayerHoverJet,
  createShipMaterialSet,
  disposeShipGeometries,
  type ShipMaterialSet,
  type ShipParts,
} from './shipBuilder';

interface ObstacleEntity {
  group: THREE.Group;
  type: HazardType;
  baseX: number;
  width: number;
  height: number;
  nearMissed: boolean;
  phase: number;
}

interface CollectibleEntity {
  group: THREE.Group;
  type: 'CORE' | 'PORTAL' | 'SHIELD';
}

interface ParticleEntity {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export interface EngineCallbacks {
  onTelemetry: (telemetry: HudTelemetry) => void;
  onCallout: (text: string, colorClass: string) => void;
  onContractAdvance: (type: ContractType, amount: number) => void;
  onRunComplete: (result: {
    score: number;
    distance: number;
    runCredits: number;
    reason: string;
    isNewRecord: boolean;
  }) => void;
  onContextLostChange?: (lost: boolean) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class HyperdriveEngine {
  private container: HTMLElement;
  private sound: CyberSoundEngine;
  private callbacks: EngineCallbacks;
  private profile: PlayerProfile;

  private readonly isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // Pre-allocated math helpers for zero GC in loop
  private readonly tmpFog = new THREE.Color();
  private readonly tmpGrid = new THREE.Color();
  private readonly tmpAccent = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();

  // Environment references
  private roadGridHelper: THREE.GridHelper;
  private railMat: THREE.MeshBasicMaterial;
  private archMat: THREE.MeshBasicMaterial;
  private envArches: THREE.Mesh[] = [];
  private biomeProps = new THREE.Group();
  private atmosphere = new THREE.Group();
  private activePropSector: string | null = null;
  private lastGameplaySector: MapId | null = null;
  private dysonCore: THREE.Mesh;
  private dysonRing: THREE.Mesh;
  private starGeo: THREE.BufferGeometry;
  private starField: THREE.Points;
  private hangarPlatformGroup: THREE.Group;
  private shipLight: THREE.PointLight;
  private burnerLight: THREE.PointLight;

  // Player ship references
  private playerGroup = new THREE.Group();
  private shipMeshGroup = new THREE.Group();
  private shieldBubble: THREE.Mesh;
  private shipMaterials: ShipMaterialSet;
  private shipParts: ShipParts;

  // Shared obstacle / particle geometries & materials
  private readonly obstacleGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
  private readonly obstacleDarkMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.85,
    roughness: 0.25,
  });
  private readonly coreMat = new THREE.MeshBasicMaterial({ color: 0xffc800 });
  private readonly shieldItemMat = new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true });
  private readonly portalItemMat = new THREE.MeshBasicMaterial({ color: 0x00f3ff });
  private readonly particleGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private readonly particleMaterials = new Map<number, THREE.MeshBasicMaterial>();

  // Active entity pools
  private obstacles: ObstacleEntity[] = [];
  private collectibles: CollectibleEntity[] = [];
  private particles: ParticleEntity[] = [];

  // Runtime state
  private mode: PlayMode = 'MENU';
  private menuView: MenuView = 'MAIN';
  private gameMode: GameMode = 'ENDLESS';
  private previewShipId: ShipId;
  private quality: QualityPreset = 'ULTRA';
  private cameraModeIdx = 0;

  private score = 0;
  private distance = 0;
  private runCredits = 0;
  private speed = 60;
  private combo = 1;
  private comboTimer = 0;
  private nitro = 100;
  private isBoosting = false;
  private portalBoostTimer = 0;
  private shieldCharges = 1;
  private maxShieldCharges = 1;
  private invulnerableTimer = 0;
  private timeRemaining = 60;
  private abilityCooldown = 0;
  private abilityMaxCooldown = 14;
  private abilityActiveTimer = 0;
  private shakeIntensity = 0;
  private spawnTimer = 0;
  private runSeed = 0;
  private spawnRandom: () => number = Math.random;
  private lastSafeLaneIndex = 1;
  private previousFormationWasDouble = false;
  private threatLevel = 1;
  private pendingDistanceContract = 0;
  private distanceContractFlushTimer = 0;
  private endReason = 'HULL INTEGRITY COMPROMISED';
  private isNewRecord = false;

  // Ship physics
  private shipX = 0;
  private shipY: number = CONFIG.hoverHeight;
  private shipVelX = 0;
  private shipVelY = 0;
  private shipRoll = 0;
  private shipPitch = 0;
  private wingSweep = 0;
  private isJumping = false;

  // Inputs
  private keys = { left: false, right: false, nitro: false };
  private nitroLatched = false;
  private analogSteer = 0;
  private gyroBaselineGamma: number | null = null;
  private gyroCurrentAngle = 0;
  private turntableUserYaw = 0;

  // Loop & context handling
  private frameId = 0;
  private lastTime = performance.now();
  private sampledFps = 0;
  private readonly adaptiveQuality = new AdaptiveQualityGuard();
  private manualQualityOverride = false;
  private readonly frameTimes = new FrameTimeWindow();
  private frameHudSnapshot = this.frameTimes.snapshot();
  private lastHudFrameTimeRefresh = 0;
  private readonly debugFrameHud = new URLSearchParams(window.location.search).get('debugFps') === '1';
  private fpsFrames = 0;
  private fpsElapsed = 0;
  private lastTelemetryEmit = 0;
  private disposed = false;
  private contextLost = false;

  constructor(
    container: HTMLElement,
    initialProfile: PlayerProfile,
    sound: CyberSoundEngine,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.profile = initialProfile;
    this.previewShipId = initialProfile.selectedShip;
    this.sound = sound;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040816);
    this.scene.fog = new THREE.FogExp2(0x040816, 0.0075);

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    const aspect = width / height;

    this.camera = new THREE.PerspectiveCamera(aspect < 1 ? 72 : 65, aspect, 0.1, 520);
    this.camera.position.set(0, 4.5, 12);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Studio Environment Map (RoomEnvironment + PMREMGenerator)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback gracefully if PMREM fails
    }

    // Post-Processing Bloom Composer (disabled automatically on software WebGL)
    if (!this.isSoftwareGl) {
      try {
        const renderPass = new RenderPass(this.scene, this.camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          0.95,
          0.45,
          0.2,
        );
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(renderPass);
        this.composer.addPass(this.bloomPass);
      } catch {
        this.composer = null;
      }
    }

    // Three-point + dynamic aerospace lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.75);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff1e0, 1.45);
    dirLight.position.set(18, 35, 24);
    this.scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
    rimLight.position.set(-20, 12, -18);
    this.scene.add(rimLight);

    this.shipLight = new THREE.PointLight(0x00f3ff, 1.8, 22);
    this.burnerLight = new THREE.PointLight(0xffaa00, 2.2, 16);
    this.scene.add(this.shipLight, this.burnerLight);

    // Cyber Highway & Megastructure Environment
    this.roadGridHelper = new THREE.GridHelper(420, 84, 0x00f3ff, 0x00f3ff);
    this.roadGridHelper.position.set(0, 0, -140);
    const gridMat = this.roadGridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.36;
    this.scene.add(this.roadGridHelper);

    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CONFIG.laneWidth * 1.35, 420),
      new THREE.MeshStandardMaterial({ color: 0x050a18, metalness: 0.85, roughness: 0.22 }),
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0.02, -140);
    this.scene.add(roadMesh);

    const railGeo = new THREE.BoxGeometry(0.28, 0.35, 420);
    this.railMat = new THREE.MeshBasicMaterial({ color: 0x00f3ff });
    const leftRail = new THREE.Mesh(railGeo, this.railMat);
    leftRail.position.set(-CONFIG.laneWidth * 0.65, 0.2, -140);
    const rightRail = new THREE.Mesh(railGeo, this.railMat);
    rightRail.position.set(CONFIG.laneWidth * 0.65, 0.2, -140);
    this.scene.add(leftRail, rightRail);

    const archGeo = new THREE.TorusGeometry(22, 0.32, 8, 36, Math.PI);
    this.archMat = new THREE.MeshBasicMaterial({ color: 0xff007f });
    for (let i = 0; i < 12; i++) {
      const arch = new THREE.Mesh(archGeo, this.archMat);
      arch.position.set(0, 0, -i * 35);
      this.scene.add(arch);
      this.envArches.push(arch);
    }

    const dysonGroup = new THREE.Group();
    dysonGroup.position.set(0, 48, -340);
    this.dysonCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(26, 1),
      new THREE.MeshBasicMaterial({ color: 0xff007f, wireframe: true, transparent: true, opacity: 0.45 }),
    );
    this.dysonRing = new THREE.Mesh(
      new THREE.TorusGeometry(42, 0.8, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0x00f3ff }),
    );
    this.dysonRing.rotation.x = Math.PI / 3;
    dysonGroup.add(this.dysonCore, this.dysonRing);
    this.scene.add(dysonGroup);
    // Unique, recycled sector-specific structures are added on first render.
    this.scene.add(this.biomeProps);
    this.scene.add(this.atmosphere);

    const starCount = 700;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 260;
      starPositions[i * 3 + 1] = Math.random() * 110 + 4;
      starPositions[i * 3 + 2] = -Math.random() * 380;
    }
    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starField = new THREE.Points(
      this.starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.75, transparent: true, opacity: 0.8 }),
    );
    this.scene.add(this.starField);

    // Hangar Turntable Pedestal
    this.hangarPlatformGroup = new THREE.Group();
    const padDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.7, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b1328, metalness: 0.9, roughness: 0.2 }),
    );
    padDisc.position.y = -0.14;
    const padRing1 = new THREE.Mesh(
      new THREE.RingGeometry(3.85, 4.05, 48),
      new THREE.MeshBasicMaterial({ color: 0x00f3ff, side: THREE.DoubleSide }),
    );
    padRing1.rotation.x = -Math.PI / 2;
    padRing1.position.y = 0.02;
    const padRing2 = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 2.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xffaa00, side: THREE.DoubleSide }),
    );
    padRing2.rotation.x = -Math.PI / 2;
    padRing2.position.y = 0.03;
    this.hangarPlatformGroup.add(padDisc, padRing1, padRing2);
    this.scene.add(this.hangarPlatformGroup);

    // Player Ship Assembly
    this.playerGroup.add(this.shipMeshGroup);
    this.shieldBubble = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.65, 2),
      new THREE.MeshBasicMaterial({
        color: 0x00ffaa,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      }),
    );
    this.playerGroup.add(this.shieldBubble);
    this.scene.add(this.playerGroup);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.shipMaterials = createShipMaterialSet(
      initialProfile.selectedLivery,
      this.isSoftwareGl,
      maxAniso,
    );
    this.shipParts = buildPlayerHoverJet(
      this.shipMeshGroup,
      this.shipMaterials,
      initialProfile.selectedShip,
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    const memoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    this.applyQuality(recommendInitialQuality({
      softwareRenderer: this.isSoftwareGl,
      viewportWidth: width,
      viewportHeight: height,
      devicePixelRatio: window.devicePixelRatio || 1,
      deviceMemoryGb: memoryGb,
      hardwareConcurrency: navigator.hardwareConcurrency,
    }));

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.emitTelemetry(true);
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const aspect = w / h;
    this.camera.fov = aspect < 1 ? 72 : 65;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handleWindowBlur = (): void => {
    if (this.mode === 'PLAYING') this.pauseGame();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.handleWindowBlur();
  };

  private clearHeldInputs(): void {
    this.keys = { left: false, right: false, nitro: false };
    this.analogSteer = 0;
    this.nitroLatched = false;
    this.isBoosting = false;
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.mode === 'PLAYING') this.pauseGame();
    this.contextLost = true;
    this.callbacks.onContextLostChange?.(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLostChange?.(false);
    this.handleResize();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        this.frameId = requestAnimationFrame(this.tick);
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private renderFrame(): void {
    if (this.contextLost || this.disposed) return;
    if (this.composer && !this.isSoftwareGl && this.quality !== 'LOW') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    const realDt = Math.max(0.001, (now - this.lastTime) / 1000);
    const dt = Math.min(0.05, realDt);
    this.lastTime = now;
    if (this.mode === 'PLAYING') this.frameTimes.record(realDt * 1000);
    this.fpsElapsed += realDt;
    this.fpsFrames += 1;
    if (this.fpsElapsed >= 0.5) {
      this.sampledFps = Math.round(this.fpsFrames / this.fpsElapsed);
      const suggestedQuality = this.adaptiveQuality.observe(
        this.quality, this.sampledFps, this.fpsElapsed,
        this.mode === 'PLAYING' && !this.isSoftwareGl && !this.manualQualityOverride &&
          !this.contextLost,
      );
      if (suggestedQuality) {
        this.applyQuality(suggestedQuality);
        this.callbacks.onCallout('GRAPHICS AUTO-ADJUSTED FOR SMOOTHER FLIGHT', 'text-cyan-300');
      }
      this.fpsElapsed = 0;
      this.fpsFrames = 0;
    }

    this.updateBiomeColors(dt);

    if (this.mode === 'MENU') {
      this.scrollEnvironment(22, dt);
      this.hangarPlatformGroup.position.set(0, 0, 0);
      this.playerGroup.position.set(0, 1.05 + Math.sin(now * 0.003) * 0.12, 0);
      this.playerGroup.rotation.y += dt * 0.55;
      this.shipMeshGroup.rotation.y = this.turntableUserYaw;
      this.shipMeshGroup.rotation.z = Math.sin(now * 0.002) * 0.08;
      this.shieldBubble.visible = false;

      const isPortrait = window.innerHeight > window.innerWidth;
      let camTargetX = 0;
      let camTargetY = isPortrait ? 3.5 : 3.0;
      let camTargetZ = isPortrait ? 9.2 : 7.2;
      let lookAtY = isPortrait ? 0.45 : 0.85;

      if (this.menuView === 'MARKETPLACE') {
        // Place the 3D ship cleanly in the upper showcase zone above the slide-up Garage drawer
        camTargetX = 0;
        camTargetY = isPortrait ? 2.4 : 2.3;
        camTargetZ = isPortrait ? 8.8 : 7.0;
        lookAtY = isPortrait ? -1.35 : -0.75;
      }

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camTargetX, 5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camTargetY, 5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, camTargetZ, 5, dt);
      this.camera.lookAt(camTargetX * 0.4, lookAtY, 0);

      this.shipLight.position.set(0, 3.5, 2.0);
      this.burnerLight.position.set(0, 1.2, 2.5);
      this.renderFrame();
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'PAUSED' || this.mode === 'GAMEOVER') {
      this.updateParticles(dt);
      this.renderFrame();
      this.scheduleNextFrame();
      return;
    }

    // Active Flight Gameplay
    const stats = getActiveShipStats(this.profile, this.profile.selectedShip);
    const sector = resolveActiveSector(this.profile.selectedMap, this.distance);
    if (this.lastGameplaySector !== sector.map.id) {
      this.sound.setSectorTheme(sector.map.id);
      if (this.lastGameplaySector !== null) {
        this.sound.playSectorShift();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.12);
        this.callbacks.onCallout(
          `WARP ARRIVAL — ${sector.map.name.toUpperCase()}`,
          'text-cyan-300 neon-text-cyan',
        );
      }
      this.lastGameplaySector = sector.map.id;
    }
    const sectorMechanics = getSectorMechanics(sector.map.id);

    const wantsNitro = (this.keys.nitro || this.nitroLatched) && this.nitro > 1;
    this.isBoosting = wantsNitro || this.portalBoostTimer > 0;
    if (this.portalBoostTimer > 0) this.portalBoostTimer -= dt;

    if (wantsNitro && this.portalBoostTimer <= 0) {
      this.nitro = Math.max(0, this.nitro - stats.nitroBurnRate * sectorMechanics.nitroBurnMultiplier * dt);
      if (this.nitro <= 1 && this.nitroLatched) {
        this.nitroLatched = false;
      }
    } else if (!wantsNitro) {
      this.nitro = Math.min(stats.maxNitro, this.nitro + stats.nitroRegenRate * sectorMechanics.nitroRegenMultiplier * dt);
    }

    const targetBase = Math.min(stats.maxSpeed, stats.baseSpeed + this.distance * 0.0085);
    const sectorCruiseSpeed = targetBase * sectorMechanics.speedMultiplier;
    const targetSpeed = this.isBoosting ? sectorCruiseSpeed * CONFIG.nitroMultiplier : sectorCruiseSpeed;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, 4.5, dt);

    const distDelta = this.speed * dt * 0.45;
    this.distance += distDelta;
    this.score += distDelta * 12 * this.combo;
    const currentThreatLevel = getThreatLevel(this.distance);
    if (currentThreatLevel > this.threatLevel) {
      this.threatLevel = currentThreatLevel;
      this.callbacks.onCallout(`THREAT LEVEL ${currentThreatLevel} — NEW HAZARDS ONLINE`, 'text-amber-300 neon-text-gold');
    }
    // Batch distance-contract updates to avoid React state changes every render frame.
    this.pendingDistanceContract += distDelta;
    this.distanceContractFlushTimer += dt;
    if (this.distanceContractFlushTimer >= 0.25) {
      this.flushDistanceContract();
      this.distanceContractFlushTimer = 0;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    if (this.invulnerableTimer > 0) this.invulnerableTimer -= dt;
    if (this.abilityCooldown > 0) this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    if (this.abilityActiveTimer > 0) this.abilityActiveTimer = Math.max(0, this.abilityActiveTimer - dt);

    if (this.gameMode === 'TIME_ATTACK') {
      this.timeRemaining -= dt;
      if (this.timeRemaining <= 0) {
        this.endGame('TIME BLITZ CLOCK EXPIRED');
        this.renderFrame();
        this.scheduleNextFrame();
        return;
      }
    }

    // Lateral & Vertical Physics
    let steerInput = this.analogSteer;
    if (this.keys.left) steerInput -= 1;
    if (this.keys.right) steerInput += 1;
    steerInput = Math.max(-1.25, Math.min(1.25, steerInput));

    const previousShipX = this.shipX;
    const previousShipY = this.shipY;
    this.shipVelX = THREE.MathUtils.damp(this.shipVelX, steerInput * stats.handling * sectorMechanics.handlingMultiplier, 10, dt);
    this.shipX += this.shipVelX * dt;
    const maxBound = CONFIG.laneWidth * 0.56;
    this.shipX = Math.max(-maxBound, Math.min(maxBound, this.shipX));

    if (this.isJumping) {
      this.shipY += this.shipVelY * dt;
      this.shipVelY -= CONFIG.gravity * dt;
      if (this.shipY <= CONFIG.hoverHeight) {
        this.shipY = CONFIG.hoverHeight;
        this.shipVelY = 0;
        this.isJumping = false;
      }
    } else {
      this.shipY = CONFIG.hoverHeight + Math.sin(now * 0.008) * 0.08;
    }

    this.playerGroup.position.set(this.shipX, this.shipY, 0);
    this.playerGroup.rotation.set(0, 0, 0);

    this.shipRoll = THREE.MathUtils.damp(this.shipRoll, -steerInput * 0.58, 10, dt);
    this.shipPitch = THREE.MathUtils.damp(this.shipPitch, this.shipVelY * 0.025, 8, dt);
    this.shipMeshGroup.rotation.set(this.shipPitch, 0, this.shipRoll);

    const targetSweep = this.isBoosting ? 0.36 : 0;
    this.wingSweep = THREE.MathUtils.damp(this.wingSweep, targetSweep, 6, dt);
    if (this.shipParts.leftWingPivot) this.shipParts.leftWingPivot.rotation.y = this.wingSweep;
    if (this.shipParts.rightWingPivot) this.shipParts.rightWingPivot.rotation.y = -this.wingSweep;
    if (this.shipParts.omegaRing) this.shipParts.omegaRing.rotation.z += dt * 3.2;

    const plumeScale = this.isBoosting
      ? 1.65 + Math.sin(now * 0.05) * 0.25
      : 0.95 + Math.sin(now * 0.03) * 0.1;
    this.shipParts.plumes.forEach((p) => p.scale.set(1, plumeScale, 1));

    this.shieldBubble.visible =
      this.shieldCharges > 0 || this.invulnerableTimer > 0 || this.gameMode === 'ZEN';
    this.shieldBubble.rotation.y += dt * 1.4;

    this.scrollEnvironment(this.speed, dt);

    this.spawnTimer += dt * this.speed;
    const spawnSpacing = getSpeedAdjustedObstacleSpacing(
      this.distance,
      this.speed,
      sectorMechanics.obstacleSpacingMultiplier,
    );
    if (this.spawnTimer > spawnSpacing) {
      this.spawnTimer -= spawnSpacing;
      const formation = chooseHazardFormation(
        this.distance,
        this.lastSafeLaneIndex,
        this.previousFormationWasDouble,
        this.spawnRandom(),
        this.spawnRandom(),
        this.spawnRandom(),
        this.spawnRandom(),
      );
      for (const hazard of formation.hazards) {
        this.spawnObstacle(-380, hazard.x, hazard.type);
      }
      if (formation.hazards.length > 1) {
        this.callbacks.onCallout(
          `BLOCKADE AHEAD — ${describeClearLane(formation.safeLaneIndex)} LANE CLEAR`,
          'text-amber-300',
        );
        this.sound.playWarning();
      }
      this.lastSafeLaneIndex = formation.safeLaneIndex;
      this.previousFormationWasDouble = formation.hazards.length > 1;
      if (this.spawnRandom() < 0.68) this.spawnCollectible(-400);
    }

    // Obstacles & Collisions
    const isCloaked = this.profile.selectedAbility === 'CLOAK' && this.abilityActiveTimer > 0;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      const previousZ = obs.group.position.z;
      const previousObstacleX = obs.group.position.x;
      obs.group.position.z += this.speed * dt;
      if (obs.type === 'CRUSHER' || obs.type === 'DRONE') {
        const amplitude = obs.type === 'DRONE' ? 2.4 : 2.5;
        obs.group.position.x = obs.baseX + Math.sin(now * 0.003 + obs.phase) * amplitude;
      }
      if (obs.type === 'MINE') obs.group.rotation.y += dt * 2.0;

      // Sweep x/z and jump height together; don't sample Y only at
      // horizontal closest approach (it can miss a descending collision).
      const contact = sweptHazardContact({
        previousZ,
        currentZ: obs.group.position.z,
        previousObstacleX,
        currentObstacleX: obs.group.position.x,
        previousShipX,
        currentShipX: this.shipX,
        previousShipY,
        currentShipY: this.shipY,
        halfDepth: 1.85,
        obstacleHeight: obs.height,
        hitHalfWidth: obs.width * 0.5 + 0.95,
        shipBottomOffset: 0.55,
      });
      if (contact && !isCloaked) {
        const dx = contact.minHorizontalGap;
        const hitW = obs.width * 0.5 + 0.95;

        if (contact.hit) {
          if (this.gameMode === 'ZEN' || this.invulnerableTimer > 0) {
            this.spawnExplosion(obs.group.position, 0x00ffaa, 12);
            this.removeObstacleAt(i);
            continue;
          } else if (this.shieldCharges > 0) {
            this.shieldCharges--;
            this.invulnerableTimer = stats.invulnDuration;
            this.shakeIntensity = 0.55;
            this.sound.playShieldShatter();
            triggerHaptic(this.profile.haptics, [35, 30, 50]);
            this.callbacks.onCallout(
              'AEGIS SHIELD ABSORBED IMPACT!',
              'text-emerald-300 neon-text-cyan',
            );
            this.spawnExplosion(obs.group.position, 0x00ffaa, 22);
            this.removeObstacleAt(i);
            continue;
          } else {
            this.endGame('HULL INTEGRITY COMPROMISED');
            this.renderFrame();
            this.scheduleNextFrame();
            return;
          }
        } else if (dx < hitW + 2.3 && !obs.nearMissed) {
          obs.nearMissed = true;
          this.combo = Math.min(10, this.combo + 1);
          this.comboTimer = 4.5;
          this.nitro = Math.min(stats.maxNitro, this.nitro + 12);
          this.score += 250 * this.combo;
          if (this.gameMode === 'TIME_ATTACK') this.timeRemaining += 2.0;
          this.sound.playNearMiss(this.combo);
          triggerHaptic(this.profile.haptics, 18);
          this.callbacks.onContractAdvance('nearmiss', 1);
          this.callbacks.onCallout(`NEAR MISS! x${this.combo}`, 'text-amber-300 neon-text-gold');
        }
      }

      if (obs.group.position.z > 22) {
        this.removeObstacleAt(i);
      }
    }

    // Collectibles & Magnet
    const vortexActive = this.profile.selectedAbility === 'VORTEX' && this.abilityActiveTimer > 0;
    const pullRadius = vortexActive ? 28 : stats.magnetRadius;

    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const col = this.collectibles[i];
      col.group.position.z += this.speed * dt;
      col.group.rotation.y += dt * 2.8;

      const distToPlayer = Math.hypot(col.group.position.x - this.shipX, col.group.position.z);
      if (distToPlayer < pullRadius && col.group.position.z < 4) {
        col.group.position.x = THREE.MathUtils.damp(col.group.position.x, this.shipX, 8, dt);
      }

      if (
        Math.abs(col.group.position.z) < 2.1 &&
        Math.abs(col.group.position.x - this.shipX) < 2.2
      ) {
        if (col.type === 'CORE') {
          const creditGain = Math.round(
            25 * stats.creditMultiplier * sector.map.creditMult * (vortexActive ? 2 : 1),
          );
          this.runCredits += creditGain;
          this.score += 300 * this.combo;
          this.nitro = Math.min(stats.maxNitro, this.nitro + 15);
          this.sound.playPickup('core');
          this.callbacks.onContractAdvance('cores', 1);
          this.callbacks.onCallout(`+₡ ${creditGain} ENERGY CORE`, 'text-amber-300 neon-text-gold');
        } else if (col.type === 'SHIELD') {
          this.shieldCharges = Math.min(this.maxShieldCharges + 1, this.shieldCharges + 1);
          this.sound.playPickup('shield');
          this.callbacks.onCallout('AEGIS SHIELD RECHARGED!', 'text-emerald-300 neon-text-cyan');
        } else {
          this.portalBoostTimer = 3.2;
          this.nitro = stats.maxNitro;
          this.sound.playPickup('portal');
          this.callbacks.onContractAdvance('portals', 1);
          this.callbacks.onCallout('HYPER-WARP PORTAL OVERDRIVE!', 'text-cyan-300 neon-text-cyan');
        }
        triggerHaptic(this.profile.haptics, 22);
        this.spawnExplosion(col.group.position, 0xffc800, 12);
        this.removeCollectibleAt(i);
        continue;
      }

      if (col.group.position.z > 20) {
        this.removeCollectibleAt(i);
      }
    }

    this.updateParticles(dt);

    // Multi-angle camera + screen shake
    const isPortrait = window.innerHeight > window.innerWidth;
    let camX = this.shipX * 0.65;
    let camY = isPortrait ? 5.2 : 4.1;
    let camZ = isPortrait ? 13.5 : 10.5;
    if (this.cameraModeIdx === 1) {
      camX = this.shipX * 0.82;
      camY = 2.6;
      camZ = 6.4;
    } else if (this.cameraModeIdx === 2) {
      camX = this.shipX;
      camY = this.shipY + 0.55;
      camZ = -0.6;
    }

    if (this.shakeIntensity > 0) {
      camX += (Math.random() - 0.5) * this.shakeIntensity;
      camY += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camY, 8, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, camZ, 8, dt);
    this.camera.lookAt(this.shipX * 0.5, this.shipY + 0.4, -28);

    this.shipLight.position.set(this.shipX, this.shipY + 2.5, 1.5);
    this.burnerLight.position.set(this.shipX, this.shipY + 0.5, 2.5);

    this.sound.setEngineTelemetry(this.speed / stats.maxSpeed, this.isBoosting, true);

    if (now - this.lastTelemetryEmit >= 45) {
      this.emitTelemetry();
      this.lastTelemetryEmit = now;
    }

    this.renderFrame();
    this.scheduleNextFrame();
  };

  private scrollEnvironment(speed: number, dt: number): void {
    const dz = speed * dt;
    this.roadGridHelper.position.z += dz;
    if (this.roadGridHelper.position.z > -130) this.roadGridHelper.position.z -= 10;

    for (let i = 0; i < this.envArches.length; i++) {
      const arch = this.envArches[i];
      arch.position.z += dz;
      if (arch.position.z > 20) arch.position.z -= 12 * 35;
    }

    const posAttr = this.starGeo.attributes.position as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i + 2] += dz * 1.4;
      if (pos[i + 2] > 15) pos[i + 2] -= 380;
    }
    posAttr.needsUpdate = true;

    this.dysonCore.rotation.y += dt * 0.25;
    this.dysonRing.rotation.z -= dt * 0.4;
    const seconds = performance.now() * 0.001;
    for (let i = 0; i < this.biomeProps.children.length; i++) {
      const prop = this.biomeProps.children[i];
      prop.position.z += dz;
      if (prop.position.z > 26) prop.position.z -= 360;
      const pose = getSectorPropPose(this.activePropSector, i, seconds);
      // Absolute animated pose, never += bob/rotation: no drift across frame drops.
      prop.position.y = (prop.userData.baseY as number) + pose.bob;
      const baseScale = prop.userData.baseScale as number;
      prop.scale.setScalar(baseScale * pose.scale);
      prop.rotation.x = pose.pitch;
      prop.rotation.y = pose.yaw + (prop.userData.baseYaw as number);
      prop.rotation.z = pose.roll + (prop.userData.baseRoll as number);
    }
  }

  /** Release old sector scenery to avoid leaking GPU buffers during warp transitions. */
  private clearBiomeProps(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.biomeProps.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of mats) materials.add(material);
    });
    this.biomeProps.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }

  private clearAtmosphere(): void {
    disposeSceneResources(this.atmosphere);
    this.atmosphere.clear();
  }

  /**
   * Map-specific 3D set dressing. Geometries are shared per sector and deliberately
   * bounded (20 draw objects) so gameplay remains accessible to mobile GPUs.
   */
  private rebuildBiomeProps(map: MapSpec): void {
    this.clearBiomeProps();
    this.clearAtmosphere();
    this.atmosphere.add(buildSectorAtmosphere(map.id, map.accentColor));
    applyAtmosphereQuality(this.atmosphere, this.quality);
    this.activePropSector = map.id;

    let geometry: THREE.BufferGeometry;
    let y = 12;
    let material: THREE.Material;

    switch (map.id) {
      case 'CRIMSON_FOUNDRY':
        geometry = new THREE.CylinderGeometry(2.8, 4.2, 25, 8);
        material = new THREE.MeshStandardMaterial({
          color: 0x33121a, emissive: map.accentColor, emissiveIntensity: 0.24, metalness: 0.65,
        });
        y = 12.5;
        break;
      case 'CRYO_GLACIER':
        geometry = new THREE.ConeGeometry(4, 27, 5);
        material = new THREE.MeshStandardMaterial({
          color: 0xa9ecff, emissive: map.gridColor, emissiveIntensity: 0.18,
          metalness: 0.12, roughness: 0.19, transparent: true, opacity: 0.83,
        });
        y = 13.5;
        break;
      case 'SOLAR_CORONA':
        geometry = new THREE.TorusGeometry(6.5, 1.3, 8, 28);
        material = new THREE.MeshBasicMaterial({ color: map.accentColor });
        y = 17;
        break;
      case 'QUANTUM_VOID':
        geometry = new THREE.IcosahedronGeometry(6, 1);
        material = new THREE.MeshBasicMaterial({
          color: map.gridColor, wireframe: true, transparent: true, opacity: 0.7,
        });
        y = 14;
        break;
      default:
        geometry = new THREE.BoxGeometry(5.5, 22, 6);
        material = new THREE.MeshStandardMaterial({
          color: 0x0a1f35, emissive: map.gridColor, emissiveIntensity: 0.2,
          metalness: 0.8, roughness: 0.35,
        });
        y = 11;
        break;
    }

    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = i < environmentPropBudget(this.quality);
      const side = i % 2 === 0 ? -1 : 1;
      mesh.position.set(side * (17 + (i % 3) * 4), y + (i % 4), -25 - i * 17);
      const scale = 0.75 + (i % 4) * 0.16;
      mesh.scale.set(scale, scale, scale);
      if (map.id === 'SOLAR_CORONA') mesh.rotation.y = i * 0.4;
      if (map.id === 'QUANTUM_VOID') mesh.rotation.z = i * 0.17;
      mesh.userData.baseY = mesh.position.y;
      mesh.userData.baseScale = scale;
      mesh.userData.baseYaw = mesh.rotation.y;
      mesh.userData.baseRoll = mesh.rotation.z;
      this.biomeProps.add(mesh);
    }
  }

  private updateBiomeColors(dt: number): void {
    const { map } = resolveActiveSector(this.profile.selectedMap, this.distance);
    if (this.activePropSector !== map.id) this.rebuildBiomeProps(map);
    this.tmpFog.setHex(map.fogColor);
    this.tmpGrid.setHex(map.gridColor);
    this.tmpAccent.setHex(map.accentColor);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(this.tmpFog, dt * 2.5);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(this.tmpFog, dt * 2.5);
    }
    const gridMat = this.roadGridHelper.material as THREE.LineBasicMaterial;
    gridMat.color.lerp(this.tmpGrid, dt * 3.0);
    this.railMat.color.lerp(this.tmpGrid, dt * 3.0);
    this.archMat.color.lerp(this.tmpAccent, dt * 3.0);
    (this.dysonCore.material as THREE.MeshBasicMaterial).color.lerp(this.tmpAccent, dt * 3.0);
    (this.dysonRing.material as THREE.MeshBasicMaterial).color.lerp(this.tmpGrid, dt * 3.0);
  }

  private spawnObstacle(zPos: number, forcedX?: number, forcedType?: HazardType): void {
    const type = forcedType ?? pickHazardType(this.distance, this.spawnRandom());
    const group = new THREE.Group();
    const halfLane = CONFIG.laneWidth * 0.52;
    let xPos = forcedX ?? (this.spawnRandom() - 0.5) * (halfLane * 1.75);
    let width = 3.2;
    let height = 3.2;

    if (type === 'HURDLE') {
      width = 4.6;
      height = 1.35;
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, 0.35), this.obstacleDarkMat);
      postL.position.set(-width / 2, 0.75, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, 0.35), this.obstacleDarkMat);
      postR.position.set(width / 2, 0.75, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.32, 0.32), this.obstacleGlowMat);
      beam.position.set(0, 1.05, 0);
      group.add(postL, postR, beam);
    } else if (type === 'PILLAR') {
      width = 2.1;
      height = 6.5;
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.85, height, 12),
        this.obstacleDarkMat,
      );
      core.position.y = height / 2;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.14, 8, 24),
        this.obstacleGlowMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.2;
      group.add(core, ring);
    } else if (type === 'CRUSHER') {
      width = 2.6;
      height = 4.2;
      const block = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), this.obstacleGlowMat);
      block.position.y = 2.0;
      group.add(block);
    } else if (type === 'MINE') {
      width = 2.8;
      height = 2.75;
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), this.obstacleGlowMat);
      core.position.y = 1.55;
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.12, 8, 20), this.obstacleDarkMat);
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.y = 1.55;
      group.add(core, outerRing);
    } else if (type === 'DRONE') {
      width = 3.6;
      height = 2.75;
      const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.52, 2.3), this.obstacleDarkMat);
      fuselage.position.y = 1.95;
      const wings = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.65), this.obstacleGlowMat);
      wings.position.y = 1.86;
      group.add(fuselage, wings);
    } else {
      xPos = forcedX ?? (this.spawnRandom() - 0.5) * (halfLane * 1.2);
      width = 3.2;
      height = 5.2;
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, 0.65),
        this.obstacleGlowMat,
      );
      pillar.position.y = height / 2;
      group.add(pillar);
    }

    group.position.set(xPos, 0, zPos);
    this.scene.add(group);
    this.obstacles.push({
      group,
      type,
      baseX: xPos,
      width,
      height,
      nearMissed: false,
      phase: this.spawnRandom() * Math.PI * 2,
    });
  }

  private spawnCollectible(zPos: number): void {
    const r = this.spawnRandom();
    const type: CollectibleEntity['type'] = r < 0.72 ? 'CORE' : r < 0.88 ? 'PORTAL' : 'SHIELD';
    const group = new THREE.Group();
    const halfLane = CONFIG.laneWidth * 0.5;
    const xPos = (this.spawnRandom() - 0.5) * (halfLane * 1.7);

    if (type === 'CORE') {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), this.coreMat);
      mesh.position.y = 1.4;
      group.add(mesh);
    } else if (type === 'SHIELD') {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), this.shieldItemMat);
      mesh.position.y = 1.5;
      group.add(mesh);
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.16, 10, 28), this.portalItemMat);
      ring.position.y = 2.1;
      group.add(ring);
    }

    group.position.set(xPos, 0, zPos);
    this.scene.add(group);
    this.collectibles.push({ group, type });
  }

  private spawnExplosion(pos: THREE.Vector3, colorHex = 0x00f3ff, count = 24): void {
    let mat = this.particleMaterials.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.particleMaterials.set(colorHex, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 26,
          Math.random() * 16 + 2,
          (Math.random() - 0.5) * 26,
        ),
        life: 0.65 + Math.random() * 0.35,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.mesh.position.addScaledVector(p.vel, dt);
      p.life -= dt;
      p.mesh.scale.multiplyScalar(0.95);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private removeObstacleAt(index: number): void {
    const obs = this.obstacles[index];
    disposeShipGeometries(obs.group);
    this.scene.remove(obs.group);
    this.obstacles.splice(index, 1);
  }

  private removeCollectibleAt(index: number): void {
    const col = this.collectibles[index];
    disposeShipGeometries(col.group);
    this.scene.remove(col.group);
    this.collectibles.splice(index, 1);
  }

  private clearWorldEntities(): void {
    while (this.obstacles.length > 0) this.removeObstacleAt(this.obstacles.length - 1);
    while (this.collectibles.length > 0) this.removeCollectibleAt(this.collectibles.length - 1);
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
    }
    this.particles = [];
  }

  private flushDistanceContract(): void {
    if (this.pendingDistanceContract <= 0) return;
    const distance = this.pendingDistanceContract;
    this.pendingDistanceContract = 0;
    this.callbacks.onContractAdvance('distance', distance);
  }

  private endGame(reasonText: string): void {
    // Multiple overlapping obstacles may call endGame in one animation frame.
    // Only the first transition may settle the run rewards.
    if (this.mode !== 'PLAYING') return;
    this.flushDistanceContract();
    this.mode = 'GAMEOVER';
    this.endReason = reasonText;
    this.clearHeldInputs();
    this.sound.playCrash();
    this.sound.setEngineTelemetry(0, false, false);
    triggerHaptic(this.profile.haptics, [60, 50, 120]);
    this.tmpVec.copy(this.playerGroup.position);
    this.spawnExplosion(this.tmpVec, 0xff2a55, 36);

    this.isNewRecord = this.score > this.profile.highScore;
    this.callbacks.onRunComplete({
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      runCredits: Math.floor(this.runCredits),
      reason: reasonText,
      isNewRecord: this.isNewRecord,
    });
    this.emitTelemetry(true);
  }

  private emitTelemetry(_force = false): void {
    const { map, sectorIndex } = resolveActiveSector(this.profile.selectedMap, this.distance);
    // Sorting the metrics ring every frame would distort a low-end mobile benchmark.
    // Refresh this optional diagnostic display at most twice per second.
    if (this.debugFrameHud && performance.now() - this.lastHudFrameTimeRefresh >= 500) {
      this.frameHudSnapshot = this.frameTimes.snapshot();
      this.lastHudFrameTimeRefresh = performance.now();
    }
    this.callbacks.onTelemetry({
      mode: this.mode,
      gameMode: this.gameMode,
      cameraMode: CAMERA_MODES[this.cameraModeIdx],
      quality: this.quality,
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      runCredits: Math.floor(this.runCredits),
      speedKmh: Math.floor(this.speed * 7.8),
      fps: this.sampledFps,
      frameP95Ms: this.frameHudSnapshot.p95Ms,
      frameP99Ms: this.frameHudSnapshot.p99Ms,
      frameOver50MsPercent: this.frameHudSnapshot.over50MsPercent,
      combo: this.combo,
      comboTimer: this.comboTimer,
      nitro: this.nitro,
      threatLevel: this.threatLevel,
      maxNitro: getActiveShipStats(this.profile).maxNitro,
      isBoosting: this.isBoosting,
      isCloaked: this.profile.selectedAbility === 'CLOAK' && this.abilityActiveTimer > 0,
      shieldCharges: this.shieldCharges,
      maxShieldCharges: this.maxShieldCharges,
      timeRemaining: this.timeRemaining,
      abilityCooldown: this.abilityCooldown,
      abilityMaxCooldown: this.abilityMaxCooldown,
      abilityActiveTimer: this.abilityActiveTimer,
      activeBiomeName: map.name,
      sectorIndex,
      endReason: this.endReason,
      isNewRecord: this.isNewRecord,
      gyroAngle: this.gyroCurrentAngle,
      isNitroLatched: this.nitroLatched,
    });
  }

  /**
   * Read-only counters for development soak tests. No mutable gameplay references
   * or browser-sensitive renderer objects escape this method.
   */
  getDiagnostics(): {
    mode: PlayMode;
    gameMode: GameMode;
    distance: number;
    fps: number;
    quality: QualityPreset;
    frameTimeMedianMs: number;
    frameTimeP95Ms: number;
    frameTimeP99Ms: number;
    frameTimeMaxMs: number;
    frameOver50MsPercent: number;
    frameSampleCount: number;
    shipX: number;
    shipY: number;
    analogSteer: number;
    nitro: number;
    isBoosting: boolean;
    runSeed: number;
    selectedMap: MapId;
    activeSector: MapId;
    sectorIndex: number;
    activePropSector: string | null;
    softwareRenderer: boolean;
    obstacles: number;
    collectibles: number;
    particles: number;
    biomeProps: number;
    gpuGeometries: number;
    gpuTextures: number;
    drawCalls: number;
    triangles: number;
    contextLost: boolean;
  } {
    const { map, sectorIndex } = resolveActiveSector(this.profile.selectedMap, this.distance);
    const frameTiming = this.frameTimes.snapshot();
    return {
      mode: this.mode,
      gameMode: this.gameMode,
      distance: Math.floor(this.distance),
      fps: this.sampledFps,
      quality: this.quality,
      frameTimeMedianMs: frameTiming.medianMs,
      frameTimeP95Ms: frameTiming.p95Ms,
      frameTimeP99Ms: frameTiming.p99Ms,
      frameTimeMaxMs: frameTiming.maxMs,
      frameOver50MsPercent: frameTiming.over50MsPercent,
      frameSampleCount: frameTiming.samples,
      shipX: this.shipX,
      shipY: this.shipY,
      analogSteer: this.analogSteer,
      nitro: this.nitro,
      isBoosting: this.isBoosting,
      runSeed: this.runSeed,
      selectedMap: this.profile.selectedMap,
      activeSector: map.id,
      sectorIndex,
      activePropSector: this.activePropSector,
      softwareRenderer: this.isSoftwareGl,
      obstacles: this.obstacles.length,
      collectibles: this.collectibles.length,
      particles: this.particles.length,
      biomeProps: this.biomeProps.children.length,
      gpuGeometries: this.renderer.info.memory.geometries,
      gpuTextures: this.renderer.info.memory.textures,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      contextLost: this.contextLost,
    };
  }

  /**
   * Synthetic warp traversal for browser-only QA. Never available in production.
   * Use to exercise real sector scenery disposal and physics without waiting
   * multiple hours on software WebGL rendering.
   */
  setDebugDistanceForSoak(distance: number): void {
    if (!import.meta.env.DEV || this.mode !== 'PLAYING') {
      throw new Error('Soak distance control requires active development gameplay.');
    }
    if (!Number.isFinite(distance) || distance < 0 || distance > 1_000_000) {
      throw new RangeError('Invalid soak distance.');
    }
    this.distance = distance;
    this.updateBiomeColors(0.05);
    this.emitTelemetry(true);
  }

  // ==================== PUBLIC CONTROLS & API ====================

  updateProfile(nextProfile: PlayerProfile): void {
    const shipChanged = nextProfile.selectedShip !== this.profile.selectedShip;
    const liveryChanged = nextProfile.selectedLivery !== this.profile.selectedLivery;
    this.profile = nextProfile;
    if (shipChanged && this.mode !== 'MENU') {
      this.shipParts = buildPlayerHoverJet(
        this.shipMeshGroup,
        this.shipMaterials,
        nextProfile.selectedShip,
      );
    }
    if (liveryChanged) {
      applyLiveryColors(this.shipMaterials, nextProfile.selectedLivery);
    }
  }

  setMenuView(view: MenuView): void {
    this.menuView = view;
  }

  setGameMode(gm: GameMode): void {
    this.gameMode = gm;
    this.emitTelemetry(true);
  }

  setPreviewShip(shipId: ShipId): void {
    if (this.previewShipId === shipId) return;
    this.previewShipId = shipId;
    this.shipParts = buildPlayerHoverJet(this.shipMeshGroup, this.shipMaterials, shipId);
  }

  setLivery(liveryId: LiveryId): void {
    applyLiveryColors(this.shipMaterials, liveryId);
  }

  applyQuality(q: QualityPreset, manual = false): void {
    if (manual) this.manualQualityOverride = true;
    this.quality = q;
    // Dynamic LOD modifies draw counts without rebuilding/discarding scene assets.
    this.starGeo.setDrawRange(0, starVertexBudget(q));
    this.biomeProps.children.forEach((prop, index) => {
      prop.visible = index < environmentPropBudget(q);
    });
    applyAtmosphereQuality(this.atmosphere, q);
    const dpr = window.devicePixelRatio || 1;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
    } else if (q === 'LOW') {
      this.renderer.setPixelRatio(1);
    } else if (q === 'HIGH') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      if (this.bloomPass) this.bloomPass.strength = 0.72;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      if (this.bloomPass) this.bloomPass.strength = 1.05;
    }
    this.emitTelemetry(true);
  }

  cycleQuality(): QualityPreset {
    const order: QualityPreset[] = ['LOW', 'HIGH', 'ULTRA'];
    const next = order[(order.indexOf(this.quality) + 1) % order.length];
    this.applyQuality(next, true);
    return next;
  }

  cycleCamera(): void {
    this.cameraModeIdx = (this.cameraModeIdx + 1) % CAMERA_MODES.length;
    this.emitTelemetry(true);
  }

  startGame(): void {
    this.sound.init();
    this.clearWorldEntities();

    const stats = getActiveShipStats(this.profile, this.profile.selectedShip);
    const abObj =
      ABILITIES_CATALOG.find((a) => a.id === this.profile.selectedAbility) || ABILITIES_CATALOG[0];

    this.shipParts = buildPlayerHoverJet(
      this.shipMeshGroup,
      this.shipMaterials,
      this.profile.selectedShip,
    );
    this.hangarPlatformGroup.visible = false;

    this.mode = 'PLAYING';
    this.frameTimes.reset();
    this.adaptiveQuality.reset();
    this.frameHudSnapshot = this.frameTimes.snapshot();
    this.lastHudFrameTimeRefresh = 0;
    this.score = 0;
    this.distance = 0;
    this.lastGameplaySector = null;
    this.threatLevel = 1;
    this.spawnTimer = 0;
    this.runSeed = getDevRunSeed(window.location.search) ?? generateLocalRunSeed();
    this.spawnRandom = createSeededRandom(this.runSeed);
    this.lastSafeLaneIndex = 1;
    this.previousFormationWasDouble = false;
    this.runCredits = 0;
    this.pendingDistanceContract = 0;
    this.distanceContractFlushTimer = 0;
    this.speed = stats.baseSpeed;
    this.combo = 1;
    this.comboTimer = 0;
    this.nitro = stats.maxNitro;
    this.clearHeldInputs();
    this.portalBoostTimer = 0;
    this.shieldCharges = stats.maxShields;
    this.maxShieldCharges = stats.maxShields;
    this.invulnerableTimer = 0;
    this.timeRemaining = 60.0;
    this.abilityCooldown = 0;
    this.abilityMaxCooldown = abObj.cooldown;
    this.abilityActiveTimer = 0;
    this.shipX = 0;
    this.shipY = CONFIG.hoverHeight;
    this.shipVelX = 0;
    this.shipVelY = 0;
    this.shipRoll = 0;
    this.shipPitch = 0;
    this.isJumping = false;
    this.isNewRecord = false;

    this.playerGroup.position.set(0, CONFIG.hoverHeight, 0);
    this.playerGroup.rotation.set(0, 0, 0);
    this.shipMeshGroup.rotation.set(0, 0, 0);

    for (let z = -90; z >= -360; z -= 42) {
      this.spawnObstacle(z);
      if (this.spawnRandom() < 0.65) this.spawnCollectible(z - 20);
    }

    this.emitTelemetry(true);
  }

  pauseGame(): void {
    if (this.mode !== 'PLAYING') return;
    this.clearHeldInputs();
    this.mode = 'PAUSED';
    this.sound.setEngineTelemetry(0, false, false);
    this.emitTelemetry(true);
  }

  resumeGame(): void {
    if (this.mode !== 'PAUSED') return;
    // A changed grip/rotation during pause must not instantly turn the ship.
    if (this.profile.controlScheme === 'GYRO') this.recenterGyro();
    this.mode = 'PLAYING';
    this.lastTime = performance.now();
    this.emitTelemetry(true);
  }

  returnToMenu(view: MenuView = 'MAIN'): void {
    this.flushDistanceContract();
    this.mode = 'MENU';
    this.menuView = view;
    this.clearHeldInputs();
    this.previewShipId = this.profile.selectedShip;
    this.shipParts = buildPlayerHoverJet(
      this.shipMeshGroup,
      this.shipMaterials,
      this.profile.selectedShip,
    );
    this.hangarPlatformGroup.visible = true;
    this.sound.setEngineTelemetry(0, false, false);
    this.emitTelemetry(true);
  }

  triggerJump(): void {
    if (this.mode !== 'PLAYING') return;
    if (!this.isJumping && this.shipY <= CONFIG.hoverHeight + 0.08) {
      this.isJumping = true;
      this.shipVelY = CONFIG.jumpVelocity;
      this.sound.playJump();
      triggerHaptic(this.profile.haptics, 15);
    }
  }

  triggerAbility(): void {
    if (this.mode !== 'PLAYING') return;
    if (this.abilityCooldown > 0 || this.abilityActiveTimer > 0) return;

    const ab =
      ABILITIES_CATALOG.find((a) => a.id === this.profile.selectedAbility) || ABILITIES_CATALOG[0];
    this.abilityActiveTimer = ab.duration;
    this.abilityMaxCooldown = ab.cooldown;
    this.abilityCooldown = ab.cooldown;

    this.sound.playAbility();
    triggerHaptic(this.profile.haptics, [25, 40, 35]);
    this.callbacks.onContractAdvance('ability', 1);

    if (ab.id === 'EMP') {
      this.callbacks.onCallout('EMP SHOCKWAVE DETONATED!', 'text-cyan-300 neon-text-cyan');
      this.shakeIntensity = 0.6;
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const obs = this.obstacles[i];
        if (obs.group.position.z < 12 && obs.group.position.z > -165) {
          this.spawnExplosion(obs.group.position, 0x00f3ff, 14);
          this.removeObstacleAt(i);
          this.score += 150 * this.combo;
        }
      }
    } else if (ab.id === 'CLOAK') {
      this.callbacks.onCallout('QUANTUM PHASE CLOAK ENGAGED!', 'text-purple-300 neon-text-pink');
    } else {
      this.callbacks.onCallout('GRAVITON VORTEX ACTIVE (2X ₡)!', 'text-amber-300 neon-text-gold');
    }
    this.emitTelemetry(true);
  }

  setKey(key: 'left' | 'right' | 'nitro', active: boolean): void {
    // A late keyboard event while paused must not arm controls for the next resume.
    if (!acceptsFlightInput(this.mode)) return;
    this.keys[key] = active;
  }

  toggleNitroLatch(): void {
    if (!acceptsFlightInput(this.mode)) return;
    this.nitroLatched = !this.nitroLatched;
    this.emitTelemetry(true);
  }

  setNitroLatched(latched: boolean): void {
    if (latched && !acceptsFlightInput(this.mode)) return;
    this.nitroLatched = latched;
    this.emitTelemetry(true);
  }

  setAnalogSteer(value: number): void {
    if (!acceptsFlightInput(this.mode)) return;
    this.analogSteer = clampAnalogSteer(value);
  }

  setGyroInput(rawAngle: number): void {
    if (!acceptsFlightInput(this.mode) || !Number.isFinite(rawAngle)) return;
    if (this.gyroBaselineGamma === null) this.gyroBaselineGamma = rawAngle;
    const result = getTiltSteering(rawAngle, this.gyroBaselineGamma, this.profile.sensitivity);
    this.gyroCurrentAngle = result.deltaDegrees;
    this.analogSteer = result.steering;
  }

  recenterGyro(): void {
    this.analogSteer = 0;
    this.gyroBaselineGamma = null;
    this.gyroCurrentAngle = 0;
    this.emitTelemetry(true);
  }

  addTurntableDrag(deltaX: number): void {
    if (this.mode !== 'MENU') return;
    this.turntableUserYaw += deltaX * 0.012;
  }

  getCurrentRunCredits(): number {
    return Math.floor(this.runCredits);
  }

  takeRunCreditsOnExit(): number {
    const result = consumeFlightCredits(this.mode, this.runCredits);
    this.runCredits = result.remaining;
    return result.payout;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearWorldEntities();
    this.clearBiomeProps();
    this.clearAtmosphere();
    disposeShipGeometries(this.shipMeshGroup);
    // Covers static hangar, runway, arches, rails, shield, star geometry
    // and materials. The scene contains no obstacle or ship mesh at this point.
    disposeSceneResources(this.scene);
    this.scene.clear();

    this.shipMaterials.hullPrimaryMat.dispose();
    this.shipMaterials.hullSecondaryMat.dispose();
    this.shipMaterials.hullTrimMat.dispose();
    this.shipMaterials.canopyGlassMat.dispose();
    this.shipMaterials.burnerGlowMat.dispose();
    this.shipMaterials.hullPanelTex.dispose();

    this.obstacleGlowMat.dispose();
    this.obstacleDarkMat.dispose();
    this.coreMat.dispose();
    this.shieldItemMat.dispose();
    this.portalItemMat.dispose();
    this.particleGeo.dispose();
    for (const mat of this.particleMaterials.values()) mat.dispose();
    this.particleMaterials.clear();

    this.envRenderTarget?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
