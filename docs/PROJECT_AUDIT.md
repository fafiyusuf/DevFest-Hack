# Gebeya Mini App: project audit

Audited on 24 December 2026 at commit `9700d8b` (`main`), before any code was changed.
This file describes that starting point. The README describes the current state.

How it was checked: every source file was read, the migration and seed were run on a local PostgreSQL 16 database, each endpoint was called with curl, and both frontends were opened in Chromium. The team's Neon database, Telegram bot, Cloudinary account and AI keys were **not** used, so nothing here confirms that those accounts work.

## Summary

The repository was a clean, small, read-only catalogue. A shopper could list laptops and search them by name, and a page titled "Seller dashboard" showed every shop's products in one table. There was no AI call, no order flow, no enquiry flow and no seller login. What existed worked, apart from one endpoint error. Neither challenge was demonstrable yet.

## 1. Architecture

An npm workspace with three apps and no shared package.

| Part | Role | Talks to |
| --- | --- | --- |
| `apps/miniapp` | Shopper Telegram Mini App, port 5173 | API through Vite's `/api` proxy |
| `apps/seller` | Seller dashboard, port 5174 | API through Vite's `/api` proxy |
| `apps/api` | Express REST API, port 3000, one route file | PostgreSQL through Prisma |

`apps/demo-products.ts` holds four labelled sample records for the offline `?demo=1` preview. Git was clean, with one branch and eight commits.

## 2. Stack

React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, Ant Design 6 (seller only), Express 5, Zod 4, Prisma 6.19, PostgreSQL (Neon), and the Cloudinary SDK (configured, never called). Lucide, a Gemini SDK, a linter and a test runner were not installed.

## 3 to 5. Feature inventory

| Feature | Status | Evidence |
| --- | --- | --- |
| List products from the database | IMPLEMENTED AND WORKING | 12 seeded rows reached both UIs |
| Search by product name | IMPLEMENTED AND WORKING | `?q=dell` returned the Dell rows |
| Price and category filter | PARTIALLY IMPLEMENTED | In the API only; no UI used them |
| Very large `maxPrice` | BROKEN | `?maxPrice=99999999999` returned 500 (over the 32-bit column range) |
| Product detail | PARTIALLY IMPLEMENTED | Endpoint worked; no screen used it, and cards were not clickable |
| Telegram `initData` check | IMPLEMENTED AND WORKING | Correctly signed data returned 200, forged data 401. Not tried with a real Telegram client |
| Telegram identity on later requests | NOT IMPLEMENTED | Only used for the greeting |
| Sample labels and illustrative image labels | IMPLEMENTED AND WORKING | Shown in both UIs |
| Offline preview (`?demo=1`) | IMPLEMENTED BUT UNVERIFIED | Code read, not run |
| Seller dashboard | PARTIALLY IMPLEMENTED | One read-only table of **all** shops |
| Cloudinary | PARTIALLY IMPLEMENTED | A config file that nothing imported |
| Order requests | PARTIALLY IMPLEMENTED | Database table only: no endpoint, no UI |
| Natural-language search | NOT IMPLEMENTED | "laptop for programming under 50000" returned no products |
| AI recommendations, explanations, comparison | NOT IMPLEMENTED | No model call anywhere |
| Price insights | NOT IMPLEMENTED | |
| Enquiries, conversations, AI seller agent, escalation | NOT IMPLEMENTED | |
| Seller login and data isolation | NOT IMPLEMENTED | |
| Product create, edit, delete, image upload | NOT IMPLEMENTED | |
| Analytics, shop settings | NOT IMPLEMENTED | |

Checks: typecheck passed for all three apps and both frontends built. There were no `build`, `lint` or `test` scripts.

## 6. Interface

Tidy, readable and honest about sample data, but generic. Violet accents on slate do not match the forest green and ivory direction. The shopper app was a single list with nothing to tap. The three sample images were about 1.7 MB each, which is heavy on mobile data.

## 7. Database

| Table | Notes |
| --- | --- |
| `Shop` | Name, location, sample flag. No contact details, policies or owner |
| `Product` | Good base. `available` is nullable, which correctly separates "unknown" from "unavailable" |
| `OrderRequest` | Free-text `status`, no price snapshot, no shopper name, no seller reply |

No table existed for sellers, sessions, conversations or messages. There were no secondary indexes and no checks on price, quantity or status. The migration matched the schema. The seed script deleted **every** shop, product and order, including real ones.

## 8. Endpoints

| Method | Path | Result when called |
| --- | --- | --- |
| GET | `/api/health` | 200 |
| GET | `/api/products` | 200; 400 for bad input; 500 for a very large `maxPrice` |
| GET | `/api/products/:id` | 200 or 404 |
| POST | `/api/auth/telegram` | 200 or 401 |
| GET | `/api/sample-images/*` | 200 |

## 9. Security

| Severity | Finding |
| --- | --- |
| High | No seller authentication, so there was no way to isolate one shop from another. Must exist before any write endpoint |
| Medium | CORS allowed every origin |
| Medium | No rate limiting, which matters once AI calls cost money |
| Medium | The seed script could wipe real listings |
| Low | `npm audit` reported 4 high-severity advisories, all through the `prisma` CLI's `effect` dependency. The offered fix is a major Prisma upgrade |

Good: no secrets are in the working tree or `.env.example`, `.env` is ignored, the bot token stays on the server, and the `initData` check uses a timing-safe comparison and an expiry.

## 10. Missing integrations

| Integration | Variables |
| --- | --- |
| Google Gemini | `GEMINI_API_KEY` |
| Cloudinary upload | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Telegram in a real client | `BOT_TOKEN` and a public HTTPS URL |

`.env.example` also lists text-to-speech, Groq and Voyage keys that no code used. Groq is not xAI's Grok.

## 11. Implementation order

1. Schema: sellers, sessions, conversations, messages, constraints.
2. Shopper identity on each request, seller login, shop isolation.
3. Order requests and enquiries through the API.
4. AI service layer: grounded recommendations, comparison, seller agent, escalation.
5. Shopper app, then seller dashboard, on one design system.
6. Product management, Cloudinary upload, listing-based price insights.
7. Tests, lint and build scripts, and documentation.
