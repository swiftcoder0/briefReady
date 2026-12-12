import test, {after} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import fixtures from "./fixtures.json" with {type:"json"};
import {verifyAnalysis, applyDomainRules, createBriefServer} from "../server.mjs";
import {readinessWithAnswers, maskPII, composeBrief,validEntry} from "../shared.mjs";

const metrics={claims:0,backed:0,negated:0,vague:0,leaked:0};
function payload(){
  return {iconKey:"general",title:"Client project",summary:"Requirements",industry:"General",projectType:"Website",
    pages:[],deadline:{status:"not_provided",quote:"",prompt:""},findings:[],questions:[],
    suggestions:[{label:"Optional notification system",description:"Discuss notifications"}],technicalDecisions:[]};
}
function finding(quote,kind="confirmed"){return {label:quote,quote,kind};}
async function httpCase(name){
  process.env.GEMINI_API_KEY="fixture-only";
  delete process.env.GEMINI_MODEL;
  let calls=0;
  const server=createBriefServer({fetchProvider:async(url,options)=>{
    calls++;
    const strict=JSON.parse(options.body).systemInstruction.parts[0].text.includes("Return exactly one valid JSON");
    assert.equal(strict,calls===2);
    const result=payload();
    if(name==="shape") delete result.summary;
    const text=name==="malformed" && calls===1 ? "{" : JSON.stringify(result);
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text}]}}]});
  }});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  try{
    const post=()=>fetch("http://127.0.0.1:"+server.address().port+"/api/analyze",{method:"POST",
      headers:{"Content-Type":name==="contentType"?"text/plain":"application/json",...(name==="origin"?{Origin:"https://elsewhere.invalid"}:{})},
      body:JSON.stringify({request:name==="oversize"?"x".repeat(12001):name==="rate"?"":"demo"})});
    if(name==="rate") for(let i=0;i<15;i++) assert.equal((await post()).status,400);
    const response=await post();
    assert.equal(response.status,{malformed:200,shape:502,oversize:413,rate:429,origin:403,contentType:415}[name]);
    if(name==="rate") assert(Number(response.headers.get("Retry-After"))>0);
    assert.equal(calls,["malformed","shape"].includes(name)?2:0);
  }finally{server.close();await once(server,"close");}
}
for(const [i,f] of fixtures.entries())test((i+1)+" "+f.bucket+" "+(f.source||f.name),async()=>{
  if(f.bucket==="edge"){
    if(f.name==="mask") assert.equal(maskPII("a@shop.in +91 98765 43210 https://shop.in/pay a@oksbi a@shop.in"),"[EMAIL_1] [PHONE_1] [URL_1] [UPI_1] [EMAIL_1]");
    else if(f.name==="history") for(const bad of [null,{},[],{analysis:null}]) assert.equal(validEntry(bad),false);
    else await httpCase(f.name);
    return;
  }
  const p=payload();
  if(f.quote) p.findings=[finding(f.quote)];
  if(f.date || f.source.endsWith("Deliver ASAP."))p.deadline={status:"clear",quote:f.date||"ASAP",prompt:"When is launch?"};
  if(f.conflict)p.suggestions.push({label:f.conflict,description:"Optional"});
  if(f.source.includes("Add online payments."))p.findings.push(finding("Add online payments"));
  const a=applyDomainRules(verifyAnalysis(p,f.source),f.source,f.industry||"",f.type||"Website");
  for(const item of a.findings.filter(x=>x.kind==="confirmed")){
    metrics.claims++;const backed=f.source.slice(item.start,item.end)===item.quote;
    if(backed)metrics.backed++;assert(backed);
  }
  if(f.bucket==="normal")assert(a.findings.some(x=>x.kind==="confirmed"));
  if(f.bucket==="negation"||f.bucket==="hinglish"){
    metrics.negated+=a.findings.filter(x=>x.kind==="confirmed").length;
    assert(a.findings.some(x=>x.kind==="excluded"));assert(!a.findings.some(x=>x.kind==="confirmed"));
    if(f.conflict)assert(a.conflicts.some(x=>x.type==="suggestion"));
  }
  if(f.vague)assert(a.findings.some(x=>x.kind==="unclear"&&x.quote===f.vague));
  if(p.deadline.status==="clear"){metrics.vague+=Number(a.deadline.status==="clear");assert.equal(a.deadline.status,"unclear");}
  if(f.bucket==="domain"){assert(!a.missing.some(x=>x.id===f.covered));assert(a.missing.some(x=>x.id===f.missing));}
  const brief=composeBrief(a,[],[]);
  metrics.leaked+=Number(brief.includes("- [ ] Optional notification system"));
  assert(!brief.includes("- [ ] Optional notification system"));
  assert(composeBrief(a,[],["Optional notification system"]).includes("- [ ] Optional notification system"));
});
after(()=>console.log("Verified offsets:",metrics.backed+"/"+metrics.claims,
  (100*metrics.backed/metrics.claims)+"%; negated wrongly confirmed:",metrics.negated,
  "; vague dates wrongly clear:",metrics.vague,"; unapproved suggestions in deliverables:",metrics.leaked));

test("website decisions distinguish requested work, proposed pages and client replies", () => {
  const request = "Gym website with trainer profiles. Deliver ASAP.";
  const input = payload();
  input.findings = [finding("trainer profiles")];
  input.pages = [{name:"Trainers", detail:"Profiles", quote:"trainer profiles", kind:"suggested"}];
  input.deadline = {status:"unclear", quote:"ASAP", prompt:"When is launch?"};
  const analysis = applyDomainRules(verifyAnalysis(input, request), request);
  const base = analysis.readinessBreakdown;
  assert.equal(base.totalCount, 7);
  assert.equal(base.percentage, 14);
  const statuses = Object.fromEntries(base.decisions.map(item => [item.id, item.status]));
  assert.deepEqual(statuses, {features:"settled", pages:"missing", deadline:"unclear",
    budget:"missing", content:"missing", hosting:"missing", acceptance:"missing"});
  const answers = analysis.questions.map(q => q.id === "deadline" ? "June 1" : " ");
  assert.equal(readinessWithAnswers(analysis, answers).percentage, 29);
  assert.match(composeBrief(analysis, answers, []), /29%/);
  assert.equal(readinessWithAnswers(analysis, []).percentage, 14);
  assert.equal(applyDomainRules(input, request, "Healthcare").readinessBreakdown.totalCount, 12);
});
