import { NextRequest, NextResponse } from 'next/server';
import {recordAttempt,flushAttempts} from '@/lib/kiosk-attempt-log';
import {isReportId} from '@/lib/customer-report-reasons';
export const dynamic = 'force-dynamic';
const reads = new Set(['report-refund/display','employee/config','health','fridge/guidance','stripe/status','door-status','proximity/status','proximity/summary','proximity/stats/today','proximity/events','nayax/status']);
const writes = new Set(['employee/prepare','employee/start','employee/finish','employee/cancel','purchase/free','stripe/pay','stripe/qr-link','stripe/cancel','stripe/reset','stripe/vend-result','corporate/validate','vend','fridge/access','fridge/status','fridge/reopen','fridge/confirm-pickup','receipt/send','purchase/rating']);
async function proxy(request: NextRequest, ctx: {params: Promise<{path: string[]}>}) {
  const route = (await ctx.params).path.join('/');
  if (!(request.method === 'GET' ? reads : writes).has(route)) return NextResponse.json({ok:false},{status:404});
  const host = request.headers.get('host') || '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return NextResponse.json({ok:false},{status:403});
  const origin = request.headers.get('origin');
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) return NextResponse.json({ok:false},{status:403});
  if (request.headers.get('sec-fetch-site') === 'cross-site') return NextResponse.json({ok:false},{status:403});
  const token = process.env.AGENT_TOKEN;
  if (!token) return NextResponse.json({ok:false,error:'Identité machine non configurée'},{status:503});
  const body = request.method === 'POST' ? await request.text() : undefined;
  if (body && Buffer.byteLength(body) > 32768) return NextResponse.json({ok:false},{status:413});
  let attempt='';
  if(body && ['stripe/pay','purchase/free','employee/prepare'].includes(route)){
    try{
      const input=JSON.parse(body);
      if(route==='employee/prepare' && typeof input?.id==='string' && input.id.startsWith('emp-') && isReportId(input.id.slice(4)))attempt=input.id;
      if(route!=='employee/prepare' && isReportId(input?.checkoutRequestId))attempt='attempt-'+input.checkoutRequestId;
      if(attempt)recordAttempt(attempt,'screen_start',{'stripe/pay':input.paymentChannel==='qr'?'Paiement sur téléphone (QR)':'Paiement par carte','purchase/free':'Panier gratuit ou corporatif','employee/prepare':'Retrait employé'}[route] || 'Achat');
    }catch{ /* Forward the original body for the usual validation. */ }
  }
  function logUnavailable(){
    if(route !== 'corporate/validate' || !body)return;
    try {
      const {source,attemptId}=JSON.parse(body);
      if(!isReportId(attemptId)||!['qr','manual','checkout','company'].includes(source))return;
      recordAttempt(attemptId,'promo_failure',source+'_offline');
      void flushAttempts();
    } catch { /* No diagnostic without a valid attempt identity. */ }
  }
  try {
    const response = await fetch(`http://127.0.0.1:${process.env.VEND_SERVER_PORT || '5001'}/${route}`, {
      method: request.method, headers: {'Content-Type':'application/json','x-agent-token':token}, body,
      cache:'no-store', signal:AbortSignal.timeout(route === 'vend' ? 300000 : route === 'corporate/validate' ? 16000 : 180000), redirect:'error'
    });
    if(!response.ok) logUnavailable();
    return new NextResponse(await response.text(),{status:response.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  } catch {
    logUnavailable();
    if(attempt)recordAttempt(attempt,'screen_offline','Réponse de la machine non reçue · résultat à vérifier');
    return NextResponse.json({ok:false,error:'Machine indisponible, résultat à vérifier avant tout nouvel essai'},{status:503}); }
}
export const GET = proxy;
export const POST = proxy;
