import net from "node:net";
import { env } from "../env.js";

// Node gives each address 250 ms to connect. From Ethiopia, Telegram's IPv4 address needs about
// that long and IPv6 often fails, so the default gives up on a working connection.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);

export type Button = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };
export type SendOptions = { buttons?: Button[][]; replyTo?: number; forceReply?: boolean };

export class TelegramError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

export class TelegramClient {
  private username?: string;

  constructor(private readonly token: string) {}

  async call<T>(method: string, body: Record<string, unknown> = {}, timeoutMs = 15_000): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // The address holds the bot token, so the original error is not passed on.
      throw new TelegramError(0, `Telegram ${method} did not answer (${(error as Error).name})`);
    }
    const data = (await response.json()) as { ok: boolean; result: T; description?: string };
    if (!data.ok) throw new TelegramError(response.status, `Telegram ${method}: ${data.description}`);
    return data.result;
  }

  send(chatId: string | number, text: string, { buttons, replyTo, forceReply }: SendOptions = {}) {
    return this.call<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text,
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : forceReply ? { reply_markup: { force_reply: true } } : {}),
    });
  }

  async botUsername() {
    return (this.username ??= (await this.call<{ username: string }>("getMe")).username);
  }

  async download(fileId: string) {
    const { file_path: path, file_size: size } = await this.call<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
    if (!path || (size ?? 0) > 5 * 1024 * 1024) throw new TelegramError(413, "The photo is too large");
    const response = await fetch(`https://api.telegram.org/file/bot${this.token}/${path}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (!response?.ok) throw new TelegramError(response?.status ?? 0, "The photo could not be downloaded");
    return Buffer.from(await response.arrayBuffer());
  }
}

/** Held in an object so tests can replace it. Null when no bot token is set. */
export const telegram: { client: Pick<TelegramClient, "send" | "call" | "botUsername" | "download"> | null } = {
  client: env.botToken ? new TelegramClient(env.botToken) : null,
};
