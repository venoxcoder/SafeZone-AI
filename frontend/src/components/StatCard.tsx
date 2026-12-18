import { ReactNode, useEffect, useRef, useState } from "react";
import { usePreferences } from "../context/PreferencesContext";

function CountUp({ value }: { value: number }) {
  const { animations } = usePreferences();
  const [display, setDisplay] = useState(animations ? 0 : value);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!animations) {
      setDisplay(value);
      return;
    }
    const duration = 800;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(value * eased));
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, animations]);

  return <>{display}</>;
}

export function StatCard({ label, value, accent = "navy" }: { label: string; value: ReactNode; accent?: "navy" | "sky" | "amber" | "emerald" | "red" }) {
  const accents: Record<string, string> = {
    navy: "from-navy-600 to-navy-800",
    sky: "from-sky-500 to-sky-700",
    amber: "from-amber-500 to-amber-700",
    emerald: "from-emerald-500 to-emerald-700",
    red: "from-red-500 to-red-700",
  };
  return (
    <div className="liftable overflow-hidden rounded-2xl border border-white/40 bg-white/80 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-navy-900/75">
      <div className={`h-1.5 bg-gradient-to-r ${accents[accent]}`} />
      <div className="p-5">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</div>
        <div className="mt-2 text-3xl font-bold text-navy-900 dark:text-white">
          {typeof value === "number" ? <CountUp value={value} /> : value}
        </div>
      </div>
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`liftable rounded-2xl border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-navy-900/75 ${className}`}>
      {title && <h3 className="mb-4 text-base font-semibold text-navy-900 dark:text-white">{title}</h3>}
      {children}
    </div>
  );
}

export function TableShell({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/40 bg-white/90 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-navy-900/85">
      <table className="w-full min-w-[640px] text-sm">{children}</table>
    </div>
  );
}

export function Th({ children }: { children?: ReactNode }) {
  return <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{children}</th>;
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`px-4 py-3 text-slate-700 dark:text-slate-200 ${className}`}>{children}</td>;
}
