"use client";

import React, { useEffect } from "react";

export default function ConfirmModal({
  open,
  title,
  eyebrow,
  description,
  details = [],
  note,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary", // "primary" | "emerald" | "danger"
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === "Escape" && !busy) {
        onCancel?.();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmClasses =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : tone === "emerald"
      ? "bg-emerald-700 hover:bg-emerald-800 text-white"
      : "bg-primary hover:bg-primary-hover text-white";

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!busy) onCancel?.();
        }}
      />
      <div className="relative z-10 bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            {eyebrow && (
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {eyebrow}
              </span>
            )}
            <h3 id="confirm-modal-title" className="text-base font-bold text-slate-900 mt-0.5">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 text-sm text-slate-600">
          {description && <p className="leading-relaxed">{description}</p>}

          {details.length > 0 && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200/70 overflow-hidden">
              {details.map((row, idx) => (
                <div
                  key={`${row.label}-${idx}`}
                  className="px-4 py-2.5 flex items-baseline justify-between gap-4 text-xs"
                >
                  <span className="text-slate-500 font-medium shrink-0">{row.label}</span>
                  <span
                    className={`text-right ${
                      row.highlight
                        ? "font-mono text-sm font-bold text-slate-900"
                        : "font-semibold text-slate-800"
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {note && (
            <p className="text-xs text-slate-500 leading-relaxed">{note}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50 ${confirmClasses}`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
