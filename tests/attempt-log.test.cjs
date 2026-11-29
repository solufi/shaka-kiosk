const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loader}=require('./loader.cjs');

test('screen keeps distinct attempts through connection loss, stale replies and restarts',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'kiosk-attempt-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const env={MACHINE_ID:'intelcom',AGENT_TOKEN:'local-test-value',HOME:home,FLEET_URL:'https://fleet.test'};
  const batches=[];
  let reply=0;
  const load=()=>loader(process.cwd(),env,{},{fetch:async(url,options)=>{
    assert.equal(url.pathname,'/api/machines/intelcom/history');
    const {transactionSteps}=JSON.parse(options.body);
    batches.push(transactionSteps);
    assert.equal(options.headers['x-machine-id'],'intelcom');
    if(!reply)throw Error('offline');
    return {ok:true,json:async()=>({traceProtocol:reply})};
  }}).load('src/lib/kiosk-attempt-log.ts');
  const first=load();
  first.recordAttempt('TEST-one','practice_start','Panier fictif');
  first.recordAttempt('TEST-one','practice_start','Rejeu');
  first.recordAttempt('TEST-two','practice_failed','Erreur');
  const dir=path.join(home,'.shaka-cache','attempt-steps','intelcom');
  fs.writeFileSync(path.join(dir,'f'.repeat(32)+'.json'),'{');
  await first.flushAttempts();
  reply=2;await load().flushAttempts();
  reply=1;await load().flushAttempts();
  await load().flushAttempts();
  assert.equal(batches.length,3);
  assert.deepEqual(batches[0],batches[2]);
  assert.deepEqual(batches[0].map(v=>v.session).sort(),['TEST-one','TEST-two']);
  assert.equal(JSON.stringify(batches).includes(env.AGENT_TOKEN),false);
});
