import { allQuestions, readinessWithAnswers, applyDomainRules, maskPII, validEntry, composeBrief } from "./shared.mjs";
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
  ctx.rotate(-0.28);
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    ctx.strokeStyle = "hsl(161 74% " + (18 + 24 * t) + "%)";
    ctx.beginPath();
    for (let j = 0; j <= 300; j++) {
      const a = 2 * Math.PI * j / 300;
      const x = (91 + 24 * t) * Math.cos(a);
      const y = 52 * Math.sin(2 * a + t * 1.5) + 27 * Math.sin(a);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
drawSignature();

const screens = ["request", "review", "questions", "preview"];
let analyzedRequest = "";
let analyzedDomain = "";
let analyzedType = "";
const selectedType = () => projectTypeField.value;
const recentKey = "briefready.recent.v1";

function readRecent() {
  try {
    const items = JSON.parse(localStorage.getItem(recentKey) || "[]");
    return Array.isArray(items) ? items.filter(validEntry) : [];
  } catch {
    return [];
  }
}

function saveRecent() {
  if (!analysis) return;
  const entry = {
    request: analyzedRequest, domain: analyzedDomain, type: analyzedType, analysis,
    answers: allQuestions(analysis).map((q, i) => [q.prompt, replies[i]]),
    approvals: analysis.suggestions.filter((_, i) => suggestionFields[i].checked),
    edited: draft.value !== generatedBrief ? draft.value : null,
    previousEdits
  };
  const others = readRecent().filter(item => item.request !== entry.request ||
    item.domain !== entry.domain || item.type !== entry.type);
  try {
    localStorage.setItem(recentKey, JSON.stringify([entry, ...others].slice(0, 10)));
    renderShortcuts();
  } catch {
    // The current analysis stays available when browser storage is full or disabled.
  }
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
    button.append(explorerIcon("file"), element("span", "", entry.analysis.title));
    button.onclick = () => {
      byId("workspace-nav").classList.remove("menu-open");
      byId("menu-toggle").setAttribute("aria-expanded","false");
      openRecent(entry);
    };
    list.append(button);
  }
}

function openRecent(entry) {
  analyzedRequest = message.value = entry.request;
  analyzedDomain = domainSelect.value = entry.domain;
  analyzedType = entry.type;
  setType(entry.type);
  analysis = entry.analysis.readinessBreakdown ? entry.analysis : applyDomainRules(entry.analysis,entry.request,entry.domain,entry.type);
  renderAnalysis(new Map(entry.answers), new Set(entry.approvals));
  generatedBrief = buildBrief();
  draft.value = entry.edited ?? generatedBrief;
  previousEdits = entry.previousEdits || "";
  updateDraftControls();
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = "";
  byId("recent-panel").close();
  showReview();
}

function showRecentList() {
  const list = byId("recent-list");
  list.replaceChildren();
  const entries = readRecent();
  if (!entries.length) list.textContent = "Analyse a client message to save your first brief here.";
  for (const entry of entries) {
    const button = document.createElement("button");
    button.className = "button secondary";
    button.textContent = entry.analysis.title;
    button.addEventListener("click", () => openRecent(entry));
    const remove = document.createElement("button");
    remove.type="button"; remove.className="text-button"; remove.textContent="Delete";
    remove.setAttribute("aria-label","Delete "+entry.analysis.title);
    remove.addEventListener("click",()=>{
      const remaining=readRecent().filter(x=>x.request!==entry.request || x.domain!==entry.domain || x.type!==entry.type);
      try {localStorage.setItem(recentKey,JSON.stringify(remaining)); showRecentList(); renderShortcuts();}
      catch {remove.textContent="Delete failed";}
    });
    const row=document.createElement("div"); row.className="actions"; row.append(button,remove); list.append(row);
  }
}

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


function showSource(selected = -1, reveal = true) {
  if (selected >= 0 && reveal) setFullRequest(true);
  const markers = [...new Set([0, analyzedRequest.length, ...sourceRanges.flatMap((range) => [range.start, range.end])])];
  markers.sort((a, b) => a - b);

  const fragment = document.createDocumentFragment();
  let activeMark;
  for (let index = 0; index < markers.length - 1; index++) {
    const start = markers[index];
    const end = markers[index + 1];
    const text = analyzedRequest.slice(start, end);
    const covering = sourceRanges.filter((range) => range.start <= start && range.end >= end);
    const range = covering.find((item) => item.index === selected) ?? covering[0];
    if (!range) {
      fragment.append(text);
      continue;
    }

    const mark = document.createElement("mark");
    mark.className = range.kind;
    mark.textContent = text;
    if (range.index === selected) {
      mark.dataset.active = "true";
      activeMark ??= mark;
    }
    fragment.append(mark);
  }

  const previousScroll = source.scrollTop;
  source.replaceChildren(fragment);
  source.scrollTop = previousScroll;
  for (const button of document.querySelectorAll("[data-highlight]")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.highlight) === selected));
  }

  const feedback = byId("source-feedback");
  if (activeMark) {
    const finding = sourceRanges.find((range) => range.index === selected);
    source.scrollTop = Math.max(0, activeMark.offsetTop - 12);
    feedback.textContent = "Highlighted: " + finding.label;
    if (reveal) source.scrollIntoView({block:"nearest"});
  } else {
    feedback.textContent = sourceRanges.length ? "Select a finding to highlight its exact wording." : "";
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

function relatedQuestion(item, kind) {
  if (kind === "missing") return allQuestions(analysis).find(q => q.id === item.id);
  if (kind !== "unclear") return null;
  if (item.quote && item.quote === analysis.deadline.quote) {
    const deadline = allQuestions(analysis).find(q => q.id === "deadline");
    if (deadline) return deadline;
  }
  const normalize = value => value.toLowerCase().trim();
  return allQuestions(analysis).find(q => normalize(q.label) === normalize(item.label)) ||
    allQuestions(analysis).find(q => item.quote.length >= 4 && normalize(q.prompt).includes(normalize(item.quote)));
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

function questionIndex(item, kind) {
  return allQuestions(analysis).indexOf(relatedQuestion(item, kind));
}

// Keep original findings immutable. Replies are decisions, never new deliverables.
function buildRows() {
  const items = [];
  const linked = new Set();
  function add(item, kind, index, key) {
    const q = questionIndex(item, kind);
    if (q >= 0) linked.add(q);
    const answer = replies[q];
    items.push({item, index, key, q, answer, kind:answer ? "confirmed" : kind});
  }
  analysis.findings.forEach((item,index) => {
    if (item.kind !== "excluded") add(item, item.kind, index, "finding-" + index);
  });
  for (const item of analysis.missing) add(item, "missing", -1, "missing-" + item.id);
  for (const [q,question] of allQuestions(analysis).entries()) {
    if (linked.has(q)) continue;
    const answer = replies[q];
    const decision = analysis.readinessBreakdown.decisions.find(item => item.id === question.id);
    if (answer || decision?.status === "unclear") {
      items.push({item:question, index:-1, key:"reply-" + q, q, answer, kind:answer ? "confirmed" : "unclear"});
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
  const sourceLabel = answer ? "Confirmed by client" : {confirmed:"Requested by client", unclear:"Needs clarification", missing:"Missing decision"}[category];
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
    field.append(actions);
    panel.append(field);
  } else if (category === "unclear") {
    panel.append(messageLine("Ask the client to explain this wording before including it in the brief."));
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

    sourceRanges.push({ ...finding, index, end: finding.start + finding.quote.length });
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
    const kind = analysis.deadline.status === "clear" ? "confirmed" : "unclear";
    sourceRanges.push({ label: "Deadline", index, kind, start: dateStart, end: dateStart + deadlineQuote.length });
    deadlineButton.dataset.highlight = String(index);
  }
  sourceRanges.sort((first, second) => severity[first.kind] - severity[second.kind]);

  byId("exclusion-count").textContent = exclusions.childElementCount;
  if (!exclusions.childElementCount) appendListItem(exclusions, "None stated");
}

byId("deadline-source").addEventListener("click", () => {
  showSource(Number(byId("deadline-source").dataset.highlight));
});

function renderReadiness() {
  const score = readinessWithAnswers(analysis, replies);
  const { decisions, settledCount, totalCount, percentage } = score;
  byId("clarity").textContent = percentage + "%";
  byId("score-arc").style.strokeDasharray = percentage + " 100";
  byId("clarity-label").textContent = settledCount + " of " + totalCount +
    " settled · " + (totalCount - settledCount) + " open";
  const list = byId("score-items");
  list.replaceChildren();
  for (const settled of [true, false]) {
    const items = decisions.filter(item => (item.status === "settled") === settled);
    const title = settled ? "Settled" : "Open";
    list.append(element("strong", "", title + " (" + items.length + ")"));
    for (const item of items) {
      list.append(element("p", "", settled ? item.label : item.label + " · " + item.status));
    }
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

function recordReply(index, value) {
  const fromScope = activeScreen === "review";
  const old = byId("requirements").querySelector('[aria-pressed="true"]');
  const rect = fromScope && old?.getBoundingClientRect();
  replies[index] = value;
  const question = byId("questions").children[index];
  if (question) question.replaceChildren(questionDetails(analysis.questions[index], index));
  updateQuestionActions();
  renderDeadline();
  if (fromScope) {
    const updated = buildRows().find(row => row.key === selectedKey);
    category = updated?.kind || "confirmed";
  }
  renderScope();
  refreshDraft();
  saveRecent();
  const next = fromScope ? byId("requirements").querySelector('[aria-pressed="true"]') : question.querySelector("summary");
  if (next) {
    next.focus({preventScroll:true});
    if (rect) next.scrollIntoView({block:"nearest",behavior:"instant"});
    if (!reducedMotion.matches) {
      const dy = rect ? rect.top - next.getBoundingClientRect().top : 4;
      next.animate([{transform:"translateY(" + dy + "px)",opacity:.45},{transform:"none",opacity:1}],
        {duration:360,easing:"cubic-bezier(.2,.8,.2,1)"});
    }
  }
  notify(!byId("draft-notice").hidden ? "Details updated · Your edited brief is preserved" :
    value ? "Reply confirmed · Brief updated" : "Question reopened · Brief updated");
}

function replyForm(index) {
  const form = element("form","reply-form");
  const label = element("label","","Client reply");
  const field = element("textarea");
  field.rows = 2;
  field.required = true;
  field.placeholder = "Enter the client’s confirmed answer…";
  field.value = replies[index];
  label.append(field);
  const controls = element("div","actions");
  const submit = element("button","button primary",replies[index] ? "Update reply" : "Confirm reply");
  controls.append(submit);
  if (replies[index]) {
    const undo = element("button","text-button","Reopen question");
    undo.type = "button";
    undo.onclick = () => recordReply(index, "");
    controls.append(undo);
  }
  form.append(label, controls);
  field.oninput = () => field.setCustomValidity("");
  form.onsubmit = event => {
    event.preventDefault();
    const value = field.value.trim();
    if (!value) {
      field.setCustomValidity("Enter the client’s answer.");
      field.reportValidity();
      return;
    }
    recordReply(index, value);
  };
  return form;
}

function questionDetails(question,index) {
  const details = element("details");
  const summary = element("summary");
  const answered = Boolean(replies[index]);
  const priority = question.priority === "high";
  const label = answered ? "Answered" : priority ? "Ask before quoting" : "Follow-up";
  summary.append(explorerIcon(answered ? "confirmed" : "message"), element("span","",question.prompt),
    element("small",answered || priority ? "emphasis" : "",label), explorerIcon("down"));
  const content = element("div","question-content");
  if (question.context) content.append(messageLine(question.context));
  content.append(copyAction(question.prompt, "Copy question"), replyForm(index));
  details.append(summary,content);
  return details;
}

function renderQuestions(previousAnswers) {
  const list = byId("questions");
  list.replaceChildren();
  replies = allQuestions(analysis).map(q => previousAnswers.get(q.prompt) || "");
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
    const start = analyzedRequest.indexOf(page.quote);
    if (start >= 0) {
      const index = analysis.findings.length + 1 + analysis.pages.indexOf(page);
      sourceRanges.push({start,end:start+page.quote.length,kind:page.kind==="requested"?"confirmed":"unclear",index,label:page.name});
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

function renderAnalysis(previousAnswers, previousApprovals) {
  // Older saved briefs may have an unlimited list. Keep their replies accessible in Scope.
  analysis.scopeQuestions ??= [];
  if (analysis.questions.length > 7) analysis.scopeQuestions.unshift(...analysis.questions.splice(7));
  for (const finding of analysis.findings) {
    if (finding.kind === "unclear" && !relatedQuestion(finding,"unclear")) {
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
  byId("review-title").textContent = analysis.title;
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
  renderQuestions(previousAnswers);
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
  return composeBrief(analysis, replies, analysis.suggestions.filter((_,i)=>suggestionFields[i].checked));
}

async function analyzeLive(request, industryOverride, projectType) {
  if (location.protocol === "file:") {
    throw new Error("Start the BriefReady server and open its local address to use live analysis.");
  }

  let response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request, industryOverride, projectType }),
    });
  } catch {
    throw new Error("BriefReady could not reach its server. Please try again.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function setPending(value) {
  pending = value;
  message.disabled = value;
  byId("mask-pii").disabled = value;
  analyzeButton.disabled = value;
  loadSample.disabled = value;
  byId("type-options").disabled = value;
  for (const trigger of document.querySelectorAll("[data-panel]")) trigger.disabled = value;
  domainSelect.disabled = value;
  byId("load-hospital").disabled = value;
  analyzeButton.querySelector(".icon").toggleAttribute("hidden", value);
  analyzeButton.firstChild.nodeValue = value ? "Analysing…" : "Analyse ";
  byId("request-form").setAttribute("aria-busy",String(value));
  byId("recent-shortcuts").inert = value;
  byId("result-nav").inert = value;
  byId("request-nav").inert = value;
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
        commit();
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
  byId("draft-state").textContent = edited ? "Edited by you" : "Select text to edit it inline";
  byId("reset-draft").hidden = !edited;
  byId("restore-draft").hidden = !previousEdits || edited;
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
byId("settings-mask").onchange=e=>{byId("mask-pii").checked=e.target.checked;};
byId("mask-pii").onchange=e=>{byId("settings-mask").checked=e.target.checked;};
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
  const allowed = screens.includes(requested) && (requested === "request" || analysis);
  const screen = allowed ? requested : "request";
  if (requested && requested !== screen) history.replaceState(null, "", "#request");


  byId("request").hidden = screen !== "request";
  byId("review").hidden = screen === "request";
  byId("scope-panel").hidden = screen !== "review";
  byId("questions-panel").hidden = screen !== "questions";
  for (const a of document.querySelectorAll(".segment a")) {
    if (a.hash === "#"+screen) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  }
  const requestNav = byId("request-nav");
  const resultNav = byId("result-nav");
  resultNav.hidden = !analysis;
  for (const [link, current] of [[requestNav, screen === "request"], [resultNav, screen !== "request"]]) {
    if (current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  byId("preview").hidden = screen !== "preview";
  byId("open-brief").hidden = screen === "preview";
  byId("crumb-current").textContent = {request:"New brief", review:"Analysis", questions:"Questions", preview:"Project brief"}[screen];
  document.querySelector(".segment").style.setProperty("--tab",screens.indexOf(screen)-1);
  if (screen === "preview") {
    refreshDraft();
    renderDocument();
  }
  if (screen !== "request" && activeScreen === "request") {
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
  if (activeScreen === "request") return;
  message.value = "";
  setType("Website");
  domainSelect.value = "";
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = "";
};
document.querySelector(".review-header a[href='#request']").onclick = () => {
  message.value = analyzedRequest;
  setType(analyzedType);
  domainSelect.value = analyzedDomain;
  clearRequestError();
  updateRequestHint();
};

function loadTemplate(request) {
  byId("templates-panel").close();
  location.hash = "request";
  message.value = request;
  domainSelect.value = "";
  setType("Website");
  clearRequestError();
  byId("analysis-status").textContent = "";
  updateRequestHint();
  message.focus();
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
  const request = byId("mask-pii").checked ? maskPII(rawRequest) : rawRequest;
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
  const sameRequest = Boolean(analysis) && request === analyzedRequest;
  if (sameRequest && industryOverride === analyzedDomain && projectType === analyzedType) {
    byId("analysis-status").textContent = "";
    showReview();
    return;
  }

  setPending(true);
  try {
    const sample = projectType === "Website" && !industryOverride && demos.get(normalizeRequest(request));
    const nextAnalysis = sample ? applyDomainRules(demoAnalysis(request, sample),request,industryOverride,projectType) : await analyzeLive(request, industryOverride, projectType);
    const previousAnswers = new Map();
    const previousApprovals = new Set();
    if (sameRequest) {
      for (const [index, question] of allQuestions(analysis).entries()) {
        previousAnswers.set(question.prompt, replies[index]);
      }
      for (const [index, suggestion] of analysis.suggestions.entries()) {
        if (suggestionFields[index].checked) previousApprovals.add(suggestion);
      }
    }
    const savedEdits = draft.value !== generatedBrief ? draft.value : previousEdits;
    analyzedRequest = request;
    analyzedDomain = industryOverride;
    analyzedType = projectType;
    const deadline = nextAnalysis.deadline ?? { status: "not_provided", quote: "" };
    const questions = nextAnalysis.questions
      .map((question) => ({ ...question, prompt: plainQuestion(question.prompt) }))
      .filter((question) => question.prompt);
    analysis = {
      ...nextAnalysis,
      industry: industryOverride || nextAnalysis.industry,
      deadline,
      questions,
      pages: nextAnalysis.pages ?? [],
    };
    generatedBrief = "";
    previousEdits = sameRequest ? savedEdits : "";
    draft.value = sameRequest ? savedEdits : "";
    renderAnalysis(previousAnswers, previousApprovals);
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
  draft.value = previousEdits;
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

renderShortcuts();
updateRequestHint();
window.addEventListener("hashchange", showScreen);
showScreen();
