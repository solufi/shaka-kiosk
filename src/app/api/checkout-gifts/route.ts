import {NextResponse} from "next/server";

const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}});
const unavailable={state:"unavailable"};
// The browser supplies only its session and a choice. Read the actual paid
// amount and identity directly from the local sale service on every request.
export async function POST(req:Request){
  const host=req.headers.get("host")||"",origin=req.headers.get("origin");
  if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)||
    (origin && origin!=="http://"+host && origin!=="https://"+host)||
    req.headers.get("sec-fetch-site")==="cross-site" || !req.headers.get("content-type")?.startsWith("application/json"))
    return json(unavailable,403);
  const machine=process.env.MACHINE_ID||process.env.NEXT_PUBLIC_MACHINE_ID,token=process.env.AGENT_TOKEN;
  if(!machine||!token)return json(unavailable);
  const input=await req.json().catch(()=>null);
  const action=input?.action;
  if(!["preview","open","claim","decline","status"].includes(action))return json(unavailable,400);
  const body:Record<string,unknown>={action};
  try{
    if(action!=="preview"){
      const status=await fetch("http://127.0.0.1:"+(process.env.VEND_SERVER_PORT||"5001")+"/stripe/status",
        {headers:{"x-agent-token":token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(2000)});
      const result=await status.json(),s=result?.session;
      if(!status.ok||!result.ok||result.simulation!==false||!s||s.session_id!==input.sessionId||
        !s.session_id||s.session_id.startsWith("emp-")||s.payment_result!=="captured"||
        s.settlement_complete!==true||s.recovery_required||s.refund_requested||s.refund_pending||s.card_blocked||
        !s.payment_intent_id||!Number.isSafeInteger(s.captured_amount)||s.captured_amount<1||
        s.total_price!==s.captured_amount||!Number.isFinite(s.settled_at))return json(unavailable);
      Object.assign(body,{sessionId:s.session_id,intent:s.payment_intent_id,paid:s.captured_amount,settled:Math.round(s.settled_at*1000)});
      if(action==="claim"){
        if(typeof input.productId!=="string"||!input.productId||input.productId.length>128)return json(unavailable,400);
        body.productId=input.productId;
      }
    }
    const url=new URL("/api/agent/checkout-gifts",process.env.FLEET_URL||process.env.NEXT_PUBLIC_FLEET_URL||"https://fleet.shakadistribution.ca");
    const r=await fetch(url,{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(action==="claim"?21500:3500),
      headers:{"Content-Type":"application/json","x-agent-token":token,"x-machine-id":machine},body:JSON.stringify(body)});
    if(!r.ok)throw Error();
    return json(await r.json());
  }catch{
    return json(action==="claim"||action==="status"?{state:"review"}:unavailable);
  }
}
