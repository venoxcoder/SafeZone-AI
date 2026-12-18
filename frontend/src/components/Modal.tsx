import { ReactNode } from "react";
import { motion } from "framer-motion";
import { usePreferences } from "../context/PreferencesContext";

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { animations } = usePreferences();

  const panel = (
    <div
      className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl border border-white/40 bg-white/90 p-6 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-navy-900/90`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-bold text-navy-900 dark:text-white">{title}</h3>
        <button onClick={onClose} className="pressable rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-navy-800">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      {children}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4" onClick={onClose}>
      {animations ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          {panel}
        </motion.div>
      ) : (
        panel
      )}
    </div>
  );
}
