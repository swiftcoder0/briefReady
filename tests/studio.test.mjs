import test from "node:test";
import assert from "node:assert/strict";
import {assist,applyDomainRules} from "../server.mjs";
import {blockers,calendar,affectedLines} from "../studio.mjs";
import {mapModel} from "../map-model.mjs";
import {restoreScope} from "../scope-data.mjs";

function clinic(text){
  return applyDomainRules({title:"Clinic",industry:"Healthcare",projectType:"Website",
    findings:[{label:"Booking",kind:"confirmed",quote:"appointment booking",start:0}],
    questions:[{label:"Booking rules",prompt:"Live slots or staff confirmation?"}],
    pages:[],technicalDecisions:[],suggestions:[],deadline:{status:"not_provided",quote:""}},text);
}
test("confirmed booking leaves booking method open",()=>{
  const text="appointment booking ASAP";
  const a=clinic(text);
  assert.equal(a.readinessBreakdown.decisions.find(d=>d.id==="booking").status,"unclear");
  assert.equal(a.questions.filter(q=>q.id==="booking").length,1);
  const g=mapModel(a,text,restoreScope(a));
  assert.equal(g.byFinding[0].state,"confirmed");
  assert.ok(blockers(g,g.byFinding[0].id).some(n=>n.id==="decision:booking"));
});
test("booking method needs a choice, not alternatives",()=>{
  for(const [text,status] of [["Patients select a live slot.","settled"],["Patients book by phone or choose a slot.","unclear"]]){
    const a=clinic("appointment booking. "+text);
    assert.equal(a.readinessBreakdown.decisions.find(d=>d.id==="booking").status,status);
  }
});
test("blocker walk ranks shared open nodes and avoids cycles",()=>{
  const nodes=new Map(["a","b","c"].map(id=>[id,{id,state:"missing"}]));
  const kids=new Map([["a",["b","c"]],["b",["c"]],["c",["a"]]]);
  const parents=new Map([["c",["a","b"]]]);
  assert.deepEqual(blockers({nodes,kids,parents},"a").map(n=>n.id),["c","b"]);
});
test("calendar updates preserve identity, alarm and escape user input",()=>{
  const {ics,dates}=calendar("Review,\nEND:VEVENT","2027-03-01T09:00Z",60,"fixed",2);
  assert.equal(dates,"20270301T090000Z/20270301T093000Z");
  assert.ok(ics.includes("UID:fixed@briefready\r\nSEQUENCE:2"));
  assert.ok(ics.includes("TRIGGER:-PT60M"));
  assert.equal(ics.split("\r\nEND:VEVENT").length,2);
  assert.throws(()=>calendar("Title","invalid",60,"fixed"));
});
test("assistant rejects unexpected tasks",async()=>{
  await assert.rejects(assist({task:"__proto__",project:"x",input:"y"}),/Invalid/);
});
test("ScopeGuard retries malformed or unsupported evidence on a second model",async t=>{
  const old=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{if(old===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=old;});
  for(const first of ["{",JSON.stringify({answer:"",question:"",items:[{kind:"Addition",text:"Payments",quote:"invented"}]})]){
    const urls=[];
    const result=await assist({task:"changes",project:"A form",input:"Add login"},async url=>{
      urls.push(url);
      const text=urls.length===1?first:JSON.stringify({answer:"New access",question:"",items:[{kind:"Addition",text:"Login",quote:"Add login"}]});
      return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text}]}}]});
    });
    assert.equal(new Set(urls).size,2);assert.equal(result.items[0].quote,"Add login");
  }
});
test("ScopeCheck rejects invented alerts, time limits and additional requirements",async t=>{
  const old=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{if(old===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=old;});
  const input="Appointment request form";
  const text=JSON.stringify({answer:"Send email",question:"",items:[
    {kind:"Criterion",quote:input,text:input+" emails staff within 30 seconds."},
    {kind:"Addition",quote:input,text:"Collect phone numbers."}]});
  const result=await assist({task:"criteria",project:input,input},async()=>Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text}]}}]}));
  assert.equal(result.items.length,1);assert.equal(result.items[0].quote,input);
  assert.doesNotMatch(JSON.stringify(result),/email|30 seconds|phone numbers/i);
});
test("change proposals require literal client wording",async t=>{
  const old=process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY="test";
  t.after(()=>{if(old===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=old;});
  const data={task:"changes",project:"No online payments",input:"Add deposits"};
  const mock=quote=>async()=>Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({
    answer:"Confirm payment policy",question:"",items:[{kind:"Conflict",text:"Deposit",quote}]
  })}]}}]});
  assert.equal((await assist(data,mock("Add deposits"))).items[0].kind,"Conflict");
  await assert.rejects(assist(data,mock("Pay by card")));
});

test("impact links show only related baseline wording",()=>{
  const base="No online payments\nStaff call patients back\nDesign supplied";
  assert.deepEqual(affectedLines(base,{quote:"Add a deposit",text:"Deposit"}),["No online payments"]);
  assert.deepEqual(affectedLines(base,{quote:"Export CSV",text:"Spreadsheet"}),[]);
});
for(const failure of ["timeout","busy","invalid"]){
  test("ScopeChat switches once on "+failure,async t=>{
    const old=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY="test";delete process.env.GEMINI_MODEL;
    t.after(()=>{for(const [key,value] of [["GEMINI_API_KEY",old],["GEMINI_MODEL",model]]){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }});
    const calls=[],events=[];
    const response=await assist({task:"chat",project:"Bakery",input:"What should I ask?"},async url=>{
      calls.push(url);
      if(calls.length===1){
        if(failure==="timeout")throw new DOMException("timeout","TimeoutError");
        if(failure==="busy")return Response.json({error:{message:"high demand"}},{status:503});
      }
      const text=JSON.stringify({answer:calls.length===1?"":"Ask about pickup.",question:"Which days?"});
      return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text}]}}]});
    },reason=>events.push(reason));
    assert.equal(calls.length,2);assert.notEqual(calls[0],calls[1]);
    assert.deepEqual(events,[failure==="invalid"?"unavailable":failure]);
    assert.equal(response.answer,"Ask about pickup.");
  });
}
import {localChatSummary} from "../studio.mjs";
test("local ScopeChat summaries use current confirmed work and open questions only",()=>{
  const graph={nodes:new Map([["a",{type:"requirement",state:"confirmed",label:"Booking",open:2}],
    ["b",{type:"requirement",state:"excluded",label:"Payments"}]])};
  const questions=[{prompt:"Which days?"}];
  const summary=localChatSummary("What can I build now?",graph,questions);
  assert.match(summary,/Booking · 2 open/);
  assert.doesNotMatch(summary,/Payments/);
  assert.match(localChatSummary("What could change the quote?",graph,questions),/Which days/);
  assert.equal(localChatSummary("What is the weather?",graph,questions),"");
});
