/**
 * Automated development-only WebGL soak test.
 * Runs Zen mode (so obstacles don't end the session) in portrait headless Chromium.
 * Tracks GPU resource counts and checks restart cleanup. Does not claim physical-device FPS.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const seconds = Math.max(30, Math.min(180, Number(process.env.SOAK_SECONDS) || 75));
const maxGpuGeometryGrowth = 220;
const maxGpuTextureGrowth = 12;
const errors = [];
const samples = [];
const restarts = [];
const report = {
  runAt: new Date().toISOString(),
  durationRequestedSeconds: seconds,
  device: '390x844 headless Chromium with SwiftShader (synthetic, not a physical device)',
  samples,
  restarts,
  errors,
  status: 'started',
};
mkdirSync('artifacts', { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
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
  if (typeof read !== 'function') throw new Error('Missing dev-only game diagnostics');
  return read();
});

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

  const startedAt = Date.now();
  while (Date.now() - startedAt < seconds * 1000) {
    await page.waitForTimeout(5000);
    const entry = await snapshot();
    samples.push({ elapsedSeconds: +((Date.now() - startedAt) / 1000).toFixed(1), ...entry });
    if (entry.mode !== 'PLAYING' || entry.gameMode !== 'ZEN' || entry.contextLost) {
      throw new Error('Flight changed state or lost WebGL context during soak');
    }
    if (![entry.distance, entry.fps, entry.gpuGeometries, entry.gpuTextures,
      entry.obstacles, entry.collectibles, entry.particles].every(Number.isFinite)) {
      throw new Error('Non-finite gameplay or graphics telemetry');
    }
    if (entry.obstacles > 120 || entry.collectibles > 120 || entry.particles > 300) {
      throw new Error('Live entity pool exceeded conservative bounds: ' + JSON.stringify(entry));
    }
  }

  if (samples.length < 6) throw new Error('Not enough sustained-flight samples');
  if (samples.at(-1).distance - samples[0].distance < 200) {
    throw new Error('Gameplay distance failed to advance over the soak interval');
  }
  const stableSamples = samples.slice(3);
  const baselineGeometries = Math.min(...stableSamples.map((s) => s.gpuGeometries));
  const baselineTextures = Math.min(...stableSamples.map((s) => s.gpuTextures));
  const peakGeometries = Math.max(...stableSamples.map((s) => s.gpuGeometries));
  const peakTextures = Math.max(...stableSamples.map((s) => s.gpuTextures));
  report.gpuGeometryRange = [baselineGeometries, peakGeometries];
  report.gpuTextureRange = [baselineTextures, peakTextures];
  report.fpsRange = [Math.min(...stableSamples.map((s) => s.fps)), Math.max(...stableSamples.map((s) => s.fps))];
  if (peakGeometries - baselineGeometries > maxGpuGeometryGrowth ||
      peakTextures - baselineTextures > maxGpuTextureGrowth) {
    throw new Error('Large WebGL resource growth during flight');
  }

  // Restart from the pause modal several times to exercise disposal and scene resets.
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Pause Game' }).click();
    await page.getByRole('button', { name: /RESTART/i }).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /RESTART/i }).click();
    await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(2500);
    const after = await snapshot();
    restarts.push({ iteration: i + 1, ...after });
    if (after.mode !== 'PLAYING' || after.contextLost || after.distance > 400) {
      throw new Error('Restart failed to reset active flight');
    }
    if (after.gpuGeometries - baselineGeometries > maxGpuGeometryGrowth ||
        after.gpuTextures - baselineTextures > maxGpuTextureGrowth) {
      throw new Error('WebGL resource counters rose unexpectedly after restarts');
    }
  }
  if (errors.length) throw new Error('Uncaught browser errors: ' + errors.join(' | '));
  report.status = 'passed';
  console.log('PASS: extended Zen flight, WebGL counters, entity bounds and four restarts');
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
