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
  questions: [
    { label: "Doctors to display", prompt: "Which doctors should be displayed?", context: "All doctors or only selected doctors?" },
    { label: "Appointment process", prompt: "How should appointments work?", context: "Should patients choose available time slots, or send a request?" },
    { label: "Visual style", prompt: "What does modern design mean?", context: "Does the client have a reference website or preferred colours?" },
    { label: "Deadline", prompt: "When exactly is the deadline?", context: "The client said ASAP, but did not give a date." },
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
const findings = byId("findings");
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
  return {
    ...sample,
    findings: sample.findings.map((finding) => {
      const match = new RegExp(finding.quote.split(" ").join("\\s+"), "i").exec(request);
      return { ...finding, quote: match[0], start: match.index };
    }),
    discardedFindings: 0,
  };
}

const clinicDemo = {
  title: "Clinic website",
  industry: "Healthcare",
  projectType: "Website",
  summary: "Create a clinic website where patients can book appointments.",
  findings: clinicFindings,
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
  const isDemo = demos.has(normalizeRequest(message.value));
  byId("request-note").textContent = isDemo
    ? "Example request · You can paste a WhatsApp or email message."
    : "Live requests are sent to an AI service for analysis.";
}

function clearRequestError() {
  error.hidden = true;
  message.removeAttribute("aria-invalid");
}


function showSource(finding, selectedButton) {
  source.textContent = analyzedRequest;
  for (const button of findings.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button === selectedButton));
  }
  source.scrollTop = 0;

  const feedback = byId("source-feedback");
  if (!finding) {
    feedback.textContent = "";
    return;
  }

  const { start, quote } = finding;
  const highlight = document.createElement("mark");
  highlight.textContent = quote;
  source.replaceChildren(
    analyzedRequest.slice(0, start),
    highlight,
    analyzedRequest.slice(start + quote.length),
  );
  feedback.textContent = "Highlighted original wording for " + finding.label;
  source.scrollTop = Math.max(0, highlight.offsetTop - 18);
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
  const buildList = byId("build-list");
  const exclusionList = byId("exclusion-list");
  buildList.replaceChildren();
  exclusionList.replaceChildren();
  findings.replaceChildren();

  const evidenceNotice = byId("evidence-notice");
  evidenceNotice.hidden = !analysis.discardedFindings;
  evidenceNotice.textContent = "Some findings were left out because their quotes didn’t match the client’s message.";

  for (const finding of analysis.findings) {
    if (finding.kind === "confirmed") appendListItem(buildList, finding.label);
    if (finding.kind === "excluded") appendListItem(exclusionList, finding.label);

    const button = document.createElement("button");
    button.className = "finding";
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-controls", "source-message");
    const quote = document.createElement("span");
    quote.className = "finding-quote";
    quote.textContent = "“" + finding.quote + "”";
    button.append(findingLabels[finding.kind] + " · " + finding.label, quote);
    button.addEventListener("click", () => showSource(finding, button));
    findings.append(button);
  }

  if (!buildList.childElementCount) appendListItem(buildList, "No clear requirements yet.");
  if (!analysis.findings.length) findings.append(messageLine("There are no findings to highlight in this message."));
  byId("exclusions").hidden = !exclusionList.childElementCount;
  showSource();
}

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

function renderQuestions() {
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
    field.addEventListener("input", () => {
      item.hidden = Boolean(field.value.trim());
      updateQuestionActions();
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

function renderSuggestions() {
  const suggestions = byId("suggestions");
  suggestions.replaceChildren();
  suggestionFields = analysis.suggestions.map((suggestion) => {
    const item = document.createElement("div");
    item.className = "idea";
    const heading = document.createElement("div");
    heading.className = "idea-heading";
    const title = document.createElement("strong");
    title.textContent = suggestion;
    const badge = document.createElement("span");
    badge.className = "badge idea-badge";
    badge.textContent = "Optional";
    heading.append(title, badge);
    item.append(heading);

    const description = analysis.suggestionDetails?.[suggestion];
    if (typeof description === "string" && description) item.append(messageLine(description));
    item.append(messageLine("Discuss with client before adding to project."));

    const label = document.createElement("label");
    label.className = "approval";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", "Add " + suggestion + " to the brief");
    label.append(checkbox, document.createTextNode("Add to brief"));
    item.append(label);
    suggestions.append(item);
    return checkbox;
  });
  byId("suggestion-help").hidden = !suggestionFields.length;
  if (!suggestionFields.length) suggestions.append(messageLine("No extra ideas for this request."));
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

function renderAnalysis() {
  byId("project-title").textContent = analysis.title;
  byId("project-meta").textContent = "Industry: " + analysis.industry + " · Project: " + analysis.projectType;
  const summary = byId("project-summary");
  summary.textContent = analysis.summary ?? "";
  summary.hidden = !analysis.summary;
  byId("evidence").open = false;
  renderFindings();
  renderQuestions();
  renderSuggestions();
  renderTechnicalDecisions();
}

function buildBrief() {
  const byKind = (kind) => analysis.findings.filter((finding) => finding.kind === kind);
  const deliverables = [
    ...byKind("confirmed").map((finding) => finding.label),
    ...analysis.suggestions.filter((_, index) => suggestionFields[index].checked),
  ];
  const exclusions = byKind("excluded").map((finding) => "- " + finding.label);
  const decisions = [];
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

async function analyzeLive(request) {
  if (location.protocol === "file:") {
    throw new Error("Start the BriefReady server and open its local address to use live analysis.");
  }

  let response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request }),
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
  window.scrollTo(0, 0);
}

function showScreen() {
  const requested = location.hash.slice(1);
  const allowed = screens.includes(requested) && (requested === "request" || analysis);
  const screen = allowed ? requested : "request";
  if (requested && requested !== screen) history.replaceState(null, "", "#request");

  byId("request").hidden = screen !== "request";
  byId("review").hidden = screen !== "review";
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
  clearRequestError();
  byId("analysis-status").textContent = "";
  updateRequestHint();
  message.focus();
});

loadSample.addEventListener("click", () => {
  message.value = clinicRequest;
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

  if (analysis && request === analyzedRequest) {
    byId("analysis-status").textContent = "";
    showReview();
    return;
  }

  setPending(true);
  try {
    const sample = demos.get(normalizeRequest(request));
    const nextAnalysis = sample ? demoAnalysis(request, sample) : await analyzeLive(request);
    analyzedRequest = request;
    analysis = nextAnalysis;
    generatedBrief = "";
    previousEdits = "";
    draft.value = "";
    renderAnalysis();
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

if (!message.value) message.value = hospitalRequest;
updateRequestHint();
window.addEventListener("hashchange", showScreen);
showScreen();
