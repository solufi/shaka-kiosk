'use client';
import {confirmedCardBlock, contactMessage} from '@/lib/card-block';
import { CatalogCountdown } from './catalog-countdown';
import { SettlementNotice } from "./settlement-notice";
import {FridgeDoorPrompt} from './fridge-door-prompt';
import {CustomerHelp} from './customer-help';
import {SupportContact} from './support-contact';
import {fridgeAccessTimeoutMs,pendingDoorStep,type DoorStep} from '@/lib/fridge-instructions';
import {refundMessage,type RefundDetails} from '@/lib/payment-settlement';
import {productSellingCents,productDepositCents} from '@/lib/cart-pricing';
import {useEffect,useRef,useState} from 'react';
import {VirtualKeyboard} from './virtual-keyboard';
import type {CartPanelProps} from './cart-panel';
import {BadgeCheck,Camera,Package,ShieldCheck} from 'lucide-react';
const money=(c:number)=>new Intl.NumberFormat('fr-CA',{style:'currency',currency:'CAD'}).format(c/100);
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const pendingKey='shaka.employee.pending';
type Quote={id:string;employeeName:string;totalCents:number;items:{productId:string;name:string;price:number;qty:number;location:string;useRelay:boolean}[]};
async function call(path:string,body?:object){
 const response=await fetch('/api/machine/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const d=await response.json();
 if(response.ok && path==='fridge/status' && d.uncertain===true && typeof d.doorOpened==='boolean')return d;
 if((!response.ok||!d.ok)&&!(path==='vend'&&d.dropDetected===false&&!d.uncertain))throw Error(path==='fridge/status'?'Retrait au frigo à vérifier. / Fridge pickup needs review.':d.error||'Machine indisponible');
 return d;
}
export function EmployeeCartPanel({cartItems,onRemoveItem,onUpdateQuantity,onClearCart,onPurchase,config}:CartPanelProps&{config:any}){
 const [code,setCode]=useState(''),[open,setOpen]=useState(false),[quote,setQuote]=useState<Quote|null>(null),[stage,setStage]=useState<'code'|'quote'|'waiting'|'dispensing'|'done'|'review'>('code'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[photoMissing,setPhotoMissing]=useState(false),[pending,setPending]=useState('');
 const [helpSession,setHelpSession]=useState('');
 const [reopenState,setReopenState] = useState<string>();
 const [doorStep,setDoorStep]=useState<DoorStep|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),working=useRef(false),cancelled=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;const sid=sessionStorage.getItem(pendingKey);if(sid){setPending(sid);setStage('review');setError('Un retrait a été interrompu. Vérifiez son résultat avant un nouvel essai.');setOpen(true);}return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
 const dialogEpoch=useRef(0);
 const startAcknowledged=useRef(false);
 function returnToProducts(){
   dialogEpoch.current++;
   // Keep an unresolved session in storage so reopening checkout resumes its review.
   if(stage==='waiting' && !cancelled.current){
     cancelled.current=true;
     if(startAcknowledged.current && pending)void cancel(pending);
   }
   setOpen(false);setCode('');setQuote(null);setError('');setMessage('');
   onClearCart();
 }
 function close(){if(busy||pending)return;setDoorStep(null);if(stage==='done')onClearCart();setOpen(false);setCode('');setQuote(null);setError('');setStage('code');}
 function clearPending(){if(pending)setHelpSession(pending);sessionStorage.removeItem(pendingKey);setPending('');window.dispatchEvent(new Event('shaka:employee-session'));}
 async function prepare(){if(working.current)return;const epoch=dialogEpoch.current;working.current=true;setBusy(true);setError('');const id='emp-'+crypto.randomUUID();setHelpSession(id);try{const d=await call('employee/prepare',{id,code,items:cartItems.map(i=>({productId:i.id,qty:i.orderQuantity,price:productSellingCents(i)}))});if(epoch!==dialogEpoch.current)return;setQuote(d);setCode('');setStage('quote');}catch(e){if(epoch===dialogEpoch.current)setError((e as Error).message);}finally{working.current=false;setBusy(false);}}
 async function cancel(id=pending){cancelled.current=true;setError('');try{await call('employee/cancel',{id});clearPending();setStage('done');setMessage('Retrait annulé.');}catch(e){setStage('review');setError((e as Error).message);}}
 const [readerRefund,setReaderRefund]=useState<RefundDetails>();
 async function finishPayment(id:string){const end=Date.now()+190000;while(alive.current&&Date.now()<end){const result=await call('employee/finish',{id});setReaderRefund(result.refund);if(!result.pending)return result;setStage('dispensing');setMessage(refundMessage(result.refund)||result.message||'Règlement en cours. / Processing payment.');await delay(1000);}throw Error('Remboursement non confirmé : contactez le responsable de la machine.');}
 async function finishInterrupted(){if(working.current)return;working.current=true;setBusy(true);try{const d=await finishPayment(pending);if(d.status==='review')throw Error('Résultat incertain : contactez le responsable de la machine.');clearPending();setStage('done');setMessage(refundMessage(d.refund)||(d.status==='complete'?'Retrait confirmé.':'Retrait clôturé selon les articles confirmés.'));onPurchase();}catch(e){setError((e as Error).message);}finally{working.current=false;setBusy(false);}}
 async function start(){if(!quote||working.current)return;const epoch=dialogEpoch.current;startAcknowledged.current=false;setReaderRefund(undefined);setDoorStep(null);working.current=true;cancelled.current=false;setBusy(true);setError('');setStage('waiting');setMessage(quote.totalCents?'Réservation du terminal…':'Préparation du retrait…');
  sessionStorage.setItem(pendingKey,quote.id);setPending(quote.id);window.dispatchEvent(new Event('shaka:employee-session'));
  try{
   const start=await call('employee/start',{id:quote.id,totalCents:quote.totalCents});
   startAcknowledged.current=true;
   if(cancelled.current){
     if(start.readerUnavailable)clearPending();
     else if(epoch!==dialogEpoch.current)await cancel(quote.id);
     return;
   }
   if(start.readerUnavailable){clearPending();setQuote(null);setStage('code');setError(start.error);return;}
   setPhotoMissing(start.photo?.status==='unavailable');
   if(!start.free){let authorized=false;const end=Date.now()+120000;while(Date.now()<end&&alive.current&&!cancelled.current){const d=await call('stripe/status');if(d.session?.session_id!==quote.id)throw Error('Le paiement ne correspond pas au retrait. Contactez le responsable.');setMessage(d.session.reader_location?`Présentez votre carte au terminal fixé sur ${d.session.reader_location}.`:'Présentez votre carte au terminal.');if(confirmedCardBlock(d.session)){await cancel(quote.id);setError(contactMessage);return;}if(d.session.recovery_required)throw Error('Paiement à vérifier avant de continuer.');if(['authorized','captured'].includes(d.session.payment_result)){authorized=true;break;}if(['denied','error','timeout','cancelled'].includes(d.session.payment_result))throw Error('Paiement refusé ou annulé. Aucun retrait lancé.');await delay(1000);}if(cancelled.current)return;if(!authorized)throw Error('Autorisation non confirmée. Annulez le paiement avant un nouvel essai.');}
   if(!alive.current||cancelled.current)return;
   setStage('dispensing');setMessage('Distribution en cours.');
   let stopped=false;
   for (const item of quote.items.filter(i=>!i.useRelay)) {
    for (let n=0;n<item.qty;n++) {
     setMessage(`Distribution : ${item.name} (${n+1}/${item.qty})`);
     const result=await call('vend',{sessionId:quote.id,commandId:`${quote.id}:${item.productId}:${n}`,
      productId:item.productId,location:item.location,free:start.free});
     if (result.uncertain || result.notStarted || typeof result.dropDetected!=='boolean')
      throw Error('Distribution non confirmée : ne relancez pas le retrait.');
     if (!result.dropDetected) { stopped=true; break; }
    }
    if (stopped) break;
   }
   const fridge=quote.items.filter(i=>i.useRelay);
   if (fridge.length) {
    setMessage('');setReopenState(undefined);setDoorStep('preparing');
    const access = await call('fridge/access', {
     sessionId: quote.id, paid: !start.free, items: fridge.map(i => ({productId:i.productId,qty:i.qty})),
    });
    setDoorStep(pendingDoorStep(access.phase));
    let completed = false;
    const end = Date.now() + fridgeAccessTimeoutMs;
    while (Date.now() < end && alive.current) {
     await delay(1000);
     const status = await call('fridge/status', {sessionId:quote.id});
     if (status.pending) {
      setDoorStep(pendingDoorStep(status.phase));
      setReopenState(status.reopenState);
      continue;
     }
     if (!status.ok || !status.accessCompleted) {
      if (status.doorOpened === false) setDoorStep('unopened');
      throw Error('Accès au frigo à vérifier. Contactez le responsable.');
     }
     setDoorStep(status.customerConfirmed === true ? 'customer_received' : 'closed');completed = true;
     break;
    }
    if (!completed) throw Error('Accès au frigo à vérifier.');
   }
   const result=await finishPayment(quote.id);if(result.status==='review')throw Error('Retrait à vérifier par le responsable.');clearPending();setStage('done');setMessage(refundMessage(result.refund)||(result.status==='complete'?'Votre retrait est confirmé.':`Retrait partiel. Montant encaissé : ${money(result.payment.capturedCents)}.`));onPurchase();
  }catch(e){setDoorStep(previous=>previous && previous!=='closed' && previous!=='customer_received' && previous!=='unopened'?'unknown':previous);if(!cancelled.current){setStage('review');setError((e as Error).message);}}
  finally{working.current=false;setBusy(false);}
 }
 const blocked=!config.available||config.offline;
 const showPickupScreen=stage==='dispensing'&&doorStep!==null;
 return <section className="flex h-full flex-col rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center gap-3"><ShieldCheck className="h-7 w-7 text-primary"/><div><h2 className="text-xl font-bold">Retrait employé</h2><p className="text-sm text-muted-foreground">{config.companyName}</p></div></div><div className="my-5 flex-1 space-y-3 overflow-auto">{cartItems.length===0?<p className="text-muted-foreground">Sélectionnez les articles dont vous avez besoin.</p>:cartItems.map(i=>{const rule=config.policies?.find((p:any)=>p.productId===i.id);return <div key={i.id} className="rounded-xl border p-3"><strong>{i.name}</strong><p className="text-sm text-muted-foreground">{rule?.mode==='included'?'Fourni par l’entreprise':rule?.mode==='paid'?money(Math.round(i.price*100))+' / unité'+(productDepositCents(i)?' + '+money(productDepositCents(i))+' consigne / deposit':''):'Non autorisé'}</p><div className="mt-2 flex items-center gap-4"><button aria-label={`Réduire ${i.name}`} onClick={()=>onUpdateQuantity(i.id,Math.max(1,i.orderQuantity-1))} className="rounded border px-3 py-1">−</button><span>{i.orderQuantity}</span><button aria-label={`Ajouter ${i.name}`} onClick={()=>onUpdateQuantity(i.id,Math.min(rule?.maxQuantity||1,i.orderQuantity+1))} className="rounded border px-3 py-1">+</button><button onClick={()=>onRemoveItem(i.id)} className="ml-auto text-sm underline">Retirer</button></div></div>;})}</div>
 <p className="mb-4 flex gap-2 text-sm text-muted-foreground"><Camera className="h-5 w-5 shrink-0"/>Une photo externe documente le retrait. Si la caméra est indisponible, le retrait reste permis et la photo manquante est signalée.</p>
 {blocked&&<p role="alert" className="mb-3 text-destructive">Retraits temporairement indisponibles. Une connexion à Fleet et une autorisation active sont nécessaires.<SupportContact/></p>}
 <button disabled={blocked||!cartItems.length} className="rounded-xl bg-primary p-4 font-semibold text-primary-foreground disabled:opacity-40" onClick={()=>{if(pending){setStage('review');setOpen(true);return;}setCode('');setQuote(null);setStage('code');setError('');setHelpSession('');setOpen(true);}}>Entrer mon code employé</button>
 <dialog data-help-session={open ? pending||helpSession||undefined : undefined} ref={dialog} onCancel={e=>{e.preventDefault();close();}} className={showPickupScreen?'pickup-screen pickup-employee-dialog':'m-auto w-[min(95vw,800px)] max-h-[95vh] overflow-auto rounded-2xl bg-background p-6 text-foreground backdrop:bg-black/75'}><div className={showPickupScreen?'pickup-screen-content':'space-y-5'}><h2 className={showPickupScreen?'sr-only':'flex items-center gap-3 text-2xl font-bold'}>{stage==='done'?<BadgeCheck/>:<Package/>}{stage==='code'?'Identification employé':stage==='quote'?'Confirmer votre retrait':stage==='done'?'Retrait terminé':'Votre retrait'}</h2>
 {open&&<CatalogCountdown key={stage} onExpire={returnToProducts}/>}
 {error&&<p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4">{error}<SupportContact session={pending||helpSession||undefined}/></p>}
 {stage==='code'&&<><label className="grid gap-2">Code employé<input aria-label="Code employé" type="password" autoComplete="off" value={code} maxLength={100} onChange={e=>setCode(e.target.value.toUpperCase())} className="rounded-lg border bg-background p-4 text-2xl"/></label><VirtualKeyboard value={code} onChange={s=>setCode(s.slice(0,100))} uppercase/><button disabled={busy||!code.trim()} onClick={()=>void prepare()} className="w-full rounded-xl bg-primary p-4 font-semibold text-primary-foreground">{busy?'Vérification…':'Valider mon code'}</button></>}
 {stage==='quote'&&quote&&<><p data-report-private>Bonjour {quote.employeeName}.</p><ul className="space-y-2">{quote.items.map(i=><li key={i.productId} className="flex justify-between gap-4 border-b py-2"><span>{i.qty} × {i.name}</span><span>{i.price?money(i.price*i.qty):'Fourni par l’entreprise'}</span></li>)}</ul><p className="text-2xl font-semibold">À payer : {money(quote.totalCents)}</p><p className="text-sm text-muted-foreground">Une photo externe sera prise au démarrage. Pour le frigo, prenez uniquement la quantité sélectionnée. {quote.totalCents>0?'Le paiement doit être autorisé avant la distribution.':''}</p><button disabled={busy} onClick={()=>void start()} className="w-full rounded-xl bg-primary p-4 font-semibold text-primary-foreground">{quote.totalCents?'Confirmer et payer au terminal':'Confirmer le retrait gratuit'}</button></>}
 {message&&['waiting','dispensing','done'].includes(stage)&&<SettlementNotice message={message} refund={stage==='dispensing'?readerRefund:undefined} />}
 {doorStep&&!(stage==='dispensing'&&readerRefund?.refund_amount)&&['dispensing','done','review'].includes(stage)&&<FridgeDoorPrompt key={quote?.id} phase={doorStep} reopenState={reopenState} sessionId={quote?.id} items={quote?.items.filter(i=>i.useRelay)}/>}
 {photoMissing&&stage!=='code'&&<p className="text-sm text-amber-600">Photo indisponible — le retrait est enregistré avec cette mention.</p>}
 {stage==='waiting'&&pending&&<button className="rounded-lg border px-4 py-3" onClick={()=>void cancel()}>Annuler avant la distribution</button>}
 {stage==='review'&&pending&&<div className="space-y-3"><p className="text-sm text-muted-foreground">Aucune nouvelle distribution ne sera lancée. Le responsable peut vérifier ce retrait dans Fleet.</p><div className="flex flex-wrap gap-3"><button disabled={busy} className="rounded-lg border px-4 py-3" onClick={()=>void finishInterrupted()}>Clôturer selon les résultats confirmés</button><button disabled={busy} className="rounded-lg border px-4 py-3" onClick={()=>void cancel()}>Annuler si rien n’a été distribué</button></div></div>}
 {stage==='done'&&<CustomerHelp prominent session={quote?.id||helpSession||undefined}/>}
 {!busy&&!pending&&<button className="rounded-lg border px-4 py-3" onClick={close}>{stage==='done'?'Fermer':'Retour'}</button>}
 </div></dialog></section>;
}
