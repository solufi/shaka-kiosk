'use client';

import {useEffect, useState} from 'react';

export function PickupPreview({sessionId}:{sessionId:string}) {
  const [frame,setFrame] = useState('');
  useEffect(()=>{
    if (typeof window==='undefined') return;
    let stopped=false, previous='', timer:number, expiry:number;
    const controller=new AbortController();
    function clear() {
      if (previous) URL.revokeObjectURL(previous);
      previous='';
      if (!stopped) setFrame('');
    }
    async function read() {
      try {
        const res=await fetch('/api/pickup-preview',{cache:'no-store',headers:{'X-Pickup-Session':sessionId},signal:controller.signal});
        if (res.status!==200 || res.headers.get('content-type')!=='image/jpeg') return clear();
        const blob=await res.blob();
        if (stopped) return;
        if (previous) URL.revokeObjectURL(previous);
        previous=URL.createObjectURL(blob);
        setFrame(previous);
        window.clearTimeout(expiry);
        expiry=window.setTimeout(clear,1300);
      } catch { clear(); }
      finally { if (!stopped) timer=window.setTimeout(read,previous?500:1000); }
    }
    void read();
    return ()=>{stopped=true; controller.abort(); window.clearTimeout(timer); window.clearTimeout(expiry); clear();};
  },[sessionId]);
  if (!frame) return <div data-report-private className="pointer-events-none fixed right-[4vw] top-[3vh] z-10 flex items-center gap-2 rounded-full border border-slate-500 bg-slate-900 px-3 py-2 text-[clamp(13px,1.2vw,22px)] font-semibold text-slate-200">
    <svg aria-hidden="true" width="1.35em" height="1.35em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10l7-4v12l-7-4z"/>
    </svg>
    <span>Caméra / Camera</span>
  </div>;
  return <div aria-hidden="true" data-report-private className="pointer-events-none fixed right-[4vw] top-[3vh] z-10 aspect-[4/3] w-[min(20vw,31vh)] overflow-hidden rounded-xl border-2 border-slate-400 bg-slate-950">
    <img alt="" onError={()=>setFrame("")} src={frame} className="h-full w-full object-cover"/>
    <span className="absolute left-1.5 top-1.5 flex items-center gap-1.5 rounded-full bg-black/75 px-2 py-1 text-[clamp(10px,1.1vw,20px)] font-semibold text-white">
      <span className="h-[.75em] w-[.75em] rounded-full bg-red-500"/>EN DIRECT / LIVE
    </span>
  </div>;
}
