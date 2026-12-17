const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path');
const {loader}=require('./loader.cjs');
const root=path.resolve(__dirname,'..');

test('the preview accepts only a local current session and a fresh exterior image',async()=>{
  let age='200',calls=0;
  const fetch=async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:5002/camera/1/transaction-clip/sale-1');
    assert.equal(JSON.parse(opts.body).action,'pickup-preview');
    calls++;
    return {ok:true,headers:new Headers({'content-type':'image/jpeg','x-frame-age-ms':age}),arrayBuffer:async()=>new ArrayBuffer(4)};
  };
  const {GET}=loader(root,{AGENT_TOKEN:'test'},{},{fetch}).load('src/app/api/pickup-preview/route.ts');
  const read=(overrides={})=>GET({headers:new Headers({host:'127.0.0.1:3000','sec-fetch-site':'same-origin','x-pickup-session':'sale-1',...overrides})});
  for(const bad of [{host:'external.invalid'},{'sec-fetch-site':'cross-site'},{'x-pickup-session':'../0'}])
    assert.equal((await read(bad)).status,403);
  assert.equal(calls,0);
  const frame=await read();
  assert.equal(frame.status,200);
  assert.match(frame.headers.get('cache-control'),/no-store/);
  age='1000';
  assert.equal((await read()).status,204);
});

test('pickup preview vanishes on closing or failure and never runs without a sale',()=>{
  const React=require('react'), Renderer=require('react-test-renderer');
  const icon=()=>null;
  const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':{ArrowUp:icon,CheckCircle:icon,AlertTriangle:icon},
    './pickup-preview':{PickupPreview:props=>React.createElement('preview',props)}}).load('src/components/fridge-door-prompt.tsx');
  const view=(phase,sessionId)=>React.createElement(FridgeDoorPrompt,{phase,sessionId});
  const tree=Renderer.create(view('awaiting_open','one'));
  assert.equal(tree.root.findByType('preview').props.sessionId,'one');
  for(const phase of ['awaiting_close','customer_pickup','unlocking']){
    tree.update(view(phase,'two'));
    assert.equal(tree.root.findByType('preview').props.sessionId,'two');
  }
  for(const phase of ['unopened','unknown','customer_received','closed']){
    tree.update(view(phase,'two'));
    assert.equal(tree.root.findAllByType('preview').length,0);
  }
  tree.update(view('awaiting_open'));
  assert.equal(tree.root.findAllByType('preview').length,0);
  tree.unmount();
});

test('paid fridge pickup shows a bilingual limit independent of the camera, only during access',()=>{
  const React=require('react'), {renderToStaticMarkup}=require('react-dom/server');
  const icon=()=>null;
  const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':{ArrowUp:icon,CheckCircle:icon,AlertTriangle:icon}})
    .load('src/components/fridge-door-prompt.tsx');
  const items=[{productId:'p',name:'Pringles',qty:1}];
  const view=(phase,props={})=>renderToStaticMarkup(React.createElement(FridgeDoorPrompt,{
    sessionId:'sale-1',phase,items,showPaymentNotice:true,...props,
  }));
  for(const phase of ['preparing','unlocking','awaiting_open','awaiting_close','customer_pickup']){
    const html=view(phase);
    assert.match(html,/Un seul article/);
    assert.match(html,/1 item only/);
    assert.match(html,/1 × Pringles/);
    assert.match(html,/Prenez cet article/);
    assert.match(html,/Tout vol confirmé sera signalé à l’administration du site/);
    assert.match(html,/Confirmed thefts will be reported to site management/);
  }
  const mixed=view('awaiting_open',{items:[...items,{productId:'o',name:'Oasis',qty:2}]});
  assert.match(mixed,/3 articles seulement/);
  assert.match(mixed,/3 items only/);
  for(const phase of ['closed','customer_received','unknown','unopened'])
    assert.doesNotMatch(view(phase),/pickup-notice|pickup-limit|theft/);
  for(const props of [{showPaymentNotice:false},{sessionId:undefined},{items:[]}])
    assert.doesNotMatch(view('awaiting_open',props),/pickup-notice|pickup-limit|theft/);
});

test('an unavailable preview shows only a neutral camera notice',()=>{
  const React=require('react'), Renderer=require('react-test-renderer');
  const {PickupPreview}=loader(root,{}).load('src/components/pickup-preview.tsx');
  const tree=Renderer.create(React.createElement(PickupPreview,{sessionId:'sale-1'}));
  const rendered=JSON.stringify(tree.toJSON());
  assert.match(rendered,/Caméra \/ Camera/);
  assert.doesNotMatch(rendered,/DIRECT|LIVE|indisponible|unavailable|panne|offline/i);
  assert.equal(tree.root.findAllByType('img').length,0);
  tree.unmount();
});
