'use client';
import { CatalogCountdown } from './catalog-countdown';
import {useEffect,useState} from 'react';
import {doorSteps,type DoorStep} from '@/lib/fridge-instructions';
import {FridgeDoorPrompt} from './fridge-door-prompt';
import {SupportContact} from './support-contact';

export function RemoteFridgePrompt(){
  const [phase,setPhase]=useState<DoorStep|null>(null);
  const [dismissed,setDismissed]=useState(false);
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
      if(!last)setDismissed(false);
      setPhase(last);
      timer=setTimeout(poll,last?550:1800);
    }
    void poll();
    return ()=>{active=false;clearTimeout(timer);};
  },[]);
  if(!phase || dismissed)return null;
  return <div className="pickup-screen z-[110]"><div className="pickup-screen-content"><CatalogCountdown onExpire={()=>setDismissed(true)}/><FridgeDoorPrompt phase={phase}/>{(phase==='unknown'||phase==='unopened')&&<SupportContact/>}</div></div>;
}
