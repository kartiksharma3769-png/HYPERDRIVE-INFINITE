import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../src/app.mjs';

test('full game-data deletion is separate from preference deletion and requires confirmation',async()=>{
  let dataDeleted=false;
  const app=createApi({
    store:{deleteAllGameData:async id=>{assert.equal(id,'alice');dataDeleted=true;}},
    authenticate:async token=>token==='alice'?'alice':Promise.reject(new Error('invalid')),
  });
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/v1/me/data';
  try {
    const noConsent=await fetch(url,{method:'DELETE',headers:{Authorization:'Bearer alice'}});
    assert.equal(noConsent.status,400);
    assert.equal(dataDeleted,false);
    const confirmed=await fetch(url,{method:'DELETE',headers:{
      Authorization:'Bearer alice','X-Confirm-Delete':'DELETE_MY_GAME_DATA',
    }});
    assert.equal(confirmed.status,204);
    assert.equal(dataDeleted,true);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
