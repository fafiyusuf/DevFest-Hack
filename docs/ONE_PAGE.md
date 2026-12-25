# Gebeya Mini App | Team Divas | DevFest Addis 2026

**Primary challenge: 01 — AI-Powered Telegram Mini Apps.** [Open the Mini App](https://dev-fest-hack.vercel.app/) · [Open the bot](https://t.me/GebeyaaAI_bot) · [Public repository](https://github.com/fafiyusuf/DevFest-Hack)

**The job.** Shopping across Telegram shops means scrolling through posts, comparing offers by hand, and asking each seller the same questions. Gebeya lets a buyer describe a need in Amharic or English, compare options, and send a request without leaving Telegram. Shop owners bring their catalogues into that same Mini App.

**One journey.** A seller adds a product or approves a draft from their public channel. A buyer searches, compares, asks, and sends a request. The agent answers from that shop's listings and policies; when a fact is missing, it asks the owner. When accepting, the owner supplies pickup or delivery, payment method, and handoff details. The buyer sees them in Requests, the product conversation, and a Telegram notice when available. The agent reads the current order before answering a follow-up. A request is not a completed sale or a recorded payment.

**Main features built**

- **Buyer:** Telegram identity, Amharic/English UI, AI and keyword search, product/shop pages, source links, comparison, limited listed-price checks, questions, requests, and Activity history.
- **Seller:** Mini App signup; product entry, editing, photos and removal; own-channel connection and reviewed imports; dashboard for enquiries, orders, policies, analytics, and agent trace.
- **Agent:** shop-scoped answers, owner handoff, reusable answers, and bargaining bounded by a private seller-set limit. A free **14-day Pro trial** adds a labelled Featured row; there is no billing.

**AI and architecture.** Gemini interprets needs and runs the agent; Voyage searches and reranks; Groq is a fallback. The API supplies retrieved listings and shop facts, then code checks product IDs, numbers, stock claims, offer limits, and ownership. On AI failure, the app labels plain catalogue results as such. **Flow:** Telegram Mini App → Express API → grounded AI and PostgreSQL → seller/agent → buyer.

**AI mistake we caught.** A coding assistant configured the larger Gemini backup with an unsupported “minimal thinking” setting. Simulated tests passed, but a real call returned HTTP 400. We fixed the setting and added a regression test. A separate live test exposed agent notes in a reply, so customer messages now pass through one checked `send_reply` tool.

**Commercial case.** Buyers are free; shops can share a Gebeya link in their existing channels to gain qualified requests and save time. **ETB 1,000 per shop per month is an unvalidated price hypothesis**, not revenue. Model calls, hosting, PostgreSQL, and images are costs; sample-run estimates are in `docs/DATA_AND_COSTS.md`.

**Evidence and limits.** The public frontend, API, bot page, and seller dashboard respond. The team confirms 16 live listings across two shops are seller-confirmed. A third MVP shop has 28 entries imported from a team-provided JSON catalogue; their stock is unconfirmed, so they are not evidence of real inventory or market prices. All 28 have images and search indexes. Local browser flows, automated tests, and live-model evaluations have run. An outside-team phone test has not been confirmed. A request is not a completed sale; billing is not built. The project began during the hackathon; it used open-source libraries and AI services, with no pre-event app code reused.
