# AI mistakes we caught

Real mistakes from building and testing this project, written down when they happened.

## 1. The agent sent its own notes to the customer (24 December 2026)

**What we asked.** In a live test on sample data with `gemini-3.5-flash-lite`, a customer asked in Afaan Oromo whether a laptop comes with a charger ("Chaarjarii waliin dhufaa?"). The owner had already answered this for an earlier customer.

**What the AI did.** It found the right saved answer, but the message meant for the customer was:

> Awisaan chaarjarii asii argameera. Lakkoofsi afaanii Afaan Oromoo ta'uu qaba.
>
> "Eeyyee, chaarjarii asii ol (original 65W charger) wajjin dhufa."Eeyyee, chaarjarii isaa kan uumamaa (original 65W charger) wajjin dhufa.

The first lines are the model's notes to itself, followed by a draft, followed by the answer.

**Why our checks missed it.** The automatic checks looked for invented numbers and false stock claims. Everything in the text was true, so all of them passed. We found it by reading the transcript.

**The fix.** The agent can no longer send plain text. The API forces a tool call on every step, and the only way to reach the customer is the `send_reply` tool, whose single field is the exact message. Loose text is never delivered, and a test covers this (`apps/api/test/api.test.ts` puts loose text in every simulated step).

## 2. A short time limit that would have switched Gemini off (24 December 2026)

**What we asked.** Our AI coding assistant added a backup for when Gemini fails, with a short time limit so shoppers do not wait.

**What the AI did.** It gave each Gemini call 6 or 8 seconds, using the timeout setting of Google's library. The library also sends that number to Google, which refuses anything under 10 seconds: "Manually set deadline 6s is too short. Minimum allowed deadline is 10s." Every Gemini call would have failed, and all customers would have been moved to the weaker backup model.

**Why our checks missed it.** All 54 automated tests passed, because they talk to a pretend server that accepts any limit. We found it by running the real services with one key broken on purpose: the working key failed too.

**The fix.** The limit is now kept on our side, and a test checks that no short deadline is sent to Google.

## 3. The larger Gemini backup rejected a thinking setting (25 December 2026)

**What the AI coding assistant did.** It reused the Lite model's `MINIMAL` thinking setting for the larger Gemini backup. That model rejected the request with HTTP 400, so it could not serve as a backup.

**How we caught it.** Simulated tests passed. We ran the suggested searches against the real provider and saw the 400 responses in the API log.

**The fix.** Only Lite models receive `MINIMAL`; the larger model receives `LOW` and runs later in the fallback order. A regression test in `apps/api/test/ai.test.ts` checks the settings sent to both models.
