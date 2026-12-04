const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {loader}=require('./loader.cjs');
test('offline help survives a kiosk restart and retries with the same machine and report identity',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kiosk-help-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const env={HOME:dir,MACHINE_ID:'station',AGENT_TOKEN:'test',FLEET_URL:'https://test.invalid'};
 const id=crypto.randomUUID(),calls=[];
 let online=false, evidenceVersion;
 const fresh=()=>loader(process.cwd(),env,{}, {Response,fetch:async(url,options)=>{
   assert.equal(new URL(url).pathname,'/api/agent/customer-reports');
   assert.equal(options.headers['x-machine-id'],'station');assert.equal(options.headers['x-agent-token'],'test');
   calls.push(JSON.parse(options.body));
   if(!online)throw Error('offline');
   return Response.json({ok:true,id,evidenceVersion});
 }}).load('src/app/api/customer-reports/route.ts');
 const req=(host='localhost:3000')=>new Request('http://localhost:3000/api/customer-reports',{method:'POST',headers:{host},body:JSON.stringify({id,reason:'payment',comment:' Article coincé ',screenshot:'/9j/2Q==',machine:'wrong',session:'sess-test'})});
 const route=fresh();
 assert.equal((await route.POST(req('bad.invalid'))).status,403);
 assert.equal((await route.POST(req())).status,202);
 assert.equal((await route.POST(req())).status,202);
 online=true;
 const restarted=fresh();await restarted.PUT(req());
 assert.equal(fs.readdirSync(path.join(dir,'.shaka-cache','customer-reports')).length,1);
 evidenceVersion=1;await restarted.PUT(req());await restarted.PUT(req());
 assert.equal(calls.length,4);assert.ok(calls.every(x=>x.comment==='Article coincé'&&x.screenshot==='/9j/2Q=='&&x.session==='sess-test'&&x.id===id&&x.machine==='station'&&x.at===calls[0].at));
 assert.equal(fs.readdirSync(path.join(dir,'.shaka-cache','customer-reports')).length,0);
});

test('client can select a reason in either language; an offline report is identified as queued',async t=>{
 const React=require('react'),Renderer=require('react-test-renderer');
 const wrapper=tag=>({children,...props})=>React.createElement(tag,props,children);
 const calls=[],stubs={'@/lib/report-screen':{reportScreen:async()=>'/9j/2Q=='},'lucide-react':{CircleHelp:()=>null},'./ui/button':{Button:wrapper('button')},
  './ui/dialog':Object.fromEntries(['Dialog','DialogContent','DialogDescription','DialogTitle','DialogTrigger'].map(tag=>[tag,wrapper(tag)]))};
 const x=loader(process.cwd(),{},stubs,{fetch:async(url,opts)=>{calls.push([url,JSON.parse(opts.body)]);return Response.json({ok:true,queued:true},{status:202});}});
 const {CustomerHelp}=x.load('src/components/customer-help.tsx');
 let tree;await Renderer.act(async()=>{tree=Renderer.create(React.createElement(CustomerHelp));});
 t.after(()=>Renderer.act(()=>tree.unmount()));
 await Renderer.act(async()=>tree.root.findByType('Dialog').props.onOpenChange(true));
 const byText=txt=>tree.root.findAllByType('button').find(n=>n.children.includes(txt));
 assert.equal(byText('Envoyer le signalement').props.disabled,true);
 await Renderer.act(async()=>byText('English').props.onClick());
 const choices=tree.root.findAllByType('label').filter(n=>n.findAllByType('input').length);assert.equal(choices.length,7);
 const payment=choices.find(n=>n.children.includes('I can’t complete my payment'));
 await Renderer.act(async()=>payment.findByType('input').props.onChange());
 await Renderer.act(async()=>tree.root.findByType('textarea').props.onChange({target:{value:'Stuck on payment'}}));
 await Renderer.act(async()=>byText('Send report').props.onClick());
 assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/customer-reports');assert.equal(calls[0][1].reason,'payment');assert.equal(calls[0][1].comment,'Stuck on payment');assert.equal(calls[0][1].screenshot,'/9j/2Q==');
 assert.match(tree.root.findByProps({role:'status'}).children.join(''),/Saved on this machine/);
});
