import { chromium } from 'playwright';
const browser=await chromium.launch({
  headless:true,
  args:['--enable-webgl','--use-gl=swiftshader','--enable-unsafe-swiftshader'],
});
const context=await browser.newContext({
  viewport:{width:390,height:844},deviceScaleFactor:1,
  serviceWorkers:'allow',
});
const page=await context.newPage();
try {
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForFunction(()=>navigator.serviceWorker?.controller ||
    navigator.serviceWorker?.ready, null,{timeout:15000});
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  // First reload becomes controlled; let the worker cache JS/CSS runtime assets.
  await page.reload({waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller),null,{timeout:12000});
  await page.locator('canvas').waitFor({timeout:20000});
  await page.waitForTimeout(1000);
  const assets=await page.evaluate(async()=>{
    const keys=await caches.keys();
    const urls=(await Promise.all(keys.map(async key=>
      (await (await caches.open(key)).keys()).map(request=>new URL(request.url).pathname)))).flat();
    return urls;
  });
  if(!assets.some(path=>path.startsWith('/assets/')&&path.endsWith('.js'))){
    throw Error('Service worker did not cache JS game assets');
  }
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.locator('canvas').waitFor({timeout:20000});
  await page.getByRole('button',{name:/PLAY NOW/i}).waitFor({timeout:15000});
  console.log('PASS: production standalone shell loads offline after cache warmup');
} finally {await browser.close();}
