import {flushAttempts} from '@/lib/kiosk-attempt-log';
import {localRequest} from '@/lib/local-admin';
import {validReportEvidence,isReportId,isReportReason} from '@/lib/customer-report-reasons';
import {queueReport,flushReports,isQueued} from '@/lib/customer-report-outbox';

export async function POST(request:Request) {
  if(!localRequest(request))return Response.json({ok:false},{status:403});
  const body=await request.json().catch(()=>null);
  if((body?.session!==undefined && (typeof body.session!=='string'||!/^[-\w.:#*]{1,160}$/.test(body.session)))||!isReportId(body?.id)||!isReportReason(body?.reason)||!validReportEvidence(body))return Response.json({ok:false},{status:400});
  try {
    queueReport(body.id,body.reason,body.session,{comment:body.comment?.trim(),screenshot:body.screenshot,contact:body.contact,withoutContact:body.withoutContact});
    await Promise.race([flushReports(),new Promise(resolve=>setTimeout(resolve,2200))]);
    const queued=isQueued(body.id);
    return Response.json({ok:true,queued},{status:queued?202:200});
  } catch {return Response.json({ok:false},{status:503});}
}

export async function PUT(request:Request) {
  if(!localRequest(request))return new Response(null,{status:403});
  await Promise.all([flushReports(),flushAttempts()]);
  return new Response(null,{status:204});
}
