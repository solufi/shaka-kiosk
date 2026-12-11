import {adminAuthorized,localRequest} from '@/lib/local-admin';
import {isReportId} from '@/lib/customer-report-reasons';
import {recordAttempt,flushAttempts} from '@/lib/kiosk-attempt-log';

const reasons={
  unrouted:'Article sans emplacement de distribution',funding:'Prise en charge corporative indisponible',
  promo:'Validation de la promotion interrompue',practice_ok:'Panier fictif terminé',practice_failed:'Panier fictif refusé',
} as const;
export async function POST(request:Request){
  if(!localRequest(request))return new Response(null,{status:403});
  const body=await request.json().catch(()=>null);
  if(isReportId(body?.id) && ['qr_cancel','qr_camera','qr_invalid','qr_unread'].includes(body.reason)){
    recordAttempt(body.id,'promo_failure',body.reason);
    void flushAttempts();
    return new Response(null,{status:204});
  }
  if(!isReportId(body?.id)||typeof body.reason!=='string'||!Object.hasOwn(reasons,body.reason))return new Response(null,{status:400});
  const key=body.reason as keyof typeof reasons;
  if(key==='practice_ok'||key==='practice_failed'){
    if(!adminAuthorized(request))return new Response(null,{status:403});
    const value=Number.isSafeInteger(body.amount)&&body.amount>=0&&body.amount<=99999999?' · '+(body.amount/100).toFixed(2)+' $ simulés':'';
    recordAttempt('TEST-'+body.id,key,reasons[key]+value+' · débit réel 0,00 $');
  }else{
    recordAttempt('attempt-'+body.id,'screen_refused',reasons[key]);
  }
  return new Response(null,{status:204});
}
