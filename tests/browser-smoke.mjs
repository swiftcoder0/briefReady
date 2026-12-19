// Dedicated loopback origin + fresh Chrome profile. Never attach to an existing browser.
import {createBriefHandler,applyDomainRules} from "../server.mjs";
import {createServer} from "node:http";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
const request="Build a pottery website ASAP. No online payments.";
const analysis=applyDomainRules({title:"Legacy pottery",industry:"General",projectType:"Website",summary:"Pottery site",deadline:{status:"unclear",quote:"ASAP",prompt:"When should we launch?"},findings:["pottery website","ASAP","No online payments"].map((quote,i)=>({quote,label:["Pottery","Deadline","Payments"][i],kind:["confirmed","unclear","excluded"][i],start:request.indexOf(quote)})),pages:[],technicalDecisions:[],suggestions:["Gallery"],questions:[]},request);
const entry={request,domain:"",type:"Website",analysis,answers:[[analysis.questions[0].prompt,"25 January 2027"]],approvals:["Gallery"],edited:"# My custom pottery Markdown",previousEdits:"Older draft"};

async function exercise(entry) {
  const k="briefready.recent.v1";
  const assert=(value,label)=>{if(!value) throw Error(label)};
  assert(localStorage.getItem(k)===null,"occupied");
  localStorage.setItem(k,JSON.stringify([entry]));
  const frame=document.createElement("iframe");
  document.body.append(frame);
  const load=async reload=>{
    await new Promise(resolve=>{
      frame.onload=resolve;
      if(reload) frame.contentWindow.location.reload();
      else frame.src="/";
    });
    const $=selector=>frame.contentDocument.querySelector(selector);
    $(reload ? "#recent-shortcuts button" : "#home-projects .project-row").click();
    assert($("#source-message").textContent===entry.request,"source");
    assert($("#approvals input").checked,"approval");
    assert($("#draft").value===entry.edited,"manual draft");
    return $;
  };
  let $=await load(false);
  assert($("#questions textarea").value==="25 January 2027","legacy reply");
  $("#draft").dispatchEvent(new Event("change"));
  assert(JSON.parse(localStorage.getItem(k))[0].scope.version===2,"saved v2");
  $=await load(true);
  assert($("#questions textarea").value==="25 January 2027","restored reply");
  const score=()=>$("#clarity").textContent;
  const initial=score();
  const scores=[initial];
  const button=(label,root="#questions")=>{
    const el=[...$(root).querySelectorAll("button")].find(b=>b.textContent===label);
    assert(el && !el.disabled,"Missing control "+label);
    el.click();
  };
  const submit=async value=>{
    const field=$("#questions textarea");
    field.value=value;
    field.dispatchEvent(new Event("input"));
    field.form.requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,30));
    scores.push(score());
    assert(score()===initial,"premature readiness");
  };
  const navigate=async hash=>{
    frame.contentWindow.location.hash=hash;
    await new Promise(resolve=>setTimeout(resolve,40));
  };
  await navigate("questions");
  assert(!$("#questions-panel").hidden,"questions visible");
  button("Reopen question");
  button("Mark as asked");
  assert(score()===initial,"asked");
  await submit("ASAP");
  assert($("#questions .reply-report").textContent.includes("Ambiguous"),"vague answer");
  await submit("25 January 2027");
  button("Confirm resolution");
  const confirmed=score();
  scores.push(confirmed);
  assert(parseInt(confirmed)>parseInt(initial),"confirmation");
  assert($("#draft").value===entry.edited,"edit preserved");
  $=await load(true);
  assert(score()===confirmed,"confirmation restored");
  await navigate("preview");
  button("Use generated brief","#preview");
  assert($("#draft").value.includes("25 January 2027"),"generated decision");
  button("Restore my edits","#preview");
  assert($("#draft").value===entry.edited,"restored edits");
  await navigate("review");
  $('[data-open="confirmed"]').click();
  const row=[...$("#requirements").querySelectorAll("button")].find(b=>b.textContent.includes("Deadline"));
  assert(row,"resolved Scope row");
  row.click();
  button("Edit reply","#inspector");
  button("Reopen question","#inspector");
  scores.push(score());
  assert(score()===initial,"reopened");
  assert($("#draft").value===entry.edited,"retained manual Markdown");
  await navigate("questions");
  await submit("Add Razorpay payments.");
  assert($("#questions .reply-report").textContent.includes("scope conflict"),"exclusion");
  const contentIndex=entry.analysis.questions.findIndex(q=>q.id==="content");
  assert(contentIndex>=0,"content question");
  const selector="#questions li:nth-child("+(contentIndex+1)+")";
  const reply="The studio team supplies copy and photos.";
  $(selector+" textarea").value=reply;
  $(selector+" form").requestSubmit();
  const waitFor=async label=>{
    for(let n=0;n<80;n++){
      if($(selector).textContent.includes(label)) return;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw Error("missing "+label);
  };
  await waitFor("Retry verification");
  assert($(selector+" textarea").value===reply && score()===initial,"unavailable preserves reply");
  button("Retry verification",selector);
  await waitFor("Confirm resolution");
  assert(score()===initial,"retry pending");
  button("Confirm resolution",selector);
  assert(score()===confirmed,"retry confirmed");
  return "legacy reload, reply review, confirmation, refresh, generated and restored edits, Scope reopen, conflict, simulated outage and retry: "+scores.join(" -> ");
}
// Deterministic provider fault and recovery. No real credentials or network.
process.env.GEMINI_API_KEY="fixture";
let attempts=0;
const handler=createBriefHandler({fetchProvider:async(_url,{body})=>{
  if(!attempts++)throw Error("offline");
  const {reply}=JSON.parse(JSON.parse(body).contents[0].parts[0].text);
  const text=JSON.stringify({outcome:"sufficient",decisionIds:["content"],interpretation:reply,quote:reply,ambiguity:"",followUp:"",conflicts:[]});
  return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text}]}}]});
}});
const server=createServer((req,res)=>{
  if(req.url!=="/smoke")return handler(req,res);
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.end(`<body><pre id="result">waiting</pre><script>
    (${exercise})(${JSON.stringify(entry)}).then(x=>result.textContent="OK "+x,e=>result.textContent=e.stack)
  </script></body>`);
});
const profile=await mkdtemp(join(tmpdir(),"briefready-"));
try {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const {stdout}=await promisify(execFile)(process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    ["--headless","--disable-background-networking","--no-first-run","--user-data-dir="+profile,"--virtual-time-budget=12000","--dump-dom",
      "http://127.0.0.1:"+server.address().port+"/smoke"],{timeout:45000,windowsHide:true});
  const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
  if(!result?.startsWith("OK "))throw Error(result||"Browser test did not complete");
  console.log(result);
} finally {
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:4});
}
