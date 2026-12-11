/** Focus and semantic modal checks on actual portrait Chromium DOM. */
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:[
  '--enable-webgl','--use-gl=swiftshader','--enable-unsafe-swiftshader',
]});
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
try {
  await page.goto('http://127.0.0.1:3000/?debugSoak=1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Mobile Controls & Settings'}).click();
  const settings=page.getByRole('dialog',{name:/MOBILE.*FLIGHT SETTINGS/i});
  await settings.waitFor();
  const settingsFocus=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
  if(settingsFocus!=='Close Settings')throw Error('Settings did not focus close control');
  const selected=await settings.getByRole('button',{name:/^JOYSTICK Thumbstick/i}).getAttribute('aria-pressed');
  if(selected!=='true')throw Error('Active control scheme not announced');
  await page.keyboard.press('Escape');
  await settings.waitFor({state:'hidden'});
  await page.getByRole('button',{name:/PLAY NOW/i}).click();
  await page.getByRole('button',{name:'Pause Game'}).click();
  const pause=page.getByRole('dialog',{name:/INTERCEPTOR ON HOLD/i});
  await pause.waitFor();
  if(!await page.evaluate(()=>document.activeElement?.textContent?.includes('RESUME FLIGHT'))) {
    throw Error('Pause dialog did not focus Resume');
  }
  await pause.getByRole('button',{name:/SETTINGS/i}).click();
  const inFlightSettings=page.getByRole('dialog',{name:/MOBILE.*FLIGHT SETTINGS/i});
  await inFlightSettings.waitFor();
  if(await page.getByRole('dialog').count()!==1) {
    throw Error('Pause/settings produced competing modal dialogs');
  }
  await page.keyboard.press('Escape');
  await inFlightSettings.waitFor({state:'hidden'});
  await pause.waitFor();
  await page.keyboard.press('Escape');
  await pause.waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.__hyperdriveDiagnostics?.()?.mode==='PLAYING');
  console.log('PASS: modal labels, selected controls, focus, Escape and resume');
} finally {await browser.close();}
