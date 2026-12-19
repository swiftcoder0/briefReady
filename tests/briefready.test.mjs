import test, {after} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import fixtures from "./fixtures.json" with {type:"json"};
import {verifyAnalysis, applyDomainRules, createBriefServer} from "../server.mjs";
import {allQuestions, readinessWithAnswers, maskPII, composeBrief,validEntry} from "../shared.mjs";

const metrics={claims:0,backed:0,negated:0,vague:0,leaked:0};
test("Photography checklist survives missing model items, excluded billing and vague design",()=>{
  const text="Hi, I run a wedding photography studio. I need a website with a portfolio, pricing packages and an enquiry form. I will provide all the photos and text. My budget is INR 45000. Please launch by 15 March 2027. Make it feel premium. No online payments.";
  const a=applyDomainRules(verifyAnalysis({...payload(),findings:[finding("I will provide all the photos and text")],
    questions:[{label:"Payments",prompt:"How should clients settle their invoices?",context:""}]},text),text);
  assert.deepEqual(a.pages.map(p=>p.quote),["portfolio","pricing packages","enquiry form"]);
  assert.ok(a.pages.every(p=>p.kind==="requested"));
  assert.deepEqual(a.findings.filter(f=>f.kind==="confirmed").map(f=>f.quote),a.pages.map(p=>p.quote));
  assert.ok(a.questions.some(q=>q.prompt.includes("premium")));
  assert.ok(!allQuestions(a).some(q=>q.prompt.includes("invoices")));
  assert.equal(a.readinessBreakdown.percentage,65);
  assert.match(composeBrief(a,[],[]),/65% weighted/);
});
test("Request-based appointments earn half workflow points while ASAP earns none",()=>{
  const text="I need a website for my dog grooming salon. Show our services and prices, let customers request an appointment and include a map. Make it modern and launch ASAP.";
  const a=applyDomainRules(verifyAnalysis(payload(),text),text);
  const b=a.readinessBreakdown;
  assert.equal(b.percentage,50);
  assert.equal(b.categories.find(c=>c.ids.includes("booking")).earned,10);
  assert.equal(b.categories.find(c=>c.ids.includes("deadline")).earned,0);
  assert.ok(a.questions.some(q=>q.prompt.includes("modern")));
  assert.ok(!a.missing.some(m=>["pages","browsers"].includes(m.id)));
  const replies=allQuestions(a).map(q=>q.id==="booking"?{...q,resolution:"verified",text:"Staff will confirm by email."}:null);
  assert.equal(readinessWithAnswers(a,replies).percentage,60);
  assert.equal(readinessWithAnswers(a,[]).percentage,50);
});
test("Optional or excluded forms and pages add no points",()=>{
  const text="I need a website. No portfolio. Maybe add a contact form later. No map.";
  const a=applyDomainRules(verifyAnalysis(payload(),text),text);
  assert.equal(a.readinessBreakdown.percentage,0);
  assert.equal(a.pages.length,0);
  assert.ok(!a.readinessBreakdown.decisions.some(d=>d.id==="form"));
});
function payload(){
  return {iconKey:"general",title:"Client project",summary:"Requirements",industry:"General",projectType:"Website",
    pages:[],deadline:{status:"not_provided",quote:"",prompt:""},findings:[],questions:[],
    suggestions:[{label:"Optional notification system",description:"Discuss notifications"}],technicalDecisions:[]};
}
function finding(quote,kind="confirmed"){return {label:quote,quote,kind};}
test("Coordinated exclusions retain both subjects and the exact source range",()=>{
  for(const clause of ["No delivery or online payments","No delivery and online payments","Without delivery, card payments or login"]){
    const source="A seasonal menu. "+clause+".";
    const result=verifyAnalysis({...payload(),findings:[finding("delivery","excluded"),finding("payments")]},source);
    assert.deepEqual(result.findings.map(f=>[f.kind,f.quote]),[["excluded",clause]]);
    const [f]=result.findings;assert.equal(source.slice(f.start,f.end),clause);
  }
});
test("Payment-specific exclusions preserve COD without approving alternatives",()=>{
  for(const quote of ["No card payments","No online payments"]){
    const request="Online shop with checkout and cash on delivery. "+quote+".";
    for(const kind of ["unclear","confirmed"]){
      const result=verifyAnalysis({...payload(),findings:[finding("cash on delivery",kind),finding(quote,"excluded")]},request);
      assert(result.findings.some(f=>f.kind==="confirmed"&&f.quote==="cash on delivery"));
      assert.equal(result.verificationReport.conflicts.length,0);
    }
  }
  for(const request of ["No cash on delivery.","Maybe add COD later.","Offer COD or UPI?"]){
    assert(!verifyAnalysis(payload(),request).findings.some(f=>f.kind==="confirmed"));
  }
});
test("Restaurant readiness does not depend on AI labels, pages, quote selection or industry",()=>{
  const source="Build a restaurant website with a seasonal menu and table reservations. No delivery or online payments. Launch on 20 May 2028.";
  const variants=[payload(),{...payload(),industry:"Food store",findings:[finding("menu","unclear")],
    pages:[{name:"Menu",kind:"requested",quote:"seasonal menu",detail:"Menu"}],deadline:{status:"unclear",quote:"May",prompt:"When?"}}];
  const [a,b]=variants.map(p=>applyDomainRules(verifyAnalysis(p,source),source,"","Website"));
  assert.deepEqual(a.readinessBreakdown,b.readinessBreakdown);
  assert.equal(a.readinessBreakdown.percentage,50);
  assert.equal(b.pages[0].kind,"requested");
  assert.equal(a.deadline.status,"clear");
});
test("Uncertain dates never become a settled deadline",()=>{
  for(const quote of ["Launch maybe on 20 May 2028","Launch on 31 February 2028","Launch on 20 May 2028 or 25 May 2028","Launch ASAP"]){
    assert.equal(verifyAnalysis({...payload(),deadline:{status:"clear",quote,prompt:""}},quote).deadline.status,"unclear");
  }
});
test("Checkout survives model omissions and mobile features count separately from platform",()=>{
  const request="We need an online shop with product filters, checkout and cash on delivery. No card payments.";
  const a=verifyAnalysis({...payload(),findings:[finding("No card payments","excluded")]},request);
  assert.deepEqual(a.findings.filter(f=>f.kind==="confirmed").map(f=>f.quote),["product filters","checkout","cash on delivery"]);
  const text="Our runners need a mobile app for tracking workouts and viewing progress charts. Deliver ASAP.";
  const app=applyDomainRules(verifyAnalysis(payload(),text),text,"","Mobile app");
  const status=id=>app.readinessBreakdown.decisions.find(d=>d.id===id).status;
  assert.equal(status("features"),"settled");
  assert.equal(status("platform"),"missing");
  assert.equal(status("deadline"),"unclear");
});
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
  assert.equal(base.percentage, 31); // 25 of 80 applicable points
  const statuses = Object.fromEntries(base.decisions.map(item => [item.id, item.status]));
  assert.deepEqual(statuses, {features:"settled", pages:"missing", deadline:"unclear",
    budget:"missing", content:"missing", hosting:"missing", acceptance:"missing"});
  const answers = analysis.questions.map(q => q.id === "deadline" ? {...q,text:"June 1, 2027",resolution:"verified"} : null);
  assert.equal(readinessWithAnswers(analysis, answers).percentage, 44);
  assert.match(composeBrief(analysis, answers, []), /44%/);
  assert.equal(readinessWithAnswers(analysis, []).percentage, 31);
  const pageReplies = analysis.questions.map(q => q.id === "pages" ? {...q,text:"One page with a trainer section",resolution:"verified"} : null);
  const brief = composeBrief(analysis, pageReplies, []);
  assert.match(brief, /Client reply — One page with a trainer section/);
  assert.doesNotMatch(brief, /Pages\/sections — To be confirmed/);
  assert.doesNotMatch(brief, /\[ \] One page with a trainer section/);
  assert.match(composeBrief(analysis, [], []), /Pages\/sections — To be confirmed/);
  assert.equal(applyDomainRules(input, request, "Healthcare").readinessBreakdown.totalCount, 12);
});

test("blockers precede tailored questions and long lists stay in Scope", () => {
  const request = "A coaching website. Put courses, faculty details and a lead form on it. No login and no payments. Students check marks and download batch notes. Maybe later add recorded classes. ASAP. Keep cost reasonable.";
  const input = payload();
  input.industry = "Education";
  input.deadline = {status:"unclear",quote:"ASAP",prompt:"Which date?"};
  input.questions = [
    "What visual examples do you prefer?", "What should go on the homepage?",
    "Who supplies the copy?", "Which fields go on the lead form?",
    "Who uploads the marks and batch notes?", "Which browsers need support?",
    "How can students check marks without login?"
  ].map(prompt => ({label:prompt,prompt,context:""}));
  const a = applyDomainRules(verifyAnalysis(input,request),request);
  assert.deepEqual(a.questions.slice(0,2).map(q=>q.id),["deadline","budget"]);
  assert.match(a.questions[2].prompt,/marks without login/);
  assert.match(a.questions[3].prompt,/lead form/);
  assert.match(a.questions[4].prompt,/uploads/);
  assert.equal(a.questions.length,7);
  assert.equal(a.questions.filter(q=>q.priority==="high").length,5);
  assert(!a.questions.some(q=>/certificate|browser|assessment/i.test(q.prompt)));
  assert.equal(a.readinessBreakdown.totalCount,8); // includes the lead form workflow
  assert.equal(a.readinessBreakdown.decisions.find(d=>d.id==="pages").status,"settled");
  assert.equal(a.pages.filter(p=>p.kind==="requested").length,4);
  const answers = allQuestions(a).map(q=>q.id==="hosting" ? {...q,text:"Client hosts it",resolution:"verified"} : null);
  const brief = composeBrief(a,answers,[]);
  assert.match(brief,/Client hosts it/);
  assert(!brief.includes("## Scope conflicts"));
  assert.equal(brief.split("## Open questions\n")[1].split("\n\n")[0].split("\n").length,7);
  assert.match(composeBrief({...a,conflicts:[{message:"Check access"}]},[],[]),/## Scope conflicts\n- Check access/);
});

test("no-login marks lookup survives model omissions and comes before generic checks", () => {
  const request = "Build a website to check test marks without login.";
  const a = applyDomainRules(verifyAnalysis(payload(),request),request);
  assert.match(a.questions[2].prompt,/without a login.*marks/i);
  assert.deepEqual(a.questions.slice(3,6).map(q=>q.id),["content","acceptance","hosting"]);
});

test("grounded style phrases are grouped while concrete scope stays confirmed", () => {
  const request = "We run a coaching institute and need a clean, modern website like PhysicsWallah. Keep it simple. Add a simple contact form.";
  const input = payload();
  input.findings = [
    {kind:"confirmed",label:"Clean, modern website design",quote:"clean, modern website like PhysicsWallah"},
    finding("modern","unclear"), finding("simple"), finding("simple contact form")
  ];
  const a = verifyAnalysis(input,request);
  assert.deepEqual(a.findings.filter(f=>f.kind==="confirmed").map(f=>f.label),["Coaching institute website","contact form"]);
  const unclear = a.findings.filter(f=>f.kind==="unclear");
  assert.deepEqual(unclear.map(f=>f.quote),["clean, modern website like PhysicsWallah","simple","simple"]);
  for (const f of unclear) {
    assert.notEqual(f.quote,f.label);
    assert.equal(request.slice(f.start,f.end),f.quote);
  }
  const other = verifyAnalysis(payload(),"I would like Courses. Make it similar to Acme Academy.");
  assert.deepEqual(other.findings.map(f=>f.quote),["similar to Acme Academy"]);
});

test("explicit sections are requested while optional layouts stay suggestions", () => {
  const request = "Show courses and faculty details. Maybe later add a gallery page. No lead form.";
  const input = payload();
  input.pages = ["courses","faculty details","gallery page","lead form"].map(quote=>({name:quote,quote,kind:"suggested",detail:quote}));
  const a = verifyAnalysis(input,request);
  assert.deepEqual(a.pages.map(p=>p.kind),["requested","requested","suggested"]);
});

test("Gemini high demand retries the working backup using the same request",async t=>{
  const old=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY="fixture-only";
  delete process.env.GEMINI_MODEL;
  t.after(()=>{
    for(const [k,v] of [["GEMINI_API_KEY",old],["GEMINI_MODEL",model]]) {
      if(v===undefined)delete process.env[k];else process.env[k]=v;
    }
  });
  const calls=[];
  const server=createBriefServer({fetchProvider:async(url,opts)=>{
    calls.push([url,JSON.parse(opts.body).contents]);
    if(calls.length===1)return Response.json({error:{message:"high demand"}},{status:503});
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(payload())}]}}]});
  }});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  try{
    const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({request:"Bakery website"})});
    assert.equal(r.status,200);
    assert.equal((await r.json()).model,"gemini-3.5-flash");
    assert.equal(calls.length,2);
    assert.ok(calls[0][0].includes("gemini-3.1-flash-lite:"));
    assert.deepEqual(calls[0][1],calls[1][1]);
  }finally{server.close();}
});
import {loadingWords,loadingSequence} from "../shared.mjs";
test("loading words cycle through 15 unique words without repeating across shuffles",()=>{
  assert.equal(loadingWords.length,15);
  const next=loadingSequence(()=>0);
  const words=Array.from({length:45},next);
  for(let i=0;i<45;i+=15)assert.equal(new Set(words.slice(i,i+15)).size,15);
  assert.ok(words.every((word,i)=>word!==words[i-1]&&/^[A-Za-z]+$/.test(word)));
});
test("stream announces an actual model switch and preserves backup errors",async t=>{
  const old=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY="fixture-only";
  delete process.env.GEMINI_MODEL;
  t.after(()=>{
    for(const [k,v] of [["GEMINI_API_KEY",old],["GEMINI_MODEL",model]]){
      if(v===undefined)delete process.env[k];else process.env[k]=v;
    }
  });
  let calls=0;
  const server=createBriefServer({fetchProvider:async()=>{
    calls++;
    return Response.json({error:{message:"high demand"}},{status:503});
  }});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  try{
    const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/analyze",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/x-ndjson"},body:JSON.stringify({request:"Bakery website"})});
    assert.match(r.headers.get("content-type"),/ndjson/);
    const [event,result]=(await r.text()).trim().split("\n").map(x=>JSON.parse(x));
    assert.deepEqual(event,{event:"switch",reason:"busy"});
    assert.match(result.error,/high demand/);
    assert.equal(calls,2);
  }finally{server.close();}
});
