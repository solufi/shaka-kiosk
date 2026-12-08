const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const React=require('react'),Renderer=require('react-test-renderer');
const {loader}=require('./loader.cjs');
const root=path.resolve(__dirname,'..');
const wrapper=tag=>({children,...props})=>React.createElement(tag,props,children);
const text=node=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):node?.props?text(node.props.children):'';
const icons=new Proxy({},{get:()=>wrapper('svg')});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function checkoutLoader(fetch, timers={}) {
 return loader(root,{}, {
  'next/image':{default:wrapper('img')}, 'lucide-react':icons,
  '@/components/ui/button':{Button:wrapper('button')},
  '@/components/ui/card':Object.fromEntries(['Card','CardContent','CardFooter','CardHeader','CardTitle'].map(n=>[n,wrapper('div')])),
  '@/components/ui/separator':{Separator:wrapper('hr')},
  './employee-cart-panel':{EmployeeCartPanel:()=>null},
  './promo-input':{PromoInput:()=>null},
  './virtual-keyboard':{VirtualKeyboard:({value,onChange})=>React.createElement('input',{value,onChange:e=>onChange(e.target.value)})},
  '@/lib/corporate-queue':{flushRedemptions:async()=>{},enqueueRedemption:()=>{throw Error('No corporate code used');}},
 },{fetch,...timers});
}

test('zero-price fridge checkout retains its purchase identity through closing and emailing the receipt',async t=>{
 const calls=[];let clears=0, polls=0;
 const reply=body=>({ok:true,status:200,json:async()=>body});
 const fetch=async(url,options={})=>{
  const body=options.body?JSON.parse(options.body):undefined;calls.push({url,body});
  if(url.endsWith('/employee/config'))return reply({ok:true,enabled:false});
  if(url==='/api/placeholder-images')return reply([]);
  if(url.endsWith('/purchase/free'))return reply({ok:true,sessionId:'free-fridge-123'});
  if(url.endsWith('/vend'))return reply({ok:true,dropDetected:true});
  if(url.endsWith('/fridge/access'))return reply({ok:true,pending:true,phase:'preparing'});
  if(url.endsWith('/fridge/status')){
   polls++;
   return reply(polls<=2 ? {ok:true,pending:true,phase:polls===1?'awaiting_open':'awaiting_close'} : {ok:true,accessCompleted:true});
  }
  if(url.endsWith('/purchase/rating'))return reply({ok:true,stars:4});
  if(url.endsWith('/receipt/send'))return reply({ok:true});
  throw Error('Unexpected request: '+url);
 };
 const x=checkoutLoader(fetch);
 const {CartPanel}=x.load('src/components/cart-panel.tsx');
 const {ReceiptPrompt}=x.load('src/components/receipt-prompt.tsx');
 let tree;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{
  cartItems:[
   {id:'fridge-a',name:'Pringles crème sure',price:0,quantity:5,orderQuantity:2,useRelay:true},
   {id:'fridge-b',name:'Oasis pomme',price:0,quantity:5,orderQuantity:1,useRelay:true},
   {id:'coil',name:'Gomme en spirale',price:0,quantity:5,orderQuantity:1,location:'10'},
  ],
  onUpdateQuantity(){},onRemoveItem(){},onPurchase(){},onClearCart(){clears++;},
 }));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 const button=label=>tree.root.findAllByType('button').find(n=>text(n).includes(label));
 await Renderer.act(async()=>{await button('Valider la commande gratuite').props.onClick();});
 const deadline=Date.now()+10500;
 const prompts=new Set();
 while(!tree.root.findAllByType(ReceiptPrompt).length && Date.now()<deadline){
  await Renderer.act(async()=>{await delay(100);});
  for(const p of tree.root.findAllByProps({role:'status'}))prompts.add(text(p));
 }
 const pickupPrompts=[...prompts].filter(p=>p.includes('Frigo du haut'));
 assert.ok(pickupPrompts.some(p=>p.includes('Prenez la poignée du haut') && p.includes('Hold the upper handle')));
 assert.ok(pickupPrompts.some(p=>p.includes('Tirez la poignée pour ouvrir') && p.includes('Pull the handle to open')));
 assert.ok(pickupPrompts.some(p=>!p.includes('poignée') && !p.includes('Ouvrez') && p.includes('puis refermez fermement la porte')));
 for(const p of pickupPrompts){
  assert.ok(p.includes('2 × Pringles crème sure') && p.includes('1 × Oasis pomme'));
  assert.ok(p.includes('then close the door firmly') && !p.includes('Gomme en spirale'));
 }
 assert.ok([...prompts].some(p=>p.includes('Porte du frigo bien fermée.') && p.includes('Fridge door closed.') && !p.includes('Pringles')));
 assert.equal(calls.filter(c=>c.url.endsWith('/fridge/access')).length,1);
 assert.equal(tree.root.findAllByType(ReceiptPrompt).length,1,'Receipt offered after a confirmed door cycle');
 assert.ok(button('Un problème ? / Report a problem'),'Bilingual help is visible while choosing a receipt');
 await Renderer.act(async()=>{tree.root.findByProps({'aria-label':'4 sur 5 / 4 out of 5'}).props.onClick();});
 assert.deepEqual(calls.find(c=>c.url.endsWith('/purchase/rating')).body,{sessionId:'free-fridge-123',stars:4});
 assert.ok(tree.root.findAllByProps({role:'status'}).some(n=>text(n).includes('Merci pour votre avis')));
 assert.equal(clears,0,'Cart must survive until the receipt question is answered');
 assert.equal(calls.filter(c=>c.url.endsWith('/stripe/pay')).length,0);
 assert.equal(calls.find(c=>c.url.endsWith('/fridge/access')).body.sessionId,'free-fridge-123');
 await Renderer.act(async()=>{button('Oui, par courriel').props.onClick();});
 await Renderer.act(async()=>{tree.root.findByType('input').props.onChange({target:{value:'client@example.invalid'}});});
 await Renderer.act(async()=>{await button('Envoyer le reçu').props.onClick();});
 assert.deepEqual(calls.find(c=>c.url.endsWith('/receipt/send')).body,{email:'client@example.invalid',sessionId:'free-fridge-123'});
 assert.ok(JSON.stringify(tree.toJSON()).includes('Demande de reçu enregistrée'));
 assert.doesNotMatch(JSON.stringify(tree.toJSON()),/info@shakadistribution\.ca/);
});

for(const uncertain of [false,true]){
 test('mixed basket after spiral failure, uncertain='+uncertain,async t=>{
  const paths=[];
  const fetch=async(url)=>{
   paths.push(url);
   const body=url.endsWith('/employee/config')?{ok:true,enabled:false}:url.endsWith('/purchase/free')?{ok:true,sessionId:'mixed-test'}:
    url.endsWith('/vend')?{ok:false,dropDetected:false,uncertain}:url.endsWith('/fridge/access')?{ok:true,pending:true}:
    url.endsWith('/fridge/status')?{ok:true,accessCompleted:true}:[];
   return {ok:true,status:200,json:async()=>body};
  };
  const {CartPanel}=checkoutLoader(fetch).load('src/components/cart-panel.tsx');
  let tree;
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{cartItems:[
   {id:'juice',name:'Oasis',price:0,quantity:5,orderQuantity:1,useRelay:true},
   {id:'coil',name:'Gomme',price:0,quantity:5,orderQuantity:1,location:'10'}],
   onUpdateQuantity(){},onRemoveItem(){},onPurchase(){},onClearCart(){}}));});
  t.after(()=>Renderer.act(()=>tree.unmount()));
  await Renderer.act(async()=>{await tree.root.findAllByType('button').find(n=>text(n).includes('Valider la commande gratuite')).props.onClick();});
  await Renderer.act(async()=>{await delay(1300);});
  assert.equal(paths.filter(p=>p.endsWith('/vend')).length,1);
  assert.equal(paths.filter(p=>p.endsWith('/fridge/access')).length,uncertain?0:1);
  assert.equal(paths.filter(p=>p.endsWith('/fridge/status')).length,uncertain?0:1);
 });
}
test('two upward arrows frame both labels until the door closes',()=>{
 const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':icons}).load('src/components/fridge-door-prompt.tsx');
 for(const phase of ['preparing','unlocking','awaiting_open','awaiting_close','closed','unopened','unknown']){
  const tree=Renderer.create(React.createElement(FridgeDoorPrompt,{phase}));
  const arrows=tree.root.findAllByType('svg').filter(svg=>svg.props.className==='pickup-arrow');
  const hasPickup=['preparing','unlocking','awaiting_open','awaiting_close'].includes(phase);
  assert.equal(arrows.length,hasPickup?2:0,phase);
  assert.equal(tree.root.findAllByProps({className:'pickup-fridge'}).length,hasPickup?1:0,phase);
  if(hasPickup){
   const heading=tree.root.findByProps({className:'pickup-heading text-sky-300'});
   assert.equal(text(heading),'Frigo du hautUpper fridge');
   assert.equal(heading.children[0].props.className,'pickup-arrow');
   assert.equal(heading.children[2].props.className,'pickup-arrow');
  }
  tree.unmount();
 }
});

test('a door with no detected opening does not show pickup instructions or claim closure',()=>{
 const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':icons}).load('src/components/fridge-door-prompt.tsx');
 const tree=Renderer.create(React.createElement(FridgeDoorPrompt,{phase:'unopened',items:[{productId:'test',name:'Pringles',qty:1}]}));
 const message=text(tree.root.findByProps({role:'status'}));
 assert.match(message,/Aucune ouverture détectée/);
 assert.match(message,/No door opening detected/);
 assert.doesNotMatch(message,/Pringles|refermez|closed/i);
 tree.unmount();
});

test('an HTTP failure never displays receipt sent even if the body says ok',async t=>{
 const x=loader(root,{}, {'lucide-react':icons,'./virtual-keyboard':{VirtualKeyboard:({onChange})=>React.createElement('input',{onChange:e=>onChange(e.target.value)})}},
  {fetch:async()=>({ok:false,json:async()=>({ok:true,error:'SMTP indisponible'})})});
 const {ReceiptPrompt}=x.load('src/components/receipt-prompt.tsx');let tree;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(ReceiptPrompt,{vendApiBase:'/api/machine',sessionId:'s1',onDone(){}}));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 const button=label=>tree.root.findAllByType('button').find(n=>text(n).includes(label));
 await Renderer.act(async()=>{button('Oui, par courriel').props.onClick();});
 await Renderer.act(async()=>{tree.root.findByType('input').props.onChange({target:{value:'client@example.invalid'}});});
 await Renderer.act(async()=>{await button('Envoyer le reçu').props.onClick();});
 const result=JSON.stringify(tree.toJSON());
 assert.match(result,/SMTP indisponible/);
 assert.match(result,/info@shakadistribution\.ca/);
 assert.match(result,/Need help/);
 assert.ok(!JSON.stringify(tree.toJSON()).includes('Demande de reçu enregistrée'));
});

for (const scenario of ['card declined', 'free item not delivered']) {
 test(`support remains readable after ${scenario} without holding the card reader`,async t=>{
  const paid=scenario==='card declined';
  const requests=[],timers=new Map();
  const fetch=async(url,options={})=>{
   requests.push(url);
   let body;
   if(url.endsWith('/employee/config'))body={ok:true,enabled:false};
   else if(url.endsWith('/placeholder-images'))body=[];
   else if(url.endsWith('/stripe/pay'))body={ok:false,startDeclined:true,error:'Carte refusée'};
   else if(url.endsWith('/stripe/reset'))body={ok:true};
   else if(url.endsWith('/purchase/free'))body={ok:true,sessionId:'free-test'};
   else if(url.endsWith('/vend'))body={ok:true,dropDetected:false};
   else throw Error('Unexpected request: '+url);
   return {ok:body.ok!==false,status:body.ok===false?400:200,json:async()=>body};
  };
  const x=checkoutLoader(fetch,{
   setTimeout(fn,ms){const id=Symbol();timers.set(id,{fn,ms});return id;},
   clearTimeout(id){timers.delete(id);},
  });
  const {CartPanel}=x.load('src/components/cart-panel.tsx');
  let clears=0,tree;
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{
   cartItems:[{id:'p',name:'Collation',quantity:3,orderQuantity:1,location:'31',price:paid?2:0}],
   onUpdateQuantity(){},onRemoveItem(){},onPurchase(){},onClearCart(){clears++;},
  }));});
  t.after(()=>Renderer.act(()=>tree.unmount()));
  const button=label=>tree.root.findAllByType('button').find(n=>text(n).includes(label));
  const message=()=>JSON.stringify(tree.toJSON());
  assert.doesNotMatch(message(),/info@shakadistribution\.ca/);
  await Renderer.act(async()=>{await button(paid?'Passer au paiement':'Valider la commande gratuite').props.onClick();});
  assert.match(message(),/info@shakadistribution\.ca/);
  assert.match(message(),paid?/Carte refusée/:/Produit non détecté/);
  if(paid){
   assert.equal(button('Fermer / Close'),undefined);
   const reset=[...timers.values()].find(t=>t.ms===3000);
   assert.ok(reset);
   await Renderer.act(async()=>{reset.fn();});
   assert.equal(requests.filter(u=>u.endsWith('/stripe/reset')).length,1);
  } else assert.ok(!requests.some(u=>u.includes('/stripe/')));
  assert.match(message(),/info@shakadistribution\.ca/);
  assert.equal(clears,0);
  const notice=[...timers.values()].find(t=>t.ms===60000);
  assert.ok(notice);
  await Renderer.act(async()=>{if(paid)button('Fermer / Close').props.onClick();else notice.fn();});
  assert.equal(clears,1);
  assert.doesNotMatch(message(),/info@shakadistribution\.ca/);
 });
}

test('customer pickup requires an explicit bilingual choice tied to this sale',async()=>{
 for(const [index,received] of [true,false].entries()){
  const replies=[];
  const fetch=async(url,options)=>{replies.push([url,JSON.parse(options.body)]);return {ok:true,json:async()=>({ok:true})};};
  const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':icons},{fetch,AbortSignal}).load('src/components/fridge-door-prompt.tsx');
  const tree=Renderer.create(React.createElement(FridgeDoorPrompt,{phase:'customer_pickup',sessionId:'sale-1'}));
  const buttons=tree.root.findAllByType('button');
  assert.equal(buttons.length,2);
  for(const button of buttons){
   assert.equal(button.findAllByProps({lang:'fr-CA'}).length,1);
   assert.equal(button.findAllByProps({lang:'en-CA'}).length,1);
  }
  assert.deepEqual(replies,[]);
  await Renderer.act(async()=>{await buttons[index].props.onClick();});
  assert.deepEqual(replies,[['/api/machine/fridge/confirm-pickup',{sessionId:'sale-1',received}]]);
  tree.unmount();
 }
});

test('reopening is limited to the active fridge pickup and sends only its session ID',async()=>{
 const calls=[];
 const fetch=async(url,options)=>{calls.push([url,JSON.parse(options.body)]);return {ok:true,json:async()=>({ok:true})};};
 const {FridgeDoorPrompt}=loader(root,{}, {'lucide-react':icons},{fetch,AbortSignal}).load('src/components/fridge-door-prompt.tsx');
 const render=props=>React.createElement(FridgeDoorPrompt,props);
 const props={phase:'customer_pickup',sessionId:'pickup-7',reopenState:'available'};
 const tree=Renderer.create(render(props));
 const button=()=>tree.root.findAllByType('button').find(b=>text(b).includes('Réouvrir le frigo'));
 assert.match(text(button()), /Reopen fridge/);
 for(const overrides of [{reopenState:undefined},{phase:'closed'},{phase:'awaiting_close'},{sessionId:undefined}]){
  tree.update(render({...props,...overrides}));
  assert.equal(button(),undefined);
 }
 tree.update(render(props));
 await Renderer.act(async()=>{button().props.onClick();});
 assert.deepEqual(calls,[['/api/machine/fridge/reopen',{sessionId:'pickup-7'}]]);
 assert.equal(button(),undefined);
 tree.update(render({...props,reopenState:'failed'}));
 assert.match(text(tree.root.findByProps({role:'alert'})),/Réouverture non confirmée/);
 tree.unmount();
});

test('an unattended receipt closes after 60 seconds of inactivity without sending an email',async t=>{
 const deadlines=new Map(),inputs=new EventTarget();
 const timers={
  document:inputs,
  setTimeout(fn,ms){const id=Symbol();deadlines.set(id,{fn,ms});return id;},
  clearTimeout(id){deadlines.delete(id);},
 };
 const requests=[];
 const x=checkoutLoader(async url=>{requests.push(url);throw Error('Unexpected request');},timers);
 const {ReceiptPrompt}=x.load('src/components/receipt-prompt.tsx');
 let tree,closed=0;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(ReceiptPrompt,{
  vendApiBase:'/api/machine',sessionId:'original',onDone(){closed++;},
 }));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 const timer=()=>[...deadlines].find(([,v])=>v.ms===60000);
 const initial=timer()[0];
 assert.match(text(tree.root.findByProps({role:'timer'})),/Back to products/);
 await Renderer.act(async()=>{inputs.dispatchEvent(new Event('pointerdown'));});
 assert.ok(!deadlines.has(initial));assert.equal(closed,0);
 await Renderer.act(async()=>{timer()[1].fn();});
 assert.equal(closed,1);assert.deepEqual(requests,[]);
});

test('terminal verification returns to products even if the original request replies after expiry',async t=>{
 const timers=new Map(),requests=[];
 let replyToStart,clears=0,tree;
 function respond(data){return {ok:true,json:async()=>data};}
 const fetch=async(url,opts)=>{
  requests.push(url);
  if(url.endsWith('/employee/config'))return respond({ok:true,enabled:false});
  if(url.endsWith('/placeholder-images'))return respond([]);
  if(url.endsWith('/stripe/pay'))return new Promise(resolve=>{replyToStart=resolve;});
  if(url.endsWith('/stripe/status'))return respond({state:'idle',session:null});
  throw Error('Unexpected financial or dispense request: '+url);
 };
 const x=checkoutLoader(fetch,{
  setTimeout(fn,ms){const id=Symbol();timers.set(id,{fn,ms});return id;},
  clearTimeout(id){timers.delete(id);}
 });
 const {CartPanel}=x.load('src/components/cart-panel.tsx');
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{
  cartItems:[{id:'test',name:'Article',price:2,quantity:5,orderQuantity:1,location:'10'}],
  onUpdateQuantity(){},onRemoveItem(){},onClearCart(){clears++;},onPurchase(){throw Error('Unexpected sale');}
 }));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 let started;
 await Renderer.act(async()=>{started=tree.root.findAllByType('button').find(b=>text(b).includes('Passer au paiement')).props.onClick();});
 const trigger=ms=>[...timers.values()].find(v=>v.ms===ms).fn();
 await Renderer.act(async()=>{trigger(4000);});
 assert.match(JSON.stringify(tree.toJSON()),/Checking with the card reader/);
 await Renderer.act(async()=>{trigger(60000);});
 assert.equal(clears,1);
 await Renderer.act(async()=>{replyToStart(respond({ok:true,session:{session_id:'old',payment_result:'captured'}}));await started;});
 assert.equal(tree.root.findAllByProps({role:'timer'}).length,0);
 assert.ok(requests.every(u=>!u.endsWith('/vend') && !u.endsWith('/stripe/reset') && !u.endsWith('/stripe/cancel')));
});

test('customer can see the remaining $2.50 credit in the cart and on the receipt prompt after a $2.50 purchase',async t=>{
 let receiptRequested=false;
 const fetch=async(url,options={})=>{
  const body=JSON.parse(options.body||'{}');
  const reply=value=>({ok:true,status:200,json:async()=>value});
  if(url.endsWith('/employee/config')) return reply({ok:true,enabled:false});
  if(url.endsWith('/corporate/validate')){
   if(body.balanceSessionId){
    assert.equal(body.balanceSessionId,'credit-sale');
    assert.equal(body.code,'CREDIT');
    receiptRequested=true;
    return reply({ok:true,balanceCents:250});
   }
   return reply({ok:true,valid:true,discountValue:5});
  }
  if(url.endsWith('/purchase/free')) return reply({ok:true,sessionId:'credit-sale'});
  if(url.endsWith('/vend')) return reply({ok:true,dropDetected:true});
  return reply([]);
 };
 const x=checkoutLoader(fetch),{CartPanel}=x.load('src/components/cart-panel.tsx');
 let tree;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{
  cartItems:[{id:'bar',name:'Barre',location:'10',price:2.50,quantity:4,orderQuantity:1}],
  onUpdateQuantity(){},onRemoveItem(){},onPurchase(){},onClearCart(){},
 }));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 const promo=tree.root.find(n=>typeof n.props.onApply==='function');
 await Renderer.act(()=>promo.props.onApply({kind:'promo',promoId:'gift',code:'CREDIT',discountType:'fixed',discountValue:5,creditBalanceCents:500}));
 assert.match(JSON.stringify(tree.toJSON()),/Solde prévu après achat/);
 const checkout=tree.root.findAllByType('button').find(n=>text(n).includes('Utiliser mon crédit'));
 await Renderer.act(async()=>{await checkout.props.onClick();});
 const deadline=Date.now()+8000;
 while(!receiptRequested && Date.now()<deadline) await Renderer.act(async()=>{await delay(100);});
 assert.equal(receiptRequested,true);
 const {ReceiptPrompt}=x.load('src/components/receipt-prompt.tsx');
 assert.match(tree.root.findByType(ReceiptPrompt).props.balanceMessage,/Solde restant.*2,50/);
});

test('a $2.50 credit on a $5 item shows $2.50 due and sends only the uncovered amount for payment',async t=>{
 const payments=[];
 const reply=body=>({ok:true,status:200,json:async()=>body});
 const fetch=async(url,options={})=>{
  if(url.endsWith('/employee/config'))return reply({ok:true,enabled:false});
  if(url.endsWith('/corporate/validate'))return reply({ok:true,valid:true,discountValue:2.50});
  if(url.endsWith('/stripe/pay')){
   payments.push(JSON.parse(options.body));
   return reply({readerUnavailable:true});
  }
  if(url.endsWith('/purchase/free'))assert.fail('A partial credit requires a payment');
  return reply([]);
 };
 const {CartPanel}=checkoutLoader(fetch).load('src/components/cart-panel.tsx');
 let tree;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CartPanel,{
  cartItems:[{id:'item',name:'Article',price:5,orderQuantity:1,quantity:8,location:'10'}],
  onUpdateQuantity(){},onRemoveItem(){},onPurchase(){},onClearCart(){},
 }));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 await Renderer.act(()=>tree.root.find(n=>typeof n.props.onApply==='function').props.onApply({
  kind:'promo',promoId:'gift',code:'TEST25',discountType:'fixed',discountValue:2.5,creditBalanceCents:250}));
 const due=tree.root.findByProps({className:'flex w-full justify-between font-bold text-xl'});
 assert.match(text(due),/Reste à payer.*2,50/);
 const checkout=tree.root.findAllByType('button').find(n=>text(n).includes('Passer au paiement'));
 await Renderer.act(async()=>{await checkout.props.onClick();});
 assert.equal(payments.length,1);
 const [order]=payments;
 assert.equal(order.promoCode,'TEST25');
 assert.equal(order.items[0].price*order.items[0].qty-order.discountCents,250);
});
