import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../src/app.mjs';

test('wallet endpoints derive account from verified token and ignore caller balances',async()=>{
  const balances=new Map(),claims=new Set();
  const store={
    readWallet:async id=>({balance:balances.get(id)||0}),
    claimFixedGrant:async(id,kind)=>{
      const key=id+kind;
      if(claims.has(key))return {claimed:false,grant:0,balance:balances.get(id)||0};
      claims.add(key);const grant=kind==='starter'?2500:1500;
      balances.set(id,(balances.get(id)||0)+grant);
      return {claimed:true,grant,balance:balances.get(id)};
    },
  };
  const app=createApi({store,authenticate:async token=>{
    if(token==='alice'||token==='bob')return token;throw Error('bad token');
  }});
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const root='http://127.0.0.1:'+server.address().port;
  const fetchAs=(id,path)=>fetch(root+path,{
    method:'POST',headers:{Authorization:'Bearer '+id,'Content-Type':'application/json'},
    body:JSON.stringify({balance:100000000,grant:500000}),
  }).then(r=>r.json());
  try {
    const first=await fetchAs('alice','/v1/me/wallet/claim-starter');
    const repeated=await fetchAs('alice','/v1/me/wallet/claim-starter');
    assert.equal(first.grant,2500);
    assert.equal(repeated.grant,0);
    assert.equal(repeated.balance,2500);
    assert.equal((await fetchAs('alice','/v1/me/wallet/claim-daily')).balance,4000);
    const other=await fetch(root+'/v1/me/wallet',{headers:{Authorization:'Bearer bob'}}).then(r=>r.json());
    assert.equal(other.balance,0);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
