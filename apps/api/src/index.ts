import { defaultProvider } from "./ai/failover.js";
import { retryLater } from "./ai/indexing.js";
import { search } from "./ai/voyage.js";
import { createApp } from "./app.js";
import { env } from "./env.js";
import { startPolling } from "./telegram/bot.js";
import { telegram } from "./telegram/client.js";

const provider = defaultProvider();
if (!provider) console.warn("No Gemini or Groq key is set. AI features will report that they are unavailable.");
if (!env.botToken) console.warn("BOT_TOKEN is not set. Telegram sign-in will fail.");
if (!env.voyageApiKeys.length) console.warn("VOYAGE_API_KEY is not set. Search uses keywords only.");
if (env.demoShopper) console.warn("DEMO_SHOPPER is on. Browsers can act as shoppers without Telegram.");

// Picks up what an earlier run could not embed.
if (search.models) retryLater(5_000);

createApp(provider).listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));

if (env.telegramPolling && telegram.client) {
  console.log("Reading bot messages by polling.");
  void startPolling(provider);
}
