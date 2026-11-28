import {CheckCircle,DoorClosed,DoorOpen,AlertTriangle,ArrowLeftToLine} from 'lucide-react';
import {doorSteps,type DoorStep} from '@/lib/fridge-instructions';

export function FridgeDoorPrompt({phase}:{phase:DoorStep}){
  const closed=phase==='closed',closing=phase==='awaiting_close',problem=phase==='unknown';
  const color=closed?'text-emerald-300':closing||problem?'text-amber-300':'text-sky-300';
  const Icon=closed?DoorClosed:problem?AlertTriangle:DoorOpen;
  const Badge=closed?CheckCircle:ArrowLeftToLine;
  return <div role="status" aria-live="polite" aria-atomic="true" className="mx-auto grid w-full max-w-3xl justify-items-center gap-3 rounded-2xl bg-slate-950 px-5 py-5 text-center text-white sm:gap-5 sm:px-8">
    <span aria-hidden="true" className={'relative '+color}><Icon className="h-20 w-20 sm:h-24 sm:w-24" strokeWidth={1.8}/>{(closed||closing)&&<Badge className="absolute -bottom-1 -right-3 h-9 w-9 rounded-full bg-slate-950 p-1" strokeWidth={3}/>}</span>
    <p lang="fr-CA" className={'text-balance text-3xl font-bold leading-tight sm:text-4xl '+color}>{doorSteps[phase][0]}</p>
    <p lang="en-CA" className="text-balance text-xl font-semibold leading-snug sm:text-2xl">{doorSteps[phase][1]}</p>
  </div>;
}
