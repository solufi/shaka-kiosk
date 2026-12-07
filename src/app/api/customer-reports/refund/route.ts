import {localRequest} from '@/lib/local-admin';
import {isReportId} from '@/lib/customer-report-reasons';

export async function POST(req:Request) {
  if(!localRequest(req))return Response.json({}, {status:403});
  const b=await req.json().catch(()=>null);
  if(!isReportId(b?.report)||!['terminal','status'].includes(b.action))return Response.json({}, {status:400});
  const machine=process.env.MACHINE_ID||process.env.NEXT_PUBLIC_MACHINE_ID,token=process.env.AGENT_TOKEN;
  if(!machine||!token)return Response.json({state:'review'},{status:503});
  const url=new URL('/api/machines/'+encodeURIComponent(machine)+'/report-refund',process.env.FLEET_URL||process.env.NEXT_PUBLIC_FLEET_URL||'https://fleet.shakadistribution.ca');
  try{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-machine-id':machine,'x-agent-token':token},
      body:JSON.stringify({report:b.report,action:b.action}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(52000)});
    const data=await res.json();
    return Response.json({state:data.state||'review',amount:data.amount,location:data.location},{headers:{'Cache-Control':'no-store'}});
  }catch{return Response.json({state:'review'},{status:503});}
}
