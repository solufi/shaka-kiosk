import {recordAttempt} from '@/lib/kiosk-attempt-log';
import {NextResponse} from 'next/server';
import {adminAuthorized} from '@/lib/local-admin';
import {PracticeError,practiceTerminal} from '@/lib/practice-terminal';

export const dynamic='force-dynamic';
export async function POST(request: Request) {
  const headers={'Cache-Control':'no-store'};
  if (!adminAuthorized(request)) return NextResponse.json({error:'Reconnectez-vous au menu Admin.'},{status:401,headers});
  let order='';
  try {
    const text=await request.text();
    if (text.length>2048) return NextResponse.json({error:'Demande trop longue.'},{status:413,headers});
    const input=JSON.parse(text);
    if(['start','poll','cancel'].includes(input?.action)&&typeof input.order==='string'&&/^[a-f0-9-]{36}$/.test(input.order))order='TEST-TPV-'+input.order;
    if(order&&input.action==='start')recordAttempt(order,'test_reader_start','Essai Stripe Terminal · '+(Number.isSafeInteger(input.amount)?(input.amount/100).toFixed(2)+' $ simulés':'montant à vérifier'));
    const result=await practiceTerminal(input);
    const a=result.attempt;
    if(order&&a&&'TEST-TPV-'+a.order===order&&a.phase!=='pending'){
      const stages={approved:'test_reader_approved',declined:'test_reader_declined',canceled:'test_reader_canceled'} as const;
      recordAttempt(order,stages[a.phase],(a.amount/100).toFixed(2)+' $ en environnement de test');
    }
    return NextResponse.json(result,{headers});
  } catch (error) {
    if(order)recordAttempt(order,'test_reader_error','Le terminal de test n’a pas confirmé la demande');
    const message=error instanceof PracticeError ? error.message : 'Communication interrompue. Reprenez le suivi de l’essai.';
    return NextResponse.json({error:message},{status:error instanceof PracticeError?409:503,headers});
  }
}
