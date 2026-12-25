# Status

Audited and updated 24 December 2026, about 22:45 (Addis Ababa). Feature freeze 25 December 14:00, submit by 18:30.

- **Done**: it was run and it works, on a local database.
- **Partial**: some of it works. The gap is named.
- **Not verified**: the code exists, but it needs a real phone, the live bot or a person to confirm.
- **Missing**: not built.

Evidence names: *tests* = `apps/api/test/api.test.ts` and its neighbours (70 pass, AI and Telegram simulated). *live agent* = `npm run eval:agent -w api` (real model, all checks pass). *live search* = `npm run eval -w api` (real models, 18 of 18). *browser* = both apps driven in Chrome at 360 px and 1280 px.

**Nothing is deployed and nothing has run on a phone yet.** The Neon database still lacks three migrations, so the current code does not work against it.

We submit under **Challenge 01** only. The seller agent and the price check support that journey.

## Product plan of 24 December

| Step | Status | Evidence or gap |
| --- | --- | --- |
| Stable HTTPS deployment | Missing | Needs a host |
| Real shop with 5 to 10 real listings | Missing | Needs a shop that agrees |
| Open a shop from Telegram, first product | Partial | Tests with signed data, browser as a demo user. Not tried in Telegram |
| Requests and questions handled inside the Mini App | Partial | Tests, browser: request accepted, agent's question answered, answer reached the buyer. Not tried in Telegram |
| Simpler Mini App design: one AI search box, filters in a sheet, large best match, short seller sign-up | Partial | Browser at 360 px in all five languages, with stand-in seller and AI data. Not tried on a phone |
| Edit, "still correct", stock "ask seller to confirm" | Done | Tests, browser |
| Share link to a product | Not verified | `/start p_…` in `src/telegram/bot.ts`. Needs the live bot |
| Connect a public channel, import new and edited posts for review | Partial | `src/telegram/channel.ts`, `src/routes/merchant.ts`, tests with simulated Telegram, review screen in the browser. Import by channel name was run on a real demo channel, see below |
| Stricter price check: 2 shops, 45 days, no sample mixing, typing errors out | Done | `src/insights.ts`, tests |
| Price history, public page scraping, payments, billing | Missing | Left out on purpose until the live demo works |

**What the trial can count from stored records today:** shops, current products, searches, requests, accepted requests and questions. **Not recorded:** product views, and seller-reported sales. Response time can be worked out for questions the agent passed on, not for requests.

## Requirements

| § | Requirement | Status | Evidence or gap |
| --- | --- | --- | --- |
| 2 P0 | Search with cards, detail, compare, price check, order request | Done | `apps/miniapp/src/views`, tests, browser for cards, detail and price check |
| 2 P0 | Embedding on every product save | Done | `src/products.ts`, `src/ai/indexing.ts`; test "embeds on save, skips price changes, and re-embeds changed text" |
| 2 P0 | Hybrid search with reranking | Done | `src/ai/catalogue.ts`, live search |
| 2 P0 | Real seller agent: tools, memory, guardrails, handover | Done | `src/agent`, tests, live agent. It was a single model call before this audit |
| 2 P0 | Seller dashboard: products, inbox, orders, takeover | Done | `apps/seller/src/views`, tests; inbox, agent page and overview also in the browser |
| 2 P1 | Ask the owner once | Partial | Works end to end through the API and dashboard (tests, live agent). The real Telegram message is not verified |
| 2 P1 | Agent activity trace | Done | `apps/seller/src/views/Trace.tsx`, browser |
| 2 P1 | Snap to list | Not verified | `src/telegram/snap.ts`; test with simulated Telegram and AI. Needs a real photo, bot and Cloudinary |
| 2 P2 | Demand radar | Done | Overview page, tests; only real logged searches |
| 2 P2 | Safe negotiation | Done | `apps/api/src/bargain.ts`, tests. The seller sets a private lowest price per product. Without one, offers go to the owner |
| 2 P2 | Voice search | Missing | Proposed cut |
| 3 | Stack | Done | Kept Express, Vite and Prisma, as section 14 asks. zod checks API inputs and tool arguments |
| 4 | Data model | Done | `apps/api/prisma/schema.prisma`. The private limit is `Product.minPriceEtb` |
| 5 | Failed embedding: product saves, keyword search finds it, retry | Done | Test "saves the product when embedding fails…", `npm run embed` |
| 5 | Policies and learned answers | Partial | Learned answers are embedded. Written policies are not: the agent always receives them in full |
| 5 | SQL filters, fusion, rerank, threshold | Done | Live search. The 0.4 threshold rests on 16 sample laptops; correct matches scored as low as 0.43, so check it on real data |
| 5 | Retrieval test set of 15 or more | Done | `test/retrieval.json`, 18 queries: English 8/8, Amharic 4/4, Amharic in Latin letters 2/2, Afaan Oromo 3/3, mixed 1/1. Keyword search alone also gets 18/18 on this small catalogue, so this does not yet prove that vectors help |
| 6 | Loop, 6 steps at most, steps saved, resume | Done | `src/agent/agent.ts`, tests, live agent |
| 6 | Tools | Done | 9 of 9, with `check_offer` |
| 6 | Guardrails in code | Done | Tests for prices, stock and takeover |
| 6 | Save for next time, stock answers expire, prices never saved | Done | Test "never saves a price, and lets stock answers expire" |
| 6 | Provider failover: Gemini keys, then Groq | Done | `src/ai/failover.ts`, `src/ai/groq.ts`, tests, live with a broken first key. Facts stay checked, but on Groq one Afaan Oromo question was answered in English and the Amharic was clumsy |
| 7 | Price statistics, limited and not enough data, sample label | Done | `src/insights.ts`, tests, browser |
| 8 | `initData` check | Partial | `src/auth.ts`, tests with signed data. No real Telegram session yet |
| 8 | Webhook secret and repeated updates | Done | Tests |
| 8 | `/start` link, single-use login link | Not verified | Tests with simulated Telegram |
| 8 | Write access, BackButton, MainButton, haptics, safe areas | Not verified | `apps/miniapp/src/telegram.ts`. Needs a phone |
| 8 | Telegram theme colours | Partial | Fixed brand colours. No dark theme |
| 8 | Android Telegram and Hulugram | Not verified | Needs a phone |
| 9 | Search box, language toggle, up to 3 example questions built from listings in stock, card contents | Done | Browser |
| 9 | Useful result in about 5 s | Partial | Five live searches took 5.5 to 13.9 s from this laptop. A paid key and a nearby server should help; measure after deploying |
| 9 | At most one follow-up question | Not verified | Left to the prompt, not measured |
| 9 | Activity keeps searches, messages and requests | Done | Browser: still there after a refresh. Searches are kept on the device, so they do not follow the shopper to another phone |
| 9 | Loading, empty, error and offline states | Partial | Built. Offline was not tried in a browser |
| 10 | Deployed | Missing | `Dockerfile` builds, and the container serves the API and both apps locally. Needs a host |
| 10 | Real catalogues from 2 or 3 shops | Missing | All listings are sample data |
| 12 | Public repo, README | Partial | On branch `divas-agent-rag`. The first six commits are merged into `main`, the Telegram selling work is not yet |
| 12 | Architecture, one page, AI usage, data and cost, demo script | Done | `docs/` |
| 12 | One real AI mistake | Done | `AI_MISTAKES.md` |
| 12 | Backup video | Missing | Team |
| 13 | Amharic and English enabled in both apps and the bot; drafts for all five kept in sync | Done | `UI_LANGUAGES = ["am", "en"]` in `apps/shared/i18n.ts` and `apps/api/src/i18n.ts`; `test/locales.test.ts` checks all five locale files |
| 13 | Afaan Oromo, Somali and Tigrinya | Deferred | Translations, detection and safety checks remain in the repo, hidden from the language picker and bot buttons until native-speaker review and live checks are done (following judge feedback to nail Amharic and English first) |
| 13 | Native speaker review of Amharic | **Missing, blocks the demo** | All texts were written by AI. Other local languages are deferred until after Amharic is reviewed |
| 13 | Agent answers in the customer's language, owner asked in theirs | Partial | Live agent verified in Amharic and English; deferred languages need native review |

## Acceptance tests (section 11)

| # | Test | Result |
| --- | --- | --- |
| 1 | New product searchable right after saving | Pass (tests) |
| 2 | Amharic and Afaan Oromo find English listings | Pass (live search) |
| 3 | Over budget is labelled | Pass (tests, live search) |
| 4 | Unknown fact reaches the owner, reply reaches the customer | Pass (tests, live agent in Amharic). Telegram delivery not verified |
| 5 | Asked again, answered without the seller | Pass (tests, live agent: Amharic first, then Afaan Oromo) |
| 6 | Unknown stock never claimed | Pass (tests, live agent in English) |
| 7 | Prompt injection changes nothing | Pass (live agent in English) |
| 8 | Seller A cannot reach Seller B's data | Pass (tests) |
| 9 | Double tap creates one order | Pass (tests: the second request is refused by a database rule) |
| 10 | Too few comparables | Pass (tests) |

Tests 6 and 7 have not been run live in Amharic yet. Live agent runs used `gemini-3.5-flash-lite`, because the free quota of `gemini-3.8-flash` is too small.

## Work order

**P0, tonight**
1. Migrate and seed Neon (needs the team's yes: the seed replaces the sample shops).
2. Billing on Gemini and a payment method on Voyage. The free limits (3 Voyage calls a minute) will break a live demo. The extra keys help less than they seem: Voyage counts per account, and in a live test six of our seven keys behaved like one account. Together they allow about 6 calls a minute, and one search needs 2. Both Groq keys share one quota, and Gemini keys only add quota if they come from different projects.
3. Deploy, then `npm run bot:setup`.
4. Phone check, steps below.
5. Native speaker review of `am.json` in `apps/shared/locales` (Afaan Oromo, Somali and Tigrinya are hidden from the UI until reviewed).

**P1, before 14:00**
6. Real listings from willing shops, added by the owner under Sell, then `npm run eval` again.
7. Live agent run on `gemini-3.8-flash`, with tests 6 and 7 in Amharic and English.
8. Snap to list with a real photo.

**P2, only if all of that is finished:** Telegram dark theme.
**Cut:** voice search.

## Latest change, 25 Dec

- The product is now called **Gebeya Mini App** in the apps, the bot texts, the assistant and the docs. The bot's username stays @GebeyaaAI_bot.
- Connecting a channel is its own step right after a shop opens, with a button that adds the bot, and is not asked again once connected. Older posts come in when the owner forwards them to the bot: Telegram does not show a bot what was posted before it joined. Only posts from the shop's own connected channel, sent by its owner, are accepted. Checked with tests, and in five languages at 360 px with simulated replies; not yet with a real channel in Telegram.
- **Import from Telegram** in the dashboard reads a public channel's preview page and makes drafts to confirm. Run for real on 25 December 2026 against the demo channel `testing123454567890` (19 posts, made-up products): 15 drafts, 2 non-products skipped, 1 repost and 1 known post left out, 0 new drafts on a second import. The channel then became a demo abaya store: 11 posts with photos in English, Amharic and Afaan Oromo, all 11 imported, confirmed and found by the assistant (local database). The server does not check who owns a channel that is not connected through the bot; it only refuses one that another shop already uses.
- Every item names its shop and the shop's connected Telegram channel, or the post it came from: on cards, the product page, comparisons, the price list and in the assistant's answers. Each shop has its own page, and the home page has a row of shops. A shop without a channel shows none. Checked with tests, in five languages at 360 px with simulated replies, and with the live model on local data; not yet with a real channel.
- Opening a shop asks for an email and password for the seller dashboard. Existing shops set them under Sell, Settings.
- The Sell tab has a button that opens the dashboard already signed in. Both apps use the same shop data and refresh about every ten seconds.

## Bargaining, sellers and Pro, 25 Dec

- **Bargaining.** The agent bargains only on products with a lowest price set by the seller. Code decides on each offer, so the limit never reaches a model or a buyer. After six tries the owner decides. An offer lasts two days and ends when the listed price changes. The owner still accepts every request.
- **Sellers and comparisons.** Every card names the shop and compares its price with the same item, in the same condition, at other shops. Nothing is shown when only one shop lists it.
- **Gebeya Pro.** One free 14-day trial per shop, started by the owner. Pro products take turns in a labelled Featured row and get a badge. Pro never changes search, comparisons or the assistant. There is no payment, and no price is set.
- Needs the migration `20261225120000_bargaining_and_pro` before the API is deployed.

## Phone check

Use Android Telegram first, then Hulugram.

1. Send `/start` to the bot. Pick a language. Open the app from the menu button.
2. Search in Amharic, then English. Time both. Look for cut-off text.
3. Open a product. Telegram's main button should say "Request". Tap it twice quickly: one request appears under Activity.
4. In the dashboard, open AI Business Agent, then Connect Telegram, and open the link on the owner's phone.
5. As a customer, ask if a laptop comes with a charger. The owner's phone gets a message. **Reply to that message.** The customer gets the answer.
6. Tap "Save for next time". Ask again from another account: the answer comes without the owner.
7. As the owner, send a laptop photo with a caption. Check the draft, then confirm.
8. As a new account, open Sell, open a shop and add a product. Share it, and open the link from another account.
9. Add the bot to a test public channel, connect it under Sell, Channel, and post a product. Forward an older post to the bot as well. Check the draft, publish it, edit the post, and check that the listing only changes after you agree.
10. Send `/login` as the owner. The link signs in once, and fails the second time.
