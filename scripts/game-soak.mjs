/**
 * Synthetic browser-only QA. Real elapsed flight tests live scene, entity lifetimes,
 * game progression, GPU counters and restart behavior. Distance jumps are ONLY
 * used for separate biome-transition stress cases and never presented as real flight.
 * Headless SwiftShader FPS is not a mobile-device performance estimate.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const requestedSeconds = Number(process.env.SOAK_SECONDS) || 135;
const seconds = Math.max(90, Math.min(1800, requestedSeconds));
const intervalMs = 5000;
const maxGpuGeometryGrowth = 220;
const maxGpuTextureGrowth = 12;
const errors = [];
const samples = [];
const transitions = [];
const restarts = [];
const report = {
  runAt: new Date().toISOString(),
  durationRequestedSeconds: seconds,
  device: '390x844 headless Chromium / SwiftShader; synthetic, NOT a real mobile FPS benchmark',
  samples,
  transitions,
  restarts,
  errors,
  status: 'started',
};
mkdirSync('artifacts', { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
page.on('pageerror', (error) => errors.push(error.message));

const snapshot = () => page.evaluate(() => {
  const read = window.__hyperdriveDiagnostics;
  if (typeof read !== 'function') throw new Error('Missing dev-only QA diagnostics');
  const diagnostics = read();
  // Chromium-only approximate JS heap; null if unavailable.
  const memory = performance.memory;
  const jsHeapBytes = Number.isFinite(memory?.usedJSHeapSize) && memory.usedJSHeapSize > 0
    ? memory.usedJSHeapSize
    : null;
  return { ...diagnostics, jsHeapBytes };
});

function validateCounters(entry) {
  if (entry.mode !== 'PLAYING' || entry.gameMode !== 'ZEN' || entry.contextLost) {
    throw new Error('Flight stopped or WebGL context was lost: ' + JSON.stringify(entry));
  }
  for (const key of ['distance', 'fps', 'gpuGeometries', 'gpuTextures',
    'drawCalls', 'obstacles', 'collectibles', 'particles', 'biomeProps',
    'frameTimeMedianMs', 'frameTimeP95Ms', 'frameTimeP99Ms',
    'frameTimeMaxMs', 'frameOver50MsPercent', 'frameSampleCount']) {
    if (!Number.isFinite(entry[key]) || entry[key] < 0) {
      throw new Error('Invalid game or rendering counter ' + key + ': ' + JSON.stringify(entry));
    }
  }
  if (entry.obstacles > 120 || entry.collectibles > 120 || entry.particles > 300 ||
      entry.biomeProps > 20) {
    throw new Error('Active game entities exceeded conservative limits: ' + JSON.stringify(entry));
  }
}

const activeMapAt = (distance) => [
  'CYBER_GRID', 'CRIMSON_FOUNDRY', 'CRYO_GLACIER', 'SOLAR_CORONA', 'QUANTUM_VOID',
][Math.floor(distance / 1000) % 5];

try {
  await page.goto('http://127.0.0.1:3000/?debugSoak=1', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.getByRole('button', { name: 'ZEN', exact: true }).click();
  await page.getByRole('button', { name: /PLAY NOW/i }).click();
  await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 20000 });
  await page.waitForFunction(() => window.__hyperdriveDiagnostics?.()?.mode === 'PLAYING', null, {
    timeout: 10000,
  });

  // Actual elapsed gameplay: no fake distance, no simulation-time adjustment.
  const startedAt = Date.now();
  while (Date.now() - startedAt < seconds * 1000) {
    await page.waitForTimeout(intervalMs);
    const entry = await snapshot();
    validateCounters(entry);
    samples.push({ elapsedSeconds: +((Date.now() - startedAt) / 1000).toFixed(1), ...entry });
  }

  if (samples.length < 12) throw new Error('Insufficient sustained gameplay samples');
  if (samples.at(-1).distance - samples[0].distance < 200) {
    throw new Error('Gameplay distance stalled during extended natural flight');
  }
  const steady = samples.slice(3);
  const baselineGeometries = Math.min(...steady.map((s) => s.gpuGeometries));
  const baselineTextures = Math.min(...steady.map((s) => s.gpuTextures));
  const maximumGeometries = Math.max(...steady.map((s) => s.gpuGeometries));
  const maximumTextures = Math.max(...steady.map((s) => s.gpuTextures));
  report.naturalFlight = {
    elapsedSeconds: +((Date.now() - startedAt) / 1000).toFixed(1),
    distanceAdvanced: samples.at(-1).distance - samples[0].distance,
    gpuGeometryRange: [baselineGeometries, maximumGeometries],
    gpuTextureRange: [baselineTextures, maximumTextures],
    fpsRange: [
      Math.min(...steady.map((s) => s.fps)),
      Math.max(...steady.map((s) => s.fps)),
    ],
    frameP95MsRange: [
      Math.min(...steady.map((s) => s.frameTimeP95Ms)),
      Math.max(...steady.map((s) => s.frameTimeP95Ms)),
    ],
    frameP99MsRange: [
      Math.min(...steady.map((s) => s.frameTimeP99Ms)),
      Math.max(...steady.map((s) => s.frameTimeP99Ms)),
    ],
  };
  const heapValues = steady
    .map((sample) => sample.jsHeapBytes)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (heapValues.length >= 3) {
    const heapMin = Math.min(...heapValues);
    const heapMax = Math.max(...heapValues);
    const heapMiB = (bytes) => +(bytes / (1024 * 1024)).toFixed(2);
    report.naturalFlight.jsHeapMiBRange = [heapMiB(heapMin), heapMiB(heapMax)];
    report.naturalFlight.jsHeapGrowthMiB = heapMiB(heapMax - heapMin);
    // Detect gross accumulation; this is neither total RAM nor GPU VRAM.
    if (heapMax - heapMin > 96 * 1024 * 1024) {
      throw new Error('Unusually large JavaScript heap growth during browser soak');
    }
  } else {
    report.naturalFlight.jsHeapMiBRange = null;
    report.naturalFlight.jsHeapNote = 'Chromium heap counter unavailable';
  }
  if (maximumGeometries - baselineGeometries > maxGpuGeometryGrowth ||
      maximumTextures - baselineTextures > maxGpuTextureGrowth) {
    throw new Error('Excessive GPU resource growth during natural flight');
  }

  // Synthetic boundary traversal: actual shader/scenery changes, but NOT
  // artificially shortened natural-flight time. Repeat across graphics presets.
  await page.evaluate(() => window.__hyperdriveSoakControls.selectMap('DYNAMIC_WARP'));
  const scenarios = [
    { boundary: 1000, quality: 'LOW' },
    { boundary: 2000, quality: 'HIGH' },
    { boundary: 3000, quality: 'ULTRA' },
    { boundary: 4000, quality: 'LOW' },
    { boundary: 5000, quality: 'HIGH' },
    { boundary: 6000, quality: 'ULTRA' },
  ];

  for (const scenario of scenarios) {
    await page.evaluate(({ boundary, quality }) => {
      const controls = window.__hyperdriveSoakControls;
      if (!controls) throw new Error('Missing QA controls');
      controls.setQuality(quality);
      controls.setDistance(boundary - 15);
    }, scenario);
    const expectedSector = activeMapAt(scenario.boundary);
    await page.waitForFunction(({ expectedSector, quality, boundary }) => {
      const result = window.__hyperdriveDiagnostics?.();
      return result?.mode === 'PLAYING' &&
        result?.distance >= boundary &&
        result?.selectedMap === 'DYNAMIC_WARP' &&
        result?.quality === quality &&
        result?.activeSector === expectedSector &&
        result?.activePropSector === expectedSector &&
        result?.biomeProps === 20 &&
        !result?.contextLost;
    }, { expectedSector, quality: scenario.quality, boundary: scenario.boundary }, { timeout: 30000 });
    const entry = await snapshot();
    validateCounters(entry);
    transitions.push({
      boundary: scenario.boundary,
      quality: scenario.quality,
      expectedSector,
      ...entry,
    });
    if (entry.gpuGeometries - baselineGeometries > maxGpuGeometryGrowth ||
        entry.gpuTextures - baselineTextures > maxGpuTextureGrowth) {
      throw new Error('WebGL resource growth after repeated biome/quality transitions');
    }
  }

  const visited = [...new Set(transitions.map((t) => t.activeSector))];
  if (visited.length < 5 || new Set(transitions.map((t) => t.quality)).size !== 3) {
    throw new Error('Did not exercise all five biome renderings and three graphics presets');
  }

  // Exercise restart/disposal after multiple sector and quality changes.
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Pause Game' }).click();
    await page.getByRole('button', { name: /RESTART/i }).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /RESTART/i }).click();
    await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(2500);
    const entry = await snapshot();
    validateCounters(entry);
    restarts.push({ iteration: i + 1, ...entry });
    if (entry.distance > 400) throw new Error('Restart did not reset flight progress');
    if (entry.gpuGeometries - baselineGeometries > maxGpuGeometryGrowth ||
        entry.gpuTextures - baselineTextures > maxGpuTextureGrowth) {
      throw new Error('WebGL resource counters rose unexpectedly after restarts');
    }
  }
  if (errors.length) throw new Error('Browser runtime errors: ' + errors.join(' | '));
  report.status = 'passed';
  console.log('PASS: natural flight, 6 sector transitions, 3 presets and 4 restarts');
  console.log(JSON.stringify({ naturalFlight: report.naturalFlight, sectors: visited }));
} catch (error) {
  report.status = 'failed';
  report.failure = error instanceof Error ? error.message : String(error);
  console.error(report.failure);
  await page.screenshot({ path: 'artifacts/game-soak-failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  writeFileSync('artifacts/game-soak-report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
