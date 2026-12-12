import { readinessWithAnswers, applyDomainRules, maskPII, validEntry, composeBrief } from "./shared.mjs";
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
const findingLabels = {
  confirmed: "Client wants",
  excluded: "Leave out",
  unclear: "Unclear",
};

const screens = ["request", "review", "questions", "preview"];
let analyzedRequest = "";
let analyzedDomain = "";
let analyzedType = "";
const selectedType = () => document.querySelector('input[name="project-type"]:checked').value;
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
    answers: analysis.questions.map((q, i) => [q.prompt, questionFields[i].value]),
    approvals: analysis.suggestions.filter((_, i) => suggestionFields[i].checked),
    edited: draft.value !== generatedBrief ? draft.value : null,
    previousEdits
  };
  const others = readRecent().filter(item => item.request !== entry.request ||
    item.domain !== entry.domain || item.type !== entry.type);
  try {
    localStorage.setItem(recentKey, JSON.stringify([entry, ...others].slice(0, 10)));
  } catch {
    // The current analysis stays available when browser storage is full or disabled.
  }
}

function setType(value) {
  for (const choice of document.querySelectorAll('input[name="project-type"]')) {
    choice.checked = choice.value === value;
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
      try {localStorage.setItem(recentKey,JSON.stringify(remaining)); showRecentList();}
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
let questionFields = [];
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


function showSource(selected = -1) {
  if (selected >= 0) setFullRequest(true);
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
    const rect = source.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) source.scrollIntoView({ block: "nearest" });
  } else {
    feedback.textContent = sourceRanges.length ? "Select a finding to highlight its exact wording." : "";
  }
}

function shortBullet(value) {
  return value.replace(/[.\u3002]+$/u, "");
}

function showCount(id, count, label) {
  byId(id).textContent = count + " " + label + (count === 1 ? "" : "s");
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
  if (kind === "missing") return analysis.questions.find(q => q.id === item.id);
  if (kind !== "unclear") return null;
  if (item.quote && item.quote === analysis.deadline.quote)
    return analysis.questions.find(q => q.id === "deadline");
  const normalize = value => value.toLowerCase().trim();
  return analysis.questions.find(q => normalize(q.label) === normalize(item.label)) ||
    analysis.questions.find(q => item.quote.length >= 4 && normalize(q.prompt).includes(normalize(item.quote)));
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

function requirementRow(item, kind, index) {
  const status = {confirmed:"View source evidence", unclear:"Clarification required", missing:"Not specified"};
  const row = element("details", "requirement");
  row.name = "explored-requirement";
  const summary = element("summary", "requirement-heading");
  const name = element("span", "requirement-name");
  name.append(element("strong", "", shortBullet(item.label)), element("small", "", status[kind]));
  summary.append(explorerIcon(kind), name, explorerIcon("next"));
  const body = element("div", "requirement-detail");
  const question = relatedQuestion(item,kind);
  if (kind !== "missing") {
    const evidence = detailField("Original client wording", "“" + item.quote + "”");
    const actions = element("div","actions");
    const highlight = element("button","text-button","Show in request");
    highlight.type = "button";
    highlight.onclick = () => showSource(index);
    actions.append(highlight,copyAction(item.quote,"Copy wording"));
    evidence.append(actions);
    body.append(evidence);
  }
  if (kind === "confirmed") {
    body.append(detailField("Interpretation", "The client requested " + shortBullet(item.label) + "."));
  } else {
    if (kind === "missing") body.append(detailField("Why this matters",item.reason));
    const date = kind === "unclear" && item.quote === analysis.deadline.quote;
    const detail = kind === "missing" ? detailField("Information needed",item.label) :
      detailField("Why it is unclear", date ? "The client has not given a definite delivery date." :
        question?.context || "The wording leaves the intended meaning of “" + shortBullet(item.label) + "” open.");
    if (question) {
      detail.append(element("h4","",kind === "missing" ? "Ask the client" : "Clarify with the client"),
        element("p","",question.prompt),copyAction(question.prompt,"Copy question"));
      if (date) {
        const reply = element("p","explorer-date-reply");
        detail.append(reply);
      }
    } else if (kind === "unclear") detail.append(element("p","","Ask the client to define “" + item.quote + "” before including it in the brief."));
    body.append(detail);
  }
  row.append(summary,body);
  return row;
}

function setMissingLimit(expanded) {
  const rows = byId("missing-list").querySelectorAll(".requirement");
  rows.forEach((row,i) => {
    row.hidden = !expanded && i >= 5;
    if (row.hidden) row.open = false;
  });
  const button = byId("more-missing");
  button.hidden = rows.length <= 5;
  button.setAttribute("aria-expanded",String(expanded));
  button.textContent = expanded ? "Show less" : "View all " + rows.length + " missing decisions";
  if (!expanded) button.append(explorerIcon("arrow"));
}
byId("more-missing").onclick = () => setMissingLimit(byId("more-missing").getAttribute("aria-expanded") !== "true");

function renderFindings() {
  const lists = {
    confirmed: byId("build-list"),
    excluded: byId("exclusion-list"),
    unclear: byId("unclear-findings"),
  };
  const tally = { confirmed: 0, excluded: 0, unclear: 0 };
  const severity = { excluded: 0, unclear: 1, confirmed: 2 };

  for (const list of Object.values(lists)) list.replaceChildren();
  const evidenceNotice = byId("evidence-notice");
  const droppedPages = analysis.verificationReport?.discardedPages || 0;
  evidenceNotice.hidden = !analysis.discardedFindings && !droppedPages;
  evidenceNotice.textContent = (analysis.discardedFindings || 0) + " findings and " + droppedPages + " pages omitted during verification.";

  sourceRanges = [];
  for (const [index, finding] of analysis.findings.entries()) {
    tally[finding.kind] += 1;
    sourceRanges.push({ ...finding, index, end: finding.start + finding.quote.length });
    if (finding.kind !== "excluded") {
      lists[finding.kind].append(requirementRow(finding,finding.kind,index));
      continue;
    }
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
    lists[finding.kind].append(item);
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

  if (!tally.confirmed) lists.confirmed.append(messageLine("No confirmed items"));
  if (!tally.excluded) appendListItem(lists.excluded, "None stated");
  for (const el of document.querySelectorAll("[data-count]")) {
    el.textContent = el.dataset.count === "missing" ? analysis.missing.length : tally[el.dataset.count];
  }
  showCount("exclusion-count", tally.excluded, "exclusion");
  if (!tally.unclear) lists.unclear.append(messageLine("No unclear wording found"));
  showSource();
}

byId("deadline-source").addEventListener("click", () => {
  showSource(Number(byId("deadline-source").dataset.highlight));
});

function renderReadiness() {
  const score = readinessWithAnswers(analysis, questionFields.map(field => field.value));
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
  const openCount = questionFields.filter((field) => !field.value.trim()).length;
  const hasOpenQuestions = openCount > 0;
  showCount("question-count",openCount,"unanswered question");
  const allAnswered = questionFields.length > 0 && !hasOpenQuestions;
  byId("replies-complete").hidden = !allAnswered;
  byId("question-actions").hidden = !hasOpenQuestions;
  byId("question-status").textContent = "";
  byId("client-message").hidden = true;
}

function renderQuestions(previousAnswers) {
  const list = byId("questions");
  list.replaceChildren();
  questionFields = analysis.questions.map((question,index) => {
    const item = document.createElement("li"), details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = question.prompt;
    const copy = document.createElement("button");
    copy.className="text-button"; copy.textContent="Copy question";
    copy.addEventListener("click",()=>copyText(question.prompt));
    const label = document.createElement("label");
    label.textContent="Client reply";
    const field=document.createElement("input");
    field.value=previousAnswers.get(question.prompt) || "";
    field.placeholder="Add the client’s answer";
    field.addEventListener("input",()=>{updateQuestionActions();renderDeadline();});
    label.append(field);
    details.append(summary,messageLine([index<5?"Ask before quoting":"Follow-up",question.context].filter(Boolean).join(" · ")),label,copy);
    item.append(details); list.append(item);
    return field;
  });
  if (!questionFields.length) appendListItem(list,"No follow-up questions");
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
  showCount("suggestion-count", suggestionFields.length, "suggestion");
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
  const dateQuestion=analysis.questions.findIndex(q=>q.id==="deadline" || /^(deadline|launch date)$/i.test(q.label));
  const answer=dateQuestion>=0 && questionFields[dateQuestion]?.value.trim();
  if (answer) badge.textContent="Clarified by client";
  const detail = byId("deadline-detail");
  for (const reply of document.querySelectorAll(".explorer-date-reply")) {
    reply.hidden = !answer;
    reply.textContent = answer ? "Clarified by client: " + answer : "";
  }
  byId("date-metadata").hidden = analysis.findings.some(f=>f.kind==="unclear" && f.quote===quote);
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
  byId("summary").textContent = analysis.summary;
  byId("score-details").open = false;
  byId("toggle-source").hidden = analyzedRequest.length < 180 && analyzedRequest.split("\n").length < 3;
  setFullRequest(false);
  byId("missing-list").replaceChildren();
  for (const item of analysis.missing) byId("missing-list").append(requirementRow(item,"missing"));
  setMissingLimit(false);
  if (!analysis.missing.length) byId("missing-list").append(messageLine("All required topics mentioned"));
  byId("conflict-banner").hidden = !analysis.conflicts.length;
  byId("conflict-list").replaceChildren();
  for (const conflict of analysis.conflicts) appendListItem(byId("conflict-list"),conflict.message);
  byId("project-title").textContent = analysis.title;

  const automatic = domainSelect.querySelector('option[value=""]');
  automatic.textContent = "Auto: " + analysis.industry;
  byId("project-meta").textContent = analysis.projectType;
  byId("pages-details").open = false;
  for (const row of scopeRows) { row.open = false; row.hidden = false; }
  syncExpand();
  byId("brief-tools").open = false;
  renderFindings();
  renderProjectPages();
  showSource();
  renderQuestions(previousAnswers);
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
  return composeBrief(analysis, questionFields.map(f=>f.value), analysis.suggestions.filter((_,i)=>suggestionFields[i].checked));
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
  analyzeButton.textContent = value ? "Analysing…" : "Analyse";
  byId("analysis-status").textContent = value ? "Reading your client’s message…" : "";
}

function updateDraftControls() {
  const edited = draft.value !== generatedBrief;
  byId("draft-state").textContent = edited ? "Edited by you" : "Based on your project details";
  byId("reset-draft").hidden = !edited;
  byId("restore-draft").hidden = !previousEdits || edited;
}

function refreshDraft() {
  const nextBrief = buildBrief();
  const preserve = draft.value !== generatedBrief && nextBrief !== generatedBrief;
  byId("draft-notice").hidden = !preserve;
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


const scopeRows = [...document.querySelectorAll(".scope-row")];
function setFullRequest(expanded) {
  source.classList.toggle("clipped",!expanded);
  const button=byId("toggle-source");
  button.textContent=expanded?"Show less":"View full request";
  button.setAttribute("aria-expanded",String(expanded));
}
byId("toggle-source").onclick=()=>setFullRequest(source.classList.contains("clipped"));
function syncExpand() {
  const opened = scopeRows.filter(row=>row.open);
  byId("expand-all").querySelector("span").textContent = opened.length === scopeRows.length ? "Collapse all" : "Expand all";
  for (const button of document.querySelectorAll("[data-open]")) {
    const id = "group-" + button.dataset.open;
    button.setAttribute("aria-controls",id);
    button.setAttribute("aria-pressed",String(opened.length === 1 && opened[0].id === id));
  }
  if (!opened.length) scopeRows.forEach(row=>{row.hidden=false;});
}
scopeRows.forEach(row=>row.addEventListener("toggle",()=>{
  if (!row.open) {
    for (const child of row.querySelectorAll("details[open]")) child.open=false;
    if (row.id === "group-missing") setMissingLimit(false);
  }
  syncExpand();
}));
byId("expand-all").onclick=()=>{
  const open=!scopeRows.every(row=>row.open);
  scopeRows.forEach(row=>{row.hidden=false; row.open=open;});
  syncExpand();
};
for (const button of document.querySelectorAll("[data-open]")) button.onclick=()=>{
  if (location.hash!=="#review") {
    history.pushState(null,"","#review");
    activeScreen="review";
    showScreen();
  }
  const selected=byId("group-"+button.dataset.open);
  scopeRows.forEach(row=>{row.hidden=row!==selected; row.open=row===selected;});
  syncExpand();
  const panel=byId("scope-panel");
  const rect=panel.getBoundingClientRect();
  if (rect.bottom<=0 || rect.top>=window.innerHeight) {
    panel.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
};
async function copyText(text) {
  const feedback=byId("copy-feedback");
  try {await navigator.clipboard.writeText(text); feedback.textContent="Copied to clipboard.";}
  catch {
    const field=document.createElement("textarea"); field.value=text;
    feedback.replaceChildren(field);field.select();
    if(document.execCommand("copy")) feedback.textContent="Copied to clipboard.";
  }
}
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
  if (screen === "preview") refreshDraft();
  if (activeScreen && activeScreen !== screen) focusScreen(screen);
  activeScreen = screen;
}

function showReview() {
  if (location.hash === "#review") {
    focusScreen("review");
  } else {
    location.hash = "review";
  }
}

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
byId("questions").addEventListener("change", saveRecent);
byId("approvals").addEventListener("change", saveRecent);
draft.addEventListener("change", saveRecent);

message.addEventListener("input", () => {
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = analysis && message.value.trim() && message.value.trim() !== analyzedRequest
    ? "Choose Analyse request to update the results."
    : "";
});


domainSelect.addEventListener("change", () => {
  updateRequestHint();
  byId("analysis-status").textContent = "Select Analyse request to apply the domain.";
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
      for (const [index, question] of analysis.questions.entries()) {
        previousAnswers.set(question.prompt, questionFields[index].value);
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
  draft.focus();
});
byId("restore-draft").addEventListener("click", () => {
  draft.value = previousEdits;
  updateDraftControls();
  exportStatus.textContent = "";
  saveRecent();
  draft.focus();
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

byId("copy-questions").addEventListener("click", async () => {
  const openQuestions = analysis.questions.filter((_, index) => !questionFields[index].value.trim());
  if (!openQuestions.length) return;
  const text = openQuestions.map(({ prompt }) => prompt).join("\n");

  const status = byId("question-status");
  const field = byId("client-message");
  field.value = text;
  field.hidden = false;
  const copiedMessage = "Questions copied. Paste them into your client’s chat.";
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = copiedMessage;
  } catch {
    status.textContent = copySelection(field)
      ? copiedMessage
      : "Use your keyboard shortcut to copy the selected questions.";
  }
});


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

updateRequestHint();
window.addEventListener("hashchange", showScreen);
showScreen();
