import { Badge, Button, Drawer } from "antd";
import { Bot, ChartColumn, LayoutDashboard, LogOut, Menu, MessagesSquare, Package, ReceiptText, Send, Settings, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { t, useLanguage, type TextKey } from "../../shared/i18n";
import LanguageSelect from "../../shared/LanguageSelect";
import { forgetAllBut, useLoad } from "../../shared/useLoad";
import { api, ApiError, errorText, isPreview, type Me } from "./api";
import { href, readHash, SessionContext, type Page, type Session } from "./nav";
import { Loaded, SampleTag } from "./ui";
import Agent from "./views/Agent";
import Analytics from "./views/Analytics";
import Enquiries from "./views/Enquiries";
import Import from "./views/Import";
import Login from "./views/Login";
import Orders from "./views/Orders";
import Overview from "./views/Overview";
import ProCard from "./views/ProCard";
import Products from "./views/Products";
import ShopSettings from "./views/ShopSettings";

const NAV: { page: Page; label: TextKey; icon: LucideIcon }[] = [
  { page: "overview", label: "s.nav.overview", icon: LayoutDashboard },
  { page: "products", label: "s.nav.products", icon: Package },
  { page: "import", label: "s.imp.title", icon: Send },
  { page: "enquiries", label: "s.nav.enquiries", icon: MessagesSquare },
  { page: "orders", label: "s.nav.orders", icon: ReceiptText },
  { page: "agent", label: "s.nav.agent", icon: Bot },
  { page: "analytics", label: "s.nav.analytics", icon: ChartColumn },
  { page: "settings", label: "s.nav.settings", icon: Settings },
];

function Brand() {
  return (
    <p className="flex items-baseline gap-2 text-[17px] font-bold">
      Gebeya Mini App <span className="text-sm font-medium opacity-80" lang="am">ገበያ</span>
    </p>
  );
}

export const LanguagePicker = () => (
  <LanguageSelect className="min-h-10 w-full max-w-48 rounded-control border border-ivory/30 bg-forest px-3 text-[15px] text-ivory" />
);

function Navigation({ me, page, counts, onLogout }: { me: Me; page: Page; counts: Partial<Record<Page, number>>; onLogout: () => void }) {
  return (
    <div className="flex h-full flex-col bg-forest-deep text-ivory">
      <div className="px-5 pt-5 pb-4">
        <Brand />
      </div>
      <div className="tibeb" />
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {NAV.map(({ page: target, label, icon: Icon }) => {
          const active = page === target;
          return (
            <a
              key={target}
              href={href(target)}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-control px-3 text-[15px] ${active ? "bg-ivory font-semibold text-forest-deep" : "hover:bg-forest"}`}
            >
              <Icon size={18} />
              <span className="flex-1">{t(label)}</span>
              {Boolean(counts[target]) && (
                <span className="min-w-6 rounded-full bg-[#d9a441] px-1.5 text-center text-[13px] font-bold text-forest-deep">{counts[target]}</span>
              )}
            </a>
          );
        })}
      </nav>
      <div className="border-t border-forest px-5 py-4">
        <LanguagePicker />
        <p className="mt-3 font-semibold">{me.shop.name}</p>
        {me.email && <p className="truncate text-[13px] opacity-80">{me.email}</p>}
        <button type="button" onClick={onLogout} className="mt-2 flex min-h-9 items-center gap-2 text-sm opacity-90 hover:opacity-100">
          <LogOut size={16} /> {t("s.signOut")}
        </button>
      </div>
    </div>
  );
}

function Workspace({ me, onMe, onLogout }: { me: Me; onMe: (me: Me) => void; onLogout: () => void }) {
  const [{ page, id }, setPlace] = useState(readHash);
  const [menuOpen, setMenuOpen] = useState(false);
  const stats = useLoad(api.stats, "stats", 10_000);
  const refreshCounts = stats.reload;

  useEffect(() => {
    const onHash = () => {
      setPlace(readHash());
      setMenuOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const session = useMemo<Session>(
    () => ({ ...me, refreshCounts: () => void refreshCounts(), updateShop: (shop) => onMe({ ...me, shop }) }),
    [me, onMe, refreshCounts],
  );
  const counts = { enquiries: stats.data?.needsSeller, orders: stats.data?.openOrders };
  const navigation = <Navigation me={me} page={page} counts={counts} onLogout={onLogout} />;

  return (
    <SessionContext value={session}>
      <div className="min-h-dvh lg:pl-60">
        <aside className="fixed inset-y-0 left-0 hidden w-60 lg:block">{navigation}</aside>
        <div className="flex h-14 items-center gap-2 bg-forest-deep px-2 text-ivory lg:hidden">
          <button type="button" aria-label={t("s.openMenu")} onClick={() => setMenuOpen(true)} className="grid size-11 place-items-center">
            <Badge dot={Boolean(counts.enquiries || counts.orders)} offset={[2, 0]}>
              <Menu size={22} className="text-ivory" />
            </Badge>
          </button>
          <Brand />
        </div>
        <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} placement="left" size={260} closable={false} styles={{ body: { padding: 0 } }} aria-label={t("s.menu")}>
          {navigation}
        </Drawer>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          {me.shop.isSample && (
            <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <SampleTag /> {t("s.sampleShop")}
            </p>
          )}
          {page === "overview" && (
            <>
              <Overview stats={stats} />
              <div className="h-6" />
              <ProCard />
            </>
          )}
          {page === "products" && <Products />}
          {page === "import" && <Import />}
          {page === "enquiries" && <Enquiries selectedId={id} />}
          {page === "orders" && <Orders />}
          {page === "agent" && <Agent stats={stats.data} />}
          {page === "analytics" && <Analytics stats={stats} />}
          {page === "settings" && <ShopSettings />}
        </main>
      </div>
    </SessionContext>
  );
}

function Preview() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <p className="mb-5 rounded-control bg-gold-tint px-3 py-2.5 text-gold">{t("s.preview")}</p>
      <Products readOnly />
    </main>
  );
}

function SignedIn() {
  const load = useLoad<Me | null>(
    () =>
      api.me().catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }),
    "me",
  );
  const { setData, reload } = load;
  const signedOut = load.data === null;
  useEffect(() => {
    if (signedOut) void forgetAllBut("me");
  }, [signedOut]);
  const [linkError, setLinkError] = useState("");

  useEffect(() => {
    const onSignedOut = () => setData(null);
    window.addEventListener("signed-out", onSignedOut);
    return () => window.removeEventListener("signed-out", onSignedOut);
  }, [setData]);

  const logout = useCallback(async () => {
    const ok = await api.logout().then(
      () => true,
      () => false,
    );
    window.location.hash = "";
    // Clearing `me` unmounts Workspace so the effect above resets shop queries without 401 refetches.
    if (ok) setData(null);
    else void reload();
  }, [reload, setData]);

  // The bot's /login message opens #login/<token>. The token leaves the address before it is used.
  useEffect(() => {
    const token = window.location.hash.match(/^#login\/(.+)$/)?.[1];
    if (!token) return;
    window.history.replaceState(null, "", window.location.pathname);
    api.loginWithLink(token).then(
      async () => {
        await reload();
        // The link may belong to another shop than the one signed in here.
        await forgetAllBut("me");
      },
      (error: unknown) => setLinkError(errorText(error)),
    );
  }, [reload]);

  if (load.error) {
    return (
      <div className="grid min-h-dvh place-items-center px-4 text-center">
        <div>
          <p className="font-semibold">{load.error}</p>
          <Button className="mt-3" onClick={reload}>
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  }
  return <Loaded from={load}>{(me) => (me ? <Workspace me={me} onMe={setData} onLogout={logout} /> : <Login onSignedIn={reload} picker={<LanguagePicker />} notice={linkError} />)}</Loaded>;
}

export default function App() {
  // The key redraws every view in the new language.
  const language = useLanguage();
  return isPreview ? <Preview key={language} /> : <SignedIn key={language} />;
}
