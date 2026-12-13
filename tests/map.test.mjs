import test from "node:test";
import assert from "node:assert/strict";
import {applyDomainRules,verifyAnalysis} from "../server.mjs";
import {restoreScope,recordScopeEvent} from "../scope-data.mjs";
import {allQuestions} from "../shared.mjs";
import {layout,mapModel,modes,organize,subset,visual} from "../map-model.mjs";
import {pieces} from "../highlights.mjs";
import {zoomAt} from "../viewport.mjs";

const request="Build a hospital website. Patients can book appointments. Launch ASAP. No payments.";
function sample(){
  const finding=(quote,kind,label=quote)=>({quote,kind,label,start:request.indexOf(quote)});
  return applyDomainRules({title:"Hospital",industry:"Healthcare",projectType:"Website",summary:"Hospital",
    deadline:{status:"unclear",quote:"ASAP",prompt:"When should we launch?"},
    findings:[finding("book appointments","confirmed"),finding("ASAP","unclear","Deadline"),finding("No payments","excluded")],
    pages:[],questions:[],technicalDecisions:[],suggestions:["Gallery"]},request);
}
const model=(a=sample(),s=restoreScope(a))=>mapModel(a,request,s);
test("nested deadline quotes share a single clarification and status",()=>{
  const a=sample(),s=restoreScope(a),q=allQuestions(a).find(q=>q.id==="deadline");
  Object.assign(a.findings[1],{quote:"Launch ASAP",start:request.indexOf("Launch"),label:"Delivery timeframe"});
  recordScopeEvent(s,q,"asked");
  const g=model(a,s);
  assert.equal(g.aliases.get("decision:deadline"),g.byFinding[1].id);
  assert.equal(g.byFinding[1].state,"awaiting");
  assert.equal(g.counts.awaiting,1);
});
const range=(quote,start,state)=>({quote,start,end:start+quote.length,state});
test("repeated Unicode quotes only highlight exact validated occurrences",()=>{
  const s="🌱 जल्दी जल्दी";
  const r=range("जल्दी",s.lastIndexOf("जल्दी"),"unclear");
  const p=pieces(s,[r,range("wrong",3,"confirmed"),range(s[0],0,"confirmed"),{...r,start:-1},{...r,end:999}]);
  assert.deepEqual(p.map(t=>t.state),[undefined,"unclear"]);
  assert.equal(p.map(t=>t.value).join(""),s);
});
test("exclusion takes precedence over overlapping positive wording",()=>{
  const p=pieces("No login",[range("login",3,"confirmed"),range("No login",0,"excluded")]);
  assert.ok(p.every(x=>x.state==="excluded"&&x.hits.length===1));
});
test("shared wording stays unresolved until every decision is verified",()=>{
  const first=range("soon",0,"confirmed");
  for(const state of ["unclear","awaiting","confirmed"]){
    const [p]=pieces("soon",[first,{...first,state}]);
    assert.equal(p.state,state);assert.equal(p.hits.length,2);
  }
});
test("server checks concrete criteria before flagging style, cost and usability",()=>{
  const payload={title:"Site",industry:"General",summary:"Site",iconKey:"general",projectType:"Website",findings:[],
    questions:[],suggestions:[],pages:[],technicalDecisions:[],deadline:{status:"not_provided",quote:"",prompt:""}};
  const vague=s=>verifyAnalysis(payload,s).findings.filter(f=>f.kind==="unclear").map(f=>f.quote);
  assert.deepEqual(vague("Modern means white with navy. Affordable under ₹5000. User-friendly in 2 clicks."),[]);
  assert.deepEqual(vague("Modern, affordable and user-friendly."),["Modern","affordable","user-friendly"]);
});
test("dynamic projection preserves stable IDs, source and verified parent independence",()=>{
  const a=sample(),snap=JSON.stringify(a),g=model(a);
  assert.equal(JSON.stringify(a),snap);
  assert.deepEqual([...g.nodes.keys()],[...model(JSON.parse(snap)).nodes.keys()]);
  const parent=g.byFinding[0];
  assert.equal(parent.state,"confirmed");assert.ok(parent.open);
  assert.ok(g.edges.some(e=>e.from===parent.id&&e.to==="decision:booking"&&e.inferred));
  assert.equal(g.byFinding[2].state,"excluded");
  assert.equal(g.nodes.get("project").total,a.readinessBreakdown.totalCount);
});
test("asked, insufficient, pending and reopened are distinct from confirmed",()=>{
  const a=sample(),scope=restoreScope(a),q=allQuestions(a).find(q=>q.id==="deadline");
  recordScopeEvent(scope,q,"asked");
  assert.equal(model(a,scope).counts.awaiting,1);
  recordScopeEvent(scope,q,"response","ASAP");
  assert.equal(model(a,scope).byFinding[1].state,"unclear");
  for(const resolution of ["pending_review","reopened","verified"])
    assert.equal(visual({requirementStatus:"unclear",resolution}),resolution==="verified"?"confirmed":"unclear");
});
test("all filters preserve context and match counts, including empty sets",()=>{
  const g=model();
  assert.equal(Object.keys(modes).length,8);
  for(const mode of Object.keys(modes)){
    const v=subset(g,{mode});
    assert.ok(v.nodes.some(n=>n.id==="project"));assert.equal(v.hits.size,g.counts[mode]);
  }
  const parent=g.byFinding[0].id;
  assert.ok(subset(g,{mode:"missing"}).nodes.some(n=>n.id===parent));
  assert.ok(!subset(g,{collapsed:new Set([parent])}).nodes.some(n=>n.id==="decision:booking"));
  assert.equal(subset(g,{query:"impossible"}).nodes.length,1);
  assert.equal(subset(g,{query:"ASAP"}).hits.size,1);
});
function graph(links){
  const nodes=new Map(["project","a","b","c","d"].map(id=>[id,{id,label:id,state:id==="project"?"neutral":"missing",tracked:id==="c"}]));
  return organize(nodes,links.map(([from,to])=>({from,to,type:"depends_on"})));
}
test("parallel prerequisites share one identity and sit above their dependent",()=>{
  const g=graph([["c","a"],["c","b"],["d","c"]]);
  const pos=layout(subset(g),new Map([...g.nodes.keys()].map(id=>[id,{w:210,h:68}])),true);
  assert.equal(g.nodes.get("project").total,1);
  assert.equal(pos.get("a").y,pos.get("b").y);
  assert.ok(pos.get("a").y<pos.get("c").y&&pos.get("c").y<pos.get("d").y);
});
test("cycle members become peers without a false ordering",()=>{
  const g=graph([["b","a"],["a","b"]]);
  assert.equal(g.cycles.length,2);
  assert.deepEqual(g.parents.get("b"),["project"]);
});
for(const tree of [false,true])test((tree?"tree":"mind")+" placement has no collisions with mixed measured heights",()=>{
  const g=model(),v=subset(g),sizes=new Map(v.nodes.map(({id},i)=>[id,{w:180+i*4,h:i%3?64:135}]));
  const pos=layout(v,sizes,tree);
  assert.equal(pos.size,v.nodes.length);
  for(const a of pos.values())for(const b of pos.values())if(a!==b)
    assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2||Math.abs(a.y-b.y)>=(a.h+b.h)/2);
});
test("wheel and pinch scale around the pointer with bounded zoom",()=>{
  assert.deepEqual(zoomAt({x:10,y:10,z:1},2,20,30),{x:0,y:-10,z:2});
  assert.equal(zoomAt({x:0,y:0,z:1},9,0,0).z,2.2);
});
