import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../../shared/i18n";
import { useShared } from "../nav";
import { haptic } from "../telegram";

const still = window.matchMedia("(prefers-reduced-motion: reduce)");
/** Three.js is large, so it loads on its own, after the page. */
export const loadRibbon = () => import("../ribbon");

/** Shown once, right after a shop is created: a ribbon is cut, and the shop is open. */
export default function ShopOpening({ shopName, onDone }: { shopName: string; onDone: () => void }) {
  const { go } = useShared();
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
    <main className="fixed inset-0 z-40 mx-auto flex max-w-lg flex-col items-center justify-center overflow-hidden bg-ivory px-6 text-center">
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <div className={`w-full transition duration-500 ${open ? "" : "translate-y-3 opacity-0"}`} inert={!open}>
        <h1 className="text-3xl font-bold break-words text-forest">{shopName}</h1>
        <p role="status" className="mx-auto mt-2 max-w-xs leading-relaxed">
          {open && t("sell.first")}
        </p>
        <button type="button" onClick={() => go({ name: "sellProduct" })} className="btn-primary mt-6 w-full">
          <Plus size={18} /> {t("s.prod.add")}
        </button>
        <button type="button" onClick={onDone} className="btn-secondary mt-3 w-full">
          {t("sell.seeShop")}
        </button>
      </div>
    </main>
  );
}

const PLAYED = "ribbon-played";

/** The same ribbon, cut over the shop when the app opens. Once per visit, and it never blocks the page behind it. */
export function OpeningRibbon() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [show, setShow] = useState(() => !still.matches && !sessionStorage.getItem(PLAYED));

  useEffect(() => {
    if (!show) return;
    let stop: (() => void) | undefined;
    let gone = false;
    const finish = () => setShow(false);
    // On a slow connection the ribbon would arrive while someone is already reading, so it is skipped.
    const giveUp = window.setTimeout(finish, 4000);
    loadRibbon()
      .then(({ playRibbon }) => {
        window.clearTimeout(giveUp);
        if (gone || !canvas.current) return;
        sessionStorage.setItem(PLAYED, "1");
        stop = playRibbon(canvas.current, () => {}, finish);
      })
      .catch(finish);
    return () => {
      gone = true;
      window.clearTimeout(giveUp);
      stop?.();
    };
  }, [show]);

  return show && <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 mx-auto size-full max-w-lg" />;
}
