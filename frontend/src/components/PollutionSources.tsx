import { useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw, X, ZoomIn } from "lucide-react";
import { assetUrl } from "../api";

interface ChartEntry {
  file: string;
  title: string;
  caption: string;
}

const CHARTS: ChartEntry[] = [
  {
    file: "01_heating_vs_traffic.png",
    title: "Ogrevanje proti prometu",
    caption:
      "Delež letnih PM10 emisij, ki jih po četrtnih skupnostih prispevata ogrevanje in promet. Sostro je edina z izrazitim deležem ogrevanja, v jedru mesta prevladuje promet.",
  },
  {
    file: "02_heating_type_breakdown.png",
    title: "Struktura ogrevanja",
    caption:
      "Mešanica vrst ogrevanja po četrtnih skupnostih (vročevod, plin, trda goriva, drugo). Vir: EViDim register kurilnih naprav + SURS popis stanovanj.",
  },
  {
    file: "04_map_heating_share.png",
    title: "Delež ogrevanja — zemljevid",
    caption:
      "Prostorski prikaz deleža ogrevanja v skupnih PM10 emisijah. Rdeča = ogrevanje prevladuje, zelena = promet prevladuje.",
  },
  {
    file: "04b_map_traffic_share.png",
    title: "Delež prometa — zemljevid",
    caption:
      "Komplementaren pogled: kje prevladuje promet. Razpon je zožan (0.6–1.0), ker promet skoraj povsod predstavlja večino emisij.",
  },
];

export function PollutionSources() {
  const [open, setOpen] = useState<ChartEntry | null>(null);
  return (
    <div className="h-full overflow-y-auto rounded-b-xl bg-paper">
      <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
        {CHARTS.map((c) => (
          <ChartCard key={c.file} entry={c} onOpen={() => setOpen(c)} />
        ))}
      </div>
      <div className="px-4 pb-4 text-xs text-on-surface-variant">
        Vir vseh grafov: ARSO GRAL dispersion model + ARSO emisijska inventura 2021 · EViDim register kurilnih naprav · SURS popis
        stanovanj 2021 · GURS kataster stavb · ZKGJI omrežja (plinovod, vročevod).
      </div>
      {open && <ChartLightbox entry={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ChartCard({ entry, onOpen }: { entry: ChartEntry; onOpen: () => void }) {
  const [err, setErr] = useState(false);
  return (
    <figure className="flex flex-col overflow-hidden rounded-xl bg-surface shadow-e1">
      <figcaption className="flex items-center justify-between px-4 pt-3 text-sm font-medium text-on-surface">
        <span>{entry.title}</span>
        {!err && (
          <button
            type="button"
            onClick={onOpen}
            className="state inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-1 text-xs text-on-surface-variant hover:text-on-surface"
            title="Povečaj"
            aria-label="Povečaj graf"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span>Povečaj</span>
          </button>
        )}
      </figcaption>
      <button
        type="button"
        onClick={() => !err && onOpen()}
        className={`flex min-h-[220px] items-center justify-center bg-surface-container-low p-2 ${err ? "" : "cursor-zoom-in"}`}
        aria-label={`Odpri graf: ${entry.title}`}
      >
        {err ? (
          <div className="text-xs text-on-surface-variant">
            Graf še ni generiran. Zaženi training script:
            <code className="ml-1 font-mono">python model_faktorji_onesnazenosti_cs.py</code>
          </div>
        ) : (
          <img
            src={assetUrl(`/api/charts/${entry.file}`)}
            alt={entry.title}
            className="max-h-[420px] w-full object-contain"
            onError={() => setErr(true)}
            loading="lazy"
          />
        )}
      </button>
      <div className="px-4 pb-3 pt-2 text-xs leading-relaxed text-on-surface-variant">{entry.caption}</div>
    </figure>
  );
}

const MIN_SCALE = 0.3;
const MAX_SCALE = 8;
const ZOOM_STEP = 1.25;

function ChartLightbox({ entry, onClose }: { entry: ChartEntry; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const reset = () => {
    setScale(1);
    setTx(0);
    setTy(0);
  };

  const zoomAt = (clientX: number, clientY: number, factor: number) => {
    setScale((s) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor));
      if (next === s) return s;
      const el = boxRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        // Anchor the zoom around the cursor: keep the pixel under the cursor in place.
        const cx = clientX - rect.left - rect.width / 2;
        const cy = clientY - rect.top - rect.height / 2;
        const ratio = next / s - 1;
        setTx((t) => t - (cx - t) * ratio);
        setTy((t) => t - (cy - t) * ratio);
      }
      return next;
    });
  };

  // Keyboard: Esc to close, +/- to zoom.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") setScale((s) => Math.min(MAX_SCALE, s * ZOOM_STEP));
      else if (e.key === "-" || e.key === "_") setScale((s) => Math.max(MIN_SCALE, s / ZOOM_STEP));
      else if (e.key === "0") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Attach a non-passive wheel listener so we can preventDefault — React's synthetic
  // onWheel is passive by default and swallowing page-scroll won't work there.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      zoomAt(e.clientX, e.clientY, factor);
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMouseDown = (e: React.MouseEvent) => {
    dragRef.current = { x: e.clientX, y: e.clientY, tx, ty };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setTx(d.tx + (e.clientX - d.x));
    setTy(d.ty + (e.clientY - d.y));
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={entry.title}
      className="fixed inset-0 z-[1000] flex flex-col bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-black/50 px-4 py-2 text-white">
        <div className="min-w-0 truncate text-sm font-medium">{entry.title}</div>
        <div className="flex items-center gap-1">
          <ToolbarBtn label="Pomanjšaj" onClick={() => setScale((s) => Math.max(MIN_SCALE, s / ZOOM_STEP))}>
            <Minus className="h-4 w-4" />
          </ToolbarBtn>
          <span className="w-14 text-center font-mono text-xs tabular-nums">{Math.round(scale * 100)}%</span>
          <ToolbarBtn label="Povečaj" onClick={() => setScale((s) => Math.min(MAX_SCALE, s * ZOOM_STEP))}>
            <Plus className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn label="Ponastavi" onClick={reset}>
            <RotateCcw className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn label="Zapri (Esc)" onClick={onClose}>
            <X className="h-4 w-4" />
          </ToolbarBtn>
        </div>
      </div>
      {/* stage */}
      <div
        ref={boxRef}
        className="relative flex flex-1 select-none items-center justify-center overflow-hidden"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onClick={(e) => {
          // click on empty space (not on the image) closes the modal
          if (e.target === e.currentTarget) onClose();
        }}
        style={{ cursor: dragRef.current ? "grabbing" : scale > 1 ? "grab" : "default" }}
      >
        <img
          src={assetUrl(`/api/charts/${entry.file}`)}
          alt={entry.title}
          draggable={false}
          className="max-h-full max-w-full object-contain"
          style={{
            transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
            transformOrigin: "center center",
            transition: dragRef.current ? "none" : "transform 60ms linear",
          }}
        />
      </div>
      <div className="border-t border-white/10 bg-black/50 px-4 py-2 text-[11px] text-white/70">
        Kolo miške / tipki + in − za povečavo · povlecite za premik · tipka 0 za ponastavitev · Esc za zapiranje.
      </div>
    </div>
  );
}

function ToolbarBtn({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="state inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/10"
    >
      {children}
    </button>
  );
}
