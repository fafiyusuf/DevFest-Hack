import { load } from "cheerio";
import { z } from "zod";
import { HttpError } from "../http.js";

/** "@shop", "t.me/shop" and "https://t.me/s/shop" all mean the channel "shop". */
export const channelUsername = z
  .string()
  .trim()
  .transform((value) => value.replace(/^(https?:\/\/)?(www\.)?t\.me\/(s\/)?|^@/i, "").replace(/[/?].*$/, ""))
  .pipe(z.string().regex(/^[a-z]\w{3,31}$/i));

export type PublicPost = { messageId: number; text: string; date: Date; photoUrl: string | null };
export type PublicPage = { channelId: string; username: string; title: string; posts: PublicPost[]; next: number | null };

/** Only Telegram's own file servers, because the address comes out of a page. */
const isTelegramFile = (url: string) => /^https:\/\/([\w-]+\.)*(telesco\.pe|telegram-cdn\.org|cdn-telegram\.org)\//.test(url);

export const web = {
  /** Null when the channel has no public page: Telegram then redirects to its profile. */
  async page(url: string): Promise<string | null> {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    if (response.status >= 300 && response.status < 400) return null;
    if (!response.ok) throw new Error(`t.me answered ${response.status}`);
    return response.text();
  },
  async photo(url: string): Promise<Buffer> {
    if (!isTelegramFile(url)) throw new Error("Not a Telegram file");
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > 5 * 1024 * 1024) throw new Error(`Photo answered ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  },
};

/** Reads t.me/s/<channel>, the preview Telegram shows to anyone without signing in. */
export function parsePage(html: string, before?: number): PublicPage {
  const $ = load(html);
  let channelId = "";
  let username = "";
  const seen: number[] = [];
  const posts: PublicPost[] = [];
  $("div.tgme_widget_message[data-post]").each((_index, element) => {
    const message = $(element);
    const [name, id] = (message.attr("data-post") ?? "").split("/");
    const messageId = Number(id);
    if (!Number.isInteger(messageId)) return;
    seen.push(messageId);
    username = name;
    // The page and the bot must agree on the channel's number, so a post has one key however it arrives.
    const view = Buffer.from(message.attr("data-view") ?? "", "base64url").toString();
    channelId ||= view.match(/"c":-?(\d+)/)?.[1] ?? "";
    // Notices such as "Channel created" are not posts. A quoted reply has its own class.
    const body = message.find(".tgme_widget_message_text.js-message_text").first();
    if (message.hasClass("service_message") || !body.length) return;
    body.find("br").replaceWith("\n");
    const photoUrl = (message.find(".tgme_widget_message_photo_wrap").first().attr("style") ?? "").match(/background-image:url\(['"]?([^'")]+)/)?.[1] ?? null;
    posts.push({
      messageId,
      text: body.text().trim(),
      date: new Date(message.find("time[datetime]").first().attr("datetime") ?? Date.now()),
      photoUrl: photoUrl && isTelegramFile(photoUrl) ? photoUrl : null,
    });
  });
  const oldest = Math.min(...seen);
  return {
    channelId: channelId && `-100${channelId}`,
    username,
    title: $(".tgme_channel_info_header_title").first().text().trim() || username,
    posts,
    next: seen.length && oldest > 1 && (!before || oldest < before) ? oldest : null,
  };
}

/** Telegram is asked for one page at a time, with a pause in between. */
let turn: Promise<unknown> = Promise.resolve();
const PAUSE_MS = 1500;

export async function readPage(username: string, before?: number): Promise<PublicPage> {
  const answer = turn.then(() => web.page(`https://t.me/s/${username}${before ? `?before=${before}` : ""}`));
  turn = answer.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, process.env.VITEST ? 0 : PAUSE_MS)));
  const html = await answer.catch((error: unknown) => {
    console.error("Channel page failed:", (error as Error).message);
    throw new HttpError(503, "Telegram cannot be reached right now");
  });
  const page = html && parsePage(html, before);
  if (!page || (!page.channelId && !before)) throw new HttpError(404, "No public channel with this name");
  return page;
}
