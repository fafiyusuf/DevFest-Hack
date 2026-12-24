import { defaultProvider } from "./ai/provider.js";
import { createApp } from "./app.js";
import { env } from "./env.js";

const provider = defaultProvider();
if (!provider) console.warn("GEMINI_API_KEY is not set. AI features will report that they are unavailable.");
if (!env.botToken) console.warn("BOT_TOKEN is not set. Telegram sign-in will fail.");
if (env.demoShopper) console.warn("DEMO_SHOPPER is on. Browsers can act as shoppers without Telegram.");

createApp(provider).listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));
