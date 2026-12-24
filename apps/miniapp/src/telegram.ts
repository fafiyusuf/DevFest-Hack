type BackButton = { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };

type TelegramWebApp = {
  initData: string;
  initDataUnsafe?: { user?: { first_name?: string } };
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  BackButton: BackButton;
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
