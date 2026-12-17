'use client';
import {useState} from 'react';
import {PickupPreview} from './pickup-preview';
import { AlertTriangle, ArrowUp, CheckCircle } from 'lucide-react';
import { doorSteps, type DoorStep } from '@/lib/fridge-instructions';

type PickupItem = { productId: string; name: string; qty: number };

export function FridgeDoorPrompt({ phase, items = [], sessionId, reopenState, showPaymentNotice = false }: {
  phase: DoorStep;
  items?: PickupItem[];
  sessionId?: string;
  reopenState?: string;
  showPaymentNotice?: boolean;
}) {
  const closed = phase === 'closed' || phase === 'customer_received';
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState<'idle' | 'sending' | 'requested' | 'error'>('idle');
  const retryPhase = !!sessionId && (phase === 'customer_pickup' || phase === 'awaiting_open');
  const retryPending = retry === 'sending' || reopenState === 'requested' || reopenState === 'pulsing';
  async function reopen() {
    if (!retryPhase || sending || reopenState !== 'available' || retry === 'sending' || retry === 'requested') return;
    setRetry('sending');
    try {
      const response = await fetch('/api/machine/fridge/reopen', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({sessionId}), signal: AbortSignal.timeout(6000),
      });
      if (!response.ok || !(await response.json()).ok) throw Error();
      setRetry('requested');
    } catch { setRetry('error'); }
  }
  async function confirm(received: boolean) {
    if (!sessionId || sending || retryPending) return;
    setSending(true);
    setError(false);
    try {
      const response = await fetch('/api/machine/fridge/confirm-pickup', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({sessionId,received}), signal: AbortSignal.timeout(6000),
      });
      if (!response.ok || !(await response.json()).ok) throw Error();
    } catch {
      setSending(false);
      setError(true);
    }
  }
  const problem = phase === 'unknown' || phase === 'unopened';
  const pickup = !closed && !problem;
  const quantity = items.reduce((total, item) => total + item.qty, 0);
  const notice = pickup && showPaymentNotice && !!sessionId && quantity > 0;
  const ResultIcon = closed ? CheckCircle : AlertTriangle;
  const color = pickup ? 'text-sky-300' : closed ? 'text-emerald-300' : 'text-amber-300';
  const closeInstruction = notice && quantity === 1
    ? ['Prenez cet article, puis refermez fermement la porte.', 'Take this item, then close the door firmly.']
    : doorSteps.awaiting_close;
  const [fr, en] = phase === 'awaiting_close' || phase === 'customer_pickup' ? closeInstruction : doorSteps[phase];

  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-pickup={pickup || undefined} data-payment-notice={notice || undefined} data-confirm-pickup={phase === 'customer_pickup' || undefined} className="pickup-prompt mx-auto grid w-full min-w-0 justify-items-center gap-3 rounded-2xl bg-slate-950 px-4 py-4 text-center text-white sm:px-8">
      {sessionId && !sending && ['unlocking','awaiting_open','awaiting_close','customer_pickup'].includes(phase) &&
        <PickupPreview key={sessionId} sessionId={sessionId}/>}
      {pickup && phase!=='customer_pickup' && <div className="pickup-fridge" data-awaiting-close={phase === 'awaiting_close' || undefined} aria-hidden="true"><div className="pickup-compartment"><span className="pickup-bottle"/><span className="pickup-door"/></div><div className="pickup-base"/></div>}
      {pickup ? (
        <div className="pickup-heading text-sky-300">
          <ArrowUp aria-hidden="true" className="pickup-arrow" strokeWidth={3.5}/>
          <div className="min-w-0 text-center font-bold">
            <p lang="fr-CA" className="pickup-heading-fr">Frigo du haut</p>
            <p lang="en-CA" className="pickup-heading-en">Upper fridge</p>
          </div>
          <ArrowUp aria-hidden="true" className="pickup-arrow" strokeWidth={3.5}/>
        </div>
      ) : <ResultIcon aria-hidden="true" className={'h-12 w-12 sm:h-16 sm:w-16 '+color} strokeWidth={3}/>}
      {notice && (
        <div className="pickup-limit font-bold text-amber-300">
          <span lang="fr-CA">{quantity === 1 ? 'Un seul article' : `${quantity} articles seulement`}</span>
          {' / '}
          <span lang="en-CA">{quantity === 1 ? '1 item only' : `${quantity} items only`}</span>
        </div>
      )}
      {pickup && items.length > 0 && (
        <ul aria-label="Articles à prendre / Items to take" className="pickup-items w-full space-y-1 overflow-y-auto rounded-xl bg-slate-800 px-3 py-2 font-bold leading-tight">
          {items.map(item => <li key={item.productId} className="break-words">{item.qty} × {item.name}</li>)}
        </ul>
      )}
      <div>
        <p lang="fr-CA" className="pickup-action-fr text-balance font-bold leading-tight">{fr}</p>
        <p lang="en-CA" className="pickup-action-en mt-1 text-balance font-medium leading-tight text-slate-200">{en}</p>
      </div>
      {notice && (
        <div className="pickup-notice w-full rounded-xl border border-amber-400/60 bg-amber-400/10 text-balance text-amber-100">
          <p lang="fr-CA"><strong>Prendre volontairement un article sans le payer est un vol.</strong> Tout vol confirmé sera signalé à l’administration du site.</p>
          <p lang="en-CA" className="mt-1"><strong>Deliberately taking an item without paying is theft.</strong> Confirmed thefts will be reported to site management.</p>
        </div>
      )}
      {retryPhase && !sending && <>
        {reopenState === 'available' && retry !== 'requested' &&
          <div className="grid justify-items-center gap-1">
            <p>Gardez une main sur la poignée. / Keep one hand on the handle.</p>
            <button type="button" disabled={retryPending} onClick={() => void reopen()}
            className="rounded-xl border-2 border-amber-300 bg-amber-300 px-6 py-3 text-xl font-bold text-slate-950">
            <span lang="fr-CA">Réouvrir le frigo</span> / <span lang="en-CA">Reopen fridge</span>
            </button>
          </div>}
        {reopenState === 'failed' || retry === 'error' ?
          <p role="alert">Réouverture non confirmée. / Reopening unconfirmed.</p> :
          (retry === 'requested' || retryPending || reopenState === 'spent') &&
          <p>Tirez la poignée au déclic. / Pull the handle when it clicks.</p>}
      </>}
      {phase === 'customer_pickup' && sessionId && <div className="pickup-controls grid w-full max-w-3xl gap-2">
        <button type="button" disabled={sending || retryPending} onClick={()=>void confirm(true)} className="rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">
          <span lang="fr-CA" className="block text-2xl">J’ai tout reçu et refermé la porte</span>
          <span lang="en-CA" className="block text-xl">I received all my items and closed the door</span>
        </button>
        <button type="button" disabled={sending || retryPending} onClick={()=>void confirm(false)} className="rounded-lg border-2 border-white px-4 py-2 font-semibold text-white">
          <span lang="fr-CA" className="block text-xl">Il me manque un article</span>
          <span lang="en-CA" className="block text-lg">I’m missing an item</span>
        </button>
        {error && <p role="alert">Réessayez de confirmer. / Please try confirming again.</p>}
      </div>}
      {pickup && phase !== 'customer_pickup' && phase !== 'awaiting_close' && <div className="pickup-followup font-semibold leading-tight text-slate-200">
        <p lang="fr-CA">{closeInstruction[0]}</p>
        <p lang="en-CA">{closeInstruction[1]}</p>
      </div>}
    </div>
  );
}
