import {NextRequest, NextResponse} from 'next/server';

export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store', 'Cross-Origin-Resource-Policy':'same-origin'};
export async function GET(request:NextRequest) {
  const host = request.headers.get('host') || '';
  const id = request.headers.get('x-pickup-session') || '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      request.headers.get('sec-fetch-site') !== 'same-origin' ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(id) || !process.env.AGENT_TOKEN)
    return new NextResponse(null, {status:403,headers});
  try {
    const frame = await fetch('http://127.0.0.1:'+(process.env.CAMERA_SERVER_PORT || '5002')+'/camera/1/transaction-clip/'+id,{
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'pickup-preview'}),
      signal:AbortSignal.timeout(800), cache:'no-store', redirect:'error'
    });
    const age = frame.headers.get('x-frame-age-ms');
    if (frame.ok && frame.headers.get('content-type')==='image/jpeg' && age && /^\d+$/.test(age) && Number(age)<1000)
      return new NextResponse(await frame.arrayBuffer(), {headers:{...headers,'Content-Type':'image/jpeg'}});
  } catch { /* Optional view. Never interfere with pickup. */ }
  return new NextResponse(null,{status:204,headers});
}
