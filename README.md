# BriefReady

Paste a client's message, review the evidence for each requirement, and copy the unanswered questions or an editable Markdown brief.

## Run locally

Use Node.js 22.17 or later and a current browser. From the project folder, run:

```sh
npm start
```

Open [BriefReady on your computer](http://127.0.0.1:3000/). The browser loads JavaScript modules and domain data from the server. No dependency installation or build step is needed.

**Demo:** Templates → Clinic website → Analyse. The hospital template works the same way. With Website selected and automatic industry detection, both examples run without an AI key. Changing the example text, project type or domain can switch to live analysis.

## Live analysis and privacy

Add a server-side key to the ignored local `.env` file or set an environment variable. Restart the server after changing configuration.

| Setting | Behaviour |
|---|---|
| `GEMINI_API_KEY` or `GOOGLE_API_KEY` | Enables Google's Gemini API. Default model is `gemini-3.1-flash-lite`. The default configuration can retry temporary provider failures using `gemini-3.5-flash`. Set `GEMINI_MODEL` to select another model. |
| `OPENAI_API_KEY` | Enables OpenAI's Responses API when no Gemini key is set. The configured default is `gpt-6.1-terra`. Override with `OPENAI_MODEL`. |

Live analysis sends the request to the selected external service. The optional masking switch replaces detected email addresses, phone numbers, links and UPI handles before transmission. The resulting analysis and saved request use placeholders. Names, addresses and other sensitive free text can remain. Recent briefs are stored in this browser's localStorage, with a limit of ten and a Delete control.

## Review and export

Click a finding or page to see its source wording. Review Missing details and the readiness score, then use Questions → Copy unanswered to ask the client about unresolved decisions. The Questions tab and both copy actions use up to seven questions. Additional decisions stay in Scope. Use Add client reply in Scope or expand a question in Questions. Enter the answer, select Check reply and review the evidence before selecting Confirm resolution. Reopen question restores its original status. Record approval for optional suggestions before including them as deliverables. Open Brief to edit text inline, review the checklist, copy the brief or download Markdown. Proposed page layouts are identified separately within the pages section.

## Architecture and deployment

Vanilla HTML, CSS and browser JavaScript serve a small, single-user workflow. Native Node HTTP and fetch keep the API key on the server and make the verification logic testable without a framework, SDK or database. Codex assisted with implementation and tests. Google Gemini and OpenAI are runtime services for live analysis.

- `index.html`, `app.js`, `styles.css` implement intake, review, saved briefs and editing.
- `server.mjs` handles static assets, provider requests, schema validation, quote offsets, negation, deadlines, conflicts and rate limiting.
- `domains.json` defines decision slots for General, Healthcare, E-commerce and Education plus project-type modifiers. `shared.mjs` applies these rules and handles masking, history validation and Markdown generation.

## Deploy to Production

On Render, Railway, Fly.io or a VPS, use Node 22.17 or later, start command `node server.mjs`, and health check `GET /api/health`. Configure a provider key as a host secret for live analysis. Demos and health checks work without credentials. See [.env.example](.env.example).

The default listener is 127.0.0.1:3000. Setting `PORT` uses the assigned port and defaults to 0.0.0.0. Set `HOST=127.0.0.1` to keep a custom local port private.

For HTTPS behind a reverse proxy, restrict direct backend access, configure the proxy to overwrite `X-Forwarded-Host` and `X-Forwarded-Proto` with the public authority and scheme, and set `TRUST_PROXY=1`. Forwarded headers are ignored by default. Origin comparisons include scheme and port. To allow an additional frontend origin, set `ALLOWED_ORIGINS` to a comma-separated list of exact origins. The analysis endpoint handles browser preflight for JSON POST requests.

The analysis endpoint allows 15 requests per minute per IP per process. With `TRUST_PROXY=1`, configure the trusted ingress to overwrite incoming `X-Forwarded-For` with a chain beginning with the actual client IP. The server uses the first entry, falling back to the socket peer if that entry is absent or invalid. With proxy trust disabled it always uses the socket peer. Public deployments have no built-in user authentication.

## Verification

```sh
node --check server.mjs
node --check app.js
node --check shared.mjs
npm test
```

The native Node suite uses 54 deterministic fixtures, including normal and vague requests, exclusions, domain coverage, Hinglish, masking and API errors. Run `npm test` for current results, including calendar concurrency, dependency ranking and revision tests.

To test actual generation with your configured key, run `node tests/live-smoke.mjs`. This starts a temporary local server and sends one synthetic project request to its API. Provider retries can make additional upstream calls. The smoke test is separate from npm test. The Gemini primary returned HTTP 200 during verification. The fallback returned HTTP 200 on a direct JSON generation probe. OpenAI model access was not verified.

## Three Tracked Improvements & Measured Metrics

| Improvement | Result on deterministic fixtures |
| --- | --- |
| Source grounding | 10 of 10 confirmed claims had matching source offsets |
| Negation and deadline checks | 0 negated items confirmed and 0 vague deadlines marked clear |
| Approval before inclusion | 0 unapproved suggestions in the deliverables checklist |

## Tools, Models & AI Assistance Disclosure

Node 22 supplies the HTTP server, provider fetch calls and native test runner, keeping deployment free of external npm dependencies. Vanilla JavaScript handles the three views directly in the browser so the same server can deliver the UI without a frontend build step.

Codex assisted with implementation and verification. Live analysis sends the submitted text to the configured Gemini or OpenAI model listed above for a structured draft. The Hospital and Clinic demos use local fixtures. Deterministic checks validate the model output before rendering.

## Interpretation limits

A matching quote establishes where the text came from. Keyword rules can miss paraphrases, select the first repeated phrase, or attach a negation to the wrong item in a complex clause. Website readiness counts seven decisions plus applicable industry decisions. Open Decision breakdown to see which are settled. Confirming a client reply settles its linked decision. Reopening the question restores the previous status. Extra follow-ups such as browser support do not affect the percentage. The score measures coverage, not the quality of the replies. The fixtures measure known cases and do not establish accuracy on arbitrary client messages. Read the surrounding text before quoting or sending the brief.

## Reviewing and approving a change

Open Changes and save a baseline only after client agreement. Paste the new request and preview the impact. Suggested matches use wording and topic overlap and can be wrong. For each item choose Include or Decline, select any original requirement it replaces, and put the exact agreed wording in the revised text. Remove superseded wording from that text. Approve only after reviewing the complete agreement. Approval updates the working brief and the map. Version history keeps the previous text and the original request stays available. Review flagged acceptance criteria separately.

ScopeMap → Dependencies ranks open decisions by affected requirements, tracked status and question order. Link a requirement to a decision or add a manual idea. User links and inferred links do not settle decisions. An agreement revision is not a fresh AI analysis. Verify outstanding answers through Questions.

## ScopeSync

Open Brief → Calendar & reminders. Confirm a local date and preview the milestone. Save locally or export an .ics file with a stable UID. A Google draft link creates an independent event. To support linked events, enable Google Calendar API, configure consent and create a Google OAuth web client with the exact app origins (including the local port). Set `GOOGLE_CALENDAR_CLIENT_ID` on the server and restart. Only the public web ID is exposed by GET /api/calendar. Never supply a client secret here.

Connect Google Calendar and explicitly create the event. Google access tokens are held in browser memory. ScopeSync requests calendar.events.owned and writes to the primary calendar. Select the saved milestone in Changes, choose its new time and opt in to updating Google on approval. Otherwise the update stays local until explicitly synced. Updates use the prior ETag to avoid overwriting external changes. There is no background worker or incoming sync. If Google rejects an update, review the remote event before retrying. Milestones, invited addresses, approved versions and chat history are stored locally with the ten recent projects. Clear unneeded projects on shared devices.

See [Google browser consent](https://developers.google.com/identity/oauth2/web/guides/use-token-model) and [Google Calendar events](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert). Run `node tests/map-browser.mjs studio phone exercise` in a Chrome environment for the isolated workflow checks. Browser tests use synthetic assistant replies. Calendar unit tests use simulated responses and send no invitations.

ScopeChat uses gemini-3.5-flash-lite with a 10-second first attempt and gemini-3.1-flash-lite with a 12-second fallback by default. A custom GEMINI_MODEL takes precedence. Only real provider switches trigger switching notices. If the service fails, common questions can show a labelled local summary of confirmed requirements and open questions. Stop discards the pending response in the browser. Requests already sent to Gemini may still run.
