# How we use AI

## In the product

| Job | Model | Why AI |
| --- | --- | --- |
| Read a shopper's message | Gemini 3.5 Flash-Lite | Budget and needs come in three languages, two scripts and mixed forms |
| Find listings by meaning | Voyage `voyage-4-large` | Listings are mostly in English, questions often are not |
| Order the results | Voyage `rerank-3` | Compares the query with each listing |
| Explain and compare | Gemini 3.5 Flash-Lite | Plain words for people who do not know specifications |
| Run the seller agent | Gemini 3.8 Flash, with Flash-Lite as backup | Chooses among 8 tools over several steps |
| Backup when Gemini fails | Groq, `openai/gpt-oss-120b` | Keeps the app answering. Its Amharic and Afaan Oromo are weaker, so it is always last |
| Draft a listing from a photo | Gemini | Unknown fields stay empty, and the owner confirms |

Plain code does the rest: budgets, price statistics, permissions, order rules, and the checks on every AI answer.

## How we test it

- 54 automated tests with simulated AI, including replies that try to break the rules.
- 18 search queries against the real models (`npm run eval -w api`): 18 of 18 on the sample data. Keyword search alone also scores 18 of 18 there, so a larger catalogue is needed to measure what vectors add.
- 6 real agent conversations (`npm run eval:agent -w api`), run on Flash-Lite: unknown facts, unknown stock, prompt injection, orders and discounts. All checks pass. They test behaviour, not how natural the Amharic and Afaan Oromo sound.

## While building it

AI coding assistants wrote much of the code, and the Amharic, Afaan Oromo, Somali and Tigrinya interface texts, which need review by a native speaker. A mistake we caught is in [AI_MISTAKES.md](../AI_MISTAKES.md).
