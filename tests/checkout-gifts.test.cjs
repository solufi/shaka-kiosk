const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
const React=require("react"),Renderer=require("react-test-renderer");
const {loader}=require("./loader.cjs"),root=path.resolve(__dirname,"..");
const offer={state:"offer",seconds:35,minimumCents:1500,pickup:"Machine de droite",choices:[
  {id:"salt",name:"Go Edamame — Sel — 26 g",photo:"data:image/webp;base64,AA"},
  {id:"bbq",name:"Go Broadbeanz — BBQ — 28 g",photo:"data:image/webp;base64,BB"}
]};
const reply=b=>({ok:true,json:async()=>b});
test("server verifies the current local captured payment, ignores user-supplied totals, target and slot",async()=>{
 const sent=[];
 const session={session_id:"s1",captured_amount:1500,total_price:1500,settled_at:Date.now()/1000,payment_intent_id:"pi_1",settlement_complete:true,payment_result:"captured"};
 const state={ok:true,simulation:false,session};
 const api=loader(root,{AGENT_TOKEN:"test",MACHINE_ID:"left"},{},{fetch:async(url,init)=>{
    if(String(url).endsWith("stripe/status"))return reply(state);
    sent.push(JSON.parse(init.body));assert.equal(init.headers["x-machine-id"],"left");return reply(offer);
 }}).load("src/app/api/checkout-gifts/route.ts");
 const req=(id="s1",origin="http://localhost:3000")=>api.POST({headers:new Headers({host:"localhost:3000",origin,"content-type":"application/json"}),
  json:async()=>({action:"claim",paid:99999,target:"other",location:"15",productId:"salt",sessionId:id})});
 assert.equal((await req()).body.state,"offer");
 assert.equal(sent[0].paid,1500);assert.equal(sent[0].target,undefined);assert.equal(sent[0].location,undefined);
 assert.equal((await req("s2")).body.state,"unavailable");
 assert.equal((await req("s1","https://example.invalid")).status,403);
 for(const patch of [{refund_requested:true},{recovery_required:true},{payment_result:"authorized"},{settlement_complete:false},{captured_amount:0}]){
   state.session={...session,...patch};assert.equal((await req()).body.state,"unavailable");
 }
 state.session=session;state.simulation=true;
 assert.equal((await req()).body.state,"unavailable");assert.equal(sent.length,1);
});
async function screen(t,claim){
 const calls=[],done=[];let tick,now=0;
 const {CheckoutGift}=loader(root,{}, {},{
   fetch:async(url,init)=>{const b=JSON.parse(init.body);calls.push(b);return reply(b.action==="open"?offer:claim);},
   Date:{now:()=>now},setInterval:fn=>{tick=fn;return 1;},clearInterval(){},
 }).load("src/components/checkout-gift.tsx");
 let ui;
 await Renderer.act(async()=>{ui=Renderer.create(React.createElement(CheckoutGift,{sessionId:"s1",onDone:v=>done.push(v)}));});
 t.after(()=>Renderer.act(()=>ui.unmount()));
 return {ui,buttons:()=>ui.root.findAllByType("button"),calls,done,expire(){now=32000;tick();}};
}
test("photos and flavour choice, one tap confirmation even on double click, right pickup only on confirmed drop",async t=>{
 const f=await screen(t,{state:"delivered",productId:"bbq",pickup:"Machine de droite"});
 assert.equal(f.ui.root.findAllByType("img").length,2);
 assert.equal(f.buttons().at(-1).props.disabled,true);
 await Renderer.act(async()=>f.buttons()[1].props.onClick());
 const receive=f.buttons().at(-1).props.onClick;
 await Renderer.act(async()=>{await Promise.all([receive(),receive()]);});
 assert.deepEqual(f.calls.map(r=>r.action),["open","claim"]);
 assert.equal(f.calls[1].productId,"bbq");
 assert.match(JSON.stringify(f.ui.toJSON()),/Votre collation est prête/);
 assert.match(JSON.stringify(f.ui.toJSON()),/Machine de droite/);
});
test("decline and expiry never issue a motor command",async t=>{
 for(const expire of [false,true]){
   const f=await screen(t,{});
   await Renderer.act(async()=>expire?f.expire():f.buttons().at(-2).props.onClick());
   assert.deepEqual(f.calls.map(r=>r.action),["open","decline"]);assert.deepEqual(f.done,[false]);
 }
});
test("ambiguous motor outcome only queries status and never announces pickup",async t=>{
 const f=await screen(t,{state:"pending"});
 await Renderer.act(async()=>f.buttons()[0].props.onClick());
 await Renderer.act(async()=>f.buttons().at(-1).props.onClick());
 assert.deepEqual(f.calls.map(r=>r.action),["open","claim","status"]);
 assert.doesNotMatch(JSON.stringify(f.ui.toJSON()),/Votre collation est prête/);
});
async function campaignDisplay(t, config={images:[]}, props={}){
 const timers=new Map();
 let now=0,serial=0,available=true,clicks=0;
 const schedule=(fn,delay,repeat=false)=>{
   const id=++serial;timers.set(id,{fn,due:now+delay,repeat:repeat?delay:0});return id;
 };
 const {Screensaver}=loader(root,{}, {},{
   fetch:async url=>reply(url==="/api/checkout-gifts"?(available?{...offer,state:"preview"}:{state:"unavailable"}):config),
   Date:{now:()=>now},Image:class{set src(value){this.naturalWidth=200;this.onload?.();}},
   setInterval:(fn,ms)=>schedule(fn,ms,true),clearInterval:id=>timers.delete(id),
   setTimeout:schedule,clearTimeout:id=>timers.delete(id)
 }).load("src/components/screensaver.tsx");
 const products=[{name:"Chips",quantity:1,imageId:"chips",id:"p",price:1.99}];
 let ui;
 await Renderer.act(async()=>{ui=Renderer.create(React.createElement(Screensaver,{products,onInteraction(){clicks++;},...props}));});
 t.after(async()=>{await Renderer.act(async()=>ui.unmount());assert.equal(timers.size,0);});
 const at=async end=>{
   for(let i=0;i<150;i++){
     const [id,job]=[...timers].sort((a,b)=>a[1].due-b[1].due)[0]||[];
     if(!job||job.due>end){now=end;return JSON.stringify(ui.toJSON()).includes('OFFRE PROMOTIONNELLE');}
     now=job.due;
     if(job.repeat)job.due+=job.repeat;else timers.delete(id);
     await Renderer.act(async()=>{await job.fn();});
   }
   assert.fail("timer loop");
 };
 return {at,ui,disable(){available=false;},get clicks(){return clicks;}};
}
test("12 seconds every 45 seconds from entry, independent of short catalogue loops and 30s refreshes",async t=>{
 const f=await campaignDisplay(t);
 for(const start of [0,45000,90000]){
   assert.equal(await f.at(start),true);
   assert.equal(f.ui.root.findAllByType("img").length,2);
   assert.equal(await f.at(start+11999),true);
   assert.equal(await f.at(start+12000),false);
   assert.equal(await f.at(start+21000),false);
   assert.equal(await f.at(start+44999),false);
 }
 assert.equal(await f.at(135000),true);
 f.ui.root.findByType("button").props.onClick();assert.equal(f.clicks,1);
 f.disable();assert.equal(await f.at(180000),false);
});
test("a long video resumes after the promotion and finishes its remaining time",async t=>{
 const f=await campaignDisplay(t,{enabled:true,durationSeconds:40,images:[{url:"/ad.mp4",filename:"ad.mp4",id:"ad"}]});
 await f.at(44000);
 f.ui.root.findByType("video").props.onTimeUpdate({currentTarget:{currentTime:24}});
 assert.equal(await f.at(45000),true);assert.equal(await f.at(57000),false);
 const target={duration:40,currentTime:0};
 f.ui.root.findByType("video").props.onLoadedMetadata({currentTarget:target});
 assert.equal(target.currentTime,24);
 await f.at(71999);assert.equal(f.ui.root.findAllByType("video").length,1);
 await f.at(72000);assert.equal(f.ui.root.findAllByType("video").length,0);
});
test("no promotional windows in preview or company-funded mode",async t=>{
 for(const props of [{included:true},{preview:true}]){
   const f=await campaignDisplay(t,{images:[]},props);
   assert.equal(await f.at(0),false);assert.equal(await f.at(45000),false);
 }
});
test("a sellout while choosing greys out that flavour and allows a new selection",async t=>{
 const f=await screen(t,{state:"sold_out",availableIds:["bbq"]});
 await Renderer.act(async()=>f.buttons()[0].props.onClick());
 await Renderer.act(async()=>f.buttons().at(-1).props.onClick());
 assert.match(JSON.stringify(f.ui.toJSON()),/Épuisé/);
 assert.equal(f.buttons()[0].props.disabled,true);
 assert.equal(f.buttons().at(-1).props.disabled,true);
 await Renderer.act(async()=>f.buttons()[1].props.onClick());
 assert.equal(f.buttons().at(-1).props.disabled,false);
 assert.deepEqual(f.calls.map(r=>r.action),["open","claim"]);
});
