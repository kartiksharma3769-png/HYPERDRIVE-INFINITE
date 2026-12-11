/**
 * Chromium/SwiftShader WebGL loss and restore regression test.
 * Verifies the game pauses, displays recovery UI, and resumes flight.
 * This is browser QA; a real-device GPU reset may behave differently.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('artifacts', { recursive: true });
const report = { startedAt: new Date().toISOString(), status: 'started', errors: [] };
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
page.on('pageerror', (error) => report.errors.push(error.message));

try {
  await page.goto('http://127.0.0.1:3000/?debugSoak=1', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /PLAY NOW/i }).click();
  await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 20000 });

  // Keep the extension reference before losing the graphics context.
  const before = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) throw new Error('Missing WebGL canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const ext = gl?.getExtension('WEBGL_lose_context');
    if (!ext) throw new Error('WEBGL_lose_context extension missing in synthetic browser');
    window.__webglRecoveryExtension = ext;
    const diag = window.__hyperdriveDiagnostics?.();
    ext.loseContext();
    return diag;
  });
  if (before?.mode !== 'PLAYING') throw new Error('Not in active gameplay before context loss');
  await page.getByText('WEBGL RENDERER SUSPENDED').waitFor({ timeout: 12000 });
  await page.waitForFunction(() => {
    const d = window.__hyperdriveDiagnostics?.();
    return d?.contextLost === true && d?.mode === 'PAUSED';
  }, null, { timeout: 12000 });

  await page.evaluate(() => window.__webglRecoveryExtension.restoreContext());
  await page.getByText('WEBGL RENDERER SUSPENDED').waitFor({ state: 'hidden', timeout: 20000 });
  await page.waitForFunction(() => window.__hyperdriveDiagnostics?.()?.contextLost === false,
    null, { timeout: 15000 });
  await page.getByRole('button', { name: /RESUME FLIGHT/i }).click();
  await page.waitForFunction(() => window.__hyperdriveDiagnostics?.()?.mode === 'PLAYING',
    null, { timeout: 15000 });
  const distanceAtResume = (await page.evaluate(() => window.__hyperdriveDiagnostics?.()))?.distance ?? 0;
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => window.__hyperdriveDiagnostics?.());
  if (after?.mode !== 'PLAYING' || after.contextLost ||
      after.distance <= distanceAtResume) {
    throw new Error('Game failed to progress after WebGL recovery: ' + JSON.stringify(after));
  }
  if (report.errors.length) throw new Error('Uncaught JS errors: ' + report.errors.join(' | '));
  report.distanceAdvancedAfterRecovery = after.distance - distanceAtResume;
  report.status = 'passed';
  console.log('PASS: WebGL lost -> pause -> banner -> restore -> resume -> progress');
} catch (error) {
  report.status = 'failed';
  report.failure = error instanceof Error ? error.message : String(error);
  console.error(report.failure);
  await page.screenshot({ path: 'artifacts/webgl-recovery-failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  writeFileSync('artifacts/webgl-recovery-report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
