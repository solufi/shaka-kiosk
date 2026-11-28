import { AlertTriangle, ArrowUp, CheckCircle } from 'lucide-react';
import { doorSteps, type DoorStep } from '@/lib/fridge-instructions';

type PickupItem = { productId: string; name: string; qty: number };

export function FridgeDoorPrompt({ phase, items = [] }: { phase: DoorStep; items?: PickupItem[] }) {
  const closed = phase === 'closed';
  const problem = phase === 'unknown' || phase === 'unopened';
  const pickup = !closed && !problem;
  const Icon = pickup ? ArrowUp : closed ? CheckCircle : AlertTriangle;
  const color = pickup ? 'text-sky-300' : closed ? 'text-emerald-300' : 'text-amber-300';
  const [fr, en] = doorSteps[phase];

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="mx-auto grid w-full max-w-4xl min-w-0 justify-items-center gap-3 rounded-2xl bg-slate-950 px-4 py-4 text-center text-white sm:px-8">
      <div className={'flex items-center justify-center gap-3 ' + color}>
        <Icon aria-hidden="true" className="h-16 w-16 shrink-0 sm:h-20 sm:w-20" strokeWidth={3}/>
        {pickup && <div className="text-left font-bold leading-none">
          <p lang="fr-CA" className="text-3xl sm:text-5xl">Frigo du haut</p>
          <p lang="en-CA" className="mt-1 text-xl sm:text-2xl">Upper fridge</p>
        </div>}
      </div>
      {pickup && items.length > 0 && (
        <ul aria-label="Articles à prendre / Items to take" className="max-h-[28vh] w-full space-y-1 overflow-y-auto rounded-xl bg-slate-800 px-3 py-2 text-3xl font-bold leading-tight sm:text-4xl">
          {items.map(item => <li key={item.productId} className="break-words">{item.qty} × {item.name}</li>)}
        </ul>
      )}
      <div>
        <p lang="fr-CA" className="text-balance text-2xl font-bold leading-tight sm:text-4xl">{fr}</p>
        <p lang="en-CA" className="mt-1 text-balance text-xl font-medium leading-tight text-slate-200 sm:text-2xl">{en}</p>
      </div>
      {pickup && phase !== 'awaiting_close' && <div className="text-lg font-semibold leading-tight text-slate-200 sm:text-xl">
        <p lang="fr-CA">Prenez votre sélection, puis refermez la porte.</p>
        <p lang="en-CA">Take your selection, then close the door.</p>
      </div>}
    </div>
  );
}
