const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const React=require('react'),Renderer=require('react-test-renderer');
const {loader}=require('./loader.cjs');
const root=path.resolve(__dirname,'..');
const item=(id,name,properties={})=>({id,name,quantity:1,price:2,...properties});
const show=loader(root,{}).load('src/lib/showcase.ts').showcaseProducts;
test('rotation uses Fleet category assignments, sellable quantities and visible products',()=>{
  const layout={orderedIds:['d1','d2','s1','s2'],columns:0,schemaVersion:2,categories:[{id:'boire',label:'Breuvages',productIds:['d1','d2']}]};
  const products=[item('s1','Chips'),item('s2','Barre'),item('d1','Article A'),item('d2','Article B'),
    item('gone','Eau',{quantity:0}),item('hidden','C4',{visible:false}),item('unverified','biscuit',{stockUnavailable:true}),item('bad','Eau',{quantity:NaN})];
  assert.deepEqual(Array.from(show(products,layout),s=>s.product.id),['d1','s1','d2','s2']);
  assert.equal(show(products.slice(4),layout).length,0);
});

async function screen(t,products,preview,config,missing=new Set()) {
  const timers=new Map(),intervals=new Map(),requests=[],photoRequests=[];let clicks=0;
  const {Screensaver}=loader(root,{}, {},{
    Image:class {
      set src(url) {
        photoRequests.push(url);
        this.naturalWidth=missing.has(url)?0:240;
        queueMicrotask(()=>this.naturalWidth ? this.onload?.() : this.onerror?.());
      }
    },
    setInterval:(fn,ms)=>{const id=Symbol();intervals.set(id,{ms,fn});return id;},
    clearInterval:id=>intervals.delete(id),
    fetch:async url=>{requests.push(url);return {ok:true,json:async()=>config};},
    setTimeout:(fn,ms)=>{timers.set(ms,fn);return ms;},clearTimeout:id=>timers.delete(id)
  }).load('src/components/screensaver.tsx');
  const props={products,preview,onInteraction:()=>clicks++};
  let ui;
  await Renderer.act(async()=>{ui=Renderer.create(React.createElement(Screensaver,props));});
  t.after(()=>Renderer.act(()=>ui.unmount()));
  return {ui,requests,photoRequests,
    refresh:()=>Renderer.act(async()=>{for(const {fn} of intervals.values()) await fn();}),
    get clicks(){return clicks;},tick:ms=>Renderer.act(()=>timers.get(ms)()),update:products=>Renderer.act(async()=>ui.update(React.createElement(Screensaver,{...props,products})))};
}
test('virtual preview zooms through its own products, exits on first tap and never reads machine media',async t=>{
  const f=await screen(t,[item('a','Eau',{demoPhoto:'/showcase/boisson.webp'}),item('b','Chips',{demoPhoto:'/showcase/barre.webp'})],true);
  assert.equal(f.ui.root.findByType('img').props.src,'/showcase/boisson.webp');
  await f.tick(8000);assert.match(JSON.stringify(f.ui.toJSON()),/Chips/);
  await f.update([item('b','Chips',{quantity:0})]);assert.equal(f.ui.root.findByType('img').props.src,'/Shaka_Transparent.png');
  f.ui.root.findByType('button').props.onClick();assert.equal(f.clicks,1);assert.deepEqual(f.requests,[]);
});
test('when idle the last removed product gives way to the logo, even during a custom slide',async t=>{
  const f=await screen(t,[item('one','Eau',{depositCents:10,imageId:'eau'}),item('two','Chips',{imageId:'chips'})],false,{enabled:true,durationSeconds:3,images:[{id:'a',filename:'pub.jpg',url:'/pub.jpg'}]});
  assert.equal(f.ui.root.findByProps({className:'showcase-price'}).children.join(''),new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'}).format(2));
  await f.tick(8000);await f.tick(8000);assert.equal(f.ui.root.findByType('img').props.src,'/pub.jpg');
  await f.tick(3000);assert.match(JSON.stringify(f.ui.toJSON()),/Eau/);
  await f.tick(8000);await f.tick(8000);await f.update([]);
  assert.equal(f.ui.root.findByType('img').props.src,'/Shaka_Transparent.png');
  assert.equal(f.ui.root.findByType('button').props['aria-label'],'Touchez l’écran pour commencer');
});

test('machine ads rotate the matching local photos, skip missing files, and include later deliveries automatically',async t=>{
  const source=id=>'/api/product-images/'+id;
  const missing=new Set([source('orange')]);
  const products=[item('a','Café',{imageId:'cafe'}),item('b','Chips',{imageId:'chips'}),
    item('c','Jus',{imageId:'orange'}),item('d','Barre sans photo'),item('e','Eau',{imageId:'epuise',quantity:0})];
  const f=await screen(t,products,false,{images:[]},missing);
  const current=()=>f.ui.root.findByType('img').props.src;
  assert.deepEqual(f.photoRequests,[source('cafe'),source('chips'),source('orange')]);
  assert.equal(current(),source('cafe'));
  await f.tick(8000);assert.equal(current(),source('chips'));
  await f.tick(8000);assert.equal(current(),source('cafe'));
  missing.clear();
  await f.refresh();
  await f.tick(8000);assert.equal(current(),source('chips'));
  await f.tick(8000);assert.equal(current(),source('orange'));
  await f.update([products[0],item('f','Biscuit',{imageId:'biscuit'})]);
  assert.equal(current(),source('cafe'));
  await f.tick(8000);assert.equal(current(),'/Shaka_Transparent.png');
  await f.tick(4000);assert.equal(current(),source('biscuit'));
  await Renderer.act(()=>f.ui.root.findByType('img').props.onError());
  assert.equal(current(),source('cafe'));
  await f.update([products[3]]);
  assert.equal(current(),'/Shaka_Transparent.png');
});
test('a machine with only unphotographed stock keeps its configured advertising between logo slides',async t=>{
  const f=await screen(t,[item('a','Test')],false,{images:[{id:'ad',url:'/ad.jpg',filename:'ad.jpg'}],durationSeconds:4});
  assert.equal(f.ui.root.findByType('img').props.src,'/Shaka_Transparent.png');
  await f.tick(8000);assert.equal(f.ui.root.findByType('img').props.src,'/ad.jpg');
  await f.tick(4000);assert.equal(f.ui.root.findByType('img').props.src,'/Shaka_Transparent.png');
});

test('five products lead to a short logo and playback resumes with the next product',async t=>{
  const products=Array.from({length:7},(_,i)=>item('p'+i,'Chips '+i,{imageId:'photo'+i}));
  const f=await screen(t,products,false,{images:[]});
  const current=()=>f.ui.root.findByType('img').props.src;
  for(let i=0;i<5;i++){
    assert.equal(current(),'/api/product-images/photo'+i);
    await f.tick(8000);
  }
  assert.equal(current(),'/Shaka_Transparent.png');
  await f.tick(4000);
  assert.equal(current(),'/api/product-images/photo5');
  await f.tick(8000);
  assert.equal(current(),'/api/product-images/photo6');
});

test('all valid specials precede the usual rotation, even with mixed categories and identical prices',()=>{
  const items=[item('a','Jus'),item('b','Chips',{specialUntil:'manual'}),item('c','Eau',{specialUntil:2000}),
    item('d','Barre',{specialUntil:1000}),item('e','Café',{visible:false,specialUntil:'manual'}),
    item('f','C4',{quantity:0,specialUntil:'manual'}),item('g','Eau',{stockUnavailable:true,specialUntil:'manual'})];
  const ids=(now,enabled=true)=>Array.from(show(items,undefined,now,enabled),s=>s.product.id);
  assert.deepEqual(ids(1000),['b','c','a','d']);
  assert.deepEqual(ids(2000),['b','a','c','d']);
  assert.deepEqual(ids(1000,false),['a','b','c','d']);
});
test('the screensaver presents every special and price before the logo, then resumes and loops',async t=>{
  const items=[item('normal','Barre régulière',{imageId:'n'}),...Array.from({length:6},(_,i)=>item('p'+i,'Chips '+i,
      {imageId:'chips'+i,specialUntil:'manual',price:1.79,newUntil:Date.now()+20000}))];
  const f=await screen(t,items,false,{images:[]},new Set(['/api/product-images/chips3']));
  const name=()=>f.ui.root.findByProps({className:'showcase-name'}).children.join('');
  const badges=()=>f.ui.root.findAllByProps({'aria-label':'Promo'}).length;
  for(let i=0;i<6;i++){
    assert.equal(name(),'Chips '+i);
    assert.equal(badges(),1);
    assert.equal(f.ui.root.findByProps({className:'showcase-art'}).props.style.overflow,'visible');
    assert.doesNotMatch(JSON.stringify(f.ui.toJSON()),/Nouveau/);
    assert.equal(f.ui.root.findByProps({className:'showcase-price'}).children.join(''),new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'}).format(1.79));
    await f.tick(8000);
  }
  assert.equal(f.ui.root.findByType('img').props.src,'/Shaka_Transparent.png');
  await f.tick(4000);assert.equal(name(),'Barre régulière');assert.equal(badges(),0);
  await f.tick(8000);assert.equal(name(),'Chips 0');
});
test('the sale sticker takes priority until its deadline and never changes the price',async t=>{
  let now=500,fn;
  const {NewProductBadge}=loader(root,{},{},{Date:{now:()=>now},setTimeout:cb=>{fn=cb;return 1;},clearTimeout:()=>{}}).load('src/components/new-product-badge.tsx');
  let tree;
  const product={newUntil:2000,specialUntil:1000,price:1.95};
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(NewProductBadge,{product}));});
  t.after(()=>Renderer.act(()=>tree.unmount()));
  assert.equal(tree.root.findByType('span').props['aria-label'],'Promo');
  now=1000;await Renderer.act(async()=>fn());
  assert.match(JSON.stringify(tree.toJSON()),/Nouveau/);
  now=2000;await Renderer.act(async()=>fn());
  assert.equal(tree.toJSON(),null);assert.equal(product.price,1.95);
});

test('catalogue and screensaver show the chosen percentage only at the matching price',async t=>{
 const p=item('go','Go Gummy',{price:2.55,imageId:'go',specialDiscount:{regularCents:300,percent:15},specialUntil:'manual'});
 const f=await screen(t,[p],false,{images:[]});
 assert.equal(f.ui.root.findByProps({'aria-label':'Rabais de 15 %'}).children.join(''),'−15 %');
 assert.match(f.ui.root.findByType('del').children.join(''),/3,00/);
 assert.match(f.ui.root.findByProps({className:'showcase-price'}).children[0],/2,55/);
 const {NewProductBadge}=loader(root,{}).load('src/components/new-product-badge.tsx');
 let tree;
 await Renderer.act(async()=>{tree=Renderer.create(React.createElement(NewProductBadge,{product:p}));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 assert.equal(tree.root.findByType('span').children.join(''),'−15 %');
 await Renderer.act(async()=>tree.update(React.createElement(NewProductBadge,{product:{...p,price:3}})));
 assert.equal(tree.root.findByType('span').children.join(''),'PROMO');
 await Renderer.act(async()=>tree.update(React.createElement(NewProductBadge,{product:p,allowSpecial:false})));
 assert.equal(tree.toJSON(),null);
});
