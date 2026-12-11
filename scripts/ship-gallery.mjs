/**
 * Five-ship browser render gallery. Real 3D canvases, not static placeholder art.
 * Screenshots come from headless Chromium SwiftShader, not mobile hardware.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('artifacts', { recursive: true });
const ships = ['VALKYRIE', 'PHANTOM', 'TITAN', 'SERAPHIM', 'OMEGA'];
const report = { status: 'started', ships: [], errors: [] };
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on('pageerror', (err) => report.errors.push(err.message));
try {
  await page.goto('http://127.0.0.1:3000/?debugSoak=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByRole('button', { name: /PLAY NOW/i }).waitFor({ timeout: 25000 });
  await page.locator('canvas').waitFor();
  const sample = () => page.evaluate(() => window.__hyperdriveDiagnostics?.());
  const baseline = await sample();
  if (baseline?.mode !== 'MENU') throw Error('QA ship gallery must run in the hangar');
  for (const shipId of ships) {
    await page.evaluate((ship) => {
      const qa = window.__hyperdriveSoakControls;
      if (!qa) throw Error('Missing development QA controls');
      qa.previewShip(ship);
    }, shipId);
    await page.waitForTimeout(450);
    const diagnostics = await sample();
    if (!diagnostics || diagnostics.contextLost || diagnostics.mode !== 'MENU') {
      throw Error('Ship preview lost WebGL context or left the hangar');
    }
    if (diagnostics.gpuGeometries > baseline.gpuGeometries + 120 ||
        diagnostics.gpuTextures > baseline.gpuTextures + 20) {
      throw Error('GPU resource growth after ship switching');
    }
    const file = 'artifacts/ship-' + shipId.toLowerCase() + '.png';
    await page.locator('canvas').screenshot({ path: file, timeout: 15000 });
    report.ships.push({ shipId, file, geometries: diagnostics.gpuGeometries,
      textures: diagnostics.gpuTextures });
  }
  if (new Set(report.ships.map(x => x.shipId)).size !== 5) throw Error('Incomplete ship preview gallery');
  if (report.errors.length) throw Error(report.errors.join(' | '));
  report.status = 'passed';
  console.log('PASS: five 3D ship previews and bounded WebGL resources');
} catch (error) {
  report.status = 'failed';
  report.failure = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
  console.error(report.failure);
} finally {
  writeFileSync('artifacts/ship-gallery-report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
