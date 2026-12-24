# Reference repository analysis

The brief names `https://github.com/fafiyusuf/DevFest-Hack` as the reference. That is also the repository configured for this project, and it contains Gebeya Mini App itself ("Built by Divas"). **There is no second codebase to compare.** If the team has a separate local version, it was not available for this analysis.

This file therefore records what was kept, changed and avoided from commit `9700d8b`. Details are in [PROJECT_AUDIT.md](PROJECT_AUDIT.md).

## What it implements

A working read-only catalogue: a Prisma schema with one migration, a labelled laptop seed, product list and detail endpoints, Telegram `initData` verification, a searchable shopper list and a seller product table.

## What it does well, and we keep

- One API and one set of product records for both apps.
- `available` as yes, no or unknown, so the app never has to guess about stock.
- Clear "Sample data" and "Illustrative image" labels.
- The `initData` verification code, unchanged.
- Zod at the API boundary, cancelled requests in the UI, and the Vite proxy that keeps API calls same-origin.
- Ant Design for the seller's tables and forms, restyled rather than replaced.

## What we improve

- Search by need, not only by product name.
- Turn the seller table into a signed-in workspace limited to one shop.
- Make orders and enquiries real, from shopper to seller and back.
- Replace the violet theme with a shared forest green and ivory system.
- Serve compressed sample images.

## What should not be carried forward

- The unauthenticated seller view of every shop.
- CORS open to every origin.
- A seed that deletes real records.
- The Groq and text-to-speech settings, until a feature uses them.

## Integration conflicts to watch

- Schema changes must be additive, because the team's Neon database may already hold the first migration and seed.
- Old rows point to `.png` sample images, so those files must stay.
- Both frontends import `apps/demo-products.ts`, so its shape has to stay compatible.
- Dashboard links that worked without a login will now ask for one.
