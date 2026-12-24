# Data and costs

## Data sources

- Every shop and listing is **sample data** made for this project, and is labelled so in both apps. Prices are not real market prices.
- Laptop pictures are generated illustrations.
- "Listed prices" describe the listings on Gebeya AI only. They are not a market value. Fewer than 3 comparable listings show "not enough data", and 3 or 4 are marked as limited.
- We do not scrape other sites or Telegram channels.
- Searches are logged without any shopper id, to show shops what people did not find. A shopper's own search history (the last 20) stays on their device.

## Limits

- Tested with 16 laptops. Search quality on a large or mixed catalogue is unknown.
- The number check covers prices and other numbers, not every possible claim.
- Amharic and Afaan Oromo texts have not been reviewed by a native speaker.

## Cost for 1,000 conversations

One conversation here means one shopper search plus one chat with a shop.

**Measured on 24 December 2026** with `gemini-3.5-flash-lite` on sample data:

| | Input tokens | Output tokens | From |
| --- | --- | --- | --- |
| One search | 2,354 | 463 | average of 3 searches |
| One shop chat | 6,168 | 381 | 43,177 in and 2,664 out over 7 chats (9 agent runs), checks included |
| Voyage, one search | 21 embedding, 410 reranking | | average of 3 searches |

**List prices** for 1 million tokens, read on 24 December 2026 ([Gemini](https://ai.google.dev/gemini-api/docs/pricing), [Voyage](https://docs.voyageai.com/docs/pricing)):

| Model | Input | Output |
| --- | --- | --- |
| Gemini 3.5 Flash-Lite | $0.30 | $2.50 |
| Gemini 3.8 Flash until 31 December 2026 | $0.75 | $3.75 |
| Gemini 3.8 Flash from 1 January 2027 | $1.50 | $7.50 |
| `voyage-4-large` | $0.12 | |
| `rerank-3` | $0.05 | |

**Estimate for 1,000 conversations**

| Agent model | Search | Shop chats | Voyage | Total |
| --- | --- | --- | --- | --- |
| Flash-Lite | $1.86 | $2.80 | $0.02 | **$4.69** |
| 3.8 Flash until 31 December | $1.86 | $6.05 | $0.02 | **$7.94** |
| 3.8 Flash from 1 January | $1.86 | $12.11 | $0.02 | **$14.00** |

The 3.8 Flash rows assume it uses as many tokens as Flash-Lite. We have not measured that, and it may think longer. Longer chats, larger catalogues, hosting, the database and photo storage cost extra. Free allowances are not counted.
