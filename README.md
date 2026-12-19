<p align="center">
  <img src="docs/images/briefready.svg" width="100%" alt="BriefReady — Know what to build before you quote. Booking is confirmed. Which slots? Who approves?"/>
</p>

<p align="center">
  <a href="https://briefready-pi-lilac.vercel.app/#request"><strong>Open BriefReady ↗</strong></a> &nbsp; · &nbsp;
  <a href="#quick-start">Quick start</a> &nbsp; · &nbsp;
  <a href="#workspace">Product tour</a> &nbsp; · &nbsp;
  <a href="#live-analysis">AI setup</a> &nbsp; · &nbsp;
  <a href="#deployment">Deploy</a>
</p>

<p align="center">
  <img alt="Node.js 22.17 or newer" src="https://img.shields.io/badge/Node.js-22.17%2B-09644c?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white"/>
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/Vanilla-JavaScript-183f36?style=flat-square&amp;logo=javascript"/>
  <img alt="Zero npm dependencies" src="https://img.shields.io/badge/npm_dependencies-0-09644c?style=flat-square"/>
  <img alt="Two offline demos" src="https://img.shields.io/badge/Offline_demos-2-183f36?style=flat-square"/>
</p>

# BriefReady

**BriefReady helps freelancers and agencies turn a client message into a project brief they can price, discuss and revise.** Paste a chat or email, check each requirement against the client's words, then copy the questions you need answered before quoting.

> “I need a modern hospital website with hospital information and doctor details. I also want patients to book appointments. Please complete it as soon as possible.”

The client has asked for booking. A request form and a live calendar could both meet that description. **Which one are you pricing?**

| Signal | What BriefReady surfaces | What to do next |
| :--- | :--- | :--- |
| 🟢 Confirmed | Hospital information, doctor profiles, appointment booking | Check the highlighted wording. |
| 🟡 Unclear | “Modern” and “as soon as possible” | Ask for a reference site and a launch date. |
| 🔴 Missing | How bookings are confirmed | Ask whether patients pick a live slot or wait for staff approval. |

## Quick start

You need **Git**, **Node.js 22.17+** with npm, and a modern browser. The demos need no API key, package installation or build step.

```sh
git clone https://github.com/swiftcoder0/briefReady.git
cd briefReady
npm start
```

Open **[http://127.0.0.1:3000](http://127.0.0.1:3000/)**. Keep the terminal running and press `Ctrl+C` to stop.

1. Choose **Try an offline example → Hospital website** or **Clinic website**.
2. Keep the original text, **Website** type and automatic industry detection. Click **Analyse**.
3. In **Scope**, select a requirement to find its wording. Open **ScopeMap** to see what still needs a decision.
4. Go to **Questions → Copy unanswered**. When the client replies, check the answer and confirm the resolution. Open **Brief** to edit or download Markdown.

> [!TIP]
> A custom message or a changed template needs [live analysis](#live-analysis). If port 3000 is busy, set `HOST=127.0.0.1` and `PORT=3175` in `.env`, then restart and open [port 3175](http://127.0.0.1:3175/).

## Workspace

### 🔎 Review the evidence

Select a finding to compare it with the original request. Explicit exclusions stay separate from the work to do. Optional suggestions need approval before they enter the deliverables checklist.

![Hospital demo showing the highlighted client request, readiness breakdown and source wording for hospital information](docs/images/analysis.png)

### 🗺️ Explore ScopeMap

Switch between **Mind Map** and **Dependency Tree**. Search, collapse branches or open **Dependencies** to rank unresolved decisions by affected requirements, tracked status and question order. You can add a manual idea or link a decision yourself.

![ScopeMap showing confirmed appointment booking linked to three open decisions about workflow, cancellations and doctor schedules](docs/images/scopemap.png)

In this demo, **appointment booking is confirmed and three related decisions are open**. The map keeps both facts visible. A link alone never settles a decision.

**Readiness** measures how much of the brief is settled. Open **Breakdown** for the points behind the percentage. Core requirements carry 25 points, workflows 20, pages and deliverables 15, budget 10, deadline 10, technical requirements 10, content ownership 5 and acceptance criteria 5.

Only applicable categories enter the denominator. Each tracked decision gets an equal share within its category. Settled decisions earn full credit, supported partial details earn half and vague or missing details earn zero. Replies must be verified and confirmed to settle a decision. The app rounds the final percentage once. Extra map nodes and follow-up questions have no weight.

### 💬 Work through a project

| Tool | What you can do |
| :--- | :--- |
| **Questions** | Copy up to seven priority questions. Record a reply, choose **Check reply**, review the evidence and select **Confirm resolution**. Reopen a question if the answer changes. |
| **ScopeChat** | Ask about the current project, for example “What should I clarify before quoting for booking?” Use the expanded chat for longer conversations. |
| **ScopeCheck** | Open **Acceptance criteria** on a deliverable and review what the client should be able to test at handover. |
| **ScopeGuard** | Use **Changes** to compare a new request with an agreed version, preview its impact and review revisions before approval. |
| **Brief** | Edit the brief, review the checklist, distinguish requested pages from proposed layouts, then copy or download Markdown. |
| **ScopeSync** | In **Brief → Calendar & reminders**, preview a milestone, save it locally, export an `.ics` file or connect Google Calendar. |

<details>
<summary><strong>Example · The client now wants real-time booking</strong></summary>

1. In **Changes**, save the agreed appointment request form as a baseline.
2. Paste the new request and preview the impact. Check suggested matches carefully. Wording and topic overlap can produce incorrect matches.
3. Choose **Include** or **Decline** for each change. Select the requirement it replaces and remove superseded wording from the revised agreement.
4. Review the complete text before approving. Approval updates the working brief and map. Version history retains the previous text, and the original request remains available.

Check any flagged acceptance criteria separately. A revision does not rerun analysis. Verify outstanding answers in **Questions**.

</details>

## Live analysis

Copy the example **once** if you don't already have a `.env` file. Run the command for your shell in the repository root.

**Windows PowerShell**

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

**macOS / Linux**

```sh
cp -n .env.example .env
```

Open `.env` in your editor and set `GEMINI_API_KEY` to your own key from [Google AI Studio](https://aistudio.google.com/apikey). Save, restart with `npm start`, then paste a new request. Live calls use your provider's quota.

```text
Build a pottery studio website with a public class timetable.
No online payments. Deliver ASAP.
```

Check that payments stay excluded and the deadline still needs a date.

<details>
<summary><strong>Provider defaults, retries and overrides</strong></summary>

| Task | Default model | Fallback |
| :--- | :--- | :--- |
| Gemini analysis | `gemini-3.1-flash-lite` | `gemini-3.5-flash` on eligible failures |
| ScopeChat | `gemini-3.5-flash-lite` (10 s) | `gemini-3.1-flash-lite` (12 s) |
| OpenAI analysis | `gpt-6.1-terra` | Used when only `OPENAI_API_KEY` is configured |

These are configured IDs. Availability depends on your account. OpenAI access hasn't been verified here. `GOOGLE_API_KEY` is an alias for the Gemini key. Set `GEMINI_MODEL` or `OPENAI_MODEL` to override the relevant default. A custom Gemini model can disable automatic fallback.

ScopeChat and AI-assisted reply verification require Gemini. Simple replies can be checked locally. If chat generation fails, common questions may receive a labelled local summary. **Stop** discards a pending response in the browser. The provider may still process the request.

</details>

## Privacy and storage

- **Keys** belong in the ignored `.env` file or your host's secret settings. Never put a provider key in browser code or commit it.
- **Live analysis** sends text to an external provider. Masking replaces detected emails, phone numbers, links and UPI handles with placeholders. Names, addresses and sensitive free text can remain. Review the text before sending.
- **Guest projects** use this browser’s `localStorage` until you delete them or clear site data. Storage is limited by your browser. Export important briefs first.
- **Public deployments** still support guest analysis. Account sign-in controls cloud project access. Anyone with access to the public AI endpoints can consume provider quota.

## My projects and optional cloud accounts

Open **My projects → New project** to name a project, add a client and choose its type before analysis. Search by client, title or requirement. Archive to move work out of the active list. Restore or permanently delete it from Archived. Named projects keep separate records even for identical requests. The initial draft saves project details. Analyse to save the message and results.

Existing guest records receive IDs locally. A new analysis with changed source text is a separate record. **Project history** shows original evidence, question activity, replies and private notes. Search the timeline or use My projects to find a note across projects. Planning dates are separate from verified client commitments. Use **Calendar & reminders** to review the time and export an event.

1. Create a dedicated Supabase project. Apply [the owner-only schema](supabase/migrations/202612190001_projects.sql), [ScopeMatch questions](supabase/migrations/202612190002_reviews.sql) and [client agreements](supabase/migrations/202612190003_agreements.sql) in order, once each. Keep row-level security enabled. Expose the public schema to the Data API. Keep briefready_private unexposed.
2. Add `SUPABASE_URL=https://YOURPROJECT.supabase.co` and `SUPABASE_PUBLISHABLE_KEY=sb_publishable_...` to the local ignored .env and any deployment environment. Restart the server. GET /api/account exposes only this public pair. Never use a secret or service role key.
3. Enable email sign-in and signups. Allow `http://127.0.0.1:3000/?br-login=email` and the equivalent URL for each deployed origin. Open the latest magic link in the same browser profile that requested it. For a [one-time email code](https://supabase.com/docs/guides/auth/auth-email-passwordless), include `{{ .Token }}` in the Magic Link template.
4. For [Google login](https://supabase.com/docs/guides/auth/social-login/auth-google), enable Google in Supabase and register its callback URL with Google. Allow the exact BriefReady return URL `http://127.0.0.1:3000/?br-login=1` and the equivalent HTTPS URL for each production domain in Supabase.
5. Sign in, then use **My projects → Import from this browser** to explicitly copy selected local projects, including chat, versions, replies and reminders. The originals remain on this device. Sessions use tab-scoped storage. Sign out on shared devices.

Signed-in accounts load projects when the app opens. Saves check the revision before writing. A stale edit stops synchronization. Export unsaved edits before reloading the latest version. A live deployment should test two separate accounts, cross-account denial, a second device and simultaneous edits. The local browser fixture simulates email and storage responses.

**Sign in → Create account** accepts a Gmail address or another email address and a separate BriefReady password. Supabase handles passwords and email confirmation. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before opening signups to the public. The Google button appears only when the Google provider is enabled. **Try demo workspace** loads two examples in session storage and never imports or uploads guest projects. Leave demo to clear it. Live AI actions can still contact the configured AI provider.

**Questions → ScopeMatch** lets an owner share up to seven selected questions. Anyone holding the link can see those questions and submit once within seven days. Share privately and remove personal details before creating a link. Use **Refresh replies → Review this reply → Check reply** before confirming. A link does not verify a respondent’s identity. Revoking a link removes its review record. Replies already saved in project history remain. Localhost links work on the same machine only.

**Brief → ScopeMatch · Client approval** shares a fixed version of a signed-in owner's cloud brief. Review the entire preview, including source quotes, and remove private details before sharing. The checklist uses `- [ ] Item` lines under `## Deliverables and requirements`. Send the seven-day link privately. Anyone with it can respond once under a self-reported name. The client can request changes with a reason or accept every item and explicitly approve the brief.

Refresh the agreement history to see the result. After a change request, edit the draft and issue a new version. Both sides can download the text record. **Use in ScopeGuard** sets the approved version as the baseline while preserving the current draft. Download records before deleting a project, which deletes its agreements too.

<details>
<summary><strong>Optional Google Calendar setup</strong></summary>

Open Brief → Calendar & reminders. Confirm a local date and preview the milestone. Save locally or export an .ics file with a stable UID. A Google draft link creates an independent event. To support linked events, enable Google Calendar API, configure consent and create a Google OAuth web client with the exact app origins (including the local port). Set `GOOGLE_CALENDAR_CLIENT_ID` on the server and restart. Only the public web ID is exposed by GET /api/calendar. Never supply a client secret here.

Connect Google Calendar and explicitly create the event. Google access tokens are held in browser memory. ScopeSync requests calendar.events.owned and writes to the primary calendar. Select the saved milestone in Changes, choose its new time and opt in to updating Google on approval. Otherwise the update stays local until explicitly synced. Updates use the prior ETag to avoid overwriting external changes. There is no background worker or incoming sync. If Google rejects an update, review the remote event before retrying. Milestones, invited addresses, approved versions and chat history are stored with the project. Clear unneeded projects on shared devices.

See [Google browser consent](https://developers.google.com/identity/oauth2/web/guides/use-token-model) and [Google Calendar events](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert).

</details>

## Architecture

The browser handles editing, local history and the interactive HTML/SVG map. Node's built-in HTTP server, `fetch` and test runner keep provider credentials on the server and let contributors run the app without installing a framework, SDK or database.

```mermaid
flowchart LR
  A[Client message] --> B{Input}
  B -->|Unchanged demo| C[Local example]
  B -->|Custom request| D[Node API]
  D --> E[Gemini or OpenAI]
  E --> F[Validate structure and quotes]
  F --> G[Scope and decisions]
  C --> G
  G --> H[ScopeMap and questions]
  H --> I[Editable brief]
  I --> J[Markdown export]
```

| Start here | Responsibility |
| :--- | :--- |
| [index.html](index.html) · [app.js](app.js) · [styles.css](styles.css) | Intake, analysis, questions, saved projects and brief editor |
| [server.mjs](server.mjs) · [api/](api/) | Node server, provider calls, validation, request limits and Vercel endpoints |
| [domains.json](domains.json) · [shared.mjs](shared.mjs) | General, Healthcare, E-commerce and Education rules, project-type modifiers, masking and Markdown |
| [verification.mjs](verification.mjs) · [scope-data.mjs](scope-data.mjs) | Reply checks and decision state |
| [map-model.mjs](map-model.mjs) · [scope-map.mjs](scope-map.mjs) · [map.css](map.css) | Graph construction, layout, navigation and styles |
| [studio.mjs](studio.mjs) · [calendar.mjs](calendar.mjs) | Chat, changes, acceptance criteria and calendar workflows |
| [tests/](tests/) | Fixtures, automated checks, browser scenarios and live smoke test |

## Deployment

**Vercel** · Import the repository, configure the Gemini key as a project secret and deploy with [vercel.json](vercel.json). The build runs `node build-static.mjs` to copy frontend assets into `dist/`. Keep the [API functions](api/) alongside the frontend. Serving only `dist/` leaves live analysis unavailable.

**Node host** · On Render, Railway, Fly.io or a VPS, use Node 22.17 or later, start command `node server.mjs`, and health check `GET /api/health`. Configure a provider key as a host secret for live analysis. Demos and health checks work without credentials. See [.env.example](.env.example).

The default listener is 127.0.0.1:3000. Setting `PORT` uses the assigned port and defaults to 0.0.0.0. Set `HOST=127.0.0.1` to keep a custom local port private.

<details>
<summary><strong>Reverse proxies, allowed origins and rate limits</strong></summary>

For HTTPS behind a reverse proxy, restrict direct backend access, configure the proxy to overwrite `X-Forwarded-Host` and `X-Forwarded-Proto` with the public authority and scheme, and set `TRUST_PROXY=1`. Forwarded headers are ignored by default. Origin comparisons include scheme and port. To allow an additional frontend origin, set `ALLOWED_ORIGINS` to a comma-separated list of exact origins. The analysis endpoint handles browser preflight for JSON POST requests.

The analysis endpoint allows 15 requests per minute per IP per process. With `TRUST_PROXY=1`, configure the trusted ingress to overwrite incoming `X-Forwarded-For` with a chain beginning with the actual client IP. The server uses the first entry, falling back to the socket peer if that entry is absent or invalid. With proxy trust disabled it always uses the socket peer.

</details>

## Testing

```sh
node --check server.mjs
node --check app.js
node --check shared.mjs
npm test
```

**Phase 2 checks** · Run `node --test tests/*.test.mjs` for the current repository suite.

| Improvement | Result on deterministic fixtures |
| --- | --- |
| Source grounding | 10 of 10 confirmed claims had matching source offsets |
| Negation and deadline checks | 0 negated items confirmed and 0 vague deadlines marked clear |
| Approval before inclusion | 0 unapproved suggestions in the deliverables checklist |

These measurements cover the repository's deterministic fixtures. A matching quote proves that the words appear in the message. Rules can still misread complex paraphrases, repeated phrases or negation. Check the surrounding text before sending a quote or agreement.

<details>
<summary><strong>Optional browser and live API checks</strong></summary>

```sh
node tests/map-browser.mjs analysis mind studio
node tests/live-smoke.mjs
```

The browser harness uses isolated Chrome profiles. Set `CHROME_PATH` if Chrome is outside the default Windows location. Assistant replies in browser tests are synthetic. Calendar unit tests simulate responses and send no invitations.

The live smoke test starts a temporary server and sends one synthetic pottery studio request to the configured provider. Retries may use additional quota.

</details>

## Tools, models and AI assistance

Codex assisted with implementation and testing. Gemini and OpenAI provide structured drafts in live analysis. The Hospital and Clinic demos use local examples. The screenshots above show the Hospital demo.

---

<p align="center"><a href="https://briefready-pi-lilac.vercel.app/#request"><strong>Try BriefReady ↗</strong></a> &nbsp; · &nbsp; <a href="#quick-start">Run locally</a> &nbsp; · &nbsp; <a href="#briefready">Back to top ↑</a></p>
