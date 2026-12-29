"use client";
import {useEffect,useRef,useState} from "react";

type Choice={id:string;name:string;photo:string;soldOut?:boolean};
export type Offer={pickup:string;minimumCents:number;choices:Choice[];seconds:number};
type Reply=Offer & {state:string;productId?:string;availableIds?:string[]};
export async function giftRequest(action:string,sessionId?:string,productId?:string):Promise<Reply>{
  try{
    const r=await fetch("/api/checkout-gifts",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action,sessionId,productId}),signal:AbortSignal.timeout(action==="claim"?25500:6000)});
    if(r.ok)return await r.json();
  }catch{/* Never repeat a motor command after a lost response. */}
  return {state:"review"} as Reply;
}

const flavors:Record<string,string>={"salt and vinegar":"Sel et vinaigre","salt and pepper":"Sel et poivre","smoked bbq":"BBQ fumé"};
function names(name:string){
  const parts=name.split(/\s+[—–-]\s+/);
  return {brand:parts.length>1?parts[0]:"",flavor:flavors[parts[1]?.toLowerCase()]||parts[1]||name,weight:parts.slice(2).join(" · ")};
}
function english(pickup:string){
  if(/\bdroite\b/i.test(pickup))return " on the right-hand machine";
  if(/\bgauche\b/i.test(pickup))return " on the left-hand machine";
  return "";
}
export function GiftBanner({offer}:{offer:Offer}){
  const active=offer.choices.filter(p=>!p.soldOut);
  if(!active.length)return null;
  const families=[...new Set(active.map(p=>names(p.name).brand||p.name))];
  const pictures=families.slice(0,2).map(f=>active.find(p=>(names(p.name).brand||p.name)===f)!);
  return <span className="bonus-banner">
    <span className="bonus-ad-copy"><span className="bonus-label">OFFRE PROMOTIONNELLE</span>
      <strong>Dès {(offer.minimumCents/100).toLocaleString("fr-CA")} $<br/>d’achats</strong>
      <span>{families.length<=2?families.join(" ou "):"Une collation au choix"} <b>gratuit</b></span>
      <small>Choisissez après le paiement · {offer.pickup}<br/>Un par achat, selon les stocks.</small>
    </span>
    <span className="bonus-pair">{pictures.map(p=><img key={p.id} src={p.photo} alt={p.name}/>)}</span>
  </span>;
}

export function GiftPicker({offer,seconds,selected,select,accept,decline}:{
  offer:Offer;seconds:number;selected?:Choice;select:(p:Choice)=>void;accept:()=>void;decline:()=>void;
}){
  const empty=offer.choices.every(p=>p.soldOut);
  return <section className="bonus-card" role="dialog" aria-modal="true" aria-labelledby="bonus-title" data-catalog-countdown="">
    <header><span className="bonus-label">✓ PAIEMENT CONFIRMÉ</span><span className="bonus-clock">{seconds} s</span></header>
    <h1 id="bonus-title">Offre promotionnelle</h1>
    {empty?<><p role="status">Toutes les saveurs sont épuisées.</p><small lang="en">All flavours are sold out.</small></>:
      <><p>Choisissez une collation gratuite · <b>{offer.pickup}</b></p>
        <small lang="en">Choose one free snack · Pick up in the bottom tray{english(offer.pickup)}</small></>}
    <div className="bonus-list">
      {offer.choices.map(p=>{
        const {brand,flavor,weight}=names(p.name);
        return <button key={p.id} type="button" disabled={!!p.soldOut} aria-pressed={p.id===selected?.id} onClick={()=>!p.soldOut&&select(p)}>
          <img src={p.photo} alt=""/>
          <span>{brand}{weight?" · "+weight:""}</span><strong>{flavor}</strong>
          {p.soldOut&&<b className="bonus-sold">Épuisé <span lang="en">· Sold out</span></b>}
          {p.id===selected?.id&&<i aria-hidden="true">✓</i>}
        </button>;
      })}
    </div>
    <footer><button type="button" onClick={decline}>{empty?"Continuer":"Non merci"} <small>{empty?"Continue":"No thanks"}</small></button>
      {!empty&&<button type="button" disabled={!selected||selected.soldOut} onClick={accept}>Profiter de l’offre <small>Get my free snack</small></button>}
    </footer>
  </section>;
}

export function CheckoutGift({sessionId,onDone}:{sessionId:string;onDone:(delivered:boolean)=>void}){
  const [offer,setOffer]=useState<Offer>();
  const [selected,select]=useState<Choice>();
  const [phase,setPhase]=useState("opening");
  const [seconds,setSeconds]=useState(30);
  const end=useRef(0),locked=useRef(false),done=useRef(onDone);
  done.current=onDone;
  useEffect(()=>{
    let active=true;
    void giftRequest("open",sessionId).then(r=>{
      if(!active)return;
      if(r.state!=="offer"||!r.choices?.length||!(r.seconds>2)){done.current(false);return;}
      const remaining=Math.min(r.choices.every(p=>p.soldOut)?6:30,r.seconds-2);
      end.current=Date.now()+remaining*1000;
      setSeconds(remaining);setOffer(r);setPhase("choose");
    });
    return ()=>{active=false;};
  },[sessionId]);
  function decline(){
    if(locked.current)return;
    locked.current=true;
    void giftRequest("decline",sessionId);
    done.current(false);
  }
  useEffect(()=>{
    if(phase==="opening"||phase==="dropping")return;
    if(phase==="choose"){
      const timer=setInterval(()=>{
        const left=Math.ceil((end.current-Date.now())/1000);
        if(left<=0)decline();else setSeconds(left);
      },250);
      return ()=>clearInterval(timer);
    }
    const timer=setTimeout(()=>done.current(phase==="delivered"),10000);
    return ()=>clearTimeout(timer);
  },[phase,sessionId]);
  async function accept(){
    if(!selected||selected.soldOut||locked.current)return;
    if(Date.now()>=end.current){decline();return;}
    locked.current=true;setPhase("dropping");
    let r=await giftRequest("claim",sessionId,selected.id);
    if(r.state==="sold_out"&&offer&&Array.isArray(r.availableIds)){
      const choices=offer.choices.map(p=>({...p,soldOut:p.soldOut||!r.availableIds!.includes(p.id)}));
      if(choices.every(p=>p.soldOut))end.current=Math.min(end.current,Date.now()+6000);
      locked.current=false;select(undefined);setOffer({...offer,choices});setPhase("choose");
      return;
    }
    if(r.state==="pending"||r.state==="review")r=await giftRequest("status",sessionId);
    setPhase(r.state==="delivered"&&r.productId===selected.id&&r.pickup===offer?.pickup?"delivered":
      ["refused","unavailable","no_drop"].includes(r.state)?"unavailable":"review");
  }
  if(!offer)return null;
  const ready=phase==="delivered",busy=phase==="dropping";
  return <div className="bonus-backdrop">
    {phase==="choose"?<GiftPicker {...{offer,seconds,selected,select,accept,decline}}/>:
      <section className="bonus-card bonus-result" role="status" data-catalog-countdown="">
        {selected&&<img src={selected.photo} alt={selected.name}/>}
        <h2>{busy?"Distribution en cours…":ready?"Votre collation est prête !":phase==="unavailable"?"Offre indisponible":"Distribution à vérifier"}</h2>
        <p>{busy?"Veuillez patienter.":ready?"Récupérez votre collation dans le bac du bas.":"La chute de la collation n’est pas confirmée. Vérifiez le bac. Si nécessaire, signalez le problème à l’écran suivant."}</p>
        <strong>{offer.pickup} ↓</strong>
        <small lang="en">{busy?"Please wait…":ready?"Your free snack is ready in the bottom tray"+english(offer.pickup)+".":"Drop not confirmed. Check the tray and report a problem if needed."}</small>
        {!busy&&<button type="button" onClick={()=>done.current(ready)}>Continuer · Continue</button>}
      </section>}
  </div>;
}
