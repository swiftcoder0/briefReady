import { allQuestions, mentions } from "./shared.mjs";
import rules from "./domains.json" with {type:"json"};
import { validAssessment, checkReply, splitReply, verdict } from "./verification.mjs";

const rulesById = new Map([...Object.values(rules.domains), ...Object.values(rules.projectTypes)]
  .flat().map(rule => [rule.id, rule]));

// Identifiers are scoped to a saved analysis. Never use display order or
// expose raw client text in DOM keys. This fingerprint is not a security hash.
function key(type, ...parts) {
  let a = 2166136261, b = 5381;
  for (const c of JSON.stringify(parts)) {
    const n = c.codePointAt(0);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b, 33) ^ n;
  }
  return type + ":" + (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36);
}

export const questionId = q => key("question", q.id || null, q.label, q.prompt);
export const requirementId = f => /^requirement:[a-z0-9-]{3,64}$/.test(f.uid) ? f.uid : key("requirement", f.start, f.quote, f.label);
export const decisionId = slot => "decision:" + slot;

// Retain the existing Scope associations, but never pick one of several
// equally plausible questions arbitrarily. A text match is only an inference.
export function linkedQuestion(analysis, item, kind) {
  const questions = allQuestions(analysis);
  const unique = matches => matches.length === 1 ? matches[0] : undefined;
  if (kind === "missing") return questions.find(q => q.id === item.id);
  if (kind !== "unclear") return;
  const deadlineQuote=analysis.deadline.quote;
  // Gemini can return “Deliver ASAP” for the finding and “ASAP” for the
  // deadline. Only coalesce a single timing phrase, never a compound request.
  const timingOnly=deadlineQuote && item.quote?.includes(deadlineQuote) &&
    /^(?:(?:deliver|delivery|launch|deadline|finish|complete|please|by|it|go live)\b[\s:,-]*)*[.!?]?$/i
      .test(item.quote.replace(deadlineQuote,"").trim());
  if (item.quote && (item.quote === deadlineQuote || timingOnly)) {
    const deadline = questions.find(q => q.id === "deadline");
    if (deadline) return deadline;
  }
  const normalize = value => value.toLowerCase().trim();
  return unique(questions.filter(q => normalize(q.label) === normalize(item.label))) ||
    unique(questions.filter(q => item.quote.length >= 4 && normalize(q.prompt).includes(normalize(item.quote))));
}

// Store only user events. Requirement text, evidence and links are derived
// from the original analysis, never trusted from a second saved graph.
function validEvent(event) {
  return event && typeof event.questionId === "string" &&
    ["asked", "response", "reopened","confirmed"].includes(event.type) &&
    (event.at === null || Number.isSafeInteger(event.at)) &&
    (!["response","confirmed"].includes(event.type) || (typeof event.text === "string" && !!event.text.trim()));
}

export function restoreScope(analysis, entry = {}) {
  const questions = allQuestions(analysis);
  const saved = entry.scope;
  if (saved?.version === 2 && Array.isArray(saved.events) && saved.events.every(validEvent)) {
    // Keep history if a prompt is no longer present, without attaching it
    // to a different question. Only current IDs participate in projections.
    const unmatched = Array.isArray(saved.unmatched) ? saved.unmatched.filter(pair =>
      Array.isArray(pair) && pair.length === 2 && pair.every(v => typeof v === "string")) : [];
    const events=[];
    for(const event of saved.events){
      const q=questions.find(q=>questionId(q)===event.questionId);
      if(event.type==="confirmed"){
        const prior=events.findLast(e=>e.questionId===event.questionId);
        if(prior?.type!=="response" || prior.text!==event.text || prior.assessment?.outcome!=="sufficient" ||
          (q && !validAssessment(prior.assessment,q,event.text)))continue;
        events.push({...event,assessment:prior.assessment});
      }else if(q && event.assessment && !validAssessment(event.assessment,q,event.text||"")){
        events.push({...event,assessment:undefined});
      }else events.push(event);
    }
    return { version:2, events, unmatched };
  }
  // v1 used prompt text. Do not apply a single legacy answer to two decisions.
  const events = [];
  const unmatched = [];
  for (const [prompt, text] of entry.answers || []) {
    if (!text.trim()) continue;
    const candidates = questions.filter(q => q.prompt === prompt);
    if (candidates.length === 1 && entry.answers.filter(([p,v]) => p === prompt && v.trim()).length === 1) {
      events.push({ questionId:questionId(candidates[0]), type:"response", text, at:null, prompt });
    } else unmatched.push([prompt,text]);
  }
  return { version:2, events, unmatched };
}

export function recordScopeEvent(scope, question, type, text, at = Date.now()) {
  if(type==="confirmed")throw new TypeError("Review the reply first");
  const event = { questionId:questionId(question), type, at, prompt:question.prompt };
  if (type === "response") event.text = text;
  if (!validEvent(event)) throw new TypeError("Invalid scope event");
  scope.events.push(event);
  return event;
}

export function currentReply(scope,q){
  const id=questionId(q);
  return scope.events.findLast(e=>e.questionId===id);
}

export function confirmedAnswers(analysis,scope){
  const latest=latestEvents(scope);
  return allQuestions(analysis).map(q=>{
    const event=latest.get(questionId(q));
    if(event?.type!=="confirmed" || event.assessment?.outcome!=="sufficient" ||
       !validAssessment(event.assessment,q,event.text))return null;
    return {resolution:"verified",id:q.id,prompt:q.prompt,text:event.assessment.quote};
  });
}

export function confirmReply(scope,q,event){
  if(!event || currentReply(scope,q)!==event || event.type!=="response" ||
     event.assessment?.outcome!=="sufficient" || !validAssessment(event.assessment,q,event.text))return false;
  scope.events.push({...event,type:"confirmed",at:Date.now()});
  return true;
}

// Save first, then assess. A late network response cannot replace a newer
// answer, a reopen, or a result from another project.
export async function assessReply(scope,q,event,context,remote){
  let result=checkReply(q,event.text,context);
  if(!result) {
    try {
      result=await remote({question:q,reply:event.text,...context});
      if(!validAssessment(result,q,event.text))throw Error("Invalid verification");
    } catch {
      result=verdict(q,"unavailable","","Verification unavailable. Your response is saved. Retry when ready.");
    }
  }
  if(currentReply(scope,q)!==event || event.type!=="response")return false;
  event.assessment=result;
  return true;
}

// Additional decisions get independent evidence and require their own review.
export function relatedReplies(analysis,scope,primary,text,context){
  if(splitReply(text).length<2) return [];
  const found=[];
  for(const q of allQuestions(analysis)){
    if(q===primary || !["budget","deadline","booking"].includes(q.id) ||
      currentReply(scope,q)?.text || q.id===primary.id)continue;
    const result=checkReply(q,text,context);
    if(result?.outcome==="sufficient" && result.quote!==text)found.push({q,result});
  }
  return found;
}

function latestEvents(scope) {
  return new Map(scope.events.map(e => [e.questionId, e]));
}

// Round 2 compatibility projection. A recorded answer is not evidence of
// verification. The map and verification layer must use the states below.
export function scopeReplies(analysis, scope) {
  const latest = latestEvents(scope);
  return allQuestions(analysis).map(q => latest.get(questionId(q))?.text ?? "");
}

export function recentEntry({request, domain, type, analysis, scope, approvals, draft, generatedBrief, previousEdits}) {
  const replies = scopeReplies(analysis, scope);
  return {
    request, domain, type, analysis, scope, approvals,
    answers:allQuestions(analysis).map((q,i) => [q.prompt, replies[i]]),
    edited:draft === generatedBrief ? null : draft, previousEdits
  };
}

function status(event) {
  if (event?.type === "confirmed") return { communication:"received", resolution:"verified", outcome:"sufficient" };
  if (event?.type === "response") return { communication:"received",
    resolution:!event.assessment || event.assessment.outcome==="sufficient" ? "pending_review":"unresolved",
    outcome:event.assessment?.outcome ?? "unchecked" };
  if (event?.type === "reopened") return { communication:"unasked", resolution:"reopened" };
  return { communication:event ? "asked" : "unasked", resolution:"unresolved" };
}

export function projectScope(analysis, request, scope) {
  const latest = latestEvents(scope);
  const nodes = new Map(), links = new Map(), evidence = new Map();
  const root = { id:"project", type:"project", label:analysis.title };
  nodes.set(root.id, root);
  function link(from, to, type, origin, evidenceId) {
    const id = key("link", from, to, type);
    links.set(id, { id, from, to, type, origin, ...(evidenceId && { evidenceId }) });
  }
  function add(node, origin = "structural") {
    nodes.set(node.id, node);
    link(root.id, node.id, "contains", origin, node.evidenceId);
  }
  function source(quote, start) {
    if (!quote || !Number.isInteger(start) || start < 0 ||
        request.slice(start, start + quote.length) !== quote) return;
    const id = key("source", start, quote);
    evidence.set(id, { id, origin:"client_request", start, end:start + quote.length, quote });
    return id;
  }
  const questions = allQuestions(analysis);
  const tracked = analysis.readinessBreakdown.decisions;
  const slots = new Map(tracked.map(d => [d.id, d]));
  for (const m of analysis.missing) if (!slots.has(m.id)) slots.set(m.id, {...m,status:"missing"});
  for (const d of slots.values()) {
    const related = questions.filter(q => q.id === d.id);
    const events=related.map(q=>latest.get(questionId(q))).filter(Boolean);
    const event=events.find(e=>e.type==="confirmed") ?? events.at(-1);
    const initial = d.status === "settled" ? "confirmed" : d.status;
    add({ id:decisionId(d.id), type:"decision", label:d.label, origin:"domain_rule",
      requirementStatus:event?.type==="confirmed"?"confirmed":initial, tracked:d.applicable!==false && tracked.some(t => t.id === d.id),
      ...status(event), ...(initial === "confirmed" && {resolution:"settled_by_analysis"}) });
  }
  for (const q of questions) {
    const id = questionId(q);
    nodes.set(id, {id, type:"question", label:q.label, prompt:q.prompt, ...status(latest.get(id))});
    if (slots.has(q.id)) link(decisionId(q.id), id, "clarified_by", "rule_id");
    else link(root.id, id, "contains", "structural");
  }
  for (const f of analysis.findings) {
    const id = requirementId(f);
    const evidenceId = source(f.quote, f.start);
    const q = linkedQuestion(analysis, f, f.kind);
    const state = q ? status(latest.get(questionId(q))) : status();
    if (evidenceId && f.kind !== "unclear") state.resolution = "source_backed";
    add({ id, type:"requirement", label:f.label, origin:evidenceId ? "client_request" : "unverified",
      requirementStatus:state.resolution==="verified" ? "confirmed" : evidenceId ? f.kind : "unclear", ...state, evidenceId },
      evidenceId ? "client_request" : "structural");
    if (q) {
      link(id, questionId(q), "clarified_by", "inferred");
      if (slots.has(q.id)) link(id, decisionId(q.id), "related_decision", "inferred");
    }
    // A keyword match indicates relevance only, never a proven dependency.
    if (evidenceId && f.kind !== "excluded") {
      for (const slot of slots.keys()) {
        const rule = rulesById.get(slot);
        const booking = slot==="booking" && /\bbook(?:ing)?\s+(?:an?\s+)?appointments?\b/i.test(f.quote);
        if (rule && (booking || mentions(f.quote, rule.matchKeywords))) {
          link(id, decisionId(slot), "related_decision", "domain_rule_inference");
        }
      }
    }
  }
  for (const page of analysis.pages) {
    // Older demos lack offsets. Resolve only unambiguous literal occurrences.
    const start = page.start ?? (request.indexOf(page.quote) === request.lastIndexOf(page.quote)
      ? request.indexOf(page.quote) : -1);
    const evidenceId = source(page.quote, start);
    const requested = page.kind === "requested" && evidenceId;
    add({id:key("page",page.name,page.quote), type:"page", label:page.name, evidenceId,
      origin:requested ? "client_request" : "suggestion",
      requirementStatus:requested ? "confirmed" : "proposed"}, requested ? "client_request" : "structural");
  }
  const origin = analysis.sourceKind === "demo" ? "demo" :
    analysis.sourceKind === "live" ? "ai" : "unknown";
  for (const label of analysis.suggestions) {
    add({id:key("suggestion",label), type:"suggestion", label, origin, requirementStatus:"proposed"});
  }
  for (const t of analysis.technicalDecisions) {
    add({id:key("technical",t.label,t.detail), type:"technical", label:t.label, detail:t.detail,
      origin, requirementStatus:"inferred"});
  }
  return { nodes:[...nodes.values()], relationships:[...links.values()], evidence:[...evidence.values()],
    responses:scope.events.filter(e => e.type === "response").map(e => ({...e, origin:"client_reply"})) };
}
