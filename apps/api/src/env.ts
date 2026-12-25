/** Comma-separated values, without quotes, blanks or repeats. */
const list = (...values: (string | undefined)[]) => [
  ...new Set(values.flatMap((value) => (value ?? "").split(",")).map((item) => item.trim().replace(/^["']|["']$/g, "")).filter(Boolean)),
];
const flag = (value: string | undefined) => value === "true";

export const isProduction = process.env.NODE_ENV === "production";

export const env = {
  port: Number(process.env.PORT || 3000),
  botToken: process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN || "",
  geminiApiKeys: list(process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEYS),
  // Used only when Gemini cannot answer.
  groqApiKeys: list(process.env.GROQ_API_KEY, process.env.GROQ_API_KEY_2),
  groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  // The text model cannot read photos.
  groqVisionModel: process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b",
  geminiModel: process.env.AGENT_MODEL || process.env.GEMINI_MODEL || "gemini-3.8-flash",
  // Search and short checks, where a shopper is waiting.
  fastModel: process.env.FAST_MODEL || "gemini-3.5-flash-lite",
  voyageApiKeys: list(process.env.VOYAGE_API_KEY, process.env.VOYAGE_API_KEYS),
  // Keys made in MongoDB Atlas need https://ai.mongodb.com/v1
  voyageBaseUrl: process.env.VOYAGE_BASE_URL || "https://api.voyageai.com/v1",
  // Public HTTPS address of the shopper app. The bot's buttons need it.
  appUrl: (process.env.APP_URL || (process.env.RENDER ? "https://dev-fest-hack.vercel.app" : "")).replace(/\/$/, ""),
  // The dashboard. In production the API serves it under the same address.
  // On Render, APP_URL is the Mini App on Vercel, which has no dashboard, so Render's own address comes first.
  sellerUrl: process.env.SELLER_URL || [process.env.RENDER_EXTERNAL_URL, process.env.APP_URL].filter(Boolean).map((url) => `${url!.replace(/\/$/, "")}/seller/`)[0] || "",
  webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? "",
  // Fetches bot messages without a public address. For local work and laptop demos.
  telegramPolling: flag(process.env.TELEGRAM_POLLING),
  // The Mini App on Vercel calls this API from its own address. CORS_ORIGINS replaces this list.
  corsOrigins: (process.env.CORS_ORIGINS || "https://dev-fest-hack.vercel.app").split(",").map((origin) => origin.trim()).filter(Boolean),
  demoChannels: list(process.env.DEMO_CHANNELS || "testing123454567890").map((name) => name.replace(/^@/, "").toLowerCase()),
  // Lets a plain browser act as a shopper without Telegram. Never honoured in production.
  demoShopper: flag(process.env.DEMO_SHOPPER) && !isProduction,
};
