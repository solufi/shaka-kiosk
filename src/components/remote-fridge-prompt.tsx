'use client';
import {useEffect,useState} from 'react';
import {doorSteps,type DoorStep} from '@/lib/fridge-instructions';
import {FridgeDoorPrompt} from './fridge-door-prompt';
import {SupportContact} from './support-contact';

export function RemoteFridgePrompt(){
  const [phase,setPhase]=useState<DoorStep|null>(null);
  useEffect(()=>{
    let active=true,timer:ReturnType<typeof setTimeout>,last:DoorStep|null=null,lastSeen=0;
    async function poll(){
      try{
        const r=await fetch('/api/machine/fridge/guidance',{cache:'no-store',signal:AbortSignal.timeout(3500)});
        if(!r.ok)throw Error();
        const d=await r.json();
        if(d.ok!==true)throw Error();
        lastSeen=Date.now();
        last=typeof d.phase==='string' && Object.hasOwn(doorSteps,d.phase)?d.phase:null;
      }catch{last=last&&last!=='closed'&&Date.now()-lastSeen<12000?'unknown':null;}
      if(!active)return;
      setPhase(last);
      timer=setTimeout(poll,last?550:1800);
    }
    void poll();
    return ()=>{active=false;clearTimeout(timer);};
  },[]);
  if(!phase)return null;
  return <div className="fixed inset-0 z-[110] grid place-items-center overflow-y-auto bg-slate-950/95 p-3"><div className="w-full text-center text-white"><FridgeDoorPrompt phase={phase}/>{(phase==='unknown'||phase==='unopened')&&<SupportContact/>}</div></div>;
}
