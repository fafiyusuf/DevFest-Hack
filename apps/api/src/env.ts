const flag = (value: string | undefined) => value === "true";

export const isProduction = process.env.NODE_ENV === "production";

export const env = {
  port: Number(process.env.PORT || 3000),
  botToken: process.env.BOT_TOKEN ?? "",
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean),
  // Lets a plain browser act as a shopper without Telegram. Never honoured in production.
  demoShopper: flag(process.env.DEMO_SHOPPER) && !isProduction,
};
