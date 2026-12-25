import { ReceiptText, Scale, Sparkles, Store, Tag, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, isPreview, type Product } from "./api";
import { MAX_COMPARED, SharedContext, type Shared, type View } from "./nav";
import { addEntry, loadSearches, resumable, saveSearches } from "./searches";
import { bindBackButton, initData } from "./telegram";
import { chooseLanguage, chosenLanguage, t, useLanguage, type TextKey } from "../../shared/i18n";
import { useLoad } from "../../shared/useLoad";
import Activity from "./views/Activity";
import Assistant from "./views/Assistant";
import Compare from "./views/Compare";
import Home from "./views/Home";
import ProductDetail from "./views/ProductDetail";
import Sell, { SellShop } from "./views/Sell";
import SellProduct from "./views/SellProduct";
import SellThread from "./views/SellThread";
import ShopPage from "./views/ShopPage";
import { NewThread, ThreadView } from "./views/ThreadView";

const TABS: { view: View; label: TextKey; icon: LucideIcon }[] = [
  { view: { name: "home" }, label: "tab.shop", icon: Store },
  { view: { name: "assistant" }, label: "tab.assistant", icon: Sparkles },
  { view: { name: "activity" }, label: "tab.activity", icon: ReceiptText },
  { view: { name: "sell" }, label: "tab.sell", icon: Tag },
];

type HistoryState = { view: View; depth: number } | null;

/** Buttons in the bot open the app on a product or on the seller side. */
function linkedView(): View {
  const query = new URLSearchParams(window.location.search);
  const id = query.get("product");
  if (id) return { name: "product", id };
  if (query.get("activity") === "requests") return { name: "activity", tab: "requests" };
  if (query.has("sell")) {
    const tab = query.get("sell");
    return { name: "sell", tab: tab === "channel" || tab === "orders" ? tab : undefined };
  }
  return { name: "home" };
}
// Read once: "back" from a linked screen goes home, not to the link again.
if (!window.history.state) window.history.replaceState({ view: linkedView(), depth: 0 }, "");
const fromHistory = () => (window.history.state as HistoryState) ?? { view: { name: "home" } as View, depth: 0 };

function Screen({ view }: { view: View }) {
  switch (view.name) {
    case "home":
      return <Home />;
    case "assistant":
      return <Assistant />;
    case "activity":
      return <Activity tab={view.tab} />;
    case "product":
      return <ProductDetail key={view.id} id={view.id} />;
    case "shop":
      return <ShopPage key={view.id} id={view.id} />;
    case "compare":
      return <Compare />;
    case "thread":
      return <ThreadView key={view.id} id={view.id} />;
    case "ask":
      return <NewThread key={view.product.id} product={view.product} />;
    case "sell":
      return <Sell tab={view.tab} />;
    case "sellShop":
      return <SellShop />;
    case "sellProduct":
      return <SellProduct product={view.product} post={view.post} />;
    case "sellThread":
      return <SellThread key={view.id} id={view.id} />;
  }
}

export default function App() {
  // Views live in browser history, so the phone's back gesture and Telegram's back button both work.
  const [{ view, depth }, setPlace] = useState(fromHistory);
  const config = useLoad(api.config, "config");
  const language = useLanguage();
  const [online, setOnline] = useState(navigator.onLine);
  const [compared, setCompared] = useState<Product[]>([]);
  const [searches, setSearches] = useState(loadSearches);
  const [searchId, setSearchId] = useState(() => resumable(searches));
  const [pending, setPending] = useState<string[]>([]);
  const [chatErrors, setChatErrors] = useState<Record<string, string>>({});
  const busy = useRef(new Set<string>());
  const chat = useMemo(() => searches.find((item) => item.id === searchId)?.chat ?? [], [searches, searchId]);
  const thinking = searchId !== null && pending.includes(searchId);
  const chatError = (searchId && chatErrors[searchId]) || "";
  useEffect(() => saveSearches(searches), [searches]);

  useEffect(() => {
    const onPop = () => setPlace(fromHistory());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const move = useCallback((next: View, method: "pushState" | "replaceState") => {
    const place = { view: next, depth: fromHistory().depth + (method === "pushState" ? 1 : 0) };
    window.history[method](place, "");
    setPlace(place);
    if (method === "pushState") window.scrollTo(0, 0);
  }, []);
  const go = useCallback((next: View) => move(next, "pushState"), [move]);
  const replace = useCallback((next: View) => move(next, "replaceState"), [move]);
  const back = useCallback(() => (fromHistory().depth > 0 ? window.history.back() : replace({ name: "home" })), [replace]);

  useEffect(() => bindBackButton(depth > 0 ? back : null), [depth, back]);

  const sendToAssistant = useCallback(
    async (raw: string, fresh = false) => {
      const message = raw.trim();
      const id = fresh || !searchId ? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` : searchId;
      if (!message || busy.current.has(id)) return;
      const earlier = id === searchId ? chat : [];
      busy.current.add(id);
      setSearchId(id);
      setPending((current) => [...current, id]);
      setChatErrors((current) => ({ ...current, [id]: "" }));
      setSearches((current) => addEntry(current, id, { role: "shopper", text: message }));
      const lastPicks = earlier.findLast((entry) => entry.role === "assistant" && entry.recommendations.length > 0);
      try {
        const answer = await api.assistant({
          message,
          history: earlier.slice(-8).map(({ role, text }) => ({ role, text: text.slice(0, 2000) })),
          shownProductIds: lastPicks?.role === "assistant" ? lastPicks.recommendations.map((item) => item.product.id) : [],
        });
        setSearches((current) =>
          addEntry(current, id, { role: "assistant", text: answer.mode === "ai" ? answer.reply : t(answer.recommendations.length ? "assistant.fallback" : "assistant.fallbackEmpty"), mode: answer.mode, recommendations: answer.recommendations, followUps: answer.followUps, closest: answer.closest, maxPriceEtb: answer.maxPriceEtb }),
        );
      } catch (cause) {
        const text = cause instanceof Error ? cause.message : t("assistant.error");
        setChatErrors((current) => ({ ...current, [id]: text }));
      } finally {
        busy.current.delete(id);
        setPending((current) => current.filter((item) => item !== id));
      }
    },
    [chat, searchId],
  );

  const toggleCompare = useCallback(
    (product: Product) =>
      setCompared((current) =>
        current.some((item) => item.id === product.id)
          ? current.filter((item) => item.id !== product.id)
          : [...current, product].slice(-MAX_COMPARED),
      ),
    [],
  );

  const canOrder = !isPreview && (Boolean(initData) || Boolean(config.data?.demoShopper));
  const shared = useMemo<Shared>(
    () => ({ go, replace, back, canOrder, compared, toggleCompare, setCompared, chat, thinking, chatError, sendToAssistant, searches, openSearch: setSearchId }),
    [go, replace, back, canOrder, compared, toggleCompare, chat, thinking, chatError, sendToAssistant, searches],
  );

  // A language picked earlier, here or in the bot, wins. A choice made on this device is shared with both.
  useEffect(() => {
    if (!canOrder) return;
    const here = chosenLanguage();
    if (here) void api.saveLanguage(here).catch(() => {});
    else void api.me().then((me) => me.language && chooseLanguage(me.language), () => {});
  }, [canOrder, language]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const tabIndex = TABS.findIndex((tab) => tab.view.name === view.name);
  const isTab = tabIndex >= 0;
  return (
    <SharedContext value={shared}>
      <div className={`min-h-dvh w-full bg-ivory ${isTab ? "pb-24" : ""}`}>
        {!online && <p role="status" className="bg-gold-tint px-4 py-2.5 text-sm text-gold">{t("common.offline")}</p>}
        <Screen key={language} view={view} />
      </div>
      {isTab && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg bg-linear-to-t from-ivory from-40% to-transparent px-3 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:pointer-events-auto">
          {compared.length > 0 && view.name === "home" && (
            <button type="button" onClick={() => go({ name: "compare" })} className="btn animate-rise mb-2.5 flex w-full bg-saffron text-ink shadow-float">
              <Scale size={18} /> {compared.length === 1 ? t("compare.oneMore") : t("compare.button", { n: compared.length })}
            </button>
          )}
          <nav className="relative grid h-16 grid-cols-4 rounded-[22px] bg-surface p-1.5 shadow-float">
            <span
              aria-hidden="true"
              className="absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-2xl bg-forest-deep transition-transform duration-300 ease-out-soft"
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {TABS.map(({ view: target, label, icon: Icon }) => {
              const active = view.name === target.name;
              return (
                <button
                  key={label}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => !active && go(target)}
                  className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors duration-200 ${active ? "text-ivory" : "text-muted"}`}
                >
                  <Icon size={20} strokeWidth={2} className={active ? "text-saffron" : ""} /> <span className="max-w-full truncate px-0.5">{t(label)}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </SharedContext>
  );
}
