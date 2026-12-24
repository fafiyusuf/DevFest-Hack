import { Plus, Scissors } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { t } from "../../../shared/i18n";
import { useShared } from "../nav";
import { haptic } from "../telegram";

/** Shown once, right after a shop is created: the owner cuts a tibeb ribbon and the doors open. */
export default function ShopOpening({ shopName, onDone }: { shopName: string; onDone: () => void }) {
  const { go } = useShared();
  const [stage, setStage] = useState<"tied" | "cutting" | "open">("tied");
  const ribbon = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);

  useEffect(() => {
    if (stage !== "cutting") return;
    const timer = window.setTimeout(() => {
      haptic("success");
      setStage("open");
    }, 350);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const cut = () => setStage((current) => (current === "tied" ? "cutting" : current));
  /** A finger drawn across the ribbon, up or down, cuts it. */
  function swipe(event: PointerEvent) {
    const box = ribbon.current?.getBoundingClientRect();
    if (from.current === null || !box) return;
    const [top, bottom] = [Math.min(from.current, event.clientY), Math.max(from.current, event.clientY)];
    if (top < box.top && bottom > box.bottom) cut();
  }

  const open = stage === "open";
  return (
    <main className="fixed inset-0 z-40 mx-auto flex max-w-lg flex-col overflow-hidden bg-ivory" data-stage={stage}>
      <div
        className="relative grid flex-1 touch-none place-items-center overflow-hidden select-none"
        onPointerDown={(event) => (from.current = event.clientY)}
        onPointerMove={swipe}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
      >
        <div className="w-64">
          <h1 className="rounded-t-card bg-forest-deep px-3 py-3 text-center text-lg leading-snug font-bold break-words text-ivory">{shopName}</h1>
          <div className="awning" />
          <div className="relative mx-3 flex h-56 bg-gold-tint [perspective:700px]" aria-hidden="true">
            {/* Empty shelves, waiting for the first product. */}
            {["top-1/3", "top-2/3"].map((height) => (
              <span key={height} className={`absolute inset-x-8 h-1.5 rounded bg-gold/50 ${height}`} />
            ))}
            {(["origin-left", "origin-right"] as const).map((side) => (
              <div
                key={side}
                className={`relative flex h-full w-1/2 items-end border border-forest-deep bg-forest transition-transform delay-300 duration-1000 ease-out ${side} ${side === "origin-left" ? "justify-end" : ""} ${
                  open ? (side === "origin-left" ? "-rotate-y-60" : "rotate-y-60") : ""
                }`}
              >
                <span className="mx-2 mb-6 h-9 w-1.5 rounded-full bg-gold-tint" />
              </div>
            ))}
          </div>
          <div className="h-2.5 rounded-b bg-line" />
        </div>

        <div ref={ribbon} aria-hidden="true" className="absolute inset-x-0 top-[calc(50%+2.5rem)] h-8">
          <div className={`ribbon left-0 origin-top-left ${open ? "ribbon-fall-left" : ""}`} />
          <div className={`ribbon right-0 origin-top-right ${open ? "ribbon-fall-right" : ""}`} />
          {!open && (
            <span
              className={`absolute bottom-full left-1/2 mb-2 -translate-x-1/2 text-ivory transition-transform duration-300 ease-in ${stage === "cutting" ? "translate-y-12" : "scissors-wait"}`}
            >
              <Scissors size={52} strokeWidth={2.2} className="rotate-90" />
            </span>
          )}
        </div>
      </div>

      <div className="min-h-54 space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p role="status" className="text-center text-[17px] leading-snug font-semibold">
          {t(open ? "sell.first" : "sell.ribbon")}
        </p>
        {open ? (
          <>
            <button type="button" onClick={() => go({ name: "sellProduct" })} className="btn-primary w-full">
              <Plus size={18} /> {t("s.prod.add")}
            </button>
            <button type="button" onClick={onDone} className="btn-secondary w-full">
              {t("sell.seeShop")}
            </button>
          </>
        ) : (
          <button type="button" onClick={cut} disabled={stage === "cutting"} className="btn-primary w-full">
            <Scissors size={18} /> {t("sell.cut")}
          </button>
        )}
      </div>
    </main>
  );
}
