// Points the bot at this deployment: npm run bot:setup -w api. Needs APP_URL (https) and the bot token.
import { env } from "../src/env.js";
import { UPDATES, webhookSecret } from "../src/telegram/bot.js";
import { telegram } from "../src/telegram/client.js";
import { prisma } from "../src/db.js";

async function main() {
  if (!telegram.client) throw new Error("Set TELEGRAM_BOT_TOKEN or BOT_TOKEN");
  if (!env.appUrl.startsWith("https://")) throw new Error("Set APP_URL to the public https address");
  await telegram.client.call("setWebhook", {
    url: `${env.appUrl}/api/telegram/webhook`,
    secret_token: webhookSecret(),
    allowed_updates: UPDATES,
  });
  await telegram.client.call("setChatMenuButton", { menu_button: { type: "web_app", text: "Gebeya Mini App", web_app: { url: env.appUrl } } });
  await telegram.client.call("setMyCommands", {
    commands: [
      { command: "start", description: "Start" },
      { command: "sell", description: "Sell with Gebeya Mini App" },
      { command: "language", description: "አማርኛ / Afaan Oromoo / Soomaali / ትግርኛ / English" },
      { command: "login", description: "Seller dashboard" },
    ],
  });
  console.log(`@${await telegram.client.botUsername()} now uses ${env.appUrl}`);
}

main()
  .catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
