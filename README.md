# Gebeya AI (ገበያ)

Shop smarter. Discover more.

Gebeya AI connects Ethiopian shoppers and shops. Shoppers describe what they need in a Telegram Mini App and get recommendations from real listings. Sellers manage those listings in a dashboard, where an AI agent answers routine questions and passes the rest to them. Built by Team Divas for DevFest Addis 2026, Challenges 01 (AI-Powered Telegram Mini Apps) and 04 (AI Products and Business Agents).

All seeded shops and listings are **sample data** and are labelled that way in both apps. The laptop pictures are generated illustrations, not photos of the listed models.

## How it fits together

| Folder | What it is |
| --- | --- |
| `apps/miniapp` | Shopper Mini App: assistant, listings, comparison, requests, messages |
| `apps/seller` | Seller dashboard: overview, products, enquiries, orders, AI agent, analytics, settings |
| `apps/api` | Express REST API, Prisma schema and AI service layer (`src/ai`) |
| `apps/shared` | Theme, types and formatting used by both frontends |

React, TypeScript, Vite and Tailwind CSS on the front, with Ant Design in the seller dashboard. Express, Prisma and Neon PostgreSQL behind it, Google Gemini for AI and Cloudinary for product photos.

## Setup

You need Node.js 22.12 or newer and a PostgreSQL database such as Neon.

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

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Everything. Neon's pooled and direct connection strings |
| `BOT_TOKEN` | Recognising shoppers inside Telegram |
| `GEMINI_API_KEY` | All AI features |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Product photo upload |
| `DEMO_SHOPPER=true` | Sending requests and messages from a normal browser. Ignored in production |

Never commit `.env`.

To add a real shop with its own seller account: `npm run create-seller -w api -- "Shop name" seller@example.com`

## Telegram

1. Create a bot with BotFather and set `BOT_TOKEN`.
2. Run `cloudflared tunnel --url http://localhost:5173`.
3. Set the HTTPS address as the bot's Menu Button URL in BotFather.

The address changes whenever the tunnel restarts.

## One server for everything

```bash
npm run build
NODE_ENV=production npm start
```

The API then serves the shopper app at `/` and the seller dashboard at `/seller/`. Production sign-in cookies need HTTPS. Behind a hosting platform's proxy, set `TRUST_PROXY=1`.

## Demo path

1. In the shopper app, ask for "a laptop for programming under 50,000 ETB".
2. Compare the recommendations, open one, and send a request.
3. Choose "Ask the shop" and ask about delivery, then ask for a discount.
4. Sign in to the dashboard as that shop's seller. The discount question is waiting under Enquiries, and the request under Orders.
5. Reply, and confirm the request with a note. The shopper sees both under Activity.

## How the AI stays honest

- The API reads the shopper's need, finds matching listings in the database, and gives the model only those.
- Recommended product ids must be in that list. Prices, percentages and time spans in the text must appear in the data the model received. An answer that breaks this is retried once, then dropped. This check covers numbers, not every possible claim.
- If Gemini fails, shoppers see an "AI is unavailable" notice with plain catalogue results, and questions to a shop go to the seller.
- The seller's agent sees one shop only. Discounts, unconfirmed stock and missing policies go to the seller, and it stops as soon as the seller replies.
- Price ranges need at least three comparable listings and describe listed prices, not market value.
- An order is a request to the shop. The app takes no payments.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
TEST_DATABASE_URL="postgresql://…" npm test
```

The tests **empty** the database in `TEST_DATABASE_URL`, so use a throwaway one with the migrations applied. AI replies are simulated in tests.

## Offline preview

With `npm run dev` running, open either app with `?demo=1` to see four sample listings without a database. AI, messages and requests are off.

More detail: [project audit](docs/PROJECT_AUDIT.md) and [reference analysis](docs/REFERENCE_REPOSITORY_ANALYSIS.md), both written before this version was built.
