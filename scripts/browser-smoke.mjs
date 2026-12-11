import { chromium } from 'playwright';
import fs from 'node:fs';

fs.mkdirSync('artifacts', { recursive: true });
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
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

try {
  await page.goto('http://127.0.0.1:3000/?debugFps=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByRole('button', { name: /PLAY NOW/i }).waitFor({ timeout: 20000 });
  if (await page.locator('canvas').count() === 0) throw new Error('3D canvas did not mount.');
  await page.screenshot({ path: 'artifacts/mobile-lobby.png', fullPage: true });
  await page.getByRole('button', { name: /PLAY NOW/i }).click();
  await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: 'artifacts/mobile-flight.png', fullPage: true });
  await page.getByRole('button', { name: 'Pause Game' }).click();
  await page.getByRole('button', { name: /RESUME FLIGHT/i }).waitFor({ timeout: 10000 });
  // Flight controls must be fully unmounted, not merely translucent behind the modal.
  if (await page.getByRole('button', { name: 'Pause Game' }).count() !== 0) {
    throw new Error('Ghost flight controls remained mounted under pause modal.');
  }
  await page.screenshot({ path: 'artifacts/mobile-pause.png', fullPage: true });
  await page.getByRole('button', { name: /RESUME FLIGHT/i }).click();
  await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 10000 });
  if (errors.length) throw new Error('Browser runtime errors: ' + errors.join(' | '));
  console.log('PASS: Canvas, portrait lobby, launch, pause, resume and no JS runtime exceptions.');
} finally {
  await browser.close();
}
