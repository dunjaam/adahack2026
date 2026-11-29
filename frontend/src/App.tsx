import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { useStore } from "./store";
import { Topbar } from "./components/Topbar";
import { Dashboard } from "./components/Dashboard";
import { DataNote } from "./components/Kpis";
import { MobileApp } from "./components/MobileApp";

const MOBILE_QUERY = "(max-width: 767px)";

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mobile;
}

function Disclaimer() {
  return (
    <span
      className="flex min-w-0 shrink-0 items-center gap-1.5 text-xs text-on-surface-variant"
      title="Vse vrednosti, ki se spreminjajo ob ukrepih (PM2.5 / PM10, stroški, učinki), so modelska napoved — ne dejanske meritve. Izhodišče temelji na podatkih ADA Hack 2026."
    >
      <Info className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">Vrednosti ob ukrepih so modelska napoved, ne meritve.</span>
    </span>
  );
}

export default function App() {
  const init = useStore((s) => s.init);
  const loading = useStore((s) => s.loading);
  const loadError = useStore((s) => s.loadError);
  const isMobile = useIsMobile();

  useEffect(() => {
    init();
  }, [init]);

  if (loading) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-paper px-6 text-center">
        <img src={`${import.meta.env.BASE_URL}zrakvizija-logo.svg`} alt="ZrakVizija" className="w-44" />
        {loadError ? (
          <>
            <div className="text-sm text-on-surface-variant">
              Strežnika ni bilo mogoče doseči. Ob prvem obisku se lahko prebuja do 1 minute.
            </div>
            <button
              onClick={() => init()}
              className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-on-primary"
            >
              Poskusi znova
            </button>
          </>
        ) : (
          <div className="text-sm text-on-surface-variant">Nalagam podatke …</div>
        )}
      </div>
    );
  }

  if (isMobile) return <MobileApp />;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-paper">
      <Topbar />
      <main className="min-h-0 flex-1 overflow-hidden">
        <Dashboard />
      </main>
      <footer className="flex h-9 shrink-0 items-center justify-between gap-4 bg-paper px-5">
        <DataNote />
        <Disclaimer />
      </footer>
    </div>
  );
}
