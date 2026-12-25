import { Plus, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../../shared/i18n";
import { useShared } from "../nav";
import { haptic } from "../telegram";

const still = window.matchMedia("(prefers-reduced-motion: reduce)");
/** Three.js is large, so only people who open a shop download it. */
export const loadRibbon = () => import("../ribbon");

/** Shown once, right after a shop is created: a ribbon is cut, and the shop is open. */
export default function ShopOpening({ shopName, onDone }: { shopName: string; onDone: () => void }) {
  const { go, replace } = useShared();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(still.matches);

  useEffect(() => {
    if (still.matches) return;
    let stop: (() => void) | undefined;
    let gone = false;
    const finish = () => setOpen(true);
    // A slow download or a phone without 3D must not hold the seller up.
    const giveUp = window.setTimeout(() => {
      gone = true;
      finish();
    }, 5000);
    loadRibbon()
      .then(({ playRibbon }) => {
        window.clearTimeout(giveUp);
        if (!gone && canvas.current) stop = playRibbon(canvas.current, () => haptic("success"), finish);
      })
      .catch(finish);
    return () => {
      gone = true;
      window.clearTimeout(giveUp);
      stop?.();
    };
  }, []);

  return (
    <main className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-ivory px-6 text-center">
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <div className={`mx-auto w-full max-w-md transition duration-500 ${open ? "" : "translate-y-3 opacity-0"}`} inert={!open}>
        <h1 className="text-3xl font-bold break-words text-forest">{shopName}</h1>
        <p role="status" className="mx-auto mt-2 max-w-xs leading-relaxed">
          {open && t("sell.first")}
        </p>
        <button
          type="button"
          onClick={() => {
            replace({ name: "sell", tab: "channel" });
            onDone();
          }}
          className="btn-primary mt-6 w-full"
        >
          <Send size={18} /> {t("sell.connectNow")}
        </button>
        <p className="mt-2 text-[13px] text-muted">{t("sell.connectWhy")}</p>
        <button type="button" onClick={() => go({ name: "sellProduct" })} className="btn-secondary mt-4 w-full">
          <Plus size={18} /> {t("s.prod.add")}
        </button>
        <button type="button" onClick={onDone} className="mt-2 min-h-11 w-full font-semibold text-forest">
          {t("sell.seeShop")}
        </button>
      </div>
    </main>
  );
}
