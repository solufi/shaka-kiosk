'use client';
import {useEffect,useRef,useState} from 'react';
import {RefundReaderPrompt} from './refund-reader-prompt';
import {CatalogCountdown} from './catalog-countdown';

type Prompt={id:string;state:string;amount:number;location?:string};
export function RemoteRefundPrompt(){
  const [prompt,setPrompt]=useState<Prompt>();
  const dialog=useRef<HTMLDialogElement>(null);
  const dismissed=useRef('');
  useEffect(()=>{
    let closed=false,timer:ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    async function refresh(){
      try{
        const res=await fetch('/api/machine/report-refund/display',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4000)])});
        const value=res.ok?await res.json():null;
        if(!closed)setPrompt(value?.id && dismissed.current!==value.id && Number.isSafeInteger(value.amount) && value.amount>0?value:undefined);
      }catch{if(!closed)setPrompt(undefined);}
      if(!closed)timer=setTimeout(refresh,3000);
    }
    void refresh();
    return ()=>{closed=true;clearTimeout(timer);controller.abort();};
  },[]);
  useEffect(()=>{if(prompt && !dialog.current?.open)dialog.current?.showModal();},[prompt]);
  function close(){dismissed.current=prompt?.id||'';setPrompt(undefined);}
  if(!prompt)return null;
  return <dialog ref={dialog} onCancel={close} aria-label="Remboursement Interac / Interac refund" className="m-auto max-h-[95dvh] max-w-[95vw] overflow-auto rounded-2xl bg-slate-950 p-5 text-center text-white backdrop:bg-black/80">
    {prompt.state==='pending'?<RefundReaderPrompt amount={prompt.amount} location={prompt.location}/>:<p role="status" className="p-4 text-2xl">{prompt.state==='refunded'?'Remboursement confirmé / Refund confirmed':prompt.state==='processing'?'Traitement en cours / Processing refund':'Remboursement à vérifier / Refund needs review'} · {(prompt.amount/100).toFixed(2)} $</p>}
    <CatalogCountdown onExpire={close}/><button className="mt-3 rounded border px-5 py-2" onClick={close}>Fermer / Close</button>
  </dialog>;
}
