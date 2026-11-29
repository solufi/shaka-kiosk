import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import type {ReportReason} from './customer-report-reasons';

type Entry = {id:string; reason:ReportReason; at:number; machine:string; session?:string};
const state = globalThis as typeof globalThis & {shakaHelpFlush?:Promise<void>};
const machineId = () => process.env.MACHINE_ID || process.env.NEXT_PUBLIC_MACHINE_ID;
const directory = () => path.join(process.env.HOME || os.homedir(), '.shaka-cache', 'customer-reports');
const filename = (id:string) => path.join(directory(), id+'.json');
export const isQueued = (id:string) => fs.existsSync(filename(id));

export function queueReport(id:string,reason:ReportReason,session?:string) {
  const machine=machineId();
  if (!machine || !process.env.AGENT_TOKEN) throw Error('Machine identity unavailable');
  fs.mkdirSync(directory(),{recursive:true,mode:0o700});
  if (isQueued(id)) {
    const previous:Entry=JSON.parse(fs.readFileSync(filename(id),'utf8'));
    if(previous.reason!==reason || previous.machine!==machine) throw Error('Report identity conflict');
    return;
  }
  const temp=path.join(directory(),randomUUID()+'.tmp');
  try {
    fs.writeFileSync(temp,JSON.stringify({id,reason,machine,session,at:Date.now()}),{mode:0o600,flush:true});
    fs.renameSync(temp,filename(id));
  } finally { if(fs.existsSync(temp))fs.unlinkSync(temp); }
}

async function deliver() {
  if(!fs.existsSync(directory()))return;
  const machine=machineId(), token=process.env.AGENT_TOKEN;
  if(!machine||!token)return;
  const url=new URL('/api/agent/customer-reports',process.env.FLEET_URL || process.env.NEXT_PUBLIC_FLEET_URL || 'https://fleet.shakadistribution.ca');
  const files=fs.readdirSync(directory()).filter(name=>name.endsWith('.json'));
  const entries=files.map(file=>JSON.parse(fs.readFileSync(path.join(directory(),file),'utf8')) as Entry)
    .filter(entry=>entry.machine===machine).sort((a,b)=>a.at-b.at);
  for(const entry of entries.slice(0,12)){
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{'Content-Type':'application/json','x-machine-id':machine,'x-agent-token':token},body:JSON.stringify(entry)});
    if(!response.ok)return;
    const ack=await response.json();
    if(ack.ok!==true || ack.id!==entry.id)return;
    fs.unlinkSync(filename(entry.id));
  }
}

export function flushReports() {
  if(!state.shakaHelpFlush)state.shakaHelpFlush=deliver().catch(()=>{
    // The persisted reports will be retried by the display on its next heartbeat.
  }).finally(()=>{delete state.shakaHelpFlush;});
  return state.shakaHelpFlush;
}
