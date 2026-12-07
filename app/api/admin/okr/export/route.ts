import { getAdmin } from "@/lib/auth";
import { cycleDetail, listCycles } from "@/lib/services/okr";
export const dynamic = "force-dynamic";
export async function GET(request:Request){
  const admin=await getAdmin();if(!admin)return Response.json({error:"Unauthorized"},{status:401});
  const cycleId=new URL(request.url).searchParams.get("cycleId");
  const cycles=cycleId?[await cycleDetail(admin.id,cycleId)]:await Promise.all((await listCycles(admin.id)).map(c=>cycleDetail(admin.id,c.id)));
  if(cycleId&&!cycles[0])return Response.json({error:"Not found"},{status:404});
  return new Response(JSON.stringify({version:1,exportedAt:new Date().toISOString(),cycles:cycles.filter(Boolean)},null,2),{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":"attachment; filename=homepage-okr.json","Cache-Control":"private, no-store"}});
}
