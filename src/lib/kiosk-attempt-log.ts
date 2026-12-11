// Admin simulations run in the screen service, independently of the GPIO agent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
type Stage='screen_start'|'screen_offline'|'practice_start'|'practice_ok'|'practice_failed'|'test_reader_start'|'test_reader_approved'|'test_reader_declined'|'test_reader_canceled'|'test_reader_error'|'screen_refused'|'promo_failure';
const machine=()=>process.env.MACHINE_ID||process.env.NEXT_PUBLIC_MACHINE_ID;
const folder=(id:string)=>path.join(process.env.HOME||os.homedir(),'.shaka-cache','attempt-steps',encodeURIComponent(id));
export function recordAttempt(session:string,stage:Stage,detail:string){
  const identity=machine();
  if(!identity)return;
  try{
    const dir=folder(identity);
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const id=createHash('sha256').update([identity,session,stage].join('\0')).digest('hex').slice(0,32);
    const row={id,session,stage,at:Date.now(),detail:detail.slice(0,350)};
    const filename=path.join(dir,id+'.json');
    if(fs.existsSync(filename))return;
    const temp=path.join(dir,randomUUID()+'.tmp');
    fs.writeFileSync(temp,JSON.stringify(row),{mode:0o600,flush:true});fs.renameSync(temp,filename);
  }catch{console.warn('[history] Écriture du journal local indisponible');}
}
const state=globalThis as typeof globalThis & {pendingAttemptUpload?:Promise<void>};
async function upload(){
  const identity=machine(),token=process.env.AGENT_TOKEN;
  if(!identity||!token||!fs.existsSync(folder(identity)))return;
  const dir=folder(identity);
  const cutoff=Date.now()-30*86400000;
  const pending:{file:string;row:{id:string;session:string;stage:Stage;detail:string;at:number}}[]=[];
  for(const file of fs.readdirSync(dir)){
    if(!/^[a-f0-9]{32}\.json$/.test(file))continue;
    const name=path.join(dir,file);
    try{
      const row=JSON.parse(fs.readFileSync(name,'utf8'));
      if(!Number.isSafeInteger(row?.at)||row.id+'.json'!==file||typeof row.session!=='string'||typeof row.detail!=='string')continue;
      if(row.at<cutoff){fs.unlinkSync(name);continue;}
      pending.push({file,row});
    }catch{continue;}
  }
  const batch=pending.sort((a,b)=>a.row.at-b.row.at).slice(0,25);
  if(!batch.length)return;
  const steps=batch.map(entry=>entry.row);
  const url=new URL('/api/machines/'+encodeURIComponent(identity)+'/history',process.env.FLEET_URL||process.env.NEXT_PUBLIC_FLEET_URL||'https://fleet.shakadistribution.ca');
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),headers:{'Content-Type':'application/json','x-machine-id':identity,'x-agent-token':token},body:JSON.stringify({transactionSteps:steps})});
  if(!response.ok||(await response.json()).traceProtocol!==1)return;
  for(const entry of batch)fs.rmSync(path.join(dir,entry.file),{force:true});
}
export function flushAttempts(){
  return state.pendingAttemptUpload??=upload().catch(()=>{}).finally(()=>{delete state.pendingAttemptUpload;});
}
