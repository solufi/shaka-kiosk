'use client';

import {useRef, useState} from 'react';
import {Star} from 'lucide-react';

export function PurchaseRating({base, session, simulation}:{base:string; session:string; simulation:boolean}) {
  const [stars,setStars] = useState(0);
  const [status,setStatus] = useState<'ready'|'sending'|'saved'|'error'>('ready');
  const sending = useRef(false);
  async function rate(value:number) {
    if (sending.current || status==='saved') return;
    sending.current=true;
    setStars(value);
    setStatus('sending');
    try {
      if (!simulation) {
        const response=await fetch(base+'/purchase/rating',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({sessionId:session,stars:value}),keepalive:true,signal:AbortSignal.timeout(7000)});
        const result=await response.json();
        if (!response.ok || !result.ok || !Number.isInteger(result.stars) || result.stars<1 || result.stars>5) throw Error();
        setStars(result.stars);
      }
      setStatus('saved');
    } catch {setStatus('error');} finally {sending.current=false;}
  }
  return <section aria-label="Avis sur le distributeur / Rate the machine" className="w-full border-y border-slate-700 py-4 text-left">
    <h3 className="text-2xl font-bold">Comment avez-vous trouvé le distributeur&nbsp;?</h3>
    <p lang="en" className="text-slate-300">How was your experience using this machine?</p>
    <div className="my-3 flex justify-center gap-2">{[1,2,3,4,5].map(n=><button key={n} type="button" disabled={status==='sending'||status==='saved'} aria-label={n+' sur 5 / '+n+' out of 5'} aria-pressed={n===stars}
      className="flex h-14 w-14 items-center justify-center rounded-xl border border-slate-500 bg-slate-800 text-amber-300" onClick={()=>void rate(n)}>
      <Star size={36} fill={n<=stars?'currentColor':'none'}/></button>)}</div>
    <p role="status" className="text-center text-sm leading-snug text-slate-300">{status==='saved'?<>Merci pour votre avis&nbsp;! {stars}/5<br/>Thank you for your feedback!</>:
      status==='error'?<>Envoi non confirmé. Touchez une étoile pour réessayer.<br/>Rating unconfirmed. Tap a star to retry.</>:
      status==='sending'?<>Enregistrement… / Saving…</>:<>Touchez une étoile pour donner votre avis (facultatif).<br/>Tap a star to rate your experience (optional).</>}</p>
  </section>;
}
