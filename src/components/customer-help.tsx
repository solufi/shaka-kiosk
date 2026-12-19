'use client';
import {RefundReaderPrompt} from './refund-reader-prompt';
import { CatalogCountdown } from './catalog-countdown';
import {useCallback,useEffect,useRef,useState} from 'react';
import {VirtualKeyboard} from './virtual-keyboard';
import {reportScreen} from '@/lib/report-screen';
import {CircleHelp} from 'lucide-react';
import {Button} from './ui/button';
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogTrigger} from './ui/dialog';
import {reportReasons,validReportContact,type ReportReason,type ReportContact} from '@/lib/customer-report-reasons';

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
  const [channel,setChannel]=useState<ReportContact['channel']|'none'>();
  const contactInput=useRef<HTMLInputElement>(null);
  const recipient=channel && channel!=='none' ? {channel,value:contact.trim()} : undefined;
  const validContact=channel==='none' || validReportContact(recipient);
  const followUp=channel==='sms'
    ? english?'We’ll contact you shortly by text message.':'Nous vous contacterons rapidement par SMS.'
    : english?'We’ll contact you shortly by email.':'Nous vous contacterons rapidement par courriel.';
  function selectChannel(next:ReportContact['channel']|'none'){
    if(channel!==next)setContact('');
    setChannel(next);setKeyboard(next==='none'?null:'contact');
  }
  useEffect(()=>{
    if(keyboard==='contact')contactInput.current?.focus();
  },[keyboard,channel]);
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
      setChannel(undefined);setRefund(undefined);setComment('');setContact('');setKeyboard(null);
      screenshot.current=reportScreen();
      context.current=session || (typeof document!=='undefined' ? document.querySelector<HTMLElement>('[data-help-session]')?.dataset.helpSession : undefined);
      id.current=crypto.randomUUID();setStatus('choose');setReason(undefined);setEnglish(false);
    }
    setOpen(next);onOpenChange?.(next);
  }
  async function send(){
    if(!reason || !validContact || sending.current || done)return;
    sending.current=true;setStatus('sending');
    try {
      const image=await Promise.race([screenshot.current,new Promise<undefined>(resolve=>setTimeout(resolve,2500))]);
      const res=await fetch('/api/customer-reports',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:id.current,reason,session:context.current,comment:comment.trim()||undefined,contact:recipient,withoutContact:channel==='none'?true:undefined,screenshot:image}),signal:AbortSignal.timeout(10000)});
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
        : reason ? reportReasons[reason][english?1:0]
        : english?'What happened at this machine?':'Quel problème avez-vous rencontré sur cette machine ?'}</DialogDescription>
      {done ? <><p role="status">{status==='sent'
        ? english?'Thank you. Shaka has received your report.':'Merci. Shaka a reçu votre signalement.'
        : english?'Saved on this machine. Your report will be sent when the connection returns.':'Votre signalement est enregistré sur cette machine. Il sera transmis dès que la connexion le permettra.'}</p>
        {recipient && <p className="rounded-xl bg-accent p-3 font-semibold">{status==='queued'
          ? english?'Once we receive your report, we’ll contact you shortly by '+(channel==='sms'?'text message.':'email.')
            :'Dès réception du signalement, nous vous contacterons rapidement par '+(channel==='sms'?'SMS.':'courriel.')
          : followUp}</p>}
        {refund?.state==='pending' && Number(refund.amount)>0?<RefundReaderPrompt amount={refund.amount!} location={refund.location}/>:refund&&<p role="status" className="rounded-lg border p-3 text-lg font-semibold">{
          refund.state==='refunded'?'Remboursement confirmé / Refund confirmed · '+((refund.amount||0)/100).toFixed(2)+' $':
          refund.state==='transferred'?'Virement Interac déjà inscrit / Interac e-Transfer already recorded':
          refund.state==='no_balance'?'Aucun montant à rembourser / No amount due':
          ['checking','processing','requested'].includes(refund.state)?'Vérification du remboursement… / Checking your refund…':
          'Shaka vérifiera votre remboursement. / Shaka will review your refund.'}</p>}
        <Button onClick={close}>{english?'Close':'Fermer'}</Button></>
      : <>{!reason ? <fieldset disabled={locked} className="grid gap-2">
          <legend className="sr-only">{english?'Select a problem':'Choisir un motif'}</legend>
          {(Object.keys(reportReasons) as ReportReason[]).map(key=><label key={key} className="flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2">
            <input type="radio" name="customer-help-reason" checked={false} onChange={()=>setReason(key)}/>
            {reportReasons[key][english?1:0]}</label>)}
        </fieldset> : <>
          <Button variant="outline" className="justify-self-start" disabled={locked} onClick={()=>{setReason(undefined);setKeyboard(null);}}>
            {english?'Change reason':'Modifier le motif'}</Button>
          <fieldset disabled={locked} className="grid gap-3" data-report-private="">
            <legend className="mb-3 text-xl font-semibold">{english?'How can we reach you?':'Comment vous joindre ?'}</legend>
            <div className="grid grid-cols-2 gap-3">
              {(['sms','email'] as const).map(c=><Button key={c} aria-pressed={channel===c} variant={channel===c?'default':'outline'}
                className="min-h-14 text-lg" onClick={()=>selectChannel(c)}>
                {c==='sms'?'SMS':english?'Email':'Courriel'}</Button>)}
            </div>
            {recipient && <>
              <label htmlFor={'contact-'+id.current} className="text-sm font-medium">{channel==='sms'
                ? english?'Mobile number with area code':'Cellulaire avec indicatif régional'
                : english?'Email address':'Adresse courriel'}</label>
              <input ref={contactInput} id={'contact-'+id.current} type={channel==='sms'?'tel':'email'} autoComplete="off"
                autoCapitalize="none" spellCheck={false} value={contact} maxLength={channel==='sms'?40:254}
                aria-invalid={!!contact&&!validContact} placeholder={channel==='sms'?'514 555-0123':english?'name@example.com':'nom@exemple.ca'}
                className="min-h-12 w-full rounded-lg border bg-background px-3 text-lg" onFocus={()=>setKeyboard('contact')}
                onChange={event=>setContact(event.target.value)}/>
              {contact && !validContact && <p role="alert" className="text-sm text-destructive">{channel==='sms'
                ? english?'Enter a valid mobile number with area code.':'Entrez un numéro valide avec indicatif régional.'
                : english?'Enter a valid email address.':'Entrez une adresse courriel valide.'}</p>}
              <p className="font-medium">{followUp}</p>
            </>}
            {keyboard==='contact' && recipient && (channel==='sms'
              ? <div className="grid grid-cols-3 gap-2">{[...'123456789+0','⌫'].map(d=>
                  <Button key={d} variant="secondary" className="h-12 text-xl" onClick={()=>setContact(v=>d==='⌫'?v.slice(0,-1):(v+d).slice(0,40))}>{d}</Button>)}</div>
              : <div className="[&_button]:min-w-0 [&_button]:h-11"><VirtualKeyboard emailMode value={contact} onChange={v=>setContact(v.slice(0,254))}/></div>)}
            <Button variant={channel==='none'?'secondary':'outline'} aria-pressed={channel==='none'} className="min-h-11"
              onClick={()=>selectChannel('none')}>{english?'Continue without contact details':'Continuer sans coordonnées'}</Button>
            {channel==='none' && <p>{english?'We won’t be able to contact you.':'Nous ne pourrons pas vous recontacter.'}</p>}
            <label htmlFor={'comment-'+id.current}>{english?'Details (optional)':'Précisions (facultatif)'}</label>
            <textarea id={'comment-'+id.current} rows={2} maxLength={1000} value={comment}
              className="w-full rounded-md border bg-background p-2" onFocus={()=>setKeyboard('comment')} onChange={e=>setComment(e.target.value.slice(0,1000))}/>
            {keyboard==='comment' && <div className="[&_button]:min-w-0 [&_button]:h-11"><VirtualKeyboard value={comment} onChange={v=>setComment(v.slice(0,1000))}/></div>}
            {keyboard && <Button variant="outline" onClick={()=>setKeyboard(null)}>{english?'Hide keyboard':'Masquer le clavier'}</Button>}
          </fieldset>
        </>}
        {status==='error'&&<p role="alert">{english?'Confirmation unavailable. You can retry or email Shaka.':'Confirmation indisponible. Vous pouvez réessayer ou écrire à Shaka.'}</p>}
        <Button className="min-h-14 whitespace-normal text-lg" disabled={status==='sending'||!reason||!validContact} onClick={()=>void send()}>{status==='sending'
          ? english?'Sending…':'Envoi en cours…' : reason==='no_item' && prominent && context.current ? (english?'Send and check my refund':'Envoyer et vérifier mon remboursement') : english?'Send report':'Envoyer le signalement'}</Button></>}
      <p className="text-sm text-muted-foreground"><span lang="fr-CA">Vous pouvez aussi nous écrire.</span>{' '}
        <span lang="en-CA">You can also email us.</span>{' '}<strong>info@shakadistribution.ca</strong></p>
    </DialogContent>
  </Dialog>;
}
