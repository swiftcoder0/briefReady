import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createBriefServer } from "../server.mjs";
import { applyDomainRules, allQuestions, validEntry } from "../shared.mjs";
import { projectScope, restoreScope, scopeReplies, recordScopeEvent, questionId, recentEntry } from "../scope-data.mjs";

const request = "Build a store website. Launch ASAP. No online payments.";
function fixture() {
  const finding = (label, quote, kind) => ({label, quote, kind, start:request.indexOf(quote)});
  return applyDomainRules({
    title:"Store", projectType:"Website", industry:"General", summary:"Store website", sourceKind:"live",
    findings:[finding("Store", "store website", "confirmed"), finding("Deadline","ASAP","unclear"),
      finding("Payments","No online payments","excluded")],
    questions:[], suggestions:["Newsletter"], technicalDecisions:[],
    pages:[{name:"Home",kind:"suggested",detail:"Proposed",quote:"store website"}],
    deadline:{status:"unclear", quote:"ASAP", prompt:"When should we launch?"}
  },request);
}

const graph = (a,s = restoreScope(a)) => projectScope(a,request,s);
const deadline = a => allQuestions(a).find(q => q.id === "deadline");
const ids = items => items.map(n => n.id).sort();

test("IDs survive reordering, JSON storage and moving questions between lists", () => {
  const a = fixture(), original = graph(a);
  const b = JSON.parse(JSON.stringify(a));
  b.findings.reverse();
  b.questions.reverse();
  b.scopeQuestions.push(b.questions.shift());
  assert.deepEqual(ids(graph(b).nodes), ids(original.nodes));
  assert.deepEqual(ids(graph(b).relationships), ids(original.relationships));
  const nodes = new Set(ids(original.nodes));
  assert.equal(nodes.size, original.nodes.length);
  assert.ok(original.relationships.every(r => nodes.has(r.from) && nodes.has(r.to)));
});

test("source evidence uses exact spans, absent evidence is never invented", () => {
  const a = fixture();
  a.findings[0].start++;
  const g = graph(a);
  assert.equal(g.nodes.find(n => n.label === "Store" && n.type === "requirement").requirementStatus,"unclear");
  assert.ok(g.evidence.every(e => request.slice(e.start,e.end) === e.quote));
  assert.ok(g.nodes.some(n => n.requirementStatus === "missing"));
  assert.ok(g.nodes.filter(n => n.requirementStatus === "missing").every(n => !n.evidenceId));
  assert.equal(g.nodes.find(n => n.label === "Payments").requirementStatus,"excluded");
  assert.equal(g.nodes.find(n => n.label === "Newsletter").origin,"ai");
  assert.equal(g.nodes.find(n => n.label === "Newsletter").requirementStatus,"proposed");
  assert.equal(g.nodes.find(n => n.label === "Home").requirementStatus,"proposed");
});

test("a shared rule produces one decision with several inferred links", () => {
  const a = fixture();
  const text = request + " Budget for design and budget for development.";
  for (const quote of ["Budget for design","budget for development"]) {
    a.findings.push({label:quote,quote,start:text.indexOf(quote),kind:"confirmed"});
  }
  const g = projectScope(a,text,restoreScope(a));
  assert.equal(g.nodes.filter(n => n.id === "decision:budget").length,1);
  const edges = g.relationships.filter(r => r.type === "related_decision" && r.to === "decision:budget");
  assert.equal(edges.length,2);
  assert.ok(edges.every(r => r.origin === "domain_rule_inference" && !r.evidenceId));
  assert.equal(g.nodes.filter(n => n.tracked).length,a.readinessBreakdown.totalCount);
});

test("asked, recorded and reopened are independent of original status and evidence", () => {
  const a = fixture(), q = deadline(a), s = restoreScope(a), original = structuredClone(a);
  const decision = () => graph(a,s).nodes.find(n => n.id === "decision:deadline");
  recordScopeEvent(s,q,"asked");
  assert.equal(decision().communication,"asked");
  assert.equal(decision().resolution,"unresolved");
  assert.equal(decision().requirementStatus,"unclear");
  recordScopeEvent(s,q,"response","Maybe later");
  assert.equal(decision().communication,"received");
  assert.equal(decision().resolution,"pending_review");
  assert.equal(decision().requirementStatus,"unclear");
  assert.throws(() => recordScopeEvent(s,q,"verified"));
  recordScopeEvent(s,q,"response","25 Jan 2027");
  recordScopeEvent(s,q,"reopened");
  assert.equal(decision().resolution,"reopened");
  assert.ok(scopeReplies(a,s).every(r => r === ""));
  assert.deepEqual(graph(a,s).responses.map(r => r.text),["Maybe later","25 Jan 2027"]);
  assert.deepEqual(graph(a,s).evidence,graph(original).evidence);
  assert.deepEqual(a,original);
});

test("legacy entry migrates without losing draft, previous edits, approvals or answers", () => {
  const a = fixture(), q = deadline(a);
  const entry = {request, analysis:a, type:"Website", domain:"", edited:"My edits",previousEdits:"Backup",
    approvals:["Newsletter"], answers:[[q.prompt,"25 Jan 2027"]]};
  assert.ok(validEntry(entry));
  const untouched = structuredClone(entry);
  const scope = restoreScope(a,entry);
  assert.deepEqual(entry,untouched);
  assert.equal(scope.events[0].at,null);
  const saved = JSON.parse(JSON.stringify(recentEntry({...entry,scope,draft:entry.edited,generatedBrief:"Updated"})));
  assert.ok(validEntry(saved));
  saved.analysis.questions.reverse();
  const restored = restoreScope(saved.analysis,saved);
  assert.equal(scopeReplies(saved.analysis,restored)[saved.analysis.questions.indexOf(deadline(saved.analysis))],"25 Jan 2027");
  assert.deepEqual(restored,scope);
  assert.equal(saved.edited,"My edits");
  assert.equal(saved.previousEdits,"Backup");
  assert.deepEqual(saved.approvals,["Newsletter"]);
});

test("ambiguous legacy replies are retained separately, never assigned to both decisions", () => {
  const a = fixture(), q = deadline(a);
  a.scopeQuestions.push({...q,id:"budget"});
  const answers = [[q.prompt,"Unsure"]];
  const scope = restoreScope(a,{answers});
  const restored = restoreScope(a,JSON.parse(JSON.stringify({scope})));
  assert.deepEqual(restored.unmatched,answers);
  assert.ok(scopeReplies(a,restored).every(text => !text));
});

test("changed questions cannot inherit answers by position or stale compatibility fields", () => {
  const a = fixture(), q = deadline(a), s = restoreScope(a);
  recordScopeEvent(s,q,"response","Tomorrow");
  const before = questionId(q);
  q.prompt = "Which project launches first?";
  assert.notEqual(questionId(q),before);
  const restored = restoreScope(a,{scope:s,answers:[[q.prompt,"Wrong answer"]]});
  assert.ok(scopeReplies(a,restored).every(r => !r));
  assert.equal(restored.events[0].questionId,before);
});

test("invalid event metadata falls back to legacy answers without trusting verification", () => {
  const a = fixture(), q = deadline(a);
  const s = restoreScope(a,{scope:{version:2,events:[{type:"verified"}]},answers:[[q.prompt,"ASAP"]]});
  assert.equal(graph(a,s).nodes.find(n => n.id === questionId(q)).resolution,"pending_review");
});

test("local server serves the shared scope module as JavaScript",async t => {
  const server = createBriefServer();
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => server.close());
  const res = await fetch("http://127.0.0.1:"+server.address().port+"/scope-data.mjs");
  assert.equal(res.status,200);
  assert.match(res.headers.get("content-type"),/javascript/);
  assert.match(await res.text(),/export function projectScope/);
});
