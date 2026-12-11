/**
 * Fast static release contract; never substitutes for real devices, API
 * authorization, signing or full dependency/security review.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const readJson = path => JSON.parse(readFileSync(path,'utf8'));

const manifest=readJson('dist/manifest.webmanifest');
const capacitor=readJson('capacitor.config.json');
assert.equal(capacitor.webDir,'dist');
assert.equal(capacitor.appId,'com.hyperdriveinfinite.game');
assert.equal(manifest.name,'Hyperdrive Infinite');
assert.equal(manifest.display,'standalone');
assert.equal(manifest.orientation,'portrait');
assert.ok(manifest.icons.length>0);
for(const icon of manifest.icons){
  assert.ok(icon.src.startsWith('/'), 'Manifest icon needs absolute path');
  assert.ok(existsSync(join('dist',icon.src.slice(1))), 'Missing install icon');
}
for(const file of ['dist/index.html','dist/sw.js']){
  assert.ok(existsSync(file), 'Missing production asset: '+file);
}
const html=readFileSync('dist/index.html','utf8');
assert.match(html,/manifest\.webmanifest/);
const assetFiles=readdirSync('dist/assets').filter(path=>/\.(js|css)$/.test(path));
assert.ok(assetFiles.some(file=>file.endsWith('.js')));
assert.ok(assetFiles.some(file=>file.endsWith('.css')));
const builtText=assetFiles.map(file=>readFileSync(join('dist/assets',file),'utf8')).join('\n');
assert.ok(!builtText.includes('MY_GEMINI_API_KEY'), 'Placeholder secret included in build');
console.log('PASS: production web shell, PWA icons, signed-release identity and asset references');
