import test from "node:test";
import assert from "node:assert/strict";
import {syncGoogle,reschedule,eventId,localTime} from "../calendar.mjs";
import {applyDomainRules} from "../shared.mjs";
import {mapModel,canLink} from "../map-model.mjs";
import {restoreScope,requirementId} from "../scope-data.mjs";

const uid="ab9e4d43-5f91-4d9f-ab73-9d0bad9d24fa";
const milestone={title:"Launch",uid,minutes:"60",seq:0,date:"2027-05-01T10:00",email:"test@example.com"};
test("Calendar uses a stable id, an explicit guest, a reminder and optimistic updates",async()=>{
  const calls=[];
  const fetcher=async(url,opts)=>{
    calls.push({url,...opts,body:JSON.parse(opts.body)});
    return Response.json({id:eventId(uid),etag:'"version'+calls.length+'"'});
  };
  const remote=await syncGoogle(milestone,"test",fetcher);
  const revised=reschedule({...milestone,remote},"2027-06-01T14:30",2);
  assert.equal(revised.uid,uid);
  assert.equal(localTime(revised.instant),revised.date);
  assert.equal(revised.seq,1);
  assert.equal(milestone.date,"2027-05-01T10:00");
  const updated=await syncGoogle(revised,"test",fetcher);
  assert.equal(updated.seq,1);
  assert.equal(calls[0].method,"POST");
  assert.equal(calls[0].body.attendees[0].email,milestone.email);
  assert.equal(calls[0].body.reminders.overrides[0].minutes,60);
  assert.equal(calls[1].method,"PATCH");
  assert.ok(calls[1].url.includes(calls[0].body.id+"?sendUpdates=all"));
  assert.equal(calls[1].headers["If-Match"],remote.etag);
  assert.equal(calls[1].body.attendees,undefined);
  assert.equal(calls[1].body.start.dateTime,revised.instant);
});
test("calendar conflicts fail closed",async()=>{
  await assert.rejects(syncGoogle({...milestone,remote:{id:eventId(uid),etag:"abc"}},"test",
    async()=>new Response(null,{status:412})),/edited elsewhere/);
  await assert.rejects(syncGoogle({...milestone,remote:{id:"unrelated",etag:"abc"}},"test"),/Missing/);
  assert.throws(()=>reschedule(milestone,"bad time",2));
});
test("without a guest there are no invitations",async()=>{
  await syncGoogle({...milestone,email:""},"test",async(url,opts)=>{
    assert.match(url,/sendUpdates=none/);
    assert.ok(!JSON.parse(opts.body).attendees);
    return Response.json({id:eventId(uid),etag:"test"});
  });
});
test("shared prerequisites rank higher and cycles are rejected without altering readiness",()=>{
  const request="Gallery and search";
  const findings=["Gallery","search"].map(quote=>({kind:"confirmed",quote,label:quote,start:request.indexOf(quote)}));
  const a=applyDomainRules({title:"Site",industry:"General",projectType:"Website",findings,
    pages:[],suggestions:[],questions:[],technicalDecisions:[],deadline:{status:"not_provided",quote:""}} ,request);
  const score=JSON.stringify(a.readinessBreakdown);
  const [x,y]=findings.map(requirementId);
  a.workspace={links:[{from:x,to:"decision:content"},{from:y,to:"decision:content"},{from:"decision:content",to:"decision:hosting"}],
    manual:[{id:"manual:abc",label:"My idea"}],versions:[{text:"Add filters",changes:[{id:"change:1",approvedLine:"Add filters"}]}]};
  const g=mapModel(a,request,restoreScope(a));
  assert.deepEqual(new Set(g.nodes.get("decision:hosting").affects),new Set([x,y]));
  assert.equal(g.ranked[0].affects.length,2);
  assert.equal(canLink(g,"decision:hosting","decision:content"),false);
  assert.equal(canLink(g,x,"decision:hosting"),false);
  assert.equal(canLink(g,"manual:abc","decision:hosting"),true);
  assert.equal(g.nodes.get("manual:abc").state,"inferred");
  assert.equal(g.nodes.get("change:1").state,"confirmed");
  assert.equal(g.nodes.get(x).state,"confirmed");
  assert.equal(JSON.stringify(a.readinessBreakdown),score);
});

test("approved replacement preserves evidence, moves decision links and leaves proposals inert",()=>{
  const request="appointment booking";
  const f={kind:"confirmed",quote:request,start:0,label:"Booking"};
  const a=applyDomainRules({title:"Clinic",industry:"Healthcare",projectType:"Website",findings:[f],
    pages:[],suggestions:[],questions:[],technicalDecisions:[],deadline:{status:"not_provided",quote:""}},request);
  const item={id:"change:1",kind:"Modification",target:requirementId(f),approvedLine:"Live booking"};
  a.workspace={versions:[],proposal:{items:[item]}};
  const project=()=>mapModel(a,request,restoreScope(a));
  assert.equal(project().byFinding[0].state,"confirmed");
  assert.ok(!project().nodes.has(item.id));
  a.workspace.versions.push({text:item.approvedLine,changes:[item]});
  const g=project();
  assert.equal(g.byFinding[0].state,"excluded");
  assert.equal(g.byFinding[0].quote,request);
  assert.equal(g.nodes.get(item.id).state,"confirmed");
  assert.ok(g.nodes.get(item.id).open>=2);
  assert.ok(g.edges.some(e=>e.from===item.id&&e.to==="decision:booking"&&e.inferred));
});
