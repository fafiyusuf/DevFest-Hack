# Gebeya AI: product and implementation plan

**Date:** 24 December 2026
**Decision:** Submit under **Challenge 01: AI-Powered Telegram Mini Apps**. Build one complete shopping journey and use seller onboarding and price comparison to make that journey useful. Treat Challenges 02 and 04 as possible later products, not as additional hackathon submissions.

## 1. Product thesis

A Telegram shop owner opens Gebeya AI, creates a shop, and publishes real products manually or by connecting a public product channel. A buyer opens the same Mini App, describes a need in Amharic or English, sees suitable listings with evidence and price comparisons, sends a request, and receives a response from the shop. The seller's AI agent answers only from confirmed shop information and sends uncertain questions to a person.

The buyer pays nothing. The initial commercial hypothesis is that a shop pays for qualified enquiries and saved response time. **No merchant has validated the price or agreed to pay yet.** The hackathon must test this with a real shop, not present projected revenue as earned revenue.

The one-sentence pitch: **“Turn a Telegram shop's real catalogue into a shopping assistant that helps buyers choose and sends qualified requests back to the shop.”**

### Why this could earn money

- A shop already spends time posting products, answering repeated questions, and chasing unclear enquiries. Gebeya AI should make one or more of those tasks measurably easier.
- The value is a buyer request that the seller can act on, with the requested product, budget, and question attached. Product views and AI chat counts alone are not revenue evidence.
- Pilot offer to test: **one month free after the first real listing goes live**, then ask whether the shop would pay **ETB 1,000 per month**. This is a test price, not a market fact. Record the amount the owner would actually pay and why.
- Keep buyers free. Do not implement payments or charge a commission during the hackathon. Record confirmed sales manually only with the seller's confirmation.

### What would disprove the idea

If sellers will not maintain prices and stock, buyers receive stale answers. If shops already answer every enquiry quickly, the time-saving claim may be weak. If buyers only browse and never send requests, the lead-generation claim is weak. Ask real users and measure these, rather than adding more features to hide the uncertainty.

## 2. Hackathon challenge fit

The participant brief asks a team to choose **one** challenge and one idea, two at most. It also says anything inside Telegram belongs to Challenge 01. Therefore Gebeya AI should be presented as a **shopping-by-chat Mini App** under **01**. The seller agent and price comparison support that journey.

| Challenge | Current position | What would be needed to claim it independently |
| --- | --- | --- |
| **01: AI-Powered Telegram Mini Apps** | The shopper Mini App, Telegram identity check, catalogue, AI recommendations, requests, and activity already exist. This is the strongest fit. | First-time buyer completes the real flow inside Telegram in under a minute. AI must materially improve matching and explanation. Show how users arrive and who pays. |
| **02: Market Intelligence from Listings** | The API calculates a basic median and range for comparable listed products. This is a useful feature, **not full Challenge 02 coverage**. | Public listings from at least one Telegram channel **and** one website; a few hundred adverts; deduplication; three decision answers with sample counts and source links; honest “not enough data” states. |
| **04: AI Products and Business Agents** | A shop-specific agent can answer from catalogue and policies and escalate uncertainty. This supports the product. | A real business job completed repeatedly from real inputs, evidence of willingness to pay, and a standalone product outside Telegram. The brief assigns Telegram products to 01. |

Do not claim to have completed all three challenges. The final description can say that Gebeya AI combines a Mini App with seller assistance and a price-insight feature, while naming **01** as the submission challenge.

## 3. What the repository has today

| Existing part | Location | Status / limit |
| --- | --- | --- |
| Shopper Mini App | `apps/miniapp/src` | Browsing, natural-language assistant, product details, comparison, requests, conversations, and activity. No “Join as seller” path. |
| Seller dashboard | `apps/seller/src` | Product entry, photos, shop policies, enquiries, orders, agent settings, and analytics. It currently needs an account created through a CLI command and email/password sign-in. |
| API and database | `apps/api/src`, `apps/api/prisma/schema.prisma` | Express/Prisma, Telegram shopper validation, per-shop seller access, product and request models. No Telegram seller membership, channel connection, or import pipeline. |
| Price insight | `apps/api/src/insights.ts` | Median/range when there are at least three matching listings. Existing sample listings can populate this; it is not yet a real cross-shop market dataset or price history. |
| AI | `apps/api/src/ai` | Catalogue-grounded shopper and seller prompts with validation and fallback. The configured Gemini path can time out or return a temporary error; extra Gemini/Groq keys are not yet orchestrated. |
| Sample data | `apps/api/prisma/seed.ts` | Twelve fictional laptops across three sample shops. All must remain labelled as samples and excluded from claims about real prices or demand. |

The current seller dashboard remains useful for staff on a desktop. The Mini App needs a small mobile seller flow so a channel owner can join and publish the first listing without leaving Telegram.

## 4. Target user journeys

### Seller joins and adds a product

1. Seller opens the bot and taps **Open Gebeya AI**. The first screen offers **Shop products** and **Sell with Gebeya AI**.
2. Tapping **Sell** sends Telegram's signed `initData` to the API. The API validates it and looks up shop membership. A Telegram username alone is never treated as proof of identity.
3. New seller enters shop name, location, and the policies they can confirm. The API creates the shop and grants that Telegram user the owner role.
4. Seller adds one product: name, category, price in ETB, condition, stock state, description/specs, and a real image they own or may use. A blank stock state reads **“Ask seller to confirm.”**
5. The product becomes visible to buyers with the shop name and last-confirmed time. Seller shares the bot/Mini App link with channel followers.
6. The existing desktop dashboard can still be used for richer management. Existing email/password accounts must be linked deliberately; never merge accounts by matching a display name or email entered in a form.

### Seller connects a public channel (second path)

1. Seller chooses **Connect my public channel** and enters its `@username`.
2. The bot asks to be added to that channel with only the rights required to receive updates. The backend verifies that the signed-in Telegram user is an owner/admin of the channel and that the bot can access it. Verification is repeated before sensitive actions.
3. New `channel_post` and `edited_channel_post` updates go to a verified HTTPS webhook. Save the Telegram channel ID and message ID as the source key; process an update only once.
4. A parser extracts candidate product fields. AI may help interpret Amharic/English text, but it may **not invent a price, condition, or stock status**. A post without a clear product and price stays in a review queue.
5. Seller sees the candidate, corrects fields, and taps **Publish**. Subsequent edits create a review/update, preserving the source link and observed time.
6. The Bot API update stream is for new/edited posts after connection; it is not a historical channel archive. For a quick pilot, the seller can manually add products or forward a few older posts for review. Do not promise automatic backfill or automatic detection of deleted posts.

For this hackathon, accept **public channels only**. Never collect or display personal phone numbers from advert text. Use a seller-approved image or a link to the original post; do not silently copy third-party photos into a new catalogue.

### Scraping public pages and older listings (separate from connecting a channel)

**Yes, scraping is part of the longer-term data plan.** A connected bot receives new channel posts; it cannot fetch arbitrary old posts through the Bot API. A source-specific collector could read publicly accessible channel preview pages such as `t.me/s/<channel>` or public product pages on a website. This path needs its own implementation and source review:

1. Choose one category and a small list of public sources. Check each site's access rules and obtain permission where needed, especially before storing or displaying photos. Never use private groups, a logged-in session, or personal contact details.
2. Fetch gently, with a clear schedule, request limits, and retry limits. Store the original URL, source name, post or product ID, observed date, listed price, and raw text needed for audit. Do not assume a scraped price or stock state is still current.
3. Extract fields into a **candidate**, normalize ETB and model/specifications, and deduplicate reposts by source ID plus product fingerprint. Reject uncertain price/currency instead of guessing.
4. If the seller owns the connected channel, send candidates to that seller for review and stock confirmation before publishing them as orderable `Product` records.
5. If the source is an unrelated marketplace or shop, store it separately as a read-only `MarketListing`. Show its source link and last-observed date for comparison; send the buyer to the original listing. Do not create a fake seller account, accept an order on that seller's behalf, or claim stock is verified.
6. Recheck sources and expire stale observations. Keep price history as dated observations; a missing or deleted public page must not silently remain a current offer.

For the hackathon, build the connected seller-channel path only after manual onboarding and the buyer-to-seller request work. A small public-page collector is useful if the team specifically pursues Challenge 02's channel-plus-website data requirement, but a scraper alone does not satisfy its deduplication and three-answer requirements. Tina Mart or Hulumarket pages are possible sources to evaluate, not assumed feeds or partners.

### Buyer finds and requests a product

1. Buyer opens the Mini App inside Telegram and types a need such as “16 GB laptop under 50,000 birr.”
2. The API retrieves eligible, current listings first. AI interprets the need and explains the fit and trade-offs using only those listings. If AI fails, the app states that it is showing plain catalogue matches.
3. The product card shows **shop**, **listed price**, **condition**, **stock confirmation**, **last checked**, and **source** where applicable. It never implies a purchase has been confirmed.
4. Buyer compares products and sends a request. The shop receives an enquiry/order request; the seller confirms availability and replies. The buyer sees the updated status in Activity.
5. A seller agent can answer a policy or spec question from shop-confirmed facts. A discount, unknown stock, uncertain delivery promise, or missing policy goes to the seller.

## 5. Market intelligence inside Challenge 01

Start with **comparisons across participating shops on Gebeya AI**. Keep external marketplace listings separate: without a partnership, Gebeya AI cannot promise to route an order or seller reply for them. Such a listing should link back to its source rather than present a Gebeya AI checkout/request button.

The three useful buyer answers to build toward are:

1. **Same-item comparison:** For the same normalized model and comparable specs/condition, show the lowest and median *listed* prices, number of listings, number of distinct shops, and links to each listing.
2. **Is this listing high or low?** Show the listing's position relative to comparable listings only when there are enough independent examples. State the comparison group, count, and data freshness. Never call a price “fair market value” from a tiny sample.
3. **Price change:** Once real observations exist over time, show whether the *listed* price for that specific item or comparison group changed, with dates and sources. Until then, show **“Not enough history.”**

Rules for calculation: exclude fictional samples from live claims; normalize brand/model/specs; separate new/used/refurbished or label differences clearly; deduplicate reposts; avoid counting many posts from one seller as independent shops; reject obvious currency/typing errors; and require at least three comparable real listings for a displayed median. The current `priceStats` is a starting point, not evidence that these data-quality rules are complete.

If the team later chooses Challenge 02 instead, this feature must become a separate data project with a public Telegram channel plus a public website, hundreds of dated adverts, deduplication, three decision answers, and example links. Do not switch challenge casually after its confirmation deadline.

## 6. Architecture and specific code changes

```mermaid
flowchart LR
  S[Seller in Telegram] --> M[Mini App: seller onboarding]
  M --> A[Express API]
  C[Public seller channel] --> W[Telegram webhook]
  W --> Q[Import review queue]
  Q --> A
  E[Public channel/site pages] --> R[Scheduled source collectors]
  R --> X[Read-only market listings]
  X --> D
  A --> D[(PostgreSQL: shops, products, requests, observations)]
  B[Buyer in Telegram] --> U[Mini App: search and compare]
  U --> A
  A --> I[Grounded AI service]
  A --> P[Seller requests and replies]
```

| Area | Proposed change | Acceptance check |
| --- | --- | --- |
| `apps/miniapp/src/App.tsx` and new seller views | Add buyer/seller entry, mobile shop creation, manual first-product form, import-review screen, and a compact requests inbox. Reuse shared UI/types where practical. | A new seller completes signup and publishes a real product from a phone inside Telegram. |
| `apps/api/src/auth.ts`, `identity.ts` | Reuse signed Telegram `initData`; add shop membership lookup and owner/staff authorization. Keep existing password login for current desktop sellers until account linking is explicit. | One seller cannot edit another shop by changing a URL or body `shopId`. |
| `apps/api/prisma/schema.prisma` | Add `ShopMember(shopId, telegramUserId, role)`, `ShopChannel(shopId, channelId, username, status)`, and `ImportCandidate(channelId, messageId, extractedFields, status, sourceUrl, observedAt)` with unique source keys. Add a separate `MarketListing` for unrelated public sources, product origin/source/last-confirmed fields, and `PriceObservation` only when price history is implemented. | Duplicate imports do not create duplicate products; every imported listing has provenance and the correct ownership. |
| New API merchant routes | `GET /api/merchant/me`, `POST /api/merchant/shops`, scoped product and import endpoints, and a channel-connect/verify endpoint. Apply input limits and validation. | Manual publish works with Telegram identity and without a CLI-created password. |
| New bot webhook route | Verify Telegram's webhook secret header, accept the required `channel_post` and `edited_channel_post` update types, process idempotently, and log failures without token or private message content. | A new public channel post appears once in the seller's review queue. |
| Optional source collectors | Add one adapter per approved public channel preview or website; record URL/date, normalize and deduplicate, and store unrelated sources as `MarketListing` rather than seller-owned `Product`. | Re-running a collector updates observations without duplicate offers or fabricated seller ownership. |
| `apps/api/src/ai` | Add a bounded-time provider fallback for temporary AI errors; validate extracted fields and shopper explanations. No provider may override missing seller facts. | An AI outage leads to an honest catalogue result and never a fabricated price or stock claim. |
| `apps/api/src/insights.ts` | Exclude sample and stale data from real insights, normalize comparable groups, count distinct shops, return evidence links, and say “not enough data” below the threshold. Add price history only when observations exist. | Reposts cannot create a false median or trend. |
| Deployment/configuration | Use stable public HTTPS for the Mini App and webhook; put bot/API/AI credentials in server environment variables. Update BotFather's Mini App URL. | Judge opens the bot on their own phone without a local tunnel or setup. |

Telegram's official documentation specifies validating Mini App `initData` on the server and supports `channel_post`/`edited_channel_post` updates, `getChatMember`, and webhooks with a secret token: [Mini Apps](https://core.telegram.org/bots/webapps), [Bot API](https://core.telegram.org/bots/api). The bot must not be treated as a general scraper of past channel history.

## 7. Build order for the remaining hackathon time

**Priority 0 — Make the existing journey dependable.** Keep the API and Mini App on stable HTTPS, ensure the bot opens it, confirm seller sign-in, and make AI timeout/fallback visibly honest. Test from a phone on a different network. Record a working video early.

**Priority 1 — Real merchant and real catalogue.** Get one laptop shop willing to participate. Enter 5–10 current listings manually with real prices, source/confirmation dates, and permitted photos. Remove sample listings from the main demo or keep them unmistakably labelled. Have the owner confirm one product and one policy.

**Priority 2 — Telegram seller signup.** Add the in-Mini-App “Sell” path with signed Telegram identity, shop creation, and first product. This is the requested new flow and removes the current CLI/login obstacle for new merchants.

**Priority 3 — Complete buyer-to-seller handoff.** Ask an outside tester to search, compare, send a request, and receive a real seller reply without instructions. Fix whatever blocks that journey.

**Priority 4 — Channel import, if time allows.** Connect the participating seller's public channel and turn one new post into a reviewed listing. Keep manual entry as the reliable path. Defer public-page scraping, historical backfill, payments, and billing until the live demo works.

**Priority 5 — Stronger comparison, if data supports it.** Add a second and third real seller or clearly show “not enough data.” Never use three fictional sample shops to claim real market intelligence.

## 8. Trial and measurement plan

During the free pilot, count: shops activated (first real product published), current products, buyer searches, product views, qualified requests, seller response time, confirmed requests, and seller-reported sales. Avoid treating AI messages as the primary success metric. A useful pilot result is: “The shop received X qualified requests, replied to Y, and says Z were sales.”

Start the trial when the first approved product goes live, not when the seller taps signup. Show the end date clearly. Trial expiry must never hide a buyer's existing request or prevent a seller from answering it. Decide pricing and usage limits after observing AI and hosting cost per active shop and asking sellers what they would pay. No billing enforcement is needed for the hackathon.

## 9. Demo and evidence checklist

- Bot opens the Mini App for a new Telegram user; no extra shopper signup.
- Seller joins in Telegram, creates a shop, and publishes at least one real product.
- Buyer states an unprepared need and gets a relevant, sourced explanation or an honest fallback.
- Buyer sends a request; the seller sees it and replies; the buyer sees the update.
- A price comparison shows its source listings and count, or says there is insufficient real data.
- One real shop owner and one outside buyer have tried the flow. Capture their feedback and the owner's actual willingness to pay.
- Public repo, stable live link, two-minute working video, and checkpoint updates are ready before the submission deadline in the brief.

**Definition of success for this hackathon:** one real buyer can use the Telegram Mini App to choose from a real seller's current products and receive a seller response, while the team can explain what AI contributed, what it refused to guess, and what a shop might pay after a free trial.
