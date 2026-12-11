const hospitalRequest = "I need a modern hospital website with hospital information and doctor details. I also want patients to book appointments. Please complete it as soon as possible.";

const hospitalDemo = {
  title: "Hospital Website",
  industry: "Healthcare",
  projectType: "Website",
  summary: "You need to build a website for a hospital where visitors can learn about the hospital, view doctors and book appointments.",
  findings: [
    { kind: "confirmed", label: "Hospital information page", quote: "hospital information" },
    { kind: "confirmed", label: "Doctor details and profiles", quote: "doctor details" },
    { kind: "confirmed", label: "Appointment booking facility", quote: "patients to book appointments" },
    { kind: "unclear", label: "Visual style", quote: "modern" },
    { kind: "unclear", label: "Deadline", quote: "as soon as possible" },
  ],
  pages: [
    { name: "Hospital information page", detail: "Show information about the hospital.", kind: "suggested", quote: "hospital information" },
    { name: "Doctor profiles", detail: "Show the details of the doctors the client selects.", kind: "suggested", quote: "doctor details" },
    { name: "Book appointments", detail: "Let patients start booking. Confirm the booking process first.", kind: "suggested", quote: "patients to book appointments" },
  ],
  deadline: { status: "unclear", quote: "as soon as possible", prompt: "When exactly is the deadline?" },
  questions: [
    { label: "Doctors to display", prompt: "Which doctors should be displayed?", context: "All doctors or only selected doctors?" },
    { label: "Appointment process", prompt: "How should appointments work?", context: "Should patients choose available time slots, or send a request?" },
    { label: "Visual style", prompt: "What does modern design mean?", context: "Does the client have a reference website or preferred colours?" },
    { label: "Final delivery", prompt: "What should the finished website include or do for you to approve it?" },
  ],
  suggestions: ["Hospital departments", "Contact and location", "Admin dashboard", "Patient login"],
  suggestionDetails: {
    "Hospital departments": "Separate pages for cardiology, dental, emergency and other departments.",
    "Contact and location": "Show hospital address, phone number and map.",
    "Admin dashboard": "Allow hospital staff to manage doctors and appointment requests.",
    "Patient login": "Allow patients to access their own account.",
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
  { prompt: "Do patients book live slots or request confirmation from staff?", label: "Booking rules" },
  { prompt: "Who will provide the site copy and images?", label: "Content owner" },
  { prompt: "What examples show the style the client wants?", label: "Visual direction" },
  { prompt: "What budget should the project fit?", label: "Budget" },
  { prompt: "What must work for the client to approve the site?", label: "Acceptance criteria" },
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

const screens = ["request", "review", "preview"];
let analyzedRequest = "";
let analyzedDomain = "";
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
  summary: "Create a clinic website where patients can book appointments.",
  findings: clinicFindings,
  pages: [
    { name: "Clinic home page", detail: "Introduce the clinic.", kind: "suggested", quote: "clinic website" },
    { name: "Appointment booking", detail: "Provide a way for patients to book. Confirm how staff will handle bookings.", kind: "suggested", quote: "appointment booking" },
  ],
  deadline: { status: "unclear", quote: "ASAP", prompt: "What is the target launch date?" },
  questions: clinicQuestions,
  suggestions: ["Appointment reminders"],
  suggestionDetails: {
    "Appointment reminders": "Send patients a reminder before their appointment.",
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
  const isDemo = demos.has(normalizeRequest(message.value)) && !domainSelect.value;
  byId("request-note").textContent = isDemo
    ? "Example request · You can paste a WhatsApp or email message."
    : "Live requests are sent to an AI service for analysis.";
}

function clearRequestError() {
  error.hidden = true;
  message.removeAttribute("aria-invalid");
}


function showSource(selected = -1) {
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
    if (window.matchMedia("(max-width: 670px)").matches) source.scrollIntoView({ block: "nearest" });
  } else {
    feedback.textContent = sourceRanges.length ? "Select a finding to highlight its exact wording." : "";
  }
}

function statusTag(label, kind) {
  const tag = document.createElement("span");
  tag.className = "tag " + kind;
  tag.textContent = label;
  return tag;
}

function findingText(label, detail, isQuote = false) {
  const container = document.createElement("span");
  container.className = "finding-text";
  const title = document.createElement("strong");
  title.textContent = label;
  container.append(title);
  if (detail) {
    const text = document.createElement("span");
    text.className = "finding-quote";
    text.textContent = isQuote ? "“" + detail + "”" : detail;
    container.append(text);
  }
  return container;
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
  heading.textContent = title;
  item.append(heading);
  if (description) item.append(messageLine(description));
  list.append(item);
  return item;
}

function messageLine(value) {
  const paragraph = document.createElement("p");
  paragraph.className = "help";
  paragraph.textContent = value;
  return paragraph;
}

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
  evidenceNotice.hidden = !analysis.discardedFindings;
  evidenceNotice.textContent = "Some findings were left out because their quotes didn’t match the client’s message.";

  sourceRanges = [];
  for (const [index, finding] of analysis.findings.entries()) {
    tally[finding.kind] += 1;
    sourceRanges.push({ ...finding, index, end: finding.start + finding.quote.length });
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.className = "finding-card";
    button.type = "button";
    button.dataset.highlight = String(index);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-controls", "source-message");
    const label = finding.kind === "confirmed" ? "Confirmed" : findingLabels[finding.kind];
    button.append(statusTag(label, finding.kind), findingText(finding.label, finding.quote, true));
    button.addEventListener("click", () => showSource(index));
    item.append(button);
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

  if (!tally.confirmed) lists.confirmed.append(messageLine("No clear requirements yet."));
  byId("exclusions").hidden = !tally.excluded;
  lists.unclear.hidden = !tally.unclear;
  showSource();
}

byId("deadline-source").addEventListener("click", () => {
  showSource(Number(byId("deadline-source").dataset.highlight));
});

function updateQuestionActions() {
  const hasOpenQuestions = questionFields.some((field) => !field.value.trim());
  const allAnswered = questionFields.length > 0 && !hasOpenQuestions;
  byId("question-list").hidden = allAnswered;
  byId("replies-complete").hidden = !allAnswered;
  byId("copy-questions").hidden = !hasOpenQuestions;
  byId("question-hint").hidden = !hasOpenQuestions;
  byId("question-status").textContent = "";
  byId("client-message").hidden = true;
}

function renderQuestions(previousAnswers) {
  const questionList = byId("question-list");
  const replies = byId("replies");
  const questions = byId("questions");
  questionList.replaceChildren();
  questions.replaceChildren();
  replies.open = false;
  replies.hidden = analysis.questions.length === 0;

  questionFields = analysis.questions.map((question) => {
    const item = appendDetailItem(questionList, question.prompt, question.context);

    const label = document.createElement("label");
    label.className = "question";
    const prompt = document.createElement("span");
    prompt.textContent = question.prompt;
    const field = document.createElement("input");
    field.type = "text";
    field.placeholder = "Type the client’s reply";
    field.value = previousAnswers.get(question.prompt) ?? "";
    item.hidden = Boolean(field.value.trim());
    field.addEventListener("input", () => {
      item.hidden = Boolean(field.value.trim());
      updateQuestionActions();
      updateBuildPrompt();
    });
    label.append(prompt, field);
    questions.append(label);
    return field;
  });

  if (!questionFields.length) {
    const unclear = analysis.findings.filter((finding) => finding.kind === "unclear");
    for (const finding of unclear) appendListItem(questionList, finding.label);
    if (!unclear.length) appendListItem(questionList, "No follow-up questions from this message.");
  }
  updateQuestionActions();
}

function renderSuggestions(previousApprovals) {
  const suggestions = byId("suggestions");
  const approvals = byId("approvals");
  suggestions.replaceChildren();
  approvals.replaceChildren();

  suggestionFields = analysis.suggestions.map((suggestion) => {
    const description = analysis.suggestionDetails?.[suggestion];
    const item = document.createElement("li");
    const card = document.createElement("div");
    card.className = "finding-card";
    card.append(statusTag("Optional", "optional"), findingText(suggestion, typeof description === "string" ? description : ""));
    item.append(card);
    suggestions.append(item);

    const label = document.createElement("label");
    label.className = "approval";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = previousApprovals.has(suggestion);
    checkbox.addEventListener("change", updateBuildPrompt);
    label.append(checkbox, document.createTextNode("Add " + suggestion + " to the brief after client approval"));
    approvals.append(label);
    return checkbox;
  });
  if (!suggestionFields.length) appendListItem(suggestions, "No recommendations for this request.");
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
    if (page.kind === "suggested") {
      const badge = document.createElement("span");
      badge.className = "page-note";
      badge.textContent = "Suggested layout";
      item.querySelector("strong").after(badge);
    }
  }
  if (!analysis.pages.length) appendListItem(list, "No pages or screens identified yet.");
}

function renderDeadline() {
  const {status, quote} = analysis.deadline;
  const badge = byId("deadline-status");
  badge.dataset.state = status;
  badge.textContent = { clear: "Clear", unclear: "Unclear", not_provided: "Not provided" }[status];
  const detail = byId("deadline-detail");
  if (status === "clear") {
    detail.textContent = "Client’s wording: “" + quote + "”";
  } else if (quote) {
    detail.textContent = "Client’s wording: “" + quote + "”. Ask for a specific date.";
  } else {
    detail.textContent = "Ask the client to confirm the target date.";
  }
}

function renderTechnicalDecisions() {
  const decisions = byId("technical-decisions");
  decisions.replaceChildren();
  for (const decision of analysis.technicalDecisions ?? []) {
    appendDetailItem(decisions, decision.label, decision.detail);
  }
  if (!decisions.childElementCount) {
    appendListItem(decisions, "No technical decisions identified yet.");
  }
}

function renderAnalysis(previousAnswers, previousApprovals) {
  byId("review-title").textContent = analysis.title;
  const automatic = domainSelect.querySelector('option[value=""]');
  automatic.textContent = "Auto: " + analysis.industry;
  byId("project-meta").textContent = analysis.projectType;
  const summary = byId("project-summary");
  summary.textContent = analysis.summary ?? "";
  summary.hidden = !analysis.summary;
  byId("highlight-section").hidden = false;
  byId("brief-tools").open = false;
  byId("prompt-preview").open = false;
  renderFindings();
  renderProjectPages();
  renderDeadline();
  renderQuestions(previousAnswers);
  renderSuggestions(previousApprovals);
  renderTechnicalDecisions();
  updateBuildPrompt();
}

function updateBuildPrompt() {
  const required = analysis.findings.filter(({kind}) => kind === "confirmed");
  const exclusions = analysis.findings.filter(({kind}) => kind === "excluded");
  const extras = analysis.suggestions.filter((_, index) => suggestionFields[index].checked);
  const answers = [];
  const openQuestions = [];

  for (const [index, question] of analysis.questions.entries()) {
    const answer = questionFields[index].value.trim();
    if (answer) answers.push("- " + question.label + ": " + answer);
    else openQuestions.push("- " + question.prompt);
  }

  const lines = [
    "Build the following client project.",
    "Project name: " + analysis.title,
    "Project type: " + analysis.projectType,
    "",
    "What to make",
    ...(required.length ? required.map(({label}) => "- " + label) : ["- No confirmed requirements. Ask the client before building."]),
  ];
  if (analysis.pages.length) {
    lines.push("", projectPagesLabel(), ...analysis.pages.map((page) =>
      "- " + page.name + (page.kind === "suggested" ? " (suggested layout)" : "") + " — " + page.detail));
  }
  if (exclusions.length) lines.push("", "Leave out", ...exclusions.map(({label}) => "- " + label));
  if (extras.length) lines.push("", "Client-approved extras", ...extras.map((label) => "- " + label));
  if (answers.length) lines.push("", "Client replies", ...answers);
  if (analysis.deadline.status === "clear") lines.push("", "Client’s deadline: " + analysis.deadline.quote);
  if (openQuestions.length) lines.push("", "Confirm before building anything these answers affect", ...openQuestions);
  lines.push("", "Put the source and assets in one project folder with simple instructions to run it. Keep features within the agreed scope.");
  byId("build-prompt").value = lines.join("\n");
  byId("prompt-status").textContent = "";
}

function buildBrief() {
  const byKind = (kind) => analysis.findings.filter((finding) => finding.kind === kind);
  const deliverables = [
    ...byKind("confirmed").map((finding) => finding.label),
    ...analysis.suggestions.filter((_, index) => suggestionFields[index].checked),
  ];
  const exclusions = byKind("excluded").map((finding) => "- " + finding.label);
  const decisions = analysis.deadline.status === "clear"
    ? ["- **Deadline** — " + analysis.deadline.quote]
    : [];
  const openQuestions = [];
  for (const [index, question] of analysis.questions.entries()) {
    const answer = questionFields[index].value.trim();
    decisions.push("- **" + question.label + "** — " + (answer || "To be confirmed"));
    if (!answer) openQuestions.push("- " + question.prompt);
  }
  const evidence = analysis.findings.map(({ label, quote, kind }) =>
    "- **" + findingLabels[kind] + " · " + label + "** — “" + quote.replace(/\r?\n/g, "\n  ") + "”");
  return [
    "# " + analysis.title + " project brief",
    "",
    "**Industry** — " + analysis.industry,
    "**Project type** — " + analysis.projectType,
    "",
    "## Deliverables and requirements",
    ...(deliverables.length ? deliverables.map((item) => "- [ ] " + item) : ["To be confirmed."]),
    "",
    "## Exclusions",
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

async function analyzeLive(request, industryOverride) {
  if (location.protocol === "file:") {
    throw new Error("Start the BriefReady server and open its local address to use live analysis.");
  }

  let response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request, industryOverride }),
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
  analyzeButton.disabled = value;
  loadSample.disabled = value;
  domainSelect.disabled = value;
  byId("load-hospital").disabled = value;
  analyzeButton.textContent = value ? "Analysing…" : "Analyse request";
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
  if (nextBrief !== generatedBrief) {
    if (draft.value !== generatedBrief) previousEdits = draft.value;
    generatedBrief = nextBrief;
    draft.value = generatedBrief;
  }
  updateDraftControls();
  exportStatus.textContent = "";
}


function focusScreen(screen) {
  const heading = byId(screen + "-title");
  heading.focus({ preventScroll: true });
  if (screen === "review" && window.matchMedia("(max-width: 670px)").matches) {
    heading.scrollIntoView({ block: "start" });
  } else {
    window.scrollTo(0, 0);
  }
}

function showScreen() {
  const requested = location.hash.slice(1);
  const allowed = screens.includes(requested) && (requested === "request" || analysis);
  const screen = allowed ? requested : "request";
  if (requested && requested !== screen) history.replaceState(null, "", "#request");

  byId("workspace").hidden = screen === "preview";
  byId("analysis-result").hidden = !analysis;
  byId("analysis-empty").hidden = Boolean(analysis);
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

byId("load-hospital").addEventListener("click", () => {
  message.value = hospitalRequest;
  domainSelect.value = "";
  clearRequestError();
  byId("analysis-status").textContent = "";
  updateRequestHint();
  message.focus();
});

loadSample.addEventListener("click", () => {
  message.value = clinicRequest;
  domainSelect.value = "";
  clearRequestError();
  updateRequestHint();
  byId("request-form").requestSubmit();
});

message.addEventListener("input", () => {
  clearRequestError();
  updateRequestHint();
  byId("analysis-status").textContent = analysis && message.value.trim() !== analyzedRequest
    ? "Choose Analyse request to update the results."
    : "";
});


domainSelect.addEventListener("change", () => {
  updateRequestHint();
  byId("analysis-status").textContent = "Select Analyse request to apply the domain.";
});

byId("request-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const request = message.value.trim();
  if (pending) return;
  clearRequestError();

  if (!request) {
    error.textContent = "Enter a client request to analyze.";
    error.hidden = false;
    message.setAttribute("aria-invalid", "true");
    message.focus();
    return;
  }

  const industryOverride = domainSelect.value;
  const sameRequest = Boolean(analysis) && request === analyzedRequest;
  if (sameRequest && industryOverride === analyzedDomain) {
    byId("analysis-status").textContent = "";
    showReview();
    return;
  }

  setPending(true);
  try {
    const sample = !industryOverride && demos.get(normalizeRequest(request));
    const nextAnalysis = sample ? demoAnalysis(request, sample) : await analyzeLive(request, industryOverride);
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
    const deadline = nextAnalysis.deadline ?? { status: "not_provided", quote: "" };
    const questions = [...nextAnalysis.questions];
    if (deadline.status !== "clear") {
      const prompt = deadline.prompt || "What is the target date?";
      const existingDateQuestion = questions.findIndex((question) =>
        normalizeRequest(question.prompt) === normalizeRequest(prompt));
      if (existingDateQuestion >= 0) questions.splice(existingDateQuestion, 1);
      questions.unshift({ label: "Deadline", prompt });
    }
    analysis = {
      ...nextAnalysis,
      industry: industryOverride || nextAnalysis.industry,
      deadline,
      questions,
      pages: nextAnalysis.pages ?? [],
    };
    generatedBrief = "";
    previousEdits = sameRequest ? savedEdits : "";
    draft.value = "";
    renderAnalysis(previousAnswers, previousApprovals);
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
  previousEdits = draft.value;
  draft.value = generatedBrief;
  updateDraftControls();
  exportStatus.textContent = "";
  draft.focus();
});
byId("restore-draft").addEventListener("click", () => {
  draft.value = previousEdits;
  updateDraftControls();
  exportStatus.textContent = "";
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

byId("copy-build-prompt").addEventListener("click", async () => {
  const field = byId("build-prompt");
  const status = byId("prompt-status");
  try {
    await navigator.clipboard.writeText(field.value);
    status.textContent = "Build prompt copied.";
  } catch {
    byId("prompt-preview").open = true;
    status.textContent = copySelection(field)
      ? "Build prompt copied."
      : "Prompt selected. Use your keyboard shortcut to copy it.";
  }
});

byId("copy-questions").addEventListener("click", async () => {
  const openQuestions = analysis.questions.filter((_, index) => !questionFields[index].value.trim());
  if (!openQuestions.length) return;
  const text = [
    "Hi! Thanks for sharing your request. I have a few questions before I put together the project brief.",
    "",
    ...openQuestions.map(({ prompt }, index) => (index + 1) + ". " + prompt),
  ].join("\n");

  const status = byId("question-status");
  const fallback = byId("client-message");
  try {
    await navigator.clipboard.writeText(text);
    fallback.hidden = true;
    status.textContent = "Questions copied.";
  } catch {
    fallback.value = text;
    fallback.hidden = false;
    if (copySelection(fallback)) {
      fallback.hidden = true;
      byId("copy-questions").focus();
      status.textContent = "Questions copied.";
    } else {
      status.textContent = "Use your keyboard shortcut to copy the selected questions.";
    }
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

if (!message.value) message.value = clinicRequest;
updateRequestHint();
window.addEventListener("hashchange", showScreen);
showScreen();
