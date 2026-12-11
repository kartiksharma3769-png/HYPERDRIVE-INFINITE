import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCloudPreferences, profileToCloudPreferences, putCloudPreferences,
  getCloudPreferences, CloudSaveError } from '../src/cloud/cloudPreferences';
import type { PlayerProfile } from '../src/types/game';

const profile = {
  credits: 999999, highScore: 50000, unlockedShips:['VALKYRIE'],
  controlScheme:'JOYSTICK',sensitivity:1,haptics:true,nitroToggleMode:false,
  showTouchHud:true,musicVolume:0.8,sfxVolume:0.85,
} as unknown as PlayerProfile;

test('untrusted economic fields cannot leave through cloud preferences', async () => {
  let body='';
  const fakeFetch:typeof fetch=async(_url,init)=>{
    body=String(init?.body);
    return new Response(JSON.stringify({schemaVersion:1,revision:1,updatedAt:null,preferences:{}}),
      {status:200,headers:{'Content-Type':'application/json'}});
  };
  await putCloudPreferences('https://api.example.org','signedtoken',0,profile,'save_request001',fakeFetch);
  assert.ok(!body.includes('credits'));
  assert.ok(!body.includes('highScore'));
  assert.ok(!body.includes('unlockedShips'));
  assert.equal(JSON.parse(body).preferences.musicVolume,0.8);
});
test('stale revision is surfaced explicitly and never retried as blind overwrite', async () => {
  let count=0;
  const failFetch:typeof fetch=async()=>{
    count++;return new Response('{}',{status:412});
  };
  await assert.rejects(
    putCloudPreferences('https://api.example.org','token',5,profile,'request_key_0001',failFetch),
    (error:unknown)=>error instanceof CloudSaveError && error.status===412,
  );
  assert.equal(count,1);
});
test('cloud import applies only validated settings, never wallet or score', () => {
  const original=profile;
  const incoming={schemaVersion:1,revision:5,updatedAt:null,
    preferences:{controlScheme:'GYRO',musicVolume:0.3,credits:1000,highScore:1}};
  const merged=applyCloudPreferences(original,incoming as never);
  assert.equal(merged.credits,999999);
  assert.equal(merged.highScore,50000);
  assert.equal(merged.controlScheme,'GYRO');
  assert.equal(merged.musicVolume,0.3);
});
test('HTTP outside localhost and empty OIDC tokens are refused', async()=>{
  await assert.rejects(getCloudPreferences('http://api.example.com','token'),/HTTPS/);
  await assert.rejects(getCloudPreferences('https://api.example.com',''),/token/);
});
