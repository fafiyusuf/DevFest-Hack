type BackButton = { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };

type MainButton = {
  setParams(params: { text?: string; color?: string; text_color?: string; is_active?: boolean; is_visible?: boolean }): void;
  onClick(handler: () => void): void;
  offClick(handler: () => void): void;
  hide(): void;
};

type TelegramWebApp = {
  initData: string;
  initDataUnsafe?: { user?: { id?: number; first_name?: string; language_code?: string } };
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  BackButton: BackButton;
  MainButton: MainButton;
  themeParams?: Record<string, string | undefined>;
  colorScheme?: "light" | "dark";
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  requestWriteAccess?(done?: (allowed: boolean) => void): void;
  HapticFeedback: { notificationOccurred(type: "success" | "error"): void };
};

declare global {
  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}

// The script also loads in a normal browser, where initData is empty.
const webApp = window.Telegram?.WebApp;
const active = webApp?.initData ? webApp : undefined;

export const initData = active?.initData ?? "";

/** Only for the greeting. The API verifies initData before it trusts who the shopper is. */
export const displayName = active?.initDataUnsafe?.user?.first_name;

/** Only to keep saved searches of two accounts on one phone apart. */
export const userId = active?.initDataUnsafe?.user?.id;

export const languageCode = active?.initDataUnsafe?.user?.language_code;

export function startTelegram() {
  if (!active) return;
  active.ready();
  active.expand();
  if (active.isVersionAtLeast("6.1")) {
    active.setHeaderColor("#163829");
    active.setBackgroundColor("#f7f3ea");
  }
}

export function bindBackButton(onBack: (() => void) | null) {
  if (!active?.isVersionAtLeast("6.1") || !onBack) return;
  const button = active.BackButton;
  button.onClick(onBack);
  button.show();
  return () => {
    button.offClick(onBack);
    button.hide();
  };
}

export function haptic(type: "success" | "error") {
  if (active?.isVersionAtLeast("6.1")) active.HapticFeedback.notificationOccurred(type);
}

/** Telegram's own button at the bottom of the screen. Returns false where the app has to draw one. */
export const hasMainButton = Boolean(active);

export function bindMainButton(text: string, enabled: boolean, onClick: () => void) {
  if (!active) return;
  const button = active.MainButton;
  button.setParams({ text, is_active: enabled, is_visible: true, color: enabled ? "#1f4d3a" : "#8fa398", text_color: "#fffdf8" });
  button.onClick(onClick);
  return () => {
    button.offClick(onClick);
    button.hide();
  };
}

/** Bots may only write to people who allowed it. Asked before the first request, and a refusal is fine. */
export function askToMessage() {
  return new Promise<void>((resolve) => {
    if (!active?.isVersionAtLeast("6.9") || !active.requestWriteAccess) return resolve();
    // Some clients never call back, so the request goes on after a while either way.
    const timer = window.setTimeout(resolve, 20_000);
    active.requestWriteAccess(() => {
      window.clearTimeout(timer);
      resolve();
    });
  });
}

/** Opens Telegram's own "share to a chat" screen. */
export function shareLink(link: string, text: string) {
  const url = `https://t.me/share/url?${new URLSearchParams({ url: link, text })}`;
  if (active?.isVersionAtLeast("6.1")) active.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

/** Opens a page in the phone's own browser, outside Telegram. */
export function openPage(url: string) {
  if (active) active.openLink(url);
  // Set here instead of opening a tab, which browsers block after a request.
  else window.location.assign(url);
}

/** Opens a post in its public channel. */
/** Opens a public channel, or one post in it, inside Telegram. */
export function openPost(url: string) {
  if (active?.isVersionAtLeast("6.1")) active.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}
