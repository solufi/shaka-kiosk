'use client';
import {useEffect,useRef,useState} from 'react';
import {CircleHelp} from 'lucide-react';
import {Button} from './ui/button';
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogTrigger} from './ui/dialog';
import {reportReasons,type ReportReason} from '@/lib/customer-report-reasons';

type Status='choose'|'sending'|'queued'|'sent'|'error';
export function CustomerHelp({inline=false,session}:{inline?:boolean;session?:string}={}) {
  const [open,setOpen]=useState(false);
  const [english,setEnglish]=useState(false);
  const [reason,setReason]=useState<ReportReason>();
  const [status,setStatus]=useState<Status>('choose');
  const context=useRef<string|undefined>(undefined);
  const id=useRef(''),sending=useRef(false);
  const done=status==='sent'||status==='queued';
  useEffect(()=>{
    if(!open || status==='sending')return;
    const timer=setTimeout(()=>setOpen(false),done?12000:90000);
    return ()=>clearTimeout(timer);
  },[open,status,reason,english,done]);

  function changeOpen(next:boolean){
    if(sending.current)return;
    if(next){
      context.current=session;id.current=crypto.randomUUID();setStatus('choose');setReason(undefined);setEnglish(false);
    }
    setOpen(next);
  }
  async function send(){
    if(!reason || sending.current || done)return;
    sending.current=true;setStatus('sending');
    try {
      const res=await fetch('/api/customer-reports',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:id.current,reason,session:context.current}),signal:AbortSignal.timeout(10000)});
      const result=await res.json();if(!res.ok || !result.ok)throw Error();
      setStatus(result.queued?'queued':'sent');
    } catch {setStatus('error');}
    finally {sending.current=false;}
  }
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button variant="outline" className={(inline?"mt-2 text-foreground":"mr-12")+" min-h-11 gap-2 px-4"}><CircleHelp aria-hidden="true" size={19}/>Aide / Help</Button></DialogTrigger>
    <DialogContent lang={english?'en-CA':'fr-CA'} overlayClassName="z-[180]" className="z-[181] max-h-[94dvh] overflow-y-auto text-foreground">
      <div className="flex items-center justify-between gap-4 pr-8">
        <DialogTitle>{english?'Report a problem':'Signaler un problème'}</DialogTitle>
        <Button variant="outline" size="sm" disabled={status==='sending'} onClick={()=>setEnglish(!english)}>{english?'Français':'English'}</Button>
      </div>
      <DialogDescription>{done
        ? english?'Reference '+id.current.slice(0,8).toUpperCase():'Référence '+id.current.slice(0,8).toUpperCase()
        : english?'What happened at this machine?':'Quel problème avez-vous rencontré sur cette machine ?'}</DialogDescription>
      {done ? <><p role="status">{status==='sent'
        ? english?'Thank you. Shaka has received your report.':'Merci. Shaka a reçu votre signalement.'
        : english?'Saved on this machine. Your report will be sent when the connection returns.':'Votre signalement est enregistré sur cette machine. Il sera transmis dès que la connexion le permettra.'}</p>
        <Button onClick={()=>setOpen(false)}>{english?'Close':'Fermer'}</Button></>
      : <><fieldset disabled={status==='sending'} className="grid gap-2">
          <legend className="sr-only">{english?'Select a problem':'Choisir un motif'}</legend>
          {(Object.keys(reportReasons) as ReportReason[]).map(key=><label key={key} className={'flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 '+(reason===key?'border-primary bg-accent':'')}>
            <input type="radio" name="customer-help-reason" checked={reason===key} onChange={()=>{
              if(status==='error')id.current=crypto.randomUUID();
              setReason(key);setStatus('choose');
            }}/>{reportReasons[key][english?1:0]}</label>)}
        </fieldset>
        {status==='error'&&<p role="alert">{english?'Confirmation unavailable. You can retry or email Shaka.':'Confirmation indisponible. Vous pouvez réessayer ou écrire à Shaka.'}</p>}
        <Button disabled={status==='sending'||!reason} onClick={()=>void send()}>{status==='sending'
          ? english?'Sending…':'Envoi en cours…' : english?'Send report':'Envoyer le signalement'}</Button></>}
      <p className="text-sm text-muted-foreground">{english?'If your problem isn’t listed, email':'Si votre problème ne figure pas dans la liste, écrivez à'} <strong>info@shakadistribution.ca</strong>.</p>
    </DialogContent>
  </Dialog>;
}
