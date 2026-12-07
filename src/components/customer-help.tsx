'use client';
import {RefundReaderPrompt} from './refund-reader-prompt';
import { CatalogCountdown } from './catalog-countdown';
import {useCallback,useEffect,useRef,useState} from 'react';
import {VirtualKeyboard} from './virtual-keyboard';
import {reportScreen} from '@/lib/report-screen';
import {CircleHelp} from 'lucide-react';
import {Button} from './ui/button';
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogTrigger} from './ui/dialog';
import {reportReasons,type ReportReason} from '@/lib/customer-report-reasons';

type Status='choose'|'sending'|'queued'|'sent'|'error';
type HelpProps = {inline?: boolean; prominent?: boolean; session?: string; onOpenChange?: (open: boolean) => void};
export function CustomerHelp({inline=false,prominent=false,session,onOpenChange}:HelpProps={}) {
  const [open,setOpen]=useState(false);
  const [english,setEnglish]=useState(false);
  const [reason,setReason]=useState<ReportReason>();
  const [status,setStatus]=useState<Status>('choose');
  const [refund,setRefund]=useState<{state:string;amount?:number;location?:string}>();
  const requestRefund=async (action:'terminal'|'status',report:string)=>{
    try{
      const response=await fetch('/api/customer-reports/refund',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,report}),signal:AbortSignal.timeout(55000)});
      const result=await response.json();
      if(id.current===report)setRefund(result);
    }catch{if(id.current===report)setRefund({state:'review'});}
  };
  useEffect(()=>{
    if(!open || !refund || !['pending','requested','processing'].includes(refund.state))return;
    const timer=setTimeout(()=>void requestRefund('status',id.current),3500);
    return ()=>clearTimeout(timer);
  },[open,refund]);
  const [comment,setComment]=useState('');
  const [contact,setContact]=useState('');
  const [keyboard,setKeyboard]=useState<'comment'|'contact'|null>(null);
  const address = contact.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
  const isPhone = /^\+?[0-9 ()-]+$/.test(address) && /^\d{7,15}$/.test(address.replace(/\D/g,''));
  const validContact = !address || isEmail || isPhone;
  // Fleet already stores private comments with the transaction evidence, including offline retries.
  const contactLine = address ? (isEmail ? 'Courriel : ' : 'Cellulaire : ') + address : '';
  const note = [comment.trim(), contactLine].filter(Boolean).join('\n\n');
  const close=useCallback(()=>{setOpen(false);onOpenChange?.(false);},[onOpenChange]);
  const trigger=useRef<HTMLButtonElement>(null);
  const screenshot=useRef<Promise<string|undefined>>();
  const context=useRef<string|undefined>(undefined);
  const id=useRef(''),sending=useRef(false);
  const locked=status==='sending'||status==='error';
  const done=status==='sent'||status==='queued';
  useEffect(()=>{
    if(!open || !done || refund && ['checking','pending','requested','processing'].includes(refund.state))return;
    const timer=setTimeout(close,12000);
    return ()=>clearTimeout(timer);
  },[open,done,close,refund]);

  function changeOpen(next:boolean){
    if(sending.current)return;
    if(next){
      setRefund(undefined);setComment('');setContact('');setKeyboard(null);
      screenshot.current=reportScreen();
      context.current=session || (typeof document!=='undefined' ? document.querySelector<HTMLElement>('[data-help-session]')?.dataset.helpSession : undefined);
      id.current=crypto.randomUUID();setStatus('choose');setReason(undefined);setEnglish(false);
    }
    setOpen(next);onOpenChange?.(next);
  }
  async function send(){
    if(!reason || !validContact || note.length>1000 || sending.current || done)return;
    sending.current=true;setStatus('sending');
    try {
      const image=await Promise.race([screenshot.current,new Promise<undefined>(resolve=>setTimeout(resolve,2500))]);
      const res=await fetch('/api/customer-reports',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:id.current,reason,session:context.current,comment:note||undefined,screenshot:image}),signal:AbortSignal.timeout(10000)});
      const result=await res.json();if(!res.ok || !result.ok)throw Error();
      setStatus(result.queued?'queued':'sent');
      if(!result.queued && reason==='no_item' && context.current && prominent){
        setRefund({state:'checking'});void requestRefund('terminal',id.current);
      }
    } catch {setStatus('error');}
    finally {sending.current=false;}
  }
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button ref={trigger} variant="outline" className={prominent
        ? "min-h-14 w-full max-w-lg whitespace-normal rounded-xl border-2 border-amber-300 bg-amber-300 px-5 py-3 text-xl font-bold text-slate-950 hover:bg-amber-200 hover:text-slate-950"
        : (inline ? "mt-2 text-foreground" : "mr-12") + " min-h-11 gap-2 px-4"}>
        <CircleHelp aria-hidden="true" size={19}/>
        {prominent ? <><span lang="fr-CA">Un problème ?</span> / <span lang="en-CA">Report a problem</span></> : 'Aide / Help'}
      </Button>
    </DialogTrigger>
    <DialogContent portalContainer={trigger.current?.closest<HTMLDialogElement>('dialog[open]')} lang={english?'en-CA':'fr-CA'} overlayClassName="report-overlay z-[180]" className="report-dialog sm:max-w-2xl z-[181] max-h-[94dvh] overflow-y-auto text-foreground">
      <div className="flex items-center justify-between gap-4 pr-8">
        <DialogTitle>{english?'Report a problem':'Signaler un problème'}</DialogTitle>
        <Button variant="outline" size="sm" disabled={status==='sending'} onClick={()=>setEnglish(!english)}>{english?'Français':'English'}</Button>
      </div>
      {open && <CatalogCountdown key={refund?.state==='pending'?'reader':'report'} onExpire={close}/>}
      <DialogDescription>{done
        ? english?'Reference '+id.current.slice(0,8).toUpperCase():'Référence '+id.current.slice(0,8).toUpperCase()
        : english?'What happened at this machine?':'Quel problème avez-vous rencontré sur cette machine ?'}</DialogDescription>
      {done ? <><p role="status">{status==='sent'
        ? english?'Thank you. Shaka has received your report.':'Merci. Shaka a reçu votre signalement.'
        : english?'Saved on this machine. Your report will be sent when the connection returns.':'Votre signalement est enregistré sur cette machine. Il sera transmis dès que la connexion le permettra.'}</p>
        {refund?.state==='pending' && Number(refund.amount)>0?<RefundReaderPrompt amount={refund.amount!} location={refund.location}/>:refund&&<p role="status" className="rounded-lg border p-3 text-lg font-semibold">{
          refund.state==='refunded'?'Remboursement confirmé / Refund confirmed · '+((refund.amount||0)/100).toFixed(2)+' $':
          refund.state==='transferred'?'Virement Interac déjà inscrit / Interac e-Transfer already recorded':
          refund.state==='no_balance'?'Aucun montant à rembourser / No amount due':
          ['checking','processing','requested'].includes(refund.state)?'Vérification du remboursement… / Checking your refund…':
          'Shaka vérifiera votre remboursement. / Shaka will review your refund.'}</p>}
        <Button onClick={close}>{english?'Close':'Fermer'}</Button></>
      : <><fieldset disabled={locked} className="grid gap-2">
          <legend className="sr-only">{english?'Select a problem':'Choisir un motif'}</legend>
          {(Object.keys(reportReasons) as ReportReason[]).map(key=><label key={key} className={'flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 '+(reason===key?'border-primary bg-accent':'')}>
            <input type="radio" name="customer-help-reason" checked={reason===key} onChange={()=>{
              setReason(key);setStatus('choose');
            }}/>{reportReasons[key][english?1:0]}</label>)}
        </fieldset>
        <div className="grid gap-2">
          <label htmlFor={'comment-'+id.current}>{english?'What happened? (optional)':'Que s’est-il passé ? (facultatif)'}</label>
          <textarea id={'comment-'+id.current} rows={2} maxLength={1000} value={comment} disabled={locked}
            className="w-full rounded-md border bg-background p-2" onFocus={()=>setKeyboard('comment')} onChange={e=>setComment(e.target.value.slice(0,1000))}/>
          <label htmlFor={'contact-'+id.current}>{english?'Cell number or email for follow-up (optional)':'Cellulaire ou courriel pour le suivi (facultatif)'}</label>
          <input id={'contact-'+id.current} type="text" autoComplete="off" autoCapitalize="none" spellCheck={false}
            value={contact} maxLength={254} disabled={locked} aria-invalid={!validContact}
            className="min-h-11 w-full rounded-md border bg-background px-3" onFocus={()=>setKeyboard('contact')}
            onChange={event=>setContact(event.target.value.slice(0,254))}/>
          {!validContact && <p className="text-sm">{english?'Enter a valid cell number or email.':'Entrez un numéro de cellulaire ou un courriel valide.'}</p>}
          {note.length>1000 && <p role="alert">{english?'Shorten your comment to include your contact details.':'Raccourcissez votre commentaire pour inclure vos coordonnées.'}</p>}
          {keyboard && !locked && <><div className="[&_button]:min-w-0 [&_button]:h-10">
            <VirtualKeyboard key={keyboard} emailMode={keyboard==='contact'} value={keyboard==='contact'?contact:comment}
              onChange={v=>keyboard==='contact'?setContact(v.slice(0,254)):setComment(v.slice(0,1000))}/></div>
            <Button variant="outline" onClick={()=>setKeyboard(null)}>{english?'Hide keyboard':'Masquer le clavier'}</Button></>}
        </div>
        {status==='error'&&<p role="alert">{english?'Confirmation unavailable. You can retry or email Shaka.':'Confirmation indisponible. Vous pouvez réessayer ou écrire à Shaka.'}</p>}
        <Button disabled={status==='sending'||!reason||!validContact||note.length>1000} onClick={()=>void send()}>{status==='sending'
          ? english?'Sending…':'Envoi en cours…' : reason==='no_item' && prominent && context.current ? (english?'Send and check my refund':'Envoyer et vérifier mon remboursement') : english?'Send report':'Envoyer le signalement'}</Button></>}
      <p className="text-sm text-muted-foreground"><span lang="fr-CA">Vous pouvez aussi nous écrire.</span>{' '}
        <span lang="en-CA">You can also email us.</span>{' '}<strong>info@shakadistribution.ca</strong></p>
    </DialogContent>
  </Dialog>;
}
