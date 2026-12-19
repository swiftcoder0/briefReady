import { installGuide } from "./guide.mjs";
import {loadingSequence,readProviderResponse} from "./shared.mjs";
import {studio, blockers} from "./studio.mjs";
import {installHome} from "./home/home.mjs";
import {workspace,hydrate,uuid,explicitDate,dueLabel,localProjects} from "./home/projects.mjs";
import {shareReview} from "./home/collaboration.mjs";
import {agreementDesk} from "./home/agreements.mjs";
import {account} from "./home/cloud.mjs";
import {projectManager} from "./home/manager.mjs";
import { allQuestions, readinessWithAnswers, applyDomainRules, maskPII, validEntry, composeBrief } from "./shared.mjs";
import { linkedQuestion, requirementId, decisionId, questionId, restoreScope, recordScopeEvent, confirmedAnswers, projectScope, recentEntry, confirmReply, currentReply, assessReply, relatedReplies } from "./scope-data.mjs";
import {checkReply} from "./verification.mjs";
import {scopeMap} from "./scope-map.mjs";
import {mapModel,modes} from "./map-model.mjs";
import {highlight,explanation,explainedStyle} from "./highlights.mjs";
const hospitalRequest = "I need a modern hospital website with hospital information and doctor details. I also want patients to book appointments. Please complete it as soon as possible.";

const hospitalDemo = {
  title: "Hospital Website",
  industry: "Healthcare",
  projectType: "Website",
  iconKey: "hospital",
  lucideIcon: "hospital",
  summary: "You need to build a website for a hospital where visitors can learn about the hospital, view doctors and book appointments.",
  findings: [
    { kind: "confirmed", label: "Hospital information", quote: "hospital information" },
    { kind: "confirmed", label: "Doctor details and profiles", quote: "doctor details" },
    { kind: "confirmed", label: "Appointment booking facility", quote: "patients to book appointments" },
    { kind: "unclear", label: "Visual style", quote: "modern" },
    { kind: "unclear", label: "Deadline", quote: "as soon as possible" },
  ],
  pages: [
    { name: "Hospital information page", detail: "Hospital information and services", kind: "suggested", quote: "hospital information" },
    { name: "Doctor profiles", detail: "Profiles for selected doctors", kind: "suggested", quote: "doctor details" },
    { name: "Book appointments", detail: "Booking page · process to confirm", kind: "suggested", quote: "patients to book appointments" },
  ],
  deadline: { status: "unclear", quote: "as soon as possible", prompt: "When should the website go live?" },
  questions: [
    { label: "Doctors to display", prompt: "Which doctors should we show?", context: "All doctors or only selected doctors?" },
    { label: "Appointment process", prompt: "Should patients pick a time slot or send a booking request?", context: "Should patients choose available time slots, or send a request?" },
    { label: "Visual style", prompt: "Do you have a website or colours you like?", context: "Does the client have a reference website or preferred colours?" },
    { label: "Final delivery", prompt: "What should the finished site include?" },
  ],
  suggestions: ["Hospital departments", "Contact and location", "Admin dashboard", "Patient login"],
  suggestionDetails: {
    "Hospital departments": "Cardiology, dental, emergency and other departments",
    "Contact and location": "Address, phone number and map",
    "Admin dashboard": "Staff tools for doctors and appointment requests",
    "Patient login": "Personal patient accounts",
  },
  technicalDecisions: [
    { label: "Backend", detail: "May be needed for appointment management." },
    { label: "Database", detail: "May be needed to save appointment records." },
    { label: "Admin panel", detail: "Depends on how hospital staff manage information." },
  ],
};

const clinicRequest = "Need a clinic website with appointment booking. Make it modern and deliver ASAP. No online payments.";

const clinicFindings = [
  { kind: "confirmed", label: "Clinic website", quote: "clinic website" },
  { kind: "confirmed", label: "Appointment booking", quote: "appointment booking" },
  { kind: "excluded", label: "No online payments.", quote: "No online payments" },
  { kind: "unclear", label: "Launch date", quote: "ASAP" },
  { kind: "unclear", label: "Visual direction", quote: "modern" },
];

const clinicQuestions = [
  { prompt: "What is the target launch date?", label: "Launch date" },
  { prompt: "Live slots or staff confirmation?", label: "Booking rules" },
  { prompt: "Who provides the text and photos?", label: "Content owner" },
  { prompt: "Any design examples?", label: "Visual direction" },
  { prompt: "What’s the budget?", label: "Budget" },
  { prompt: "What should the finished site include?", label: "Acceptance criteria" },
];


const byId = (id) => document.getElementById(id);
const message = byId("message");
const error = byId("request-error");
const source = byId("source-message");
const domainSelect = byId("domain-select");
const draft = byId("draft");
const exportStatus = byId("export-status");
const analyzeButton = byId("analyze");
const loadSample = byId("load-sample");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const projectTypeField = byId("type-options");
const categories = ["confirmed", "unclear", "missing"];
let category = "confirmed";
let selectedKey = "";
let rows = [];
let feedbackTimer;

function notify(text) {
  const toast = byId("copy-feedback");
  clearTimeout(feedbackTimer);
  toast.textContent = text;
  toast.hidden = false;
  feedbackTimer = setTimeout(() => { toast.hidden = true; }, 2700);
}

// A folded ribbon drawn at high resolution, using only the brand ink.
function drawSignature() {
  const canvas = byId("signature");
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-0.21);
  ctx.lineWidth = 1.65;
  for (let i = 0; i < 41; i++) {
    const t = i / 40;
    ctx.strokeStyle = "hsl(153 55% " + (24 + 35 * t) + "%)";
    ctx.beginPath();
    for (let j = 0; j <= 300; j++) {
      const a = 2 * Math.PI * j / 300;
      const x = (128 + 24 * t) * Math.cos(a);
      const y = 52 * Math.sin(2 * a + (t - .5) * .86) + 23 * (2*t-1) * Math.sin(a);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
drawSignature();

const screens = ["request", "review", "scopemap", "questions", "changes", "preview"];
let analyzedRequest = "";
let analyzedDomain = "";
let analyzedType = "";
const selectedType = () => projectTypeField.value;
let projectId, pendingProject;
byId("account-reload").onclick=()=>location.reload();
let restoring=new URL(location.href).searchParams.has("br-login");
try{restoring ||= !!sessionStorage.getItem("br.account")||!!sessionStorage.getItem("br.demo")||
  (new URL(location.href).searchParams.has("code")&&!!localStorage.getItem("br.email.pkce"));}catch{}
// Pause new sign-ins without removing saved sessions or the standalone client review routes.
const guestOnly=byId("account-panel").hasAttribute("data-guest-only");
const connecting=guestOnly?null:account();
if(restoring)document.querySelector(".main").inert=true;
const cloud=restoring?await connecting:null;
document.querySelector(".main").inert=false;
const store=workspace({cloud,report:notify});
const readRecent=()=>store.list().filter(item=>!item.archived&&!item.pendingBrief);
function saveRecent() {
  if (!analysis) return;
  if(analysis.sourceKind==="demo"&&!projectId&&!cloud?.demo)return;
  const existing=store.list().find(item=>item.id===projectId);
  if(projectId&&!existing)return;
  const entry=recentEntry({
    request: analyzedRequest, domain: analyzedDomain, type: analyzedType, analysis, scope,
    approvals: analysis.suggestions.filter((_, i) => suggestionFields[i].checked),
    draft:draft.value, generatedBrief, previousEdits
  });
  const record={...(existing||{id:uuid(),createdAt:Date.now()}),...entry,pendingBrief:false};
  if(!record.manualDue){
    const verified=confirmedAnswers(analysis,scope).find(a=>a?.id==="deadline");
    record.due=explicitDate(verified?.text||(analysis.deadline?.status==="clear"?analysis.deadline.quote:""));
  }
  if(store.save(record)){
    projectId=record.id;
    renderShortcuts();
  }else notify("Couldn’t save project. Export your brief before leaving.");
}

function setType(value) {
  projectTypeField.value = value;
  if (!projectTypeField.value) projectTypeField.value = "Website";
}

function renderShortcuts() {
  const list = byId("recent-shortcuts");
  list.replaceChildren();
  const entries = readRecent().slice(0, 4);
  if (entries.length) list.append(element("p","eyebrow","Recent"));
  for (const entry of entries) {
    const button = element("button");
    button.append(explorerIcon("file"), element("span", "", entry.name||entry.analysis.title));
    button.onclick = () => {
      byId("workspace-nav").classList.remove("menu-open");
      byId("menu-toggle").setAttribute("aria-expanded","false");
      openRecent(entry);
    };
    list.append(button);
  }
}

function openRecent(entry, action) {
  pendingProject=undefined;
  byId("draft-project").hidden=true;
  if(entry.pendingBrief){
    loadTemplate(entry.request);
    pendingProject=entry.id;
    setType(entry.type);
    byId("draft-project").textContent=entry.name+" · Draft";
    byId("draft-project").hidden=false;
    updateRequestHint();
    return;
  }
  projectId=entry.id;
  hydrate(entry);
  analyzedRequest = message.value = entry.request;
  analyzedDomain = domainSelect.value = entry.domain;
  analyzedType = entry.type;
  setType(entry.type);
  analysis = entry.analysis.readinessBreakdown ? entry.analysis : applyDomainRules(entry.analysis,entry.request,entry.domain,entry.type);
  const booking=analysis.readinessBreakdown.decisions.find(d=>d.id==="booking");
  if(booking?.status==="settled"){
    const updated=applyDomainRules(analysis,entry.request,entry.domain,entry.type);
    const revised=updated.readinessBreakdown.decisions.find(d=>d.id==="booking");
    if(revised&&revised.status!=="settled"){
      booking.status=revised.status;
      if(!allQuestions(analysis).some(q=>q.id==="booking")){
        const q=allQuestions(updated).find(q=>q.id==="booking");
        if(q)(analysis.scopeQuestions??=[]).push(q);
      }
      analysis.readinessBreakdown=readinessWithAnswers(analysis,[]);
    }
  }
  renderAnalysis(entry, new Set(entry.approvals));
  generatedBrief = buildBrief();
  draft.value = entry.edited ?? generatedBrief;
  previousEdits = entry.previousEdits || "";
  updateDraftControls();
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = "";
  byId("recent-panel").close();
  if (!action) return showReview();
  const page = {questions:"questions",preview:"preview",sync:"preview",checks:"preview"}[action] || "review";
  history.pushState(null,"","#"+page);
  showScreen();
  if(action==="missing")document.querySelector('[data-open="missing"]').click();
  if(action==="approval")byId("approval-nav").click();
  if (["checks","sync","chat-launch"].includes(action)) byId(action).click();
}

function showRecentList(){manager.show();}

for (const trigger of document.querySelectorAll("[data-panel]")) {
  trigger.addEventListener("click", () => {
    if (trigger.dataset.panel === "recent-panel") showRecentList();
    byId(trigger.dataset.panel).showModal();
  });
}
let sourceRanges = [];
let analysis;
let activeScreen;
let pending = false;
let replies = [];
let scope;
let suggestionFields = [];
let generatedBrief = "";
let previousEdits = "";

function normalizeRequest(value) {
  return value.toLowerCase().trim().replace(/\s+/g, " ").replace(/\s+([.!?])/g, "$1");
}

function demoAnalysis(request, sample) {
  const findQuote = (quote) => new RegExp(quote.split(" ").join("\\s+"), "i").exec(request);
  return {
    ...sample,
    findings: sample.findings.map((finding) => {
      const match = findQuote(finding.quote);
      return { ...finding, quote: match[0], start: match.index };
    }),
    pages: sample.pages.map((page) => ({ ...page, quote: findQuote(page.quote)[0] })),
    deadline: { ...sample.deadline, quote: findQuote(sample.deadline.quote)[0] },
    discardedFindings: 0,
  };
}

const clinicDemo = {
  title: "Clinic website",
  industry: "Healthcare",
  projectType: "Website",
  iconKey: "hospital",
  lucideIcon: "hospital",
  summary: "Create a clinic website where patients can book appointments.",
  findings: clinicFindings,
  pages: [
    { name: "Clinic home page", detail: "Clinic overview", kind: "suggested", quote: "clinic website" },
    { name: "Appointment booking", detail: "Booking page · staff workflow to confirm", kind: "suggested", quote: "appointment booking" },
  ],
  deadline: { status: "unclear", quote: "ASAP", prompt: "What is the target launch date?" },
  questions: clinicQuestions,
  suggestions: ["Appointment reminders"],
  suggestionDetails: {
    "Appointment reminders": "Reminders before appointments",
  },
  technicalDecisions: [
    { label: "Booking workflow", detail: "The implementation depends on how patients request appointments and staff confirm them." },
  ],
};

const demos = new Map([
  [normalizeRequest(hospitalRequest), hospitalDemo],
  [normalizeRequest(clinicRequest), clinicDemo],
]);

function updateRequestHint() {
  const empty = !message.value.trim();
  analyzeButton.hidden = empty;
  byId("start-tools").hidden = !empty;
  byId("message-meta").hidden = empty;
  byId("word-count").textContent = (message.value.trim().match(/\S+/g) || []).length + " words";
  const isDemo = selectedType() === "Website" && demos.has(normalizeRequest(message.value)) && !domainSelect.value;
  byId("request-note").textContent = isDemo
    ? " · Offline demo sample"
    : "";
}

function clearRequestError() {
  error.hidden = true;
  message.removeAttribute("aria-invalid");
}


const map=scopeMap(showDetails);
let graph, inspected=[];
const wording=byId("wording"), content=byId("wording-content");
byId("close-wording").onclick=()=>wording.close();
byId("view-request").onclick=()=>openWording([]);
function showDetails(box,n){
  const status=n.outcome==="sufficient"&&n.resolution==="pending_review"?"Pending review":modes[n.state];
  if(status)box.append(element("strong","",status));
  if(n.quote)box.append(detailField("Original wording","“"+n.quote+"”"));
  if(n.origin==="domain_rule")box.append(messageLine("Source · Project rules"));
  if(n.origin==="ai"||n.origin==="suggestion")box.append(messageLine(n.origin==="ai"?"Source · AI suggestion":"Suggested layout"));
  if(n.detail)box.append(messageLine(n.detail));
  if(n.affects?.length)box.append(detailField("May affect",n.affects.map(id=>graph.nodes.get(id).label).join(", ")));
  if(n.type==="requirement"&&n.state==="confirmed"&&n.origin!=="agreement")box.append(criteriaButton(n.id));
  const open=blockers(graph,n.id);
  if(open.length){
    const group=element("details","");
    group.append(element("summary","","What is blocking this? · "+open.length),messageLine("Related open decisions · inferred links need review"));
    for(const child of open){
      const b=element("button","text-button",child.label+" · "+(graph.parents.get(child.id)?.length||1)+" linked");
      b.onclick=()=>openWording([child.id]);
      group.append(b);
    }
    box.append(group);
  }
  if(n.total)box.append(messageLine(n.open+" of "+n.total+" decisions open"));
  if(n.state!=="neutral"&&n.type==="requirement")box.append(messageLine(explanation(n)));
  for(const index of n.qs){
    const q=allQuestions(analysis)[index];
    box.append(detailField("Ask the client",q.prompt),copyAction(q.prompt,"Copy question"),replyForm(index));
  }
}
function openWording(ids){
  inspected=ids;
  content.replaceChildren();
  if(ids.length){
    for(const id of ids){
      const n=graph.nodes.get(id);
      if(n){content.append(element("h3","",n.label));showDetails(content,n);}
    }
  }else highlight(content,analyzedRequest,sourceRanges,-1,inspectHits);
  if(!wording.open)wording.showModal();
}
function inspectHits(hits){
  const ids=[...new Set(hits.map(n=>n.id))];
  openWording(ids);
}
function refreshGraph(reset=false){
  graph=mapModel(analysis,analyzedRequest,scope);
  map.update(graph,reset);
  if(wording.open)openWording(inspected);
}
function showSource(selected = -1, reveal = true) {
  if(selected>=0&&reveal)setFullRequest(true);
  sourceRanges=[];
  const add=(n,index,quote,start)=>{
    if(n && quote && ["confirmed","unclear","awaiting","excluded"].includes(n.state))
      sourceRanges.push({...n,index,quote,start,end:start+quote.length});
  };
  analysis.findings.forEach((f,i)=>{
    if(f.kind==="unclear"&&/^(modern|clean|simple|basic)$/i.test(f.quote)&&explainedStyle(analyzedRequest,f.start,f.start+f.quote.length))return;
    add(graph.byFinding[i],i,f.quote,f.start);
  });
  const deadline=analysis.deadline.quote;
  const slot="decision:deadline";
  if(deadline&&analyzedRequest.indexOf(deadline)===analyzedRequest.lastIndexOf(deadline))
    add(graph.nodes.get(graph.aliases.get(slot)||slot),analysis.findings.length,deadline,analyzedRequest.indexOf(deadline));
  const pages=[...graph.nodes.values()].filter(n=>n.type==="page");
  analysis.pages.forEach((p,i)=>{
    if(p.kind==="requested")add(pages[i],analysis.findings.length+1+i,p.quote,p.start??analyzedRequest.indexOf(p.quote));
  });
  const previousScroll=source.scrollTop;
  const activeMark=highlight(source,analyzedRequest,sourceRanges,selected,inspectHits);
  source.scrollTop=previousScroll;
  for(const button of document.querySelectorAll("[data-highlight]"))
    button.setAttribute("aria-pressed",String(Number(button.dataset.highlight)===selected));
  byId("source-feedback").textContent=activeMark?"Highlighted: "+activeMark.textContent:"Select a highlighted phrase to review its evidence.";
  if(activeMark&&reveal){
    source.scrollTop=Math.max(0,activeMark.offsetTop-12);
    source.scrollIntoView({block:"nearest"});
  }
}

function shortBullet(value) {
  return value.replace(/[.\u3002]+$/u, "");
}

function appendListItem(list, value) {
  const item = document.createElement("li");
  item.textContent = value;
  list.append(item);
  return item;
}

function appendDetailItem(list, title, description) {
  const item = document.createElement("li");
  const heading = document.createElement("strong");
  heading.textContent = shortBullet(title);
  item.append(heading);
  if (description) item.append(messageLine(shortBullet(description)));
  list.append(item);
  return item;
}

function messageLine(value) {
  const paragraph = document.createElement("p");
  paragraph.className = "help";
  paragraph.textContent = value;
  return paragraph;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function explorerIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

function detailField(title, value) {
  const box = element("div", "explorer-field");
  box.append(element("h4", "", title), element("p", "", value));
  return box;
}

function copyAction(text, label) {
  const button = element("button", "text-button explorer-copy");
  button.type = "button";
  button.append(explorerIcon("copy"), document.createTextNode(label));
  button.addEventListener("click", () => copyText(text));
  return button;
}

// Keep original findings immutable. Replies are decisions, never new deliverables.
function buildRows() {
  return scopeRows(analysis,analyzedRequest,scope,graph,replies);
}
function scopeRows(analysis,analyzedRequest,scope,graph,replies) {
  const items = [];
  const linked = new Set();
  const questions = allQuestions(analysis);
  const indices = new Map(questions.map((q,i) => [questionId(q),i]));
  const questionByNode = new Map();
  for (const edge of projectScope(analysis, analyzedRequest, scope).relationships) {
    if (edge.type === "clarified_by" && !questionByNode.has(edge.from)) {
      questionByNode.set(edge.from, indices.get(edge.to));
    }
  }
  function add(item, kind, index, key) {
    const q = questionByNode.get(key) ?? -1;
    if (q >= 0) linked.add(q);
    const answer = replies[q];
    items.push({item, index, key, q, answer, kind:answer ? "confirmed" : kind});
  }
  analysis.findings.forEach((item,index) => {
    if (item.kind !== "excluded"&&graph?.nodes.get(requirementId(item))?.state!=="excluded") add(item, item.kind, index, requirementId(item));
  });
  for(const n of graph.nodes.values())if(n.origin==="agreement"&&n.state==="confirmed")
    add({label:n.label,kind:"agreement",reason:n.detail},"confirmed",-1,n.id);
  for (const item of analysis.missing) add(item, "missing", -1, decisionId(item.id));
  for (const [q,question] of questions.entries()) {
    if (linked.has(q)) continue;
    const answer = replies[q];
    const decision = analysis.readinessBreakdown.decisions.find(item => item.id === question.id);
    if (answer || decision?.status === "unclear") {
      items.push({item:question, index:-1, key:questionId(question), q, answer, kind:answer ? "confirmed" : "unclear"});
    }
  }
  return items;
}

function renderScope(preferredKey = selectedKey) {
  rows = buildRows();
  for (const button of document.querySelectorAll("[data-open]")) {
    const kind = button.dataset.open;
    const number = button.querySelector("[data-count]");
    const count = rows.filter(row => row.kind === kind).length;
    if (number.textContent !== String(count)) {
      number.textContent = count;
      if (!reducedMotion.matches) number.animate([{transform:"translateY(4px)",opacity:.3}, {transform:"none",opacity:1}],220);
    }
    button.setAttribute("aria-pressed",String(category === kind));
  }
  document.querySelector(".metrics").style.setProperty("--tab", categories.indexOf(category));
  byId("group-title").textContent = "Work left before quoting";
  const list = byId("requirements");
  list.replaceChildren();
  const shown = rows.filter(row => row.kind === category);
  if (category === "confirmed") {
    shown.sort((a,b) => Number(Boolean(a.answer)) - Number(Boolean(b.answer)));
    byId("group-title").textContent = shown.some(row => !row.answer) ? "Work to do" : "Confirmed decisions";
  }
  const firstDecision = shown.find(row => row.answer);
  for (const row of shown) {
    if (row === firstDecision && row !== shown[0]) {
      list.append(element("h2","eyebrow","Confirmed decisions"));
    }
    const button = element("button","requirement");
    button.dataset.key = row.key;
    button.setAttribute("aria-controls","inspector");
    const name = element("span");
    name.append(element("strong","",shortBullet(row.item.label)));
    if (row.answer) name.append(element("small","","Client reply"));
    button.append(explorerIcon(category), name, explorerIcon("next"));
    button.onclick = () => selectRow(row, true);
    list.append(button);
  }
  if (!shown.length) list.append(messageLine({confirmed:"No confirmed work yet.", unclear:"No unclear items left.", missing:"No missing details left."}[category]));
  selectRow(shown.find(row => row.key === preferredKey) || shown[0]);
}

function selectRow(row, interactive = false) {
  const panel = byId("inspector");
  selectedKey = row?.key || "";
  for (const button of byId("requirements").children) {
    if (button.dataset.key) button.setAttribute("aria-pressed",String(button.dataset.key === selectedKey));
  }
  panel.replaceChildren();
  panel.hidden = !row;
  showSource(row?.index ?? -1, false);
  if (!row) return;
  const {item,index,answer,q} = row;
  const question = allQuestions(analysis)[q];
  const sourceLabel = item.kind==="agreement"?"Approved revision":answer ? "Confirmed by client" : {confirmed:"Requested by client", unclear:"Needs clarification", missing:"Missing decision"}[category];
  panel.append(element("p","eyebrow",sourceLabel),element("h3","",shortBullet(item.label)));
  if (index >= 0) {
    const quote = detailField("Original wording", "“" + item.quote + "”");
    const actions = element("div","actions");
    const highlight = element("button","text-button","Show in request");
    highlight.onclick = () => showSource(index);
    actions.append(highlight,copyAction(item.quote,"Copy wording"));
    quote.append(actions);
    panel.append(quote);
  }
  if (answer) panel.append(detailField("Client reply",answer));
  else if (item.reason || question?.context) panel.append(detailField("Why it matters",item.reason || question.context));
  if (question) {
    const field = detailField(answer ? "Original question" : "Ask the client",question.prompt);
    const actions = element("div","actions");
    const reply = element("button","button primary",answer ? "Edit reply" : "Add client reply");
    reply.onclick = () => {
      const form = replyForm(q);
      actions.replaceWith(form);
      form.querySelector("textarea").focus();
    };
    actions.append(reply,copyAction(question.prompt,"Copy question"));
    const pendingEvent=currentReply(scope,question);
    field.append(!answer && (pendingEvent?.text || pendingEvent?.type==="asked") ? replyForm(q) : actions);
    panel.append(field);
  } else if (category === "unclear") {
    panel.append(messageLine("Ask the client to explain this wording before including it in the brief."));
  }
  if(item.kind==="confirmed"){
    const related=blockers(graph,row.key);
    if(related.length){
      const details=element("details","");
      details.append(element("summary","",related.length+" related open decisions"),
        messageLine("Inferred from wording · check before quoting"));
      for(const child of related){
        const b=element("button","text-button",child.label);
        b.onclick=()=>openWording([child.id]);
        details.append(b);
      }
      panel.append(details);
    }
    panel.append(criteriaButton(row.key));
  }
  if (!reducedMotion.matches) panel.animate([{opacity:.35, transform:"translateY(5px)"}, {opacity:1, transform:"none"}],230);
  if (interactive && matchMedia("(max-width: 760px)").matches) {
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:"nearest"});
  }
}

for (const button of document.querySelectorAll("[data-open]")) {
  button.onclick = () => {
    category = button.dataset.open;
    renderScope();
  };
}

function renderFindings() {
  const exclusions = byId("exclusion-list");
  exclusions.replaceChildren();
  const severity = { excluded: 0, unclear: 1, confirmed: 2 };
  const evidenceNotice = byId("evidence-notice");
  const droppedPages = analysis.verificationReport?.discardedPages || 0;
  evidenceNotice.hidden = !analysis.discardedFindings && !droppedPages;
  evidenceNotice.textContent = (analysis.discardedFindings || 0) + " findings and " + droppedPages + " pages omitted during verification.";

  sourceRanges = [];
  for (const [index, finding] of analysis.findings.entries()) {

    if (finding.kind !== "excluded") continue;
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.className = "finding-button";
    button.type = "button";
    button.dataset.highlight = String(index);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-controls", "source-message");
    button.textContent = shortBullet(finding.label);
    button.addEventListener("click", () => showSource(index));
    item.append(button, messageLine("“" + finding.quote + "”"));
    exclusions.append(item);
  }

  const deadlineButton = byId("deadline-source");
  const deadlineQuote = analysis.deadline.quote;
  const dateStart = deadlineQuote ? analyzedRequest.indexOf(deadlineQuote) : -1;
  deadlineButton.hidden = dateStart < 0;
  delete deadlineButton.dataset.highlight;
  if (dateStart >= 0) {
    const index = analysis.findings.length;
    deadlineButton.dataset.highlight = String(index);
  }

  byId("exclusion-count").textContent = exclusions.childElementCount;
  if (!exclusions.childElementCount) appendListItem(exclusions, "None stated");
}

byId("deadline-source").addEventListener("click", () => {
  showSource(Number(byId("deadline-source").dataset.highlight));
});

function renderReadiness() {
  const score = readinessWithAnswers(analysis,confirmedAnswers(analysis,scope));
  const { decisions, settledCount, totalCount, percentage } = score;
  const oldScore=byId("clarity").textContent;
  byId("clarity").textContent = percentage===null ? "—" : percentage + "%";
  byId("map-readiness").textContent=byId("clarity").textContent+" ready";
  if(oldScore!==byId("clarity").textContent&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
    for(const id of ["map-readiness","clarity"])byId(id).animate([{opacity:.55,scale:".94"},{opacity:1,scale:"1"}],280);
  byId("score-arc").style.strokeDasharray = (percentage??0) + " 100";
  byId("clarity-label").textContent = !totalCount ? score.label : settledCount + " of " + totalCount +
    " settled · " + (totalCount - settledCount) + " open";
  const list = byId("score-items");
  list.replaceChildren();
  const points=n=>Number(n.toFixed(2));
  list.append(element("strong","",points(score.earned)+" of "+score.available+" weighted points"));
  list.append(element("p","","Each category splits its points equally. Partial details earn half. Vague or missing details earn zero."));
  for(const group of score.categories){
    list.append(element("strong","",group.label+" · "+points(group.earned)+"/"+group.weight));
    for(const item of decisions.filter(d=>group.ids.includes(d.id)))
      list.append(element("p","",item.label+" · "+(item.partial?"partial":item.status)));
  }
}

function updateQuestionActions() {
  renderReadiness();
  const total = analysis.questions.length;
  const count = replies.slice(0,total).filter(reply => !reply.trim()).length;
  byId("open-total").textContent = count;
  byId("question-count").textContent = total ? (total - count) + " of " + total + " answered" : "No follow-up questions";
  byId("copy-questions").hidden = !count;
  byId("copy-all").hidden = !total;
  byId("question-status").textContent = "";
  byId("client-message").hidden = true;
}

function syncReplies(index, message) {
  const open = [...byId("questions").querySelectorAll("details")].map(d=>d.open);
  renderQuestions();
  refreshGraph();
  for (const [i,d] of [...byId("questions").querySelectorAll("details")].entries()) d.open=open[i]||i===index;
  renderDeadline();
  const current=buildRows().find(row=>row.key===selectedKey);
  if(current)category=current.kind;
  renderScope();
  refreshDraft();
  saveRecent();
  tools.next();
  if(!byId("chat").hidden)tools.thread();
  notify(message + (!byId("draft-notice").hidden ? " · Your edited brief is preserved" : ""));
}

function verificationContext(){
  return {
    request:analyzedRequest,
    exclusions:analysis.findings.filter(f=>f.kind==="excluded").map(f=>f.quote),
    decisions:confirmedAnswers(analysis,scope).filter(Boolean).map(a=>({id:a.id||a.prompt,text:a.text,question:a.prompt})),
    mask:byId("settings-mask").checked || analysis.masked===true
  };
}

async function verifyOnline(payload){
  const body=JSON.stringify(payload,(_,v)=>payload.mask && typeof v==="string"?maskPII(v):v);
  const response=await fetch("/api/verify",{method:"POST",headers:{"Content-Type":"application/json"},
    body,signal:AbortSignal.timeout(55000)});
  if(!response.ok)throw Error("Verification unavailable");
  return response.json();
}

const outcomeNames={sufficient:"Sufficient · Review before confirming",partial:"Partially sufficient",
  ambiguous:"Ambiguous",unrelated:"Unrelated reply",contradictory:"Potential scope conflict",unavailable:"Verification unavailable"};
const checking=new WeakSet();
function replyForm(index) {
  const q=allQuestions(analysis)[index], owner=scope;
  const event=currentReply(owner,q);
  const verified=event?.type==="confirmed";
  const result=event?.assessment;
  const form=element("form","reply-form");
  const label=element("label","","Client reply");
  const field=element("textarea");
  field.rows=2;
  field.maxLength=4000;
  field.required=true;
  field.placeholder="Paste the client’s actual answer…";
  field.value=event?.text||"";
  label.append(field);
  const report=element("div","reply-report");
  report.setAttribute("aria-live","polite");
  const controls=element("div","actions");
  const submit=element("button","button secondary",result?.outcome==="unavailable"?"Retry verification":"Check reply");
  submit.type="submit";
  controls.append(submit);
  function action(title,fn,primary=false){
    const button=element("button",primary?"button primary":"text-button",title);
    button.type="button";
    button.onclick=fn;
    controls.append(button);
    return button;
  }
  let confirm;
  if(verified)report.append(messageLine("Verified · "+result.quote));
  else if(result){
    report.append(element("strong","",outcomeNames[result.outcome]));
    if(result.quote)report.append(messageLine("Client wording — “"+result.quote+"”"));
    if(result.interpretation && result.interpretation!==result.quote)report.append(messageLine("Interpretation — "+result.interpretation));
    if(result.ambiguity)report.append(messageLine(result.ambiguity));
    for(const conflict of result.conflicts)report.append(messageLine("Check against — "+conflict));
    if(result.followUp)report.append(messageLine(result.followUp),copyAction(result.followUp,"Copy follow-up"));
    if(result.outcome==="sufficient")confirm=action("Confirm resolution",()=>{
      if(owner!==scope || field.value!==event.text)return;
      const recheck=checkReply(q,event.text,verificationContext());
      if(recheck && recheck.outcome!=="sufficient"){
        event.assessment=recheck;
        syncReplies(index,"Review the changed context");
      }else if(confirmReply(scope,q,event))syncReplies(index,"Resolution confirmed");
    },true);
  }else if(event?.text)report.append(messageLine(checking.has(event)?"Checking reply…":"Saved reply · Check before confirming"));
  else if(event?.type==="asked")report.append(messageLine("Awaiting client reply"));
  if(event?.text || event?.type==="asked")action("Reopen question",()=>{
    recordScopeEvent(owner,q,"reopened");
    syncReplies(index,"Question reopened");
  });
  else action("Mark as asked",()=>{
    recordScopeEvent(owner,q,"asked");
    syncReplies(index,"Marked as asked");
  });
  form.append(label,report,controls,element("small","help","Complex replies are checked with Gemini. Replies are saved in this browser."));
  field.oninput=()=>{
    field.setCustomValidity("");
    report.hidden=true;
    if(confirm)confirm.disabled=true;
    if(checking.has(event))checking.delete(event);
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(owner!==scope)return;
    const text=field.value;
    if(!text.trim()){field.setCustomValidity("Enter a client reply.");field.reportValidity();return;}
    const context=verificationContext();
    const response=recordScopeEvent(owner,q,"response",text);
    checking.add(response);
    syncReplies(index,"Reply saved");
    const done=await assessReply(owner,q,response,context,verifyOnline);
    if(!done || owner!==scope || !checking.has(response))return;
    checking.delete(response);
    const related=relatedReplies(analysis,scope,q,text,context);
    for(const {q:other,result} of related)recordScopeEvent(owner,other,"response",text).assessment=result;
    syncReplies(index,related.length?"Other answers found · Review each separately":"Reply checked");
  };
  return form;
}

function questionDetails(question,index) {
  const details = element("details");
  const summary = element("summary");
  const answered = Boolean(replies[index]);
  const priority = question.priority === "high";
  const event=currentReply(scope,question);
  const label = answered ? "Verified" : event?.type==="asked" ? "Awaiting reply" :
    event?.text ? (event.assessment?.outcome==="sufficient"?"Review reply":"Needs clarification") :
    priority ? "Ask before quoting" : "Follow-up";
  summary.append(explorerIcon(answered ? "confirmed" : "message"), element("span","",question.prompt),
    element("small",answered || priority ? "emphasis" : "",label), explorerIcon("down"));
  const content = element("div","question-content");
  if (question.context) content.append(messageLine(question.context));
  content.append(copyAction(question.prompt, "Copy question"), replyForm(index));
  details.append(summary,content);
  return details;
}

function renderQuestions() {
  const list = byId("questions");
  list.replaceChildren();
  replies = confirmedAnswers(analysis,scope).map(a=>a?.text||"");
  analysis.questions.forEach((question,index) => {
    const item = element("li");
    item.append(questionDetails(question,index));
    list.append(item);
  });
  updateQuestionActions();
}

function renderSuggestions(previousApprovals) {
  const suggestions = byId("suggestions");
  const approvals = byId("approvals");
  suggestions.replaceChildren();
  approvals.replaceChildren();

  suggestionFields = analysis.suggestions.map((suggestion) => {
    const description = analysis.suggestionDetails?.[suggestion];
    appendDetailItem(suggestions, suggestion, typeof description === "string" ? description : "");

    const label = document.createElement("label");
    label.className = "approval";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    const conflict = analysis.conflicts.find(c=>c.type === "suggestion" && c.itemLabel === suggestion);
    checkbox.checked = previousApprovals.has(suggestion) && !conflict;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked && conflict && !window.confirm(conflict.message + " Include this despite the exclusion?")) checkbox.checked = false;
    });
    label.append(checkbox, document.createTextNode("Add " + suggestion + " to the brief after client approval"));
    approvals.append(label);
    return checkbox;
  });
  byId("suggestion-count").textContent = suggestionFields.length;
  if (!suggestionFields.length) appendListItem(suggestions, "No suggestions");
}

function projectPagesLabel() {
  const type = analysis.projectType.toLowerCase();
  if (type.includes("website")) return "Project pages";
  if (/\bapp\b|\bapplication\b/.test(type)) return "App screens";
  return "Pages or sections";
}

function renderProjectPages() {
  byId("pages-title").textContent = projectPagesLabel();
  const list = byId("project-pages");
  list.replaceChildren();
  for (const page of analysis.pages) {
    const item = appendDetailItem(list, page.name, page.detail);
    const start = page.start ?? analyzedRequest.indexOf(page.quote);
    if (start >= 0 && page.kind==="requested" && analyzedRequest.slice(start,start+page.quote.length)===page.quote) {
      const index = analysis.findings.length + 1 + analysis.pages.indexOf(page);
      const button = document.createElement("button");
      button.type="button"; button.className="finding-button"; button.textContent=page.name;
      button.dataset.highlight=String(index); button.setAttribute("aria-controls","source-message");
      button.addEventListener("click",()=>showSource(index));
      item.querySelector("strong").replaceChildren(button);
    }
    if (page.kind === "suggested") {
      const badge = document.createElement("span");
      badge.className = "page-note";
      badge.textContent = "Suggested layout";
      item.querySelector("strong").after(badge);
    }
  }
  if (!analysis.pages.length) appendListItem(list, "No pages specified");
}

function renderDeadline() {
  const {status, quote} = analysis.deadline;
  const badge = byId("deadline-status");
  badge.dataset.state = status;
  badge.textContent = { clear: "Clear", unclear: "Unclear", not_provided: "Not provided" }[status];
  const dateQuestion=allQuestions(analysis).findIndex(q=>q.id==="deadline" || /^(deadline|launch date)$/i.test(q.label));
  const answer=dateQuestion>=0 && replies[dateQuestion];
  if (answer) badge.textContent="Clarified by client";
  const detail = byId("deadline-detail");
  detail.textContent = answer || (quote ? "“" + quote + "”" : "Target date to confirm");
}

function renderTechnicalDecisions() {
  const decisions = byId("technical-decisions");
  decisions.replaceChildren();
  for (const decision of analysis.technicalDecisions ?? []) {
    appendDetailItem(decisions, decision.label, decision.detail);
  }
  if (!decisions.childElementCount) {
    appendListItem(decisions, "No technical decisions yet");
  }
}

function renderAnalysis(entry, previousApprovals) {
  // Older saved briefs may have an unlimited list. Keep their replies accessible in Scope.
  tools.load(analysis);
  analysis.scopeQuestions ??= [];
  if (analysis.questions.length > 7) analysis.scopeQuestions.unshift(...analysis.questions.splice(7));
  for (const finding of analysis.findings) {
    if (finding.kind === "unclear" && !linkedQuestion(analysis,finding,"unclear")) {
      analysis.scopeQuestions.push({label:finding.label, prompt:"What did you have in mind when you said “" + finding.quote + "”?", priority:"medium"});
    }
  }
  byId("summary").textContent = analysis.summary;
  byId("score-details").open = false;
  byId("toggle-source").hidden = analyzedRequest.length < 180 && analyzedRequest.split("\n").length < 3;
  setFullRequest(false);
  byId("conflict-banner").hidden = !analysis.conflicts.length;
  byId("conflict-list").replaceChildren();
  for (const conflict of analysis.conflicts) appendListItem(byId("conflict-list"),conflict.message);
  byId("review-title").textContent = entry?.name||store.list().find(item=>item.id===projectId)?.name||analysis.title;
  category = analysis.findings.some(f => f.kind === "confirmed") ? "confirmed" :
    analysis.findings.some(f => f.kind === "unclear") ? "unclear" : "missing";
  selectedKey = "";
  byId("draft-notice").hidden = true;
  setEditing(false);

  const automatic = domainSelect.querySelector('option[value=""]');
  automatic.textContent = "Auto: " + analysis.industry;
  byId("project-meta").textContent = analysis.industry + " / " + analysis.projectType;
  for (const detail of document.querySelectorAll(".extras details")) detail.open = false;
  renderFindings();
  renderProjectPages();
  scope = restoreScope(analysis, entry);
  refreshGraph(true);
  renderQuestions();
  renderScope();
  renderDeadline();
  renderSuggestions(previousApprovals);
  renderTechnicalDecisions();
}

function plainQuestion(value) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__|`+/g, "")
    .replace(/(^|[\s(])([*_])([^*_\n]+)\2(?=[\s).?!,;:]|$)/g, "$1$3")
    .replace(/^\s*(?:[-+*•]\s+|\d+[.)]\s+)/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildBrief() {
  return composeBrief(analysis, confirmedAnswers(analysis,scope), analysis.suggestions.filter((_,i)=>suggestionFields[i].checked))+tools.markdown();
}

const nextLoadingWord = loadingSequence();
const analyseLabel = byId("analyse-label");
let loadingTimer;
function showLoading(messages = []) {
  clearTimeout(loadingTimer);
  if (!pending) return;
  const special = messages.length > 0;
  analyseLabel.textContent = (special ? messages.shift() : nextLoadingWord()) + "…";
  if (!reducedMotion.matches) analyseLabel.animate(
    [{opacity:.35,transform:"translateY(3px)"},{opacity:1,transform:"translateY(0)"}],
    {duration:230,easing:"ease-out"});
  loadingTimer = setTimeout(() => showLoading(messages), special ? 1600 : 3000 + Math.random()*1000);
}
async function analyzeLive(request, industryOverride, projectType) {
  if (location.protocol === "file:") {
    throw new Error("Start the BriefReady server and open its local address to use live analysis.");
  }

  let response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept:"application/x-ndjson, application/json" },
      body: JSON.stringify({ request, industryOverride, projectType }),
    });
  } catch {
    throw new Error("BriefReady could not reach its server. Please try again.");
  }
  const result = await readProviderResponse(response,event=>{
      const words = event.reason === "busy" ? ["High demand"] : event.reason === "timeout" ? ["Taking longer"] : [];
      showLoading([...words,"Switching models","Retrying"]);
      byId("analysis-status").textContent = "Switching to a backup model…";
  });
  if (!response.ok || result.error) throw new Error(result.error);
  return result;
}

function setPending(value) {
  pending = value;
  message.disabled = value;
  byId("settings-mask").disabled = byId("privacy-toggle").disabled = value;
  analyzeButton.disabled = value;
  loadSample.disabled = value;
  byId("type-options").disabled = value;
  for (const trigger of document.querySelectorAll("[data-panel]")) trigger.disabled = value;
  domainSelect.disabled = value;
  byId("load-hospital").disabled = value;
  analyzeButton.querySelector(".icon").toggleAttribute("hidden", value);
  if (value) showLoading();
  else {
    clearTimeout(loadingTimer);
    analyseLabel.textContent = "Analyse";
  }
  byId("analysis-status").classList.toggle("sr-only",value);
  byId("request-form").setAttribute("aria-busy",String(value));
  byId("recent-shortcuts").inert = value;
  byId("result-nav").inert = value;
  byId("request-nav").inert = value;
  document.querySelector(".brand").inert = value;
  document.querySelector('#workspace-nav a[href="#home"]').inert = value;
  byId("home").inert = value;
  byId("analysis-status").textContent = value ? "Analysing the client request…" : "";
}

function setEditing(editing) {
  draft.hidden = !editing;
  byId("document").hidden = editing;
  byId("edit-brief").querySelector("span").textContent = editing ? "View document" : "Edit Markdown";
}

byId("edit-brief").onclick = () => {
  setEditing(draft.hidden);
  if (draft.hidden) renderDocument();
  else draft.focus();
};

// Preserve Markdown as the single editable copy. Client text is never parsed as HTML.
function renderDocument() {
  const article = byId("document");
  const lines = draft.value.split("\n");
  article.replaceChildren();
  function update(index, line) {
    lines[index] = line;
    draft.value = lines.join("\n");
    updateDraftControls();
    exportStatus.textContent = "";
  }
  lines.forEach((line,index) => {
    if (!line.trim()) return;
    const prefix = line.match(/^(?:##? |[-] \[[ xX]\] |- )/)?.[0] || "";
    const row = element(prefix === "# " ? "h2" : prefix === "## " ? "h3" : "div", "doc-line");
    const body = line.slice(prefix.length);
    const label = body.match(/^\*\*(.+?)\*\* — /);
    let marker = prefix;
    if (prefix.startsWith("- [")) {
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = prefix.toLowerCase().includes("[x]");
      checkbox.setAttribute("aria-label",body);
      checkbox.onchange = () => {
        marker = checkbox.checked ? "- [x] " : "- [ ] ";
        const synced=draft.value===generatedBrief;
        commit();
        if(tools.toggleCriterion(body,checkbox.checked)&&synced)generatedBrief=buildBrief();
        saveRecent();
      };
      row.append(checkbox);
    } else if (prefix === "- ") row.classList.add("bullet");
    const field = element("span","doc-text",label ? body.slice(label[0].length) : body);
    if (label) row.append(element("strong","",label[1] + " — "));
    if (field.textContent.startsWith("To be confirmed")) field.classList.add("unresolved");
    field.contentEditable = "plaintext-only";
    field.setAttribute("aria-label",label?.[1] || "Edit brief line");
    function commit() {
      update(index, marker + (label?.[0] || "") + field.innerText);
    }
    field.oninput = () => {
      field.classList.toggle("unresolved", field.textContent.startsWith("To be confirmed"));
      commit();
    };
    field.onblur = saveRecent;
    row.append(field);
    article.append(row);
  });
  if (!article.childElementCount) article.append(messageLine("Use Edit Markdown to start writing."));
}

function updateDraftControls() {
  const edited = draft.value !== generatedBrief;
  const version=analysis?.workspace?.versions?.at(-1);
  byId("draft-state").textContent = version?.text===draft.value?"Approved v"+analysis.workspace.versions.length:edited ? "Edited by you" : "Select text to edit it inline";
  byId("reset-draft").hidden = !edited;
  byId("restore-draft").hidden = !previousEdits || previousEdits===draft.value;
}

function refreshDraft() {
  const nextBrief = buildBrief();
  const preserve = draft.value !== generatedBrief && nextBrief !== generatedBrief;
  if (nextBrief !== generatedBrief) byId("draft-notice").hidden = !preserve;
  if (preserve) {
    previousEdits = draft.value;
    generatedBrief = nextBrief;
  } else if (nextBrief !== generatedBrief) {
    if (draft.value !== generatedBrief) previousEdits = draft.value;
    generatedBrief = nextBrief;
    draft.value = generatedBrief;
  }
  updateDraftControls();
  exportStatus.textContent = "";
}


function setFullRequest(expanded) {
  source.classList.toggle("clipped",!expanded);
  const button=byId("toggle-source");
  button.textContent=expanded?"Show less":"View full request";
  button.setAttribute("aria-expanded",String(expanded));
}
byId("toggle-source").onclick=()=>setFullRequest(source.classList.contains("clipped"));
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Copied to clipboard");
  } catch {
    const field = element("textarea");
    field.value = text;
    field.className = "sr-only";
    document.body.append(field);
    notify(copySelection(field) ? "Copied to clipboard" : "Clipboard unavailable. Select the text to copy it.");
    field.remove();
  }
}
byId("rail-toggle").onclick = () => {
  const hidden = document.body.classList.toggle("rail-hidden");
  byId("rail-toggle").setAttribute("aria-expanded",String(!hidden));
};
message.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && message.value.trim()) {
    event.preventDefault();
    byId("request-form").requestSubmit();
  }
});
byId("copy-source").onclick=()=>copyText(analyzedRequest);
byId("copy-analysis").onclick=()=>{refreshDraft();copyText(draft.value);};
byId("menu-toggle").onclick=()=>{
  const open=byId("workspace-nav").classList.toggle("menu-open");
  byId("menu-toggle").setAttribute("aria-expanded",String(open));
};
byId("workspace-nav").addEventListener("click",()=>{
  byId("workspace-nav").classList.remove("menu-open");
  byId("menu-toggle").setAttribute("aria-expanded","false");
});

function focusScreen(screen) {
  const heading = byId(screen + "-title");
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function showScreen() {
  const requested = location.hash.slice(1);
  if(requested==="account"&&!byId("account-panel").open)byId("account-panel").showModal();
  const allowed = screens.includes(requested) && (requested === "request" || analysis);
  const screen = allowed ? requested : (requested==="home" || cloud?.request || store.list().length ? "home" : "request");
  if (requested && requested !== screen) history.replaceState(null, "", "#"+screen);
  const atHome = screen === "home";
  byId("home").hidden = !atHome;
  document.querySelector(".main").hidden = atHome;
  document.querySelector(".app-rail").hidden = atHome;
  if (atHome) home.render();

  byId("request").hidden = screen !== "request";
  if(screen==="request")byId("start-tools").querySelector("[data-action]").hidden=!readRecent().length;
  byId("review").hidden = atHome || screen === "request";
  byId("scope-panel").hidden = screen !== "review";
  byId("questions-panel").hidden = screen !== "questions";
  map.show(screen==="scopemap");
  tools.show(atHome ? "request" : screen);
  for (const a of document.querySelectorAll(".segment a")) {
    if (a.hash === "#"+screen) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  }
  const requestNav = byId("request-nav");
  const resultNav = byId("result-nav");
  resultNav.hidden = !analysis;
  byId("project-links").hidden=atHome||screen==="request";
  byId("recent-shortcuts").hidden=screen!=="request";
  if(!byId("project-links").hidden){
    byId("current-project").textContent=byId("review-title").textContent;
    for(const link of byId("project-links").querySelectorAll("a")){
      if(link.hash==="#"+screen)link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    }
  }
  for (const [link, current] of [[requestNav, screen === "request"], [resultNav, screen !== "request"]]) {
    if (current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  byId("preview").hidden = screen !== "preview";
  byId("open-brief").hidden = screen === "preview";
  byId("crumb-current").textContent = {request:"New brief", review:"Analysis", scopemap:"ScopeMap", questions:"Questions", changes:"Changes", preview:"Project brief"}[screen];
  document.querySelector(".segment").style.setProperty("--tab",screens.indexOf(screen)-1);
  if (screen === "preview") {
    refreshDraft();
    renderDocument();
  }
  if (!atHome && screen !== "request" && activeScreen === "request") {
    const arc = byId("score-arc");
    if (!reducedMotion.matches) arc.animate([{strokeDasharray:"0 100"},{strokeDasharray:arc.style.strokeDasharray}],
      {duration:800,easing:"ease-out"});
  }
  if (activeScreen && activeScreen !== screen) focusScreen(screen);
  activeScreen = screen;
}

function showReview() {
  if (location.hash === "#review") {
    focusScreen("review");
  } else if (activeScreen === "request" && !reducedMotion.matches) {
    const from = document.querySelector(".composer-frame").getBoundingClientRect();
    history.pushState(null, "", "#review");
    showScreen();
    const card = document.querySelector(".dashboard-summary");
    const to = card.getBoundingClientRect();
    const x = from.left - to.left;
    const y = from.top - to.top;
    card.animate([
      {transformOrigin:"top left", transform:"translate(" + x + "px," + y + "px) scale(" + from.width / to.width + ")", opacity:.3},
      {transformOrigin:"top left", transform:"none", opacity:1}
    ], {duration:360,easing:"cubic-bezier(.2,.78,.25,1)"});
  } else {
    location.hash = "review";
  }
}

byId("request-nav").onclick = () => {
  if (activeScreen === "request" && !pendingProject) return;
  pendingProject=undefined;
  byId("draft-project").hidden=true;
  message.value = "";
  setType("Website");
  domainSelect.value = "";
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = "";
};
document.querySelector(".review-header a[href='#request']").onclick = () => {
  pendingProject=undefined;
  byId("draft-project").hidden=true;
  message.value = analyzedRequest;
  setType(analyzedType);
  domainSelect.value = analyzedDomain;
  clearRequestError();
  updateRequestHint();
};

function loadTemplate(request) {
  if(activeScreen!=="request"||!request){
    pendingProject=undefined;
    byId("draft-project").hidden=true;
  }
  byId("templates-panel").close();
  location.hash = "request";
  message.value = request;
  domainSelect.value = "";
  setType("Website");
  clearRequestError();
  byId("analysis-status").textContent = "";
  updateRequestHint();
  requestAnimationFrame(()=>message.focus());
}

byId("load-hospital").addEventListener("click", () => loadTemplate(hospitalRequest));
loadSample.addEventListener("click", () => loadTemplate(clinicRequest));
byId("type-options").addEventListener("change", updateRequestHint);

byId("approvals").addEventListener("change", saveRecent);
draft.addEventListener("change", saveRecent);

message.addEventListener("input", () => {
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = analysis && message.value.trim() && message.value.trim() !== analyzedRequest
    ? "Choose Analyse to update the results."
    : "";
});


domainSelect.addEventListener("change", () => {
  updateRequestHint();
  byId("analysis-status").textContent = "Select Analyse to apply the industry.";
  location.hash = "request";
});

byId("request-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const rawRequest = message.value.trim();
  const request = byId("settings-mask").checked ? maskPII(rawRequest) : rawRequest;
  if (pending) return;
  clearRequestError();

  if (!request) {
    error.textContent = "Enter a client request to analyze.";
    error.hidden = false;
    message.setAttribute("aria-invalid", "true");
    message.focus();
    return;
  }

  const projectType = selectedType();
  const industryOverride = domainSelect.value;
  const sameRequest = !pendingProject && Boolean(analysis) && request === analyzedRequest;
  if (sameRequest && industryOverride === analyzedDomain && projectType === analyzedType) {
    byId("analysis-status").textContent = "";
    showReview();
    return;
  }

  setPending(true);
  try {
    const sample = projectType === "Website" && !industryOverride && demos.get(normalizeRequest(request));
    const nextAnalysis = sample ? applyDomainRules(demoAnalysis(request, sample),request,industryOverride,projectType) : await analyzeLive(request, industryOverride, projectType);
    const prior = pendingProject || (sample&&!cloud?.demo) ? undefined : readRecent().find(item =>
      item.request === request && item.type === projectType && item.domain === industryOverride);
    projectId=pendingProject||prior?.id;
    pendingProject=undefined;
    byId("draft-project").hidden=true;
    const previousApprovals = new Set(prior?.approvals);
    if (sameRequest && !prior) {
      for (const [index, suggestion] of analysis.suggestions.entries()) {
        if (suggestionFields[index].checked) previousApprovals.add(suggestion);
      }
    }
    const priorWorkspace=analysis?.workspace;
    const savedEdits = draft.value !== generatedBrief ? draft.value : null;
    analyzedRequest = request;
    analyzedDomain = industryOverride;
    analyzedType = projectType;
    const deadline = nextAnalysis.deadline ?? { status: "not_provided", quote: "" };
    const questions = nextAnalysis.questions
      .map((question) => ({ ...question, prompt: plainQuestion(question.prompt) }))
      .filter((question) => question.prompt);
    analysis = {
      ...nextAnalysis,
      sourceKind:sample ? "demo" : "live",
      masked:byId("settings-mask").checked,
      industry: industryOverride || nextAnalysis.industry,
      deadline,
      questions,
      pages: nextAnalysis.pages ?? [],
    };
    analysis.workspace=prior?.analysis.workspace ?? analysis.workspace ?? (sameRequest ? priorWorkspace : undefined);
    for(const f of analysis.findings){
      const original=prior?.analysis.findings.find(p=>p.start===f.start&&p.quote===f.quote&&p.label===f.label);
      f.uid=original?.uid||"requirement:"+uuid();
    }
    previousEdits = prior?.previousEdits ?? (sameRequest ? previousEdits : "");
    renderAnalysis(prior ?? (sameRequest ? {scope} : undefined), previousApprovals);
    generatedBrief = buildBrief();
    draft.value = (prior ? prior.edited : sameRequest ? savedEdits : null) ?? generatedBrief;
    updateDraftControls();
    saveRecent();
    showReview();
  } catch (problem) {
    error.textContent = problem instanceof SyntaxError
      ? "The server response could not be read. Check that the BriefReady server is running."
      : problem.message;
    error.hidden = false;
  } finally {
    setPending(false);
    if (!error.hidden && activeScreen === "request") message.focus();
  }
});


draft.addEventListener("input", () => {
  updateDraftControls();
  exportStatus.textContent = "";
});
byId("reset-draft").addEventListener("click", () => {
  byId("draft-notice").hidden = true;
  previousEdits = draft.value;
  draft.value = generatedBrief;
  updateDraftControls();
  exportStatus.textContent = "";
  saveRecent();
  if (draft.hidden) renderDocument();
  else draft.focus();
});
byId("restore-draft").addEventListener("click", () => {
  [draft.value,previousEdits]=[previousEdits,draft.value];
  updateDraftControls();
  exportStatus.textContent = "";
  saveRecent();
  if (draft.hidden) renderDocument();
  else draft.focus();
});


function copySelection(field) {
  field.focus();
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

byId("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(draft.value);
    exportStatus.textContent = "Brief copied. Paste it into your client’s chat or email.";
  } catch {
    exportStatus.textContent = copySelection(draft)
      ? "Brief copied. Paste it into your client’s chat or email."
      : "Brief selected. Use your keyboard shortcut to copy it.";
  }
});

function copyQuestions(includeAnswered) {
  const items = analysis.questions.filter((_,index) => includeAnswered || !replies[index].trim());
  if (!items.length) return;
  const text = items.map(({prompt}) => prompt).join("\n");
  return copyQuestionText(text);
}

byId("copy-questions").onclick = () => copyQuestions(false);
byId("copy-all").onclick = () => copyQuestions(true);

function projectTools(title){
  byId("tools-title").textContent=title;
  const body=element("div","tool-content");
  byId("tools-body").replaceChildren(body);
  byId("project-tools").showModal();
  return body;
}
for(const trigger of document.querySelectorAll("[data-agreements]"))trigger.onclick=()=>{
  refreshDraft();
  const body=projectTools("ScopeMatch · Client approval");
  const owner=analysis.workspace,project=projectId;
  agreementDesk(body,project?cloud:null,project,byId("review-title").textContent,draft.value,owner.versions,a=>{
    if(project!==projectId||owner!==analysis.workspace||a.status!=="approved"||a.project_id!==project)return;
    if(owner.proposal){notify("Finish the current change review first.");return;}
    if(owner.versions.some(v=>v.agreementId===a.id))return;
    owner.versions.push({agreementId:a.id,agreementVersion:a.version,signer:a.signer,
      text:a.brief,time:a.submitted_at,request:"",changes:[],priorDraft:draft.value});
    saveRecent();updateDraftControls();
    byId("project-tools").close();
    if(location.hash==="#changes")tools.show("changes");else location.hash="changes";
  });
  if(!guestOnly&&!cloud&&project){
    const login=element("button","button primary","Sign in to share");
    login.onclick=()=>{byId("project-tools").close();byId("account-panel").showModal();};
    body.append(login);
  }
};
byId("match-open").onclick=()=>{
  const body=projectTools("ScopeMatch");
  const open=analysis.questions.filter((_,i)=>!replies[i]);
  shareReview(body,projectId?cloud:null,projectId,open,(prompt,answer)=>{
    const index=analysis.questions.findIndex(q=>q.prompt===prompt);
    if(index<0||replies[index])return;
    const row=byId("questions").children[index].querySelector("details");
    const field=row.querySelector("textarea");
    if(field.value&&field.value!==answer&&!confirm("Replace the reply in the editor? Saved history stays intact."))return;
    byId("project-tools").close();row.open=true;field.value=answer;
    field.dispatchEvent(new Event("input"));field.focus();
  });
};
byId("journey").onclick=()=>{
  const item=store.list().find(p=>p.id===projectId);
  if(!item)return notify("Save this project first.");
  const body=projectTools("Project history");
  const source=confirmedAnswers(analysis,scope).find(a=>a?.id==="deadline")?.text||analysis.deadline?.quote||"";
  const date=element("input"),label=element("label","","Planning deadline");
  date.type="date";date.value=item.due??explicitDate(source);
  const save=element("button","button secondary","Save date");
  const reminder=element("button","text-button","Calendar & reminders");
  const info=element("p","help",dueLabel(item.due)||"No planning date saved");
  label.append(date);
  body.append(label,element("small","help",source?"Client wording · "+source:"No client deadline given"),info,save,reminder);
  function update(change){
    const latest=store.list().find(p=>p.id===item.id);
    if(!latest||!store.save({...latest,...change})){info.textContent="Couldn’t save. Reopen this project.";return false;}
    return true;
  }
  save.onclick=()=>{
    if(update({due:date.value,manualDue:true}))info.textContent=dueLabel(date.value)||"Planning date cleared";
  };
  reminder.onclick=()=>{
    byId("project-tools").close();
    history.pushState(null,"","#preview");showScreen();byId("sync").click();
    const field=document.querySelector('dialog[open] input[aria-label="Local date and time"]');
    if(field&&date.value&&!field.value){field.value=date.value+"T09:00";field.dispatchEvent(new Event("input"));}
  };
  const search=element("input"),list=element("div"),note=element("textarea"),add=element("button","button secondary","Save private note");
  search.type="search";search.placeholder="Search evidence, replies and notes";search.ariaLabel=search.placeholder;
  note.placeholder="Add context for your future self…";note.ariaLabel="Private project note";note.maxLength=1500;
  body.append(element("h3","","Scope Memory"),note,add,element("h3","","Requirement Journey"),search,list);
  const memory=item.memory||[];
  const render=()=>{
    const entries=[
      ...Object.values(item.requirementOrigins||{}).map(f=>({...f,title:f.kind+" · "+f.label,text:f.quote})),
      ...scope.events.map(e=>({...e,title:e.type+" · "+e.prompt})),
      ...memory
    ].sort((a,b)=>(b.at||0)-(a.at||0));
    list.replaceChildren();
    for(const e of entries){
      if(![e.title,e.text].join(" ").toLowerCase().includes(search.value.toLowerCase().trim()))continue;
      const card=element("section","history-card");
      card.append(element("strong","",e.title),element("p","",e.text||""),element("small","help",e.at?new Date(e.at).toLocaleString():"Original project"));
      list.append(card);
    }
    if(!list.children.length)list.textContent="No matching history.";
  };
  add.onclick=()=>{
    if(!note.value.trim())return;
    const event={at:Date.now(),title:"Private note",text:note.value.trim()};
    if(update({memory:[...memory,event]})){memory.push(event);note.value="";search.value="";render();}
  };
  search.oninput=render;render();
};

async function copyQuestionText(text) {
  const status = byId("question-status");
  const field = byId("client-message");
  field.value = text;
  const copiedMessage = "Questions copied. Paste them into your client’s chat.";
  try {
    await navigator.clipboard.writeText(text);
    field.hidden = true;
    status.textContent = copiedMessage;
  } catch {
    field.hidden = false;
    status.textContent = copySelection(field)
      ? copiedMessage
      : "Use your keyboard shortcut to copy the selected questions.";
  }
}

byId("download").addEventListener("click", () => {
  const file = new Blob([draft.value], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  const slug = analysis.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  link.download = (slug || "project") + "-brief.md";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
  exportStatus.textContent = "Markdown download started.";
});

function criteriaButton(id){
  const b=element("button","text-button","Acceptance criteria →");
  b.onclick=()=>tools.checks(id);
  return b;
}
const tools=studio({
  get:()=>({request:analyzedRequest,answers:confirmedAnswers(analysis,scope),draft:draft.value}),
  save:saveRecent,copy:copyText,reply:replyForm,
  graph:()=>graph,inspect:id=>map.inspect(id),redraw:()=>{refreshGraph(true);renderScope();},
  adopt:text=>{
    if(text!==draft.value)previousEdits=draft.value;
    draft.value=text;updateDraftControls();renderDocument();
    byId("draft-notice").hidden=true;
  },
  refresh:()=>{refreshDraft();renderDocument();}
});
const home=installHome({
  readRecent, openRecent, loadTemplate,
  drafts:()=>store.list().filter(item=>item.pendingBrief&&!item.archived),
  signedIn:!!cloud,demo:!!cloud?.demo,
  missingCount(entry,scope,answers){
    const a=entry.analysis;
    return scopeRows(a,entry.request,scope,mapModel(a,entry.request,scope),answers)
      .filter(row=>row.kind==="missing").length;
  },
  setArtwork(entry,key){
    const match=store.list().find(item=>item.id===entry.id);
    if(!match)return false;
    if(key)match.artwork=key;
    else delete match.artwork;
    if(!store.save(match))return false;
    if(byId("recent-panel").open)manager.render();
    return true;
  },
});
if(cloud?.seed){
  for(const request of [hospitalRequest,clinicRequest])store.save({request,type:"Website",domain:"",answers:[],approvals:[],sample:true,
    analysis:applyDomainRules(demoAnalysis(request,demos.get(normalizeRequest(request))),request,"","Website")});
}
const manager=projectManager({store,cloud,open:openRecent,iconButton:home.iconButton,
  update(){renderShortcuts();home.render();}});
if(cloud?.request){
  const bring=byId("bring-projects");
  try{
    const imported=new Set(store.list().map(item=>item.importedFrom));
    bring.hidden=!localProjects(localStorage).some(p=>!p.archived&&!p.sample&&!imported.has(p.id));
  }catch{ /* The project library also offers manual import. */ }
  bring.onclick=()=>{
    manager.show();byId("recent-panel").showModal();byId("project-import").click();
  };
}
for(const trigger of document.querySelectorAll("[data-create]"))trigger.onclick=()=>manager.create();
byId("history-nav").onclick=()=>byId("journey").click();
byId("guest-continue").onclick=()=>byId("account-panel").close();
byId("guest-continue").hidden=!!cloud;
home.render();
renderShortcuts();
updateRequestHint();
window.addEventListener("hashchange", showScreen);
showScreen();
installGuide();
