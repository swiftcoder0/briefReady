import rules from "./domains.json" with {type:"json"};

export function mentions(text, keywords) {
  const normalized = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu," ") + " ";
  return keywords.some(key => normalized.includes(" " + key.toLowerCase().replace(/-/g," ") + " "));
}

function summarizeDecisions(decisions) {
  const settledCount = decisions.filter(item => item.status === "settled").length;
  const totalCount = decisions.length;
  const percentage = totalCount ? Math.round((settledCount / totalCount) * 100) : null;
  const label = !totalCount ? "No applicable decisions" : settledCount === totalCount ? "All tracked decisions settled" : "Needs clarification";
  return { decisions, settledCount, totalCount, percentage, label };
}

function accepted(q, answer) {
  return answer?.resolution==="verified" && answer.prompt===q.prompt && answer.id===q.id &&
    typeof answer.text==="string" ? answer.text.trim() : "";
}

export function readinessWithAnswers(analysis, answers) {
  const answered = new Set(allQuestions(analysis).filter((q, index) => q.id && accepted(q,answers[index])).map(q => q.id));
  const unique = new Map(analysis.readinessBreakdown.decisions.filter(d=>d.applicable!==false).map(d=>[d.id,d]));
  const decisions = [...unique.values()].map(item =>
    answered.has(item.id) ? { ...item, status: "settled" } : item
  );
  return summarizeDecisions(decisions);
}

export function allQuestions(analysis) {
  return analysis.questions.concat(analysis.scopeQuestions || []);
}

const noLogin = /\b(?:no|without|skip|exclude|don['’]t (?:add|need|want))\s+(?:a\s+)?(?:student\s+)?log[ -]?in\b/i;
const noPayment = /\b(?:no|without|skip|exclude|don['’]t (?:add|need|want))\s+(?:online\s+)?payments?\b/i;
const marks = /\b(?:marks|test scores?|exam results?)\b/i;
function isMarksLookup(question) {
  const wording = question.label + " " + question.prompt;
  return marks.test(wording) && /\b(?:check|view|see|access|lookup|look up|retrieve|verify|identify|privacy|securely)\b/i.test(wording)
    && !/\b(?:upload|update|publish|import|enter)\b.*\b(?:marks|scores|results)\b/i.test(question.prompt);
}
const deadlineQuestion = /deadline|target date|launch date|go live|when.*(?:launch|deliver|ready)|kab tak/i;

function rankQuestions(analysis, request, templates) {
  const pending = new Map(templates.map(q => [q.id,q]));
  const specific = [];
  const asksForMarks = marks.test(request) && noLogin.test(request);
  const ai = analysis.questions;
  if (asksForMarks) {
    const lookup = ai.find(q => isMarksLookup(q) && /log[ -]?in|sign[ -]?in/i.test(q.prompt));
    specific.push(lookup ? {...lookup, workflow:true} : {
      workflow:true,
      label:"Private marks lookup",
      prompt:"Without a login, how should each student verify their identity and see only their own marks?",
      context:"A student’s results should stay private."
    });
  }
  for (const question of ai) {
    const wording = question.label + " " + question.prompt;
    if (asksForMarks && isMarksLookup(question)) continue;
    const workflow = /\b(?:conflict|lookup|lead|uploads?|downloads?|forms?|workflow|booking|appointments?|access|privacy|marks?)\b/i.test(wording);
    let id;
    if (deadlineQuestion.test(wording) && !workflow) id = "deadline";
    else if (/\b(?:budget|cost range|price range|spending limit|bajat)\b/i.test(wording)) id = "budget";
    else if(pending.has("booking") && /appointment process|booking rules|booking method|book appointments|live slots|booking request/i.test(wording)) id="booking";
    else if (!workflow) {
      const slot = rules.domains.General.find(s => mentions(question.label,s.matchKeywords));
      id = slot?.id;
      if (/acceptance|final delivery|definition of done|before approving|finished (?:site|project)/i.test(wording)) id = "acceptance";
      if (/content owner|who (?:will |should )?(?:provide|supply|write)/i.test(wording)) id = "content";
      if (/hosting|domain name|deployment/i.test(wording)) id = "hosting";
    }
    if (id) {
      const template = pending.get(id);
      if (!template) continue;
      const tailored = {...template, prompt:question.prompt, context:question.context || template.context};
      if (id === "deadline" || id === "budget") {
        pending.set(id, tailored);
      } else {
        pending.delete(id);
        specific.push(tailored);
      }
      continue;
    }
    if (/browsers?|certificat|assessment|enrol(?:l)?ment/i.test(wording) &&
        !/browser|certificat|assessment|enrol(?:l)?ment/i.test(request)) continue;
    const match = templates.find(t => t.label.toLowerCase() === question.label.toLowerCase());
    if (match) pending.delete(match.id);
    specific.push({...question, id:match?.id, workflow});
  }
  // Never lose a source-specific question because a generic slot shares a word.
  const blockers = ["deadline","budget"].map(id => pending.get(id)).filter(Boolean);
  specific.sort((a,b) => Number(Boolean(b.workflow)) - Number(Boolean(a.workflow)));
  const other = [...pending.values()].filter(q => !blockers.includes(q));
  other.sort((a,b) => Number(b.priority === "high") - Number(a.priority === "high"));
  const questions = [], scopeQuestions = [];
  const seen = new Set();
  for (const q of [...blockers, ...specific, ...other]) {
    const key = q.prompt.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const {workflow, scopeOnly, ...item} = q;
    if (scopeOnly || questions.length >= 7) scopeQuestions.push(item);
    else questions.push(item);
  }
  const highCount = Math.min(5, Math.max(4, questions.length - 2));
  questions.forEach((q,i) => { q.priority = i < highCount ? "high" : "medium"; });
  return {questions, scopeQuestions};
}

export function applyDomainRules(analysis, request, override = "", type = "") {
  const industry = override || analysis.industry;
  const aliases = {Healthcare:/health|clinic|hospital|medical|dental/i, Education:/educat|school|learning|course|coaching/i,
    "E-commerce":/commerce|retail|store|shop/i};
  const active = Object.keys(aliases).find(key => aliases[key].test(industry)) ||
    (!override && type === "E-commerce" ? "E-commerce" : "General");
  const groups = [["General", rules.domains.General]];
  if (active !== "General") groups.push([active, rules.domains[active]]);
  const project = type || analysis.projectType;
  if (Object.hasOwn(rules.projectTypes,project)) groups.push([project,rules.projectTypes[project]]);
  const slots = groups.flatMap(([domain,items])=>items.map(slot=>({...slot,domain})));
  const templates = [], missing = [], decisions = [];
  const publicSite = project === "Website" && (noLogin.test(request) || noPayment.test(request));
  for (const slot of slots) {
    const matches = analysis.findings.filter(f=>mentions(f.quote,slot.matchKeywords));
    const seen = mentions(request,slot.matchKeywords) || matches.length > 0;
    if (publicSite && slot.domain === "Education") {
      const current = request.split(/[.!?;\n]/).some(part => mentions(part,slot.matchKeywords) &&
        !/\b(?:maybe|later|future|eventually|phase 2)\b/i.test(part));
      if (!current) continue;
    }
    let settled = slot.id === "deadline" ? analysis.deadline.status === "clear" :
      (seen && !matches.some(f=>f.kind==="unclear") &&
       !request.split(/[.!;\n]/).some(part=>mentions(part,slot.matchKeywords) && /\?|to be confirmed|\btbd\b|undecided|pata nahi/i.test(part)));
    if (slot.id === "booking") {
      const clauses=request.split(/[.!?;\n]/).filter(part=>/\b(?:book|booking|appointments?|slots?|walk-in|parchi)\b/i.test(part));
      settled=clauses.some(part=>!/\b(?:or|maybe|might|later|no|not|without|tbd|undecided)\b/i.test(part) &&
        /\b(?:booking requests and time slots|booking request form|request an appointment|(?:select|choose|pick|reserve|book) (?:an? |the )?(?:available |live |time )*slots?|(?:book|booking) (?:by|via|through) (?:phone|whatsapp|email)|walk-in only|staff (?:approve|confirm)s? (?:each |all )?(?:booking|appointment))\b/i.test(part)) &&
        !matches.some(f=>f.kind==="unclear");
    }
    if (slot.id === "budget" && /\b(?:reasonable|affordable|low|cheap|flexible|tbd)\b/i.test(request) &&
        !/(?:[$₹€£]\s*\d|\b(?:budget|cost|price|rs\.?|inr|usd)\D{0,18}\d)/i.test(request)) settled = false;
    if (slot.id === "features") {
      settled = analysis.findings.some(f => f.kind === "confirmed" &&
        !/^(?:(?:a|an|the|modern|new) )?(?:\w+ )?(?:website|site|web site)$/i.test(f.quote.trim()) &&
        !mentions(f.quote, rules.domains.General.flatMap(rule => rule.matchKeywords)));
    }
    if (slot.id === "pages" && analysis.pages.some(page => page.kind === "requested")) settled = true;
    const mentioned = seen || (slot.id === "deadline" && analysis.deadline.status !== "not_provided");
    const status = settled ? "settled" : mentioned ? "unclear" : "missing";
    if (!slot.followUpOnly) decisions.push({id:slot.id, label:slot.label, status});
    if (settled) continue;
    if (status === "missing") {
      const {id,label,priority,domain,reason} = slot;
      missing.push({id,label,domain,priority,reason});
    }
    templates.push({id:slot.id,label:slot.label,priority:slot.priority,
      scopeOnly:slot.followUpOnly || (slot.followUpUnlessMentioned && !seen),
      prompt:slot.id === "deadline" && analysis.deadline.prompt || slot.defaultQuestion,context:slot.reason});
  }
  const {questions, scopeQuestions} = rankQuestions(analysis, request, templates);
  const readinessBreakdown = summarizeDecisions(decisions);
  const {settledCount,totalCount,percentage,label} = readinessBreakdown;
  return {...analysis,industry,missing,readinessBreakdown,clarityScore:{settledCount,totalCount,percentage,label},questions,scopeQuestions,
    conflicts:analysis.verificationReport?.conflicts || []};
}

export function maskPII(text) {
  const counts = new Map(), replacements = new Map();
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"\]]+|[\w.+%-]+@[\w.-]+\.[a-z]{2,}|[\w.+-]+@[a-z][\w-]*|\+?\d(?:[\s().-]*\d){9,14}/gi;
  return text.replace(pattern, raw => {
    let type = "PHONE", suffix = "", value = raw;
    if (/^(https?:\/\/|www\.)/i.test(raw)) {
      type="URL"; suffix=raw.match(/[.,;!?)]+$/)?.[0] || ""; value=raw.slice(0,raw.length-suffix.length);
    } else if (raw.includes("@")) type=raw.split("@")[1].includes(".")?"EMAIL":"UPI";
    if (!replacements.has(value)) {
      const n=(counts.get(type)||0)+1; counts.set(type,n); replacements.set(value,"["+type+"_"+n+"]");
    }
    return replacements.get(value)+suffix;
  });
}

export function validEntry(entry) {
  const str=x=>typeof x==="string", arr=(x,fn)=>Array.isArray(x)&&x.every(fn);
  const fields=(x,keys)=>x && keys.every(k=>str(x[k]));
  if (!fields(entry,["request","type","domain"]) || !entry.request.trim() ||
      !arr(entry.answers,x=>Array.isArray(x)&&x.length===2&&x.every(str)) || !arr(entry.approvals,str) ||
      !(entry.edited==null||str(entry.edited)) || !str(entry.previousEdits)) return false;
  const a=entry.analysis;
  if (!fields(a,["title","industry","projectType","summary"]) ||
      !fields(a.deadline,["status","quote"]) || !["clear","unclear","not_provided"].includes(a.deadline.status) ||
      !arr(a.findings,f=>fields(f,["label","quote"])&&["confirmed","excluded","unclear"].includes(f.kind)&&
        Number.isInteger(f.start)&&f.start>=0&&f.quote.length>0&&entry.request.slice(f.start,f.start+f.quote.length)===f.quote) ||
      !arr(a.pages,p=>fields(p,["name","detail","quote"])&&["requested","suggested"].includes(p.kind)) ||
      !arr(a.questions,q=>fields(q,["label","prompt"])) || !arr(a.suggestions,str) ||
      !arr(a.technicalDecisions,t=>fields(t,["label","detail"]))) return false;
  if (a.scopeQuestions && !arr(a.scopeQuestions,q=>fields(q,["label","prompt"]))) return false;
  if (a.readinessBreakdown && !arr(a.readinessBreakdown.decisions, item =>
    fields(item, ["id","label"]) && ["settled","unclear","missing"].includes(item.status))) return false;
  if (!a.clarityScore) return true;
  return Number.isFinite(a.clarityScore.percentage) && Number.isInteger(a.clarityScore.settledCount) &&
    Number.isInteger(a.clarityScore.totalCount) && str(a.clarityScore.label) &&
    arr(a.missing,m=>fields(m,["label","reason","domain","priority","id"])) &&
    arr(a.conflicts,c=>fields(c,["message","itemLabel","type","exclusionLabel","exclusionQuote"]));
}
export function composeBrief(analysis, answers, approvals) {
  const score = analysis.readinessBreakdown ? readinessWithAnswers(analysis, answers) : analysis.clarityScore;
  const byKind = (kind) => analysis.findings.filter((finding) => finding.kind === kind);
  const deliverables = [
    ...byKind("confirmed").map((finding) => finding.label),
    ...analysis.suggestions.filter((_, index) => approvals.includes(analysis.suggestions[index])),
  ];
  const exclusions = byKind("excluded").map((finding) => "- " + finding.label);
  const decisions = analysis.deadline.status === "clear"
    ? ["- **Deadline** — " + analysis.deadline.quote]
    : [];
  const openQuestions = [];
  const answersById = new Map();
  for (const [index, question] of allQuestions(analysis).entries()) {
    const answer = accepted(question,answers[index]);
    if (!answer && index >= analysis.questions.length) continue;
    decisions.push("- **" + question.label + "** — " + (answer || "To be confirmed"));
    if (!answer) openQuestions.push("- " + question.prompt);
    else if (question.id) answersById.set(question.id, answer);
  }
  const missing = (analysis.missing || []).filter(item => !answersById.has(item.id));
  const evidence = analysis.findings.map(({ label, quote, kind }) =>
    "- **" + ({confirmed:"Client wants",excluded:"Leave out",unclear:"Unclear"})[kind] + " · " + label + "** — “" + quote.replace(/\r?\n/g, "\n  ") + "”");
  return [
    "# " + analysis.title + " project brief",
    "",
    "**Industry** — " + analysis.industry,
    "**Project type** — " + analysis.projectType,
    "",
    analysis.summary, "",
    "## Deliverables and requirements",
    ...(deliverables.length ? deliverables.map((item) => "- [ ] " + item) : ["To be confirmed."]),
    "",
    "## Pages and sections",
    ...(answersById.has("pages") ? ["Client reply — " + answersById.get("pages")] : []),
    ...(!analysis.pages.length && !answersById.has("pages") ? ["To be confirmed."] : []),
    ...analysis.pages.map(p=>"- " + p.name + " (" + (p.kind==="requested"?"requested":"proposed layout") + ") — " + p.detail + " · “" + p.quote + "”"),
    ...(analysis.technicalDecisions.length ? ["", "## Technical decisions", ...analysis.technicalDecisions.map(d=>"- "+d.label+" — "+d.detail)] : []),
    ...(missing.length ? ["", "## Missing details", ...missing.map(m=>"- "+m.label+" — To be confirmed")] : []),
    "", "## Readiness", score?.percentage==null ? "No applicable decisions" : score.label + " · " + score.percentage + "% of decision slots covered",
    ...(analysis.conflicts?.length ? ["", "## Scope conflicts", ...analysis.conflicts.map(c=>"- "+c.message)] : []),
    "", "## Exclusions",
    ...(exclusions.length ? exclusions : ["None stated."]),
    "",
    "## Project decisions",
    ...(decisions.length ? decisions : ["No decisions recorded."]),
    "",
    "## Open questions",
    ...(openQuestions.length ? openQuestions : ["No outstanding follow-up questions."]),
    "",
    "## Source evidence from the original request",
    ...(evidence.length ? evidence : ["No findings with source evidence."]),
    "",
  ].join("\n");
}

export function validIconSlug(value) {
  return typeof value === "string" && value.length <= 64 &&
    /^[a-z0-9-]+$/.test(value) && value.trim() === value &&
    !value.startsWith("-") && !value.endsWith("-") && !value.includes("--");
}

export const loadingWords = Object.freeze([
  "Reading", "Thinking", "Analysing", "Pondering", "Exploring",
  "Unpacking", "Connecting", "Reviewing", "Organising", "Decoding",
  "Reasoning", "Interpreting", "Untangling", "Refining", "Structuring"
]);

// Draw without replacement, including across the boundary between two rounds.
export function loadingSequence(random = Math.random) {
  let pool = [], previous;
  return () => {
    if (!pool.length) pool = [...loadingWords];
    let index = Math.floor(random() * pool.length);
    if (pool[index] === previous) index = (index + 1) % pool.length;
    [previous] = pool.splice(index, 1);
    return previous;
  };
}

export async function readProviderResponse(response,onSwitch) {
  if (!response.headers?.get("content-type")?.includes("application/x-ndjson")) return response.json();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", switched = false;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    buffer += value;
    const newline = buffer.indexOf("\n");
    if (!switched && newline >= 0) {
      const event = JSON.parse(buffer.slice(0,newline));
      buffer = buffer.slice(newline+1);
      switched = true;
      onSwitch(event);
    }
  }
  if (!switched || !buffer.trim()) throw new Error("Connection interrupted. Please try again.");
  return JSON.parse(buffer);
}
