/**
 * Automated portrait-browser input smoke: mouse PointerEvents exercise the
 * same React pointer handlers as touch. NOT a physical multi-touch test.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('artifacts', { recursive: true });
const report = { status: 'started', assertions: [], errors: [] };
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
  isMobile: true, hasTouch: true,
});
page.on('pageerror', error => report.errors.push(error.message));
const snapshot = () => page.evaluate(() => {
  const read = window.__hyperdriveDiagnostics;
  if (typeof read !== 'function') throw Error('Missing QA diagnostics');
  return read();
});
const assert = (value, message) => {
  if (!value) throw Error(message);
  report.assertions.push(message);
};
try {
  await page.goto('http://127.0.0.1:3000/?debugSoak=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByRole('button', { name: 'ZEN', exact: true }).click();
  await page.getByRole('button', { name: /PLAY NOW/i }).click();
  await page.getByRole('button', { name: 'Pause Game' }).waitFor({ timeout: 20000 });

  const joy = page.getByTestId('flight-joystick');
  await joy.waitFor({ state: 'visible', timeout: 10000 });
  const bounds = await joy.boundingBox();
  if (!bounds) throw Error('Mobile joystick not measurable');
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const before = await snapshot();
  // A press at an offset should immediately steer, even before the first move.
  await page.mouse.move(cx + bounds.width * 0.3, cy);
  await page.mouse.down();
  await page.waitForTimeout(200);
  assert((await snapshot()).analogSteer > 0.1,
    'Offset joystick press steers immediately without dragging');
  await page.mouse.up();
  await page.waitForTimeout(150);

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + bounds.width * 0.35, cy, { steps: 5 });
  await page.waitForTimeout(850);
  const steering = await snapshot();
  assert(steering.mode === 'PLAYING' && steering.analogSteer > 0.2,
    'Joystick sets positive analog steering');
  assert(steering.shipX > before.shipX + 0.15,
    'Ship travels laterally in response to joystick');
  await page.mouse.up();
  await page.waitForTimeout(250);
  assert(Math.abs((await snapshot()).analogSteer) < 0.001,
    'Releasing joystick resets held steering input');

  const nitro = page.getByTestId('flight-nitro');
  const nitroBounds = await nitro.boundingBox();
  if (!nitroBounds) throw Error('Nitro button not measurable');
  await page.mouse.move(nitroBounds.x + nitroBounds.width / 2,
    nitroBounds.y + nitroBounds.height / 2);
  const beforeNitro = await snapshot();
  await page.mouse.down();
  await page.waitForTimeout(700);
  const duringNitro = await snapshot();
  assert(duringNitro.isBoosting && duringNitro.nitro < beforeNitro.nitro,
    'Holding nitro boosts and consumes fuel');
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert(!(await snapshot()).isBoosting,
    'Releasing nitro stops boost');

  // Mock orientation events exercise the actual app listener and gyro engine.
  // This DOES NOT simulate device sensor quality, permissions or physical rotation.
  await page.evaluate(() => {
    window.__hyperdriveSoakControls.setControlScheme('GYRO');
    const tilt = (gamma) => {
      const event = new Event('deviceorientation');
      Object.defineProperty(event, 'gamma', { value: gamma });
      Object.defineProperty(event, 'beta', { value: null });
      window.dispatchEvent(event);
    };
    tilt(null); // Not a valid sensor sample.
    tilt(14); // Calibrated neutral.
    tilt(33); // Positive physical tilt.
  });
  await page.waitForTimeout(220);
  const tilted = await snapshot();
  assert(tilted.analogSteer > 0.2, 'Synthetic gyro tilt produces steering');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__hyperdriveDiagnostics?.().mode === 'PAUSED',
    null, { timeout: 5000 });
  const paused = await snapshot();
  assert(paused.analogSteer === 0 && !paused.isBoosting, 'Window blur pauses and clears held inputs');
  await page.getByRole('button', { name: /RESUME FLIGHT/i }).click();
  await page.waitForFunction(() => window.__hyperdriveDiagnostics?.().mode === 'PLAYING',
    null, { timeout: 7000 });
  const resumed = await snapshot();
  assert(resumed.analogSteer === 0 && !resumed.isBoosting,
    'Resume does not restore stale steering or nitro inputs');
  await page.evaluate(() => {
    const event = new Event('deviceorientation');
    Object.defineProperty(event, 'gamma', { value: 33 });
    Object.defineProperty(event, 'beta', { value: null });
    window.dispatchEvent(event);
  });
  await page.waitForTimeout(150);
  assert(Math.abs((await snapshot()).analogSteer) < 0.001,
    'After resume, first gyro reading becomes new neutral baseline');
  if (report.errors.length) throw Error('Browser JS errors: ' + report.errors.join(' | '));
  report.status = 'passed';
  console.log('PASS: browser joystick, nitro hold/release, blur pause and safe resume');
} catch (error) {
  report.status = 'failed';
  report.failure = error instanceof Error ? error.message : String(error);
  console.error(report.failure);
  await page.screenshot({ path: 'artifacts/mobile-controls-failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  writeFileSync('artifacts/mobile-controls-report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
