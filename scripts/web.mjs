import {createServer} from "node:http";
import next from "next";

// No application traffic until real identity mapping and isolation are reviewed.
// Match the raw target before Next routing. Do not forward cookies or rewrite headers.
async function start() {
  const port=Number(process.env.PORT??8080);
  if(process.env.APP_ENV!=="staging" || process.env.NODE_ENV!=="production" ||
     !Number.isInteger(port) || port<1 || port>65535) throw Error();
  const app=next({dev:false,hostname:"0.0.0.0",port});
  const handle=app.getRequestHandler();
  await app.prepare();
  const server=createServer((req,res)=>{
    if(req.method!=="GET" || !["/api/health","/api/ready"].includes(req.url)) {
      res.writeHead(404,{"Cache-Control":"no-store"}).end();
      return;
    }
    req.headers={host:"localhost"};
    handle(req,res).catch(()=>{
      if(!res.headersSent) res.writeHead(503);
      res.end();
    });
  });
  server.requestTimeout=10000;
  server.on("error",failed);
  server.listen(port,"0.0.0.0",()=>console.log(JSON.stringify({event:"web",outcome:"listening"})));
  const stop=()=>server.close(async()=>{
    await app.close();
    console.log(JSON.stringify({event:"web",outcome:"stopped"}));
    process.exit(0);
  });
  process.once("SIGTERM",stop);
  process.once("SIGINT",stop);
}
function failed() {
  console.log(JSON.stringify({severity:"ERROR",code:"WEB_START_FAILED"}));
  process.exit(1);
}
start().catch(failed);
