// A diagnostic failure must never restart or interrupt checkout.
export function reportLocalAttempt(id:string,reason:'unrouted'|'funding'|'promo'|'practice_ok'|'practice_failed',amount?:number){
  void fetch('/api/attempts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,reason,amount}),keepalive:true}).catch(()=>{});
}
