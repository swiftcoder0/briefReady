import {createBriefServer} from "../server.mjs";
import {once} from "node:events";
try { process.loadEnvFile(".env"); } catch (error) { if (error.code !== "ENOENT") throw error; }
const server=createBriefServer();
server.listen(0,"127.0.0.1");
await once(server,"listening");
try {
  const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/analyze",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({request:"Build a pottery studio website with a public class timetable. No online payments. Deliver ASAP.",projectType:"Website"})
  });
  const data=await response.json();
  console.log(response.status,response.ok ? {provider:data.provider,model:data.model,findings:data.findings.length} : data.error);
  if (!response.ok) process.exitCode=1;
} finally {server.close();}
