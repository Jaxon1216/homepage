import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";

const listener=net.createServer();
listener.listen(0,"127.0.0.1");
await once(listener,"listening");
const port=listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,CMS_ENABLED:"false",NEXT_TELEMETRY_DISABLED:"1"},stdio:"inherit",
});
try{
  let ready=false;
  for(let i=0;i<60;i++){
    try { await fetch(base,{redirect:"manual",signal:AbortSignal.timeout(1000)});ready=true;break; } catch {await new Promise(r=>setTimeout(r,500));}
  }
  assert.ok(ready,"Next production server did not start");
  const cases=[["/",200],["/blog",200],["/blog/eventLoop",200],["/blog/frontend-to-backend-concurrency-draft",404],["/blog/not-a-real-post",404],["/inner-world",200],["/admin",307],["/admin/login",200],["/admin/okr",307],["/admin/posts",307],["/api/auth/get-session",503],["/api/admin/posts/export",401],["/api/admin/okr/export",401],["/api/admin/assets",401,"POST"],["/api/admin/posts/import",401,"POST"]];
  for(const [path,status,method] of cases){
    const response=await fetch(base+path,{method:method??"GET",redirect:"manual",signal:AbortSignal.timeout(30000)});
    assert.equal(response.status,status,path);
    if(status===307)assert.ok(response.headers.get("location")?.includes("/admin/login"),path);
    if(path==="/admin/login")assert.ok((await response.text()).includes("CMS 尚未启用"));
    else await response.body?.cancel();
    console.log(path,status);
  }
}finally{
  server.kill("SIGTERM");
  if(server.exitCode===null)await Promise.race([once(server,"exit"),new Promise(r=>setTimeout(r,5000))]);
}
