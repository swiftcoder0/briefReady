import rules from "./domains.json" with {type:"json"};
export const negation = /\b(no need for|no|not|don['’]?t|do not|without|exclud(?:e|ing)|skip|never|except|nahi|nhi|na|mat|bina|baad mein)\b|नहीं|बिना/iu;
export function excludedSpan(source,span) {
  const prefix = source.slice(Math.max(0,span.start-80),span.start).split(/[.!?;\n]|\b(?:but|however|instead|and (?:add|include|enable|allow|support))\b/i).pop();
  const suffix = source.slice(span.end).match(/^\s+(?:(?:abhi|chahiye)\s+)?(?:nahi|nhi|mat dalna|not needed|नहीं)\b/i)?.[0] || "";
  const match = negation.exec(prefix + span.quote + suffix);
  if (!match) return null;
  const start = Math.min(span.start,span.start-prefix.length+match.index), end=span.end+suffix.length;
  return {start,end,quote:source.slice(start,end)};
}
export function requestedSections(source) {
  const sections = [];
  for (const section of rules.websiteSections) {
    const pattern = new RegExp("\\b(?:" + section.terms.join("|") + ")\\b","gi");
    for (const match of source.matchAll(pattern)) {
      const start = match.index, end = start + match[0].length;
      const prefix = source.slice(0,start).split(/[.!?;\n]/).pop();
      if (!/\b(?:put|need|want|include|add|show|list|display|download|upload|with|sections?|pages?|provide|have)\b/i.test(prefix)) continue;
      if (/\b(?:maybe|later|optional|eventually|consider|like|similar to)\b/i.test(prefix)) continue;
      if (/\b(?:could|should|might|possibly|if|instead of)\b/i.test(prefix)||/^[^.!?;\n]*\?/.test(source.slice(end)))continue;
      if (/^(map|menu)$/i.test(match[0])&&/\b(?:site|road|navigation|drop[- ]?down)\s*$/i.test(prefix))continue;
      const span = {quote:match[0],start,end};
      if (excludedSpan(source,span) || /^\s+(?:later|optional|is optional|not needed)\b/i.test(source.slice(end))) continue;
      const name=match[0][0].toUpperCase()+match[0].slice(1);
      sections.push({...span, name, terms:section.terms});
      break;
    }
  }
  return sections;
}
export function explicitDate(text=""){
  const iso=text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)||[];
  const dates=text.match(/\b(?:\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?),?\s+20\d\d\b/gi)||[];
  if(iso.length+dates.length!==1)return "";
  let value=iso[0];
  if(!value){
    const parts=dates[0].replace(/(\d)(st|nd|rd|th)\b/gi,"$1").replace(",","").split(/\s+/);
    const month=parts.find(p=>/^[a-z]/i.test(p)).toLowerCase();
    const m="january february march april may june july august september october november december".split(" ").findIndex(s=>s===month||s.slice(0,3)===month)+1;
    value=[parts[2],String(m).padStart(2,"0"),parts.find(p=>/^\d{1,2}$/.test(p)).padStart(2,"0")].join("-");
  }
  const parsed=new Date(value+"T00:00:00Z");
  return Number.isFinite(+parsed)&&parsed.toISOString().startsWith(value)?value:"";
}

export function mentions(text, keywords) {
  const normalized = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu," ") + " ";
  return keywords.some(key => normalized.includes(" " + key.toLowerCase().replace(/-/g," ") + " "));
}

function summarizeDecisions(decisions) {
  decisions=[...new Map(decisions.filter(d=>d.applicable!==false).map(d=>[d.id,d])).values()];
  const groups=new Map();
  for(const d of decisions){
    const group=rules.readinessCategories.find(c=>c.ids.includes(d.id))??rules.readinessCategories[0];
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(d);
  }
  const categories=rules.readinessCategories.filter(c=>groups.has(c)).map(group=>{
    const {label,weight}=group,items=groups.get(group);
    const credit=items.reduce((sum,d)=>sum+(d.status==="settled"?1:d.partial&&d.status==="unclear"?0.5:0),0)/items.length;
    return {label,weight,earned:weight*credit,ids:items.map(d=>d.id)};
  });
  const available=categories.reduce((sum,c)=>sum+c.weight,0);
  const earned=categories.reduce((sum,c)=>sum+c.earned,0);
  const settledCount = decisions.filter(item => item.status === "settled").length;
  const totalCount = decisions.length;
  const percentage = available ? Math.round(100*earned/available) : null;
  const label = !totalCount ? "No applicable decisions" : settledCount === totalCount ? "All tracked decisions settled" : "Needs clarification";
  return { decisions, settledCount, totalCount, percentage, label, categories, available, earned };
}

function accepted(q, answer) {
  return answer?.resolution==="verified" && answer.prompt===q.prompt && answer.id===q.id &&
    typeof answer.text==="string" ? answer.text.trim() : "";
}

export function readinessWithAnswers(analysis, answers) {
  const answered = new Set(allQuestions(analysis).filter((q, index) => q.id && accepted(q,answers[index])).map(q => q.id));
  const unique = new Map(analysis.readinessBreakdown.decisions.filter(d=>d.applicable!==false).map(d=>[d.id,d]));
  const decisions = [...unique.values()].map(item =>
    answered.has(item.id) ? { ...item, status: "settled",partial:false } : item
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
  const style=analysis.findings.find(f=>f.kind==="unclear"&&/visual style|aesthetic|design reference|benchmark/i.test(f.label));
  const styleQuestion=/visual|aesthetic|design (?:style|reference)|reference (?:sites?|websites?)|colou?r|look and feel|premium|modern/i;
  const excludedPayments=noPayment.test(request)||analysis.findings.some(f=>f.kind==="excluded"&&/\bpayments?\b/i.test(f.quote));
  const offTopic=q=>excludedPayments&&/\b(?:pay|paying|payments?|payment gateways?|invoices?|billing|settle|stripe|paypal|upi)\b/i.test(q.prompt)
    && !/\b(?:cash on delivery|cod|offline payments?|invoices?|billing)\b/i.test(request);
  if(style){
    specific.push({label:"Visual style",prompt:"Can you share a reference website or colours that match what you mean by “"+style.quote+"”?",context:"Agree on the visual direction."});
  }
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
    if(offTopic(question)||style&&styleQuestion.test(wording))continue;
    if(pending.has("form")&&/\b(?:forms?|enquir(?:y|ies)|inquir(?:y|ies))\b/i.test(wording)&&/fields|collect|sent|receive|capture|details|information/i.test(wording)){
      if(!specific.some(q=>q.id==="form"))specific.push({...pending.get("form"),workflow:true});
      continue;
    }
    if(pending.has("reservation")&&/\breservations?\b/i.test(wording)||
       pending.has("booking")&&/\b(?:appointments?|booking|time slots?)\b/i.test(wording)&&!/\b(?:cancel|cancellation|reschedule|availability|privacy)\b/i.test(wording)||
       pending.has("tracking")&&/metrics|measurements|workout data/i.test(wording))continue;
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
  const other = [...pending.values()].filter(q => !blockers.includes(q)&&!specific.some(item=>item.id===q.id));
  other.sort((a,b) => Number(b.priority === "high") - Number(a.priority === "high"));
  const questions = [], scopeQuestions = [];
  const seen = new Set();
  const urgent=other.filter(q=>["booking","form","reservation","tracking"].includes(q.id));
  const visual=specific.filter(q=>q.label==="Visual style");
  const prioritized=specific.filter(q=>!visual.includes(q));
  for (const q of [...blockers,...prioritized.slice(0,2),...urgent,...visual,...prioritized.slice(2),...other]) {
    if(offTopic(q))continue;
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

// Tracked slots depend on the original message and explicit user choices.
// Model-generated page labels, categories and quote boundaries may vary per run.
function domainFor(request,project){
  if(project==="E-commerce")return "E-commerce";
  if(/\b(?:clinics?|healthcare|medical|dental|hospitals?|patients?|doctors?)\b/i.test(request)||/^appointment booking\b/i.test(request))return "Healthcare";
  if(/\b(?:schools?|coaching|education|university|college|students?|courses?|e-learning|lms)\b/i.test(request))return "Education";
  if(/\b(?:e[- ]?commerce|online (?:store|shop)|shopify|retail|shopping cart|checkout|product catalogue|cash on delivery)\b/i.test(request))return "E-commerce";
  return "General";
}
function explicitFeatures(request){
  return request.split(/[.!?;\n]/).some(sentence=>{
    const positive=sentence.split(/\b(?:no|without|exclude|maybe|optional|later|not|skip|don't)\b/i)[0];
    return /\b(?:profiles?|reservations?|booking|book appointments?|checkout|catalogue|product filters?|tracking|timetable|gallery|contact form|lead form|menu|search|chat|registration|login|uploads?|downloads?|charts?|payments?|ordering)\b/i.test(positive)
      || /\b(?:with|include|includes|show|display|support|add|enable|allow)\s+(?!(?:a |an )?(?:simple|modern|clean|basic|features?|budget|hosting|deadline|design|style)\b)[\w-]+\s+[\w-]+/i.test(positive);
  });
}
export function applyDomainRules(analysis, request, override = "", type = "") {
  const industry = override || analysis.industry;
  const aliases = {Healthcare:/health|clinic|hospital|medical|dental/i, Education:/educat|school|learning|course|coaching/i,
    "E-commerce":/commerce|retail|store|shop/i};
  const project = type || analysis.projectType;
  const active = override ? Object.keys(aliases).find(key=>aliases[key].test(override))||"General" : domainFor(request,project);
  const groups = [["General", rules.domains.General]];
  if (active !== "General") groups.push([active, rules.domains[active]]);
  if (Object.hasOwn(rules.projectTypes,project)) groups.push([project,rules.projectTypes[project]]);
  const slots = groups.flatMap(([domain,items])=>items.map(slot=>({...slot,domain})));
  if(project==="Mobile app"||project==="E-commerce"){
    const feature=rules.projectTypes.Website.find(s=>s.id==="features");
    slots.push({...feature,domain:project,defaultQuestion:"What should users be able to do?"});
  }
  const templates = [], missing = [], decisions = [];
  const positive=request.split(/[.!?;\n]|\bbut\b/i).map(s=>s.split(/\b(?:no|not|without|exclude|skip|don't|maybe|optional|later|consider)\b/i)[0]).join("\n");
  const sections=requestedSections(request);
  const form=sections.find(s=>/\bform$/i.test(s.quote));
  const wantsBooking=/\b(?:appointments?|appointment booking)\b/i.test(positive);
  const wantsReservation=/\btable reservations?\b/i.test(positive);
  function workflow(id,label,prompt){
    slots.push({id,label,defaultQuestion:prompt,matchKeywords:[],priority:"high",domain:project,reason:"The workflow affects the effort and handover."});
  }
  if(form)workflow("form","Form workflow","Which fields should the "+form.quote+" collect, and where should submissions go?");
  if(/\b(?:tracking workouts|track workouts|workout tracking)\b/i.test(positive))
    workflow("tracking","Workout tracking","Which measurements should users log for each workout?");
  if(wantsReservation)workflow("reservation","Table reservations","Should guests book an available table instantly, or should staff confirm each request?");
  if(wantsBooking&&active!=="Healthcare")workflow("booking","Appointment workflow","Should customers choose an available slot or send a request for staff to confirm?");
  const publicSite = project === "Website" && (noLogin.test(request) || noPayment.test(request));
  for (const slot of slots) {
    if(slot.followUpOnly&&!mentions(request,slot.matchKeywords))continue;
    const seen = mentions(request,slot.matchKeywords);
    if (publicSite && slot.domain === "Education") {
      const current = request.split(/[.!?;\n]/).some(part => mentions(part,slot.matchKeywords) &&
        !/\b(?:maybe|later|future|eventually|phase 2)\b/i.test(part));
      if (!current) continue;
    }
    let settled = slot.id === "deadline" ? analysis.deadline.status === "clear" :
      (seen && !request.split(/[.!;\n]/).some(part=>mentions(part,slot.matchKeywords) && /\?|to be confirmed|\b(?:tbd|maybe|optional|later)\b|undecided|pata nahi/i.test(part)));
    let partial=false;
    if(slot.id==="tracking")settled=/\b(?:reps|weight|distance|sets|duration|calories)\b/i.test(positive);
    if(slot.id==="form"){
      const fields=/\b(?:name|phone|email)\b.*\b(?:name|phone|email)\b/i.test(positive);
      const destination=/\b(?:send|email|forward|submit|deliver|route)\w*\b.{0,40}\b(?:to|inbox|crm)\b/i.test(positive);
      settled=fields&&destination;partial=fields||destination;
    }
    if(slot.id==="reservation"){
      settled=/\b(?:instant(?:ly)?|staff (?:will |must )?(?:confirm|approve)|by phone)\b/i.test(positive);
    }
    if (slot.id === "booking") {
      const clauses=request.split(/[.!?;\n]/).filter(part=>/\b(?:book|booking|appointments?|slots?|walk-in|parchi)\b/i.test(part));
      settled=clauses.some(part=>!/\b(?:or|maybe|might|later|no|not|without|tbd|undecided)\b/i.test(part) &&
        /\b(?:booking requests and time slots|booking request form|(?:select|choose|pick|reserve|book) (?:an? |the )?(?:available |live |time )*slots?|(?:book|booking) (?:by|via|through) (?:phone|whatsapp|email)|walk-in only|staff (?:will |must )?(?:approve|confirm)s? (?:each |all )?(?:booking|appointment)s?)\b/i.test(part)) &&
        !clauses.some(part=>/\b(?:tbd|undecided|not sure)\b/i.test(part));
      partial=!settled&&/\brequest an appointment\b/i.test(positive);
      if(partial)slot.defaultQuestion="How should staff confirm appointment requests and let customers know?";
    }
    if(slot.id==="content")settled=/\b(?:i|we|you|client|team|agency|freelancer|studio)\b.{0,30}\b(?:provide|supply|send|write|create|handle|own|prepare)\w*\b.{0,50}\b(?:photos?|text|images?|copy|content|assets?)\b|\b(?:photos?|text|content|images?|copy)\b.{0,22}\b(?:provided|supplied|written) by\b/i.test(positive);
    if(slot.id==="budget")settled=/(?:[$₹€£]\s*\d|\b(?:budget|cost|rs\.?|inr|usd)\D{0,16}\d|\d\s*(?:rupees|inr|usd|dollars))/i.test(positive);
    if(slot.id==="hosting"&&settled){
      partial=!(mentions(positive,["hosting","deployment","host karega","होस्टिंग"])&&mentions(positive,["domain","domain name"]));
      settled=!partial;
    }
    if (slot.id === "features") {
      settled = explicitFeatures(request)||sections.length>0||wantsBooking;
    }
    if(slot.id==="pages")settled=sections.length>0||request.split(/[.!?;\n]/).some(part=>
      !/\b(?:no|without|maybe|optional|later|tbd|undecided)\b/i.test(part) &&
      /\b(?:pages|sections)\s*[:\-]\s*\w|\b(?:home|about|contact|services|pricing|product|landing|blog|gallery)\s+(?:page|section)\b/i.test(part));
    const mentioned = seen || partial || ["form","reservation","tracking"].includes(slot.id)||slot.id==="booking"&&wantsBooking || (slot.id === "deadline" && analysis.deadline.status !== "not_provided");
    const status = settled ? "settled" : mentioned ? "unclear" : "missing";
    if (!slot.followUpOnly) decisions.push({id:slot.id, label:slot.label, status,...(partial&&!settled?{partial:true}:{})});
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
    "", "## Readiness", score?.percentage==null ? "No applicable decisions" : score.label + " · " + score.percentage + "% weighted brief readiness",
    ...(score?.categories||[]).map(c=>"- "+c.label+" — "+Number(c.earned.toFixed(2))+"/"+c.weight+" points"),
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
