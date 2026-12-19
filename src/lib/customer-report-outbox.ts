import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import type {ReportReason,ReportEvidence} from './customer-report-reasons';

type Entry = ReportEvidence & {id:string; reason:ReportReason; at:number; machine:string; session?:string};
const state = globalThis as typeof globalThis & {shakaHelpFlush?:Promise<void>};
const machineId = () => process.env.MACHINE_ID || process.env.NEXT_PUBLIC_MACHINE_ID;
const directory = () => path.join(process.env.HOME || os.homedir(), '.shaka-cache', 'customer-reports');
const filename = (id:string) => path.join(directory(), id+'.json');
export const isQueued = (id:string) => fs.existsSync(filename(id));

export function queueReport(id:string,reason:ReportReason,session?:string,evidence:ReportEvidence={}) {
  const machine=machineId();
  if (!machine || !process.env.AGENT_TOKEN) throw Error('Machine identity unavailable');
  fs.mkdirSync(directory(),{recursive:true,mode:0o700});
  if (isQueued(id)) {
    const previous:Entry=JSON.parse(fs.readFileSync(filename(id),'utf8'));
    if(previous.reason!==reason || previous.machine!==machine || previous.session!==session ||
       previous.withoutContact!==evidence.withoutContact || previous.contact?.channel!==evidence.contact?.channel || previous.contact?.value!==evidence.contact?.value) throw Error('Report identity conflict');
    return;
  }
  const temp=path.join(directory(),randomUUID()+'.tmp');
  try {
    fs.writeFileSync(temp,JSON.stringify({id,reason,machine,session,...evidence,at:Date.now()}),{mode:0o600,flush:true});
    fs.renameSync(temp,filename(id));
  } finally { if(fs.existsSync(temp))fs.unlinkSync(temp); }
}

async function deliver() {
  if(!fs.existsSync(directory()))return;
  const machine=machineId(), token=process.env.AGENT_TOKEN;
  if(!machine||!token)return;
  const url=new URL('/api/agent/customer-reports',process.env.FLEET_URL || process.env.NEXT_PUBLIC_FLEET_URL || 'https://fleet.shakadistribution.ca');
  const files=fs.readdirSync(directory()).filter(name=>name.endsWith('.json'))
    .map(name=>({name,mtime:fs.statSync(path.join(directory(),name)).mtimeMs}))
    .sort((a,b)=>a.mtime-b.mtime);
  let processed=0;
  for(const file of files){
    const entry:Entry=JSON.parse(fs.readFileSync(path.join(directory(),file.name),'utf8'));
    if(entry.machine!==machine)continue;
    if(++processed>12)break;
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{'Content-Type':'application/json','x-machine-id':machine,'x-agent-token':token},body:JSON.stringify(entry)});
    if(!response.ok)return;
    const ack=await response.json();
    if(ack.ok!==true || ack.id!==entry.id)return;
    if((entry.comment || entry.screenshot) && ack.evidenceVersion!==1)continue;
    if((entry.contact || entry.withoutContact) && ack.contactVersion!==1)continue;
    fs.unlinkSync(filename(entry.id));
  }
}

export function flushReports() {
  if(!state.shakaHelpFlush)state.shakaHelpFlush=deliver().catch(()=>{
    // The persisted reports will be retried by the display on its next heartbeat.
  }).finally(()=>{delete state.shakaHelpFlush;});
  return state.shakaHelpFlush;
}
