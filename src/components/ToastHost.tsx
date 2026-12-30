'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from './AppContext';

export function ToastHost() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const toneStyles =
          toast.tone === 'success'
            ? 'bg-[#a8e8c6] text-[#0c1c13]'
            : toast.tone === 'warn'
            ? 'bg-[#ffe478] text-[#1c1604]'
            : toast.tone === 'error'
            ? 'bg-[#ffb3c1] text-[#28070f]'
            : 'bg-white text-[#171717]';

        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'warn'
            ? AlertTriangle
            : toast.tone === 'error'
            ? XCircle
            : Info;

        return (
          <div
            key={toast.id}
            className={`animate-fade-up flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] px-3 py-2.5 font-mono text-[11px] font-semibold shadow-[3px_3px_0px_#171717] ${toneStyles}`}
          >
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="opacity-70 transition hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
