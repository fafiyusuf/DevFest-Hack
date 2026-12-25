# Checkpoint 4 — Friday afternoon

Paste these answers into a **new** checkpoint form. The person submitting should replace `[your name]`.

**Which checkpoint?** Checkpoint 4 (Friday afternoon)

**Team name:** Divas

**Your name:** [your name]

**Challenge:** 01 — AI-Powered Telegram Mini Apps

**Your idea, in one or two sentences**

Gebeya is a Telegram Mini App where buyers describe what they need in Amharic or English, compare products across shops, and send requests. Shop owners bring their catalogues into the app, while an AI agent answers from their own listings and asks the owner when it is unsure.

**What works now?**

The public Mini App, bot, seller dashboard, and API are online; a live AI search returned a recommendation today. Seller signup and channel connection are deployed, and the app serves 16 **test** listings across two shops. Channel-import drafts, bargaining, and owner handoff have local/test evidence; the full two-phone journey is still being checked.

**Latest commit or public repository**

https://github.com/fafiyusuf/DevFest-Hack

**Live proof**

https://dev-fest-hack.vercel.app/ — bot: https://t.me/GebeyaaAI_bot

**What is next before 20:00?**

Complete and record one full search → request → owner reply on two real phones, using a seller-confirmed listing.

**Blocker for a mentor**

Introductions to 2–3 willing Telegram shops with current listings, plus a native Amharic speaker to review the interface.

**One AI example (optional)**

An AI coding assistant gave our larger Gemini backup a “minimal thinking” setting it does not support. Simulated tests passed, but live requests returned HTTP 400. We corrected the setting and added a regression test.

**Verification on 25 December:** Vercel Mini App 200; hosted API health 200; seller dashboard 200; live `/api/assistant` returned `mode=ai` and one recommendation in 4.2 seconds. The outside-team phone test has not reported back yet.
