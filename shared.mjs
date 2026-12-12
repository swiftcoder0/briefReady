import rules from "./domains.json" with {type:"json"};

function mentions(text, keywords) {
  const normalized = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu," ") + " ";
  return keywords.some(key => normalized.includes(" " + key.toLowerCase().replace(/-/g," ") + " "));
}

function summarizeDecisions(decisions) {
  const settledCount = decisions.filter(item => item.status === "settled").length;
  const totalCount = decisions.length;
  const percentage = Math.round((settledCount / totalCount) * 100);
  const label = settledCount === totalCount ? "All tracked decisions settled" : "Needs clarification";
  return { decisions, settledCount, totalCount, percentage, label };
}

export function readinessWithAnswers(analysis, answers) {
  const answered = new Set(analysis.questions.filter((q, index) => answers[index]?.trim()).map(q => q.id));
  const decisions = analysis.readinessBreakdown.decisions.map(item =>
    answered.has(item.id) ? { ...item, status: "settled" } : item
  );
  return summarizeDecisions(decisions);
}

export function applyDomainRules(analysis, request, override = "", type = "") {
  const industry = override || analysis.industry;
  const aliases = {Healthcare:/health|clinic|hospital|medical|dental/i, Education:/educat|school|learning|course/i,
    "E-commerce":/commerce|retail|store|shop/i};
  const active = Object.keys(aliases).find(key => aliases[key].test(industry)) ||
    (!override && type === "E-commerce" ? "E-commerce" : "General");
  const groups = [["General", rules.domains.General]];
  if (active !== "General") groups.push([active, rules.domains[active]]);
  const project = type || analysis.projectType;
  if (Object.hasOwn(rules.projectTypes,project)) groups.push([project,rules.projectTypes[project]]);
  const slots = groups.flatMap(([domain,items])=>items.map(slot=>({...slot,domain})));
  const questions = [], missing = [], decisions = [];
  for (const slot of slots) {
    const matches = analysis.findings.filter(f=>mentions(f.quote,slot.matchKeywords));
    const seen = mentions(request,slot.matchKeywords) || matches.length > 0;
    let settled = slot.id === "deadline" ? analysis.deadline.status === "clear" :
      (seen && !matches.some(f=>f.kind==="unclear") &&
       !request.split(/[.!;\n]/).some(part=>mentions(part,slot.matchKeywords) && /\?|to be confirmed|\btbd\b|undecided|pata nahi/i.test(part)));
    if (slot.id === "features") {
      settled = analysis.findings.some(f => f.kind === "confirmed" &&
        !/^(?:(?:a|an|the|modern|new) )?(?:\w+ )?(?:website|site|web site)$/i.test(f.quote.trim()) &&
        !mentions(f.quote, rules.domains.General.flatMap(rule => rule.matchKeywords)));
    }
    if (slot.id === "pages" && !seen) {
      settled = analysis.pages.some(page => page.kind === "requested");
    }
    const mentioned = seen || (slot.id === "deadline" && analysis.deadline.status !== "not_provided");
    const status = settled ? "settled" : mentioned ? "unclear" : "missing";
    if (!slot.followUpOnly) decisions.push({id:slot.id, label:slot.label, status});
    if (settled) continue;
    if (status === "missing") {
      const {id,label,priority,domain,reason} = slot;
      missing.push({id,label,domain,priority,reason});
    }
    questions.push({id:slot.id,label:slot.label,priority:slot.priority,
      prompt:slot.id === "deadline" && analysis.deadline.prompt || slot.defaultQuestion,context:slot.reason});
  }
  const prompts = new Set(questions.map(q=>q.prompt.toLowerCase().trim()));
  for (const question of analysis.questions) {
    const wording = question.label + " " + question.prompt;
    const slot = slots.find(s=>s.id==="deadline" ?
      /deadline|target date|launch date|go live|when.*(?:launch|deliver|ready)|kab tak/i.test(wording) :
      mentions(wording,s.matchKeywords));
    if (slot) {
      const existing = questions.find(q=>q.id===slot.id);
      if (existing && slot.id!=="deadline") Object.assign(existing,{prompt:question.prompt,context:question.context || existing.context});
      continue;
    }
    const key = question.prompt.toLowerCase().trim();
    if (!prompts.has(key)) {questions.push({...question,priority:"medium"});prompts.add(key);}
  }
  questions.sort((a,b)=>Number(b.priority==="high")-Number(a.priority==="high"));
  const readinessBreakdown = summarizeDecisions(decisions);
  const {settledCount,totalCount,percentage,label} = readinessBreakdown;
  return {...analysis,industry,missing,readinessBreakdown,clarityScore:{settledCount,totalCount,percentage,label},questions,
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
  for (const [index, question] of analysis.questions.entries()) {
    const answer = (answers[index] || "").trim();
    decisions.push("- **" + question.label + "** — " + (answer || "To be confirmed"));
    if (!answer) openQuestions.push("- " + question.prompt);
  }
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
    ...analysis.pages.map(p=>"- " + p.name + " (" + (p.kind==="requested"?"requested":"proposed layout") + ") — " + p.detail + " · “" + p.quote + "”"),
    "", "## Technical decisions", ...analysis.technicalDecisions.map(d=>"- "+d.label+" — "+d.detail),
    "", "## Missing details", ...(analysis.missing || []).map(m=>"- "+m.label+" — "+m.reason),
    "", "## Readiness", score?.label + " · " + score?.percentage + "% of decision slots covered",
    "", "## Scope conflicts", ...(analysis.conflicts || []).map(c=>"- "+c.message),
    "", "## Exclusions",
    ...(exclusions.length ? exclusions : ["None stated."]),
    "",
    "## Project decisions",
    ...(decisions.length ? decisions : ["No decisions recorded."]),
    "",
    "## Open questions",
    ...(openQuestions.length ? openQuestions : ["No outstanding follow-up questions."]),
    "",
    "## Source evidence",
    ...(evidence.length ? evidence : ["No findings with source evidence."]),
    "",
  ].join("\n");
}

export function validIconSlug(value) {
  return typeof value === "string" && value.length <= 64 &&
    /^[a-z0-9-]+$/.test(value) && value.trim() === value &&
    !value.startsWith("-") && !value.endsWith("-") && !value.includes("--");
}
