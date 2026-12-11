# BriefReady

Run BriefReady locally with Node.js 22 or later. The server listens on the loopback interface.

```powershell
node --env-file-if-exists=.env server.mjs
```

Open [BriefReady](http://127.0.0.1:4173/) and choose **Try the clinic example** to try the demo. The demo runs in the browser and does not call OpenAI. You can also open `index.html` directly for the demo.

For Gemini analysis, set `GEMINI_API_KEY` in the server environment or put `GEMINI_API_KEY=your_key_here` in the ignored `.env` file, then restart the server. The server also accepts `GOOGLE_API_KEY`. Gemini uses `gemini-3.1-flash-lite` by default. Set `GEMINI_MODEL` to override it.

An `OPENAI_API_KEY` still enables OpenAI when no Gemini key is configured. The OpenAI model can be set with `OPENAI_MODEL`. Set `PORT` to change the local address.

Paste a client request of up to 12,000 characters and select **Analyse request**. BriefReady sends the text to the configured AI provider and checks each returned quote against the original text. Review the quoted context for meaning before sharing the brief. Use Copy questions for client to prepare a message for WhatsApp or email. Record replies under Add client replies. Optional features require approval, and unresolved questions stay open. The two-panel review shows the highlighted original request alongside the project type, pages or screens, deadline clarity, and recommendations. Change Request domain and select Analyse request to run a new analysis with that domain. Copy build prompt prepares the agreed scope and open questions for a coding tool. The optional brief editor and exports include the source evidence.
