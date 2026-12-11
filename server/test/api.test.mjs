import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../src/app.mjs';
import { validatePreferences } from '../src/preferences.mjs';
import { RevisionConflict, DuplicateRequest } from '../src/store.mjs';

function memoryStore() {
  const data=new Map(), keys=new Map(), balances=new Map(), grants=new Set();
  return {
    read: async id=> data.get(id) || {schemaVersion:1,revision:0,updatedAt:null,preferences:{}},
    write: async(id,expected,prefs,key)=>{
      const hash=JSON.stringify({expected,prefs});
      const existing=keys.get(id+':'+key);
      if(existing) {
        if(existing.hash!==hash) throw new DuplicateRequest();
        return existing.response;
      }
      const current=data.get(id), revision=current?.revision||0;
      if(revision!==expected)throw new RevisionConflict();
      const saved={schemaVersion:1,revision:revision+1,updatedAt:new Date().toISOString(),preferences:prefs};
      data.set(id,saved);keys.set(id+':'+key,{hash,response:saved});return saved;
    },
    readWallet:async id=>({balance:balances.get(id)||0}),
    claimFixedGrant:async(id,kind)=>{
      const key=id+':'+kind+':'+(kind==='daily'?new Date().toISOString().slice(0,10):'once');
      if(grants.has(key))return {claimed:false,grant:0,balance:balances.get(id)||0};
      grants.add(key);const amount=kind==='starter'?2500:1500;
      balances.set(id,(balances.get(id)||0)+amount);
      return {claimed:true,grant:amount,balance:balances.get(id)};
    },
    delete:async id=>{data.delete(id);for(const key of keys.keys())if(key.startsWith(id+':'))keys.delete(key);},
    deleteAllGameData:async id=>{data.delete(id);balances.delete(id);for(const key of keys.keys())if(key.startsWith(id+':'))keys.delete(key);},
  };
}
const headers=(token,more={})=>({'Authorization':'Bearer '+token,...more});
async function withApi(fn) {
  const app=createApi({
    store:memoryStore(),
    authenticate:async token=>{
      if(token==='alice'||token==='bob')return token;
      throw Error('invalid');
    },
    allowedOrigins:['http://localhost:3000'],
  });
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  try {await fn('http://127.0.0.1:'+server.address().port);}
  finally {await new Promise(resolve=>server.close(resolve));}
}
test('unauthenticated and forged origin requests are rejected',async()=>{
  await withApi(async url=>{
    assert.equal((await fetch(url+'/v1/me/save')).status,401);
    assert.equal((await fetch(url+'/v1/me/save',{headers:headers('fake')})).status,401);
    assert.equal((await fetch(url+'/v1/me/save',{headers:{...headers('alice'),Origin:'https://evil.example'}})).status,403);
  });
});
test('same account supports CAS save, replay, conflict and isolation',async()=>{
  await withApi(async url=>{
    const endpoint=url+'/v1/me/save';
    const body={schemaVersion:1,preferences:{controlScheme:'GYRO',musicVolume:0.3}};
    const put=(token,revision,key,data=body)=>fetch(endpoint,{
      method:'PUT',headers:headers(token,{'Content-Type':'application/json',
        'If-Match':String(revision),'Idempotency-Key':key}),body:JSON.stringify(data),
    });
    assert.equal((await put('alice',0,'operation_a00001')).status,200);
    assert.equal((await put('alice',0,'operation_a00001')).status,200);
    assert.equal((await put('alice',0,'operation_a00002')).status,412);
    assert.equal((await put('alice',0,'operation_a00001',{schemaVersion:1,preferences:{musicVolume:0.9}})).status,409);
    const alice=await (await fetch(endpoint,{headers:headers('alice')})).json();
    const bob=await (await fetch(endpoint,{headers:headers('bob')})).json();
    assert.equal(alice.revision,1);
    assert.equal(alice.preferences.controlScheme,'GYRO');
    assert.equal(bob.revision,0);
  });
});
test('wallet, scores, unknown fields and invalid numeric settings are refused',async()=>{
  assert.throws(()=>validatePreferences({credits:100000}),TypeError);
  assert.throws(()=>validatePreferences({highScore:90000}),TypeError);
  assert.throws(()=>validatePreferences({musicVolume:Infinity}),TypeError);
  assert.throws(()=>validatePreferences({sensitivity:999}),TypeError);
  await withApi(async url=>{
    const res=await fetch(url+'/v1/me/save',{method:'PUT',
      headers:headers('alice',{'Content-Type':'application/json','If-Match':'0','Idempotency-Key':'forged_wallet01'}),
      body:JSON.stringify({schemaVersion:1,preferences:{credits:100000}})});
    assert.equal(res.status,400);
  });
});
test('delete requires explicit confirmation and removes only authenticated account save',async()=>{
  await withApi(async url=>{
    const endpoint=url+'/v1/me/save';
    await fetch(endpoint,{method:'PUT',headers:headers('bob',{
      'Content-Type':'application/json','If-Match':'0','Idempotency-Key':'bob_save0000001'}),
      body:JSON.stringify({schemaVersion:1,preferences:{haptics:false}})});
    assert.equal((await fetch(endpoint,{method:'DELETE',headers:headers('bob')})).status,400);
    assert.equal((await fetch(endpoint,{method:'DELETE',headers:headers('bob',{'X-Confirm-Delete':'DELETE_MY_CLOUD_SAVE'})})).status,204);
    assert.equal((await (await fetch(endpoint,{headers:headers('bob')})).json()).revision,0);
  });
});
