# Gebeya Mini App (ገበያ)

Shop smarter. Discover more.

Gebeya Mini App connects Ethiopian shoppers and shops. Shoppers describe what they need in a Telegram Mini App and get recommendations from real listings. Sellers open a shop in the same Mini App, or use the web dashboard, and an AI agent answers their customers. When it does not know something it asks the owner on Telegram, and can save the answer for the next customer. Both apps and the bot focus on Amharic and English first; draft translations for Afaan Oromo, Somali and Tigrinya remain in the repository (`UI_LANGUAGES` in `apps/shared/i18n.ts` and `apps/api/src/i18n.ts`) until native-speaker review and live evaluation are complete. Built by Team Divas for DevFest Addis 2026, Challenge 01 (AI-Powered Telegram Mini Apps).

All seeded shops and listings are **sample data** and are labelled that way in both apps. The laptop pictures are generated illustrations, not photos of the listed models.

## How it fits together

| Folder | What it is |
| --- | --- |
| `apps/miniapp` | Telegram Mini App: assistant, listings, comparison, requests, messages, and selling |
| `apps/seller` | Seller dashboard: overview, products, enquiries, orders, AI agent, analytics, settings |
| `apps/api` | Express REST API, Prisma schema, search and AI (`src/ai`), seller agent (`src/agent`), Telegram bot (`src/telegram`) |
| `apps/shared` | Theme, types, formatting and locale texts (`locales`; Amharic and English enabled in the UI, with drafts for Afaan Oromo, Somali and Tigrinya) |

React, TypeScript, Vite, TanStack Query and Tailwind CSS on the front, with Ant Design in the seller dashboard. Express, Prisma and Neon PostgreSQL behind it, Google Gemini and Voyage AI for AI, and Cloudinary for product photos.

Read more: [architecture](docs/ARCHITECTURE.md), [one-page description](docs/ONE_PAGE.md), [AI usage](docs/AI_USAGE.md), [data, limits and costs](docs/DATA_AND_COSTS.md), [demo script](docs/DEMO_SCRIPT.md), [an AI mistake we caught](AI_MISTAKES.md), [status](STATUS.md).

## Setup

You need Node.js 22.12 or newer and a PostgreSQL database with the `vector` and `pg_trgm` extensions, such as Neon.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # then fill it in
npm run migrate -w api
npm run seed -w api
npm run dev
```

The seed replaces the three sample shops and everything in them, and leaves other shops alone. It prints the sample sellers' emails and password.

- Shopper app: http://localhost:5173
- Seller dashboard: http://localhost:5174
- API: http://localhost:3000
- API docs (Swagger): http://localhost:3000/api/docs (OpenAPI JSON at `/api/docs.json`)

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Everything. Neon's pooled and direct connection strings |
| `TELEGRAM_BOT_TOKEN` | Recognising shoppers inside Telegram, and the bot |
| `APP_URL` | The bot's buttons and links. The public https address |
| `TELEGRAM_WEBHOOK_SECRET` | Checking that bot updates come from Telegram |
| `TELEGRAM_POLLING=true` | Running the bot without a public address |
| `GEMINI_API_KEY` | All AI features. `AGENT_MODEL` and `FAST_MODEL` choose the models |
| `GEMINI_API_KEYS`, `GROQ_API_KEY`, `GROQ_API_KEY_2` | Optional backups when the first key is over its limit or Gemini is down |
| `VOYAGE_API_KEY`, `VOYAGE_API_KEYS` | Search by meaning. The keys take turns. Without any, search uses keywords |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Product photo upload |
| `DEMO_SHOPPER=true` | Sending requests and messages from a normal browser. Ignored in production |

Never commit `.env`.

To add a real shop, open the Mini App in Telegram and choose Sell. For a shop with an email and password instead: `npm run create-seller -w api -- "Shop name" seller@example.com`

The free tiers of Gemini and Voyage allow only a few calls a minute. Turn on billing before showing the app to anyone.

If you add a Voyage key later, `npm run embed -w api` embeds the listings that are missing.

## Telegram

1. Create a bot with BotFather and set `TELEGRAM_BOT_TOKEN`.
2. Deploy, or open a tunnel to port 3000 after `npm run build`, and set `APP_URL` to the https address.
3. Run `npm run bot:setup -w api`. It sets the webhook, the menu button and the commands of that bot, and replaces the ones it had.
4. In the dashboard, open AI Business Agent and choose Connect Telegram. The owner opens the link and presses Start.

A shop opened from the Mini App is connected already.

To import from a shop's public channel, the owner adds the bot to the channel as an administrator and enters the channel's name under Sell, Channel. The server checks with Telegram that both the person and the bot are administrators. New and edited posts then wait for review. Telegram does not show the bot posts from before it joined, so the owner forwards those to the bot. It does not report deleted posts either.

A seller can also fill the shop from a public channel in one go: in the dashboard, open Import from Telegram and enter the channel's name. The server reads up to 100 posts from the public preview (`t.me/s/<channel>`), Gemini turns them into drafts, and each confirmed draft is saved and embedded like any other product. Posts are keyed by channel and post number, so importing again adds only new or edited ones. Products from the channels in `DEMO_CHANNELS` are always labelled as sample data.

The owner can then answer the agent's questions by replying to them, review orders and set pickup or delivery and payment steps, send a photo to draft a listing, and use `/login` or the button in the Sell tab to open the dashboard. Older accepted orders can have their next steps added or revised from Orders.

## One server for everything

```bash
npm run build
NODE_ENV=production npm start
```

The API then serves the shopper app at `/` and the seller dashboard at `/seller/`. Production sign-in cookies need HTTPS. Behind a hosting platform's proxy, set `TRUST_PROXY=1`.

If the API is hosted on Render without Docker, its build also builds the dashboard and serves it at `/seller/` on the Render address.

Or with Docker:

```bash
docker build -t gebeya .
docker run -p 3000:3000 --env-file production.env gebeya
```

`--env-file` keeps quotation marks, so write values without them. Run `npm run migrate -w api` against the database first.

## Demo path

1. In the shopper app, ask for "a laptop for programming under 50,000 ETB".
2. Compare the recommendations, open one, and send a request.
3. Choose "Ask the shop" and ask if it comes with a charger. The listing does not say, so the agent asks the owner.
4. Sign in to the dashboard as that shop's seller. The question is waiting under Enquiries, with the agent's steps. Answer it and save the answer.
5. The shopper gets the answer. The next shopper who asks gets it straight away.
6. Confirm the request under Orders. The shopper sees it under Activity.

## How the AI stays honest

- The API reads the shopper's need, finds matching listings in the database, and gives the model only those.
- Recommended product ids must be in that list. Prices, percentages and time spans in the text must appear in the data the model received. An answer that breaks this is retried once, then dropped. This check covers numbers, not every possible claim.
- If a Gemini key fails, the API tries the other keys and then Groq, within 12 seconds for a search step and 20 seconds for an agent step. Logs name the provider, never the key or the message.
- If all of them fail, shoppers see an "AI is unavailable" notice with plain catalogue results, and questions to a shop go to the seller.
- The seller's agent sees one shop only. Discounts, unconfirmed stock and unknown facts go to the owner, and it stays silent while the seller has taken over.
- The agent can only reach a customer through one checked tool, so its notes are never sent.
- Price ranges need at least three comparable listings from at least two shops, confirmed in the last 45 days. Sample and real listings are never mixed. They describe listed prices, not market value.
- A channel post becomes a draft. A price that is not in the post is removed, and phone numbers are removed before the text is stored or sent to a model.
- An order is a request to the shop. Before accepting it, the seller supplies pickup or delivery, a payment method, and next steps. The buyer sees these in Requests and the shop conversation, and the agent reads the order's current state. The app takes no payments and does not verify payment screenshots.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
TEST_DATABASE_URL="postgresql://…" npm test
```

The tests **empty** the database in `TEST_DATABASE_URL`, so use a throwaway one with the migrations applied. AI replies are simulated in tests. Two more checks call the real models, on sample data in your own database:

```bash
npm run eval -w api         # 18 searches, about 8 minutes on free keys
npm run eval:agent -w api   # 6 agent conversations
```

## Offline preview

With `npm run dev` running, open either app with `?demo=1` to see four sample listings without a database. AI, messages and requests are off.

Older notes: [project audit](docs/PROJECT_AUDIT.md) and [reference analysis](docs/REFERENCE_REPOSITORY_ANALYSIS.md), both written before this version was built.
