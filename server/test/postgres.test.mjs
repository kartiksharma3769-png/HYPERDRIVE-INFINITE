import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { createPgStore, RevisionConflict, DuplicateRequest } from '../src/store.mjs';

test('PostgreSQL enforces isolated revisioned cloud preferences and request replays',
  {skip: !process.env.DATABASE_URL}, async () => {
    const store=createPgStore(process.env.DATABASE_URL);
    const alice='test-alice-'+randomUUID(), bob='test-bob-'+randomUUID();
    try {
      assert.equal((await store.read(alice)).revision,0);
      const first=await store.write(alice,0,{controlScheme:'GYRO'},'first_replay_001');
      assert.equal(first.revision,1);
      assert.equal((await store.read(bob)).revision,0);
      const second=await store.write(alice,1,{musicVolume:0.4},'second_save_002');
      assert.equal(second.revision,2);
      assert.deepEqual((await store.write(alice,0,{controlScheme:'GYRO'},'first_replay_001')).preferences,
        {controlScheme:'GYRO'},'request replay should return original, not current revision 2 state');
      await assert.rejects(() => store.write(alice,0,{musicVolume:0.8},'conflicted_003'),RevisionConflict);
      await assert.rejects(() => store.write(alice,0,{musicVolume:0.3},'first_replay_001'),DuplicateRequest);
      assert.equal((await store.read(alice)).revision,2);
      const [grantA,grantB]=await Promise.all([
        store.claimFixedGrant(alice,'starter'),store.claimFixedGrant(alice,'starter'),
      ]);
      assert.equal([grantA,grantB].filter(x=>x.claimed).length,1);
      assert.equal((await store.readWallet(alice)).balance,2500);
      assert.equal((await store.readWallet(bob)).balance,0);
      const daily=await store.claimFixedGrant(alice,'daily');
      assert.equal(daily.grant,1500);
      assert.equal((await store.claimFixedGrant(alice,'daily')).grant,0);
      assert.equal((await store.readWallet(alice)).balance,4000);
      await store.delete(alice);
      assert.equal((await store.read(alice)).revision,0);
      assert.equal((await store.readWallet(alice)).balance,4000,
        'Deleting preference sync must not silently erase earned wallet credits');
      await store.deleteAllGameData(alice);
      assert.equal((await store.readWallet(alice)).balance,0);
      assert.equal((await store.read(bob)).revision,0);
    } finally {
      await store.deleteAllGameData(alice).catch(()=>{});
      await store.deleteAllGameData(bob).catch(()=>{});
      await store.close();
    }
  });
