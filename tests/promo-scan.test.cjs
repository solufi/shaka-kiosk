const test=require('node:test'),assert=require('node:assert/strict'),React=require('react'),Renderer=require('react-test-renderer');
const {loader}=require('./loader.cjs');
const {act}=Renderer;
async function mount(t,fetch,props={}){
  const applied=[];
  const x=loader(process.cwd(),{},{
    'lucide-react':new Proxy({},{get:()=>()=>null}),
    './catalog-countdown':{CatalogCountdown:()=>null},'./support-contact':{SupportContact:()=>null},
    './promo-scanner':{PromoScanner:p=>React.createElement('scanner',p)},
    './virtual-keyboard':{VirtualKeyboard:p=>React.createElement('keyboard',p)}
  },{fetch});
  const {PromoInput}=x.load('src/components/promo-input.tsx');
  let tree;
  await act(async()=>{tree=Renderer.create(React.createElement(PromoInput,{machineId:'left',applied:null,onApply:v=>applied.push(v),onRemove(){},...props}));});
  t.after(()=>act(async()=>tree.unmount()));
  const click=async label=>act(async()=>tree.root.findAllByType('button').find(b=>b.children.some(child=>typeof child==='string'&&child.includes(label))).props.onClick());
  assert.match(JSON.stringify(tree.toJSON()),/Code promo ou crédit/);
  await act(async()=>tree.root.findByType('button').props.onClick());
  return {tree,click,applied};
}
test('credit QR uses the scanned value immediately and applies once without charging',async t=>{
  const calls=[];
  const f=await mount(t,async(url,options)=>{
    calls.push({url,...JSON.parse(options.body)});
    return {ok:true,json:async()=>({ok:true,valid:true,code:'ABCD23',discountType:'credit',discountValue:5,balanceCents:500,promoId:'p'})};
  },{paymentOption:true});
  await f.click('Scanner le QR');
  const read=f.tree.root.findByType('scanner').props.onRead;
  await act(async()=>{read('ABCD23');read('ABCD23');});
  assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/machine/corporate/validate');
  assert.equal(calls[0].code,'ABCD23');assert.equal(calls[0].source,'qr');assert.equal(calls[0].redeem,false);
  assert.equal(f.applied.length,1);assert.equal(f.applied[0].creditBalanceCents,500);
});
test('failed scan records only the reason and manual retry shows the refusal',async t=>{
  const calls=[];
  const f=await mount(t,async(url,options)=>{
    calls.push({url,...JSON.parse(options.body)});
    return {ok:true,json:async()=>({ok:true,valid:false,error:'Crédit épuisé'})};
  });
  await f.click('Scanner le QR');
  await act(async()=>f.tree.root.findByType('scanner').props.onFailure('qr_camera','Caméra indisponible'));
  assert.equal(calls[0].reason,'qr_camera');assert.equal(calls[0].code,undefined);
  await act(async()=>f.tree.root.findByType('keyboard').props.onChange('abcd23'));
  await f.click('Appliquer');
  assert.equal(calls[1].source,'manual');assert.equal(calls[1].code,'ABCD23');
  assert.match(JSON.stringify(f.tree.toJSON()),/Crédit épuisé/);assert.equal(f.applied.length,0);
});
test('closing the dialog invalidates a pending QR response',async t=>{
  let finish;
  const f=await mount(t,()=>new Promise(resolve=>{finish=resolve;}));
  await f.click('Scanner le QR');
  await act(async()=>f.tree.root.findByType('scanner').props.onRead('ABCD23'));
  await act(async()=>f.tree.root.findByProps({'aria-label':'Fermer / Close'}).props.onClick());
  await act(async()=>finish({ok:true,json:async()=>({ok:true,valid:true,code:'ABCD23',discountType:'credit',balanceCents:500})}));
  assert.equal(f.applied.length,0);
});
test('unreachable agent queues a private diagnostic with the same identifier',async()=>{
  const rows=[];
  const x=loader(process.cwd(),{AGENT_TOKEN:'test'},{'@/lib/kiosk-attempt-log':{recordAttempt:(...values)=>rows.push(values),flushAttempts:async()=>{}}},{fetch:async()=>{throw Error('offline');}});
  const route=x.load('src/app/api/machine/[...path]/route.ts');
  const attemptId=crypto.randomUUID();
  const response=await route.POST({method:'POST',headers:new Headers({host:'localhost'}),text:async()=>JSON.stringify({attemptId,source:'qr',code:'SECRET'})},{params:Promise.resolve({path:['corporate','validate']})});
  assert.equal(response.status,503);assert.deepEqual(rows,[[attemptId,'promo_failure','qr_offline']]);
});
