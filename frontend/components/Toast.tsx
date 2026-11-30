"use client";

import { useEffect } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "error" | "info";

interface ToastProps {
  message: string | null;
  tone?: ToastTone;
  onDismiss: () => void;
  durationMs?: number;
}

export default function Toast({
  message,
  tone = "info",
  onDismiss,
  durationMs = 4500,
}: ToastProps) {
  useEffect(() => {
    if (!message || tone === "error") return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [message, tone, onDismiss, durationMs]);

  if (!message) return null;

  const toneClasses =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-900"
      : tone === "success"
      ? "border-emerald-200 bg-[#ECFDF5] text-[#047857]"
      : "border-stone-200 bg-white text-[#1C1917]";

  const Icon =
    tone === "error"
      ? AlertCircle
      : tone === "success"
      ? CheckCircle2
      : Info;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:w-96 z-50"
    >
      <div
        className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-lg ${toneClasses}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate whitespace-normal leading-snug">{message}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-1 opacity-70 hover:opacity-100 active:scale-[0.98] transition"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
