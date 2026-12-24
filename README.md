# Gebeya AI — Foundation checkpoint

Gebeya AI is a Telegram Mini App for browsing laptop listings, with a read-only seller dashboard. Built by Divas. All current listings are **sample data**.

The Mini App and seller dashboard use React, Vite, and Tailwind CSS. The seller dashboard also uses Ant Design. The API uses Express, Prisma, and Neon PostgreSQL.

The sample listings use three generated, unbranded laptop images. These are illustrative images, not photos of the exact listed models.

## Requirements

- Node.js 20.19+ or 22.12+, npm, Git
- A Neon PostgreSQL database
- A Telegram bot token to test the Mini App inside Telegram

## Local setup

```bash
npm install
```

Copy `apps/api/.env.example` to `apps/api/.env`. Fill in `DATABASE_URL` with the Neon **pooled** connection string and `DIRECT_URL` with the **direct** connection string. Keep `.env` local; it is ignored by Git. `PORT` defaults to 3000. `BOT_TOKEN` is required for Telegram sign-in. The Cloudinary and AI keys are placeholders for later milestones.

```bash
cd apps/api
npx prisma migrate dev --name init
cd ../..
npm run seed -w api
npm run typecheck -w api
npm run dev
```

Open the Mini App at http://localhost:5173 and the seller dashboard at http://localhost:5174. The API listens at http://localhost:3000. Both frontends call the API through Vite's `/api` proxy. The seed command replaces existing shops, products, and order requests with 3 sample shops and 12 sample laptops.

If you already seeded the database, run `npm run sample-images -w api` to add the illustrative image URLs to existing sample listings without replacing products.

For a quick UI preview before Neon is ready, run `npm run dev` and open http://localhost:5173/?demo=1 and http://localhost:5174/?demo=1. This explicit offline preview shows four labeled sample listings and does not use the database.

## Telegram preview

Create a bot with BotFather and put its token in `apps/api/.env` as `BOT_TOKEN`. Run `cloudflared tunnel --url http://localhost:5173`, then set the resulting HTTPS URL as the bot's Menu Button URL in BotFather. Restart the API after changing the token. The tunnel URL changes when the tunnel restarts.

## Current scope

The API supports health, product listing and detail, Telegram init-data verification, and static sample images. The Mini App searches sample products. The seller dashboard displays the same products in a read-only table. AI calls, seller image uploads, order flow, seller login, and deployment are not part of this checkpoint.
