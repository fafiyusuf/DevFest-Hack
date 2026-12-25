# Architecture

```mermaid
flowchart LR
  shopper([Shopper]) --> mini[Telegram Mini App]
  owner --> mini
  owner([Shop owner]) --> dash[Seller dashboard]
  owner <--> bot[Telegram bot]
  mini --> api[Express API]
  dash --> api
  bot <-->|webhook| api
  api --> search[Search]
  api --> agent[Seller agent]
  agent --> search
  search --> pg[(PostgreSQL with pgvector)]
  agent --> pg
  search --> voyage[Voyage embeddings and reranking]
  search --> gemini[Gemini]
  agent --> gemini
  api --> cloud[Cloudinary photos]
```

One Node.js server hosts the API, the Mini App at `/` and the dashboard at `/seller/`.

## Search

1. A fast model turns the message into strict JSON: budget, brand, condition, memory, and an English version of the query.
2. SQL applies the hard conditions. Similarity never decides whether something fits a budget.
3. Vector search and keyword search each rank the remaining listings, and reciprocal rank fusion merges them.
4. The reranker scores the top 30, and up to 5 are kept. If none scores high enough, they are labelled as the closest listings.
5. The model explains the choice. The server rejects product ids it was not given and numbers that are not in the data. Cards show price and specifications from the database.

Several Voyage keys take turns for embeddings and reranking, and a key over its limit is skipped for 20 seconds (`apps/api/src/ai/voyage.ts`). Without Voyage, search falls back to keywords. If Gemini fails, other Gemini keys and then Groq are tried within a short time limit (`apps/api/src/ai/failover.ts`). If all fail, the shopper gets plain results and a notice.

## Ask the owner once

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as Agent
  participant O as Owner
  participant K as Saved answers
  C->>A: Does it come with a charger?
  A->>K: search_shop_knowledge
  K-->>A: nothing
  A->>O: ask_owner, in the owner's language
  A->>C: I asked the owner and will answer here
  O->>A: Yes, the original 65W
  A->>C: The answer, in the customer's language
  O->>K: Save for next time
  C->>A: Another customer asks the same
  A->>K: search_shop_knowledge
  A->>C: Answered without the owner
```

The conversation, open questions, pending orders and every agent step are stored in the database, so the agent can stop, wait for a person and continue after a restart.

## Selling from Telegram

The Mini App sends Telegram's signed `initData` with every request. The server checks the signature, looks up the account in `ShopMember` and takes the shop from there, so a request cannot name another shop. An email account made in the dashboard is linked only by opening a one-time link from there, never by a matching name or email. A seller can set an email and password for the dashboard in the Mini App, and an email that is already used is refused. Both apps read and write the same shop, so there is nothing to copy between them.

```mermaid
flowchart LR
  post[Post in the shop's public channel] -->|webhook| queue[Draft in ImportCandidate]
  queue --> check{Seller checks it}
  check -->|Publish| product[Product, linked to the post]
  check -->|Not a product| gone[Dismissed]
  product -.->|post edited| queue
```

A post is identified by channel and message number, so it is imported once. An edit proposes a change and never changes the listing by itself. Connecting a channel and publishing from it both ask Telegram whether the person and the bot are administrators.

## Rules enforced in code

- The server sets the shop and the customer. The model cannot choose them.
- A reply with a price or number that is in no tool result is blocked. After two blocked replies the question goes to the owner.
- Unknown stock cannot be described as available.
- An order needs a yes in a later message, and the database allows one open request per customer and product.
- The agent stays silent while the seller has taken over.

## Bargaining

The seller can set a private lowest price per product (`Product.minPriceEtb`). When a buyer makes an offer, the agent calls `check_offer`. The server checks that the buyer really wrote that number, compares it with the limit in code (`apps/api/src/bargain.ts`), and returns accept, a counter-offer, or "ask the owner". The model only sees the price it may state. The order request takes its price from the database, not from the model, and the owner still has to accept it.
