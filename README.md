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
| `GEMINI_API_KEY` or `GOOGLE_API_KEY` | Enables Google's Gemini API. Default model is `gemini-3.1-flash-lite`. The default configuration can retry temporary provider failures using `gemini-4-hydrogen`. Set `GEMINI_MODEL` to select another model. |
| `OPENAI_API_KEY` | Enables OpenAI's Responses API when no Gemini key is set. The configured default is `gpt-6.1-terra`. Override with `OPENAI_MODEL`. |

Live analysis sends the request to the selected external service. The optional masking switch replaces detected email addresses, phone numbers, links and UPI handles before transmission. The resulting analysis and saved request use placeholders. Names, addresses and other sensitive free text can remain. Recent briefs are stored in this browser's localStorage, with a limit of ten and a Delete control.

## Review and export

Click a finding or page to see its source wording. Review Missing details and the readiness score, then use Copy questions to ask the client about unresolved decisions. Enter replies under Add client replies. Record approval for optional suggestions before including them as deliverables. Open project brief to edit, copy or download the Markdown. Proposed page layouts are identified separately within the pages section.

## Architecture and deployment

Vanilla HTML, CSS and browser JavaScript serve a small, single-user workflow. Native Node HTTP and fetch keep the API key on the server and make the verification logic testable without a framework, SDK or database. Codex assisted with implementation and tests. Google Gemini and OpenAI are runtime services for live analysis.

- `index.html`, `app.js`, `styles.css` implement intake, review, saved briefs and editing.
- `server.mjs` handles static assets, provider requests, schema validation, quote offsets, negation, deadlines, conflicts and rate limiting.
- `domains.json` defines decision slots for General, Healthcare, E-commerce and Education plus project-type modifiers. `shared.mjs` applies these rules and handles masking, history validation and Markdown generation.

For a Node host such as Render, Railway or Fly, use `npm start` as the start command and configure the provider key as a host secret. Set `PORT` to the assigned port. With PORT set, the default bind address is 0.0.0.0. Use `HOST=127.0.0.1` to keep a custom local port private. Without either variable, the default is 127.0.0.1:3000. Serve the UI and API from the same origin and preserve the public Host header when proxying. The API allows 15 requests per minute per socket peer IP per process. Visitors behind one reverse proxy can share that limit. Public deployments have no built-in user authentication.

## Verification

```sh
node --check server.mjs
node --check app.js
node --check shared.mjs
npm test
```

The native Node suite uses 54 deterministic fixtures, including normal and vague requests, exclusions, domain coverage, Hinglish, masking and API errors. The measured run on 11 December 2026 passed 54/54. It found matching source offsets for 10/10 confirmed fixture claims, zero negated fixture items wrongly confirmed, zero vague fixture deadlines marked clear and zero unapproved fixture suggestions in the deliverables checklist.

To test actual generation with your configured key, run `node tests/live-smoke.mjs`. This starts a temporary local server and sends one synthetic project request to its API. Provider retries can make additional upstream calls. The smoke test is separate from npm test. The Gemini primary returned HTTP 200 during verification. Google also listed the fallback as supporting generation. OpenAI model access was not verified.

## Interpretation limits

A matching quote establishes where the text came from. Keyword rules can miss paraphrases, select the first repeated phrase, or attach a negation to the wrong item in a complex clause. The readiness score measures coverage of configured decision slots in the original request. An entered reply can clarify the deadline badge without recalculating that original score. The fixtures measure known cases and do not establish accuracy on arbitrary client messages. Read the surrounding text before quoting or sending the brief.
