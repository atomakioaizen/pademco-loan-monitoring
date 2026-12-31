"use client";

import React, { useEffect, useRef } from "react";

const VARIANT_CONFIG = {
  error: {
    defaultTitle: "Action Required",
    iconWrap: "bg-rose-50 border-rose-200 text-rose-600",
    buttonClass: "bg-rose-600 hover:bg-rose-700 text-white",
    accentBar: "bg-rose-600",
    defaultButton: "OK, Got It",
  },
  warning: {
    defaultTitle: "Attention Needed",
    iconWrap: "bg-amber-50 border-amber-200 text-amber-600",
    buttonClass: "bg-slate-900 hover:bg-slate-800 text-white",
    accentBar: "bg-amber-500",
    defaultButton: "OK, Got It",
  },
  success: {
    defaultTitle: "Success",
    iconWrap: "bg-emerald-50 border-emerald-200 text-emerald-600",
    buttonClass: "bg-emerald-700 hover:bg-emerald-800 text-white",
    accentBar: "bg-emerald-600",
    defaultButton: "Done",
  },
  info: {
    defaultTitle: "Notice",
    iconWrap: "bg-blue-50 border-blue-200 text-primary",
    buttonClass: "bg-primary hover:bg-primary-hover text-white",
    accentBar: "bg-primary",
    defaultButton: "OK",
  },
};

export default function AlertModal({
  open,
  variant = "error", // "error" | "warning" | "success" | "info"
  title,
  message,
  buttonLabel,
  onClose,
}) {
  const buttonRef = useRef(null);
  const isOpen = Boolean(open && message);

  useEffect(() => {
    if (!isOpen) return;
    buttonRef.current?.focus();

    function onKeyDown(e) {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        onClose?.();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.info;
  const resolvedTitle = title || cfg.defaultTitle;
  const resolvedButton = buttonLabel || cfg.defaultButton;

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="pademco-alert-modal-title"
      aria-describedby="pademco-alert-modal-message"
    >
      <div className="fixed inset-0" onClick={() => onClose?.()} />
      <div className="relative z-10 w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
        <div className={`h-1.5 w-full ${cfg.accentBar}`} />

        <div className="px-6 pt-6 pb-5 text-center space-y-3.5">
          {/* Clean SVG Status Icon */}
          <div
            className={`mx-auto h-12 w-12 rounded-full border flex items-center justify-center ${cfg.iconWrap}`}
          >
            {variant === "success" ? (
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : variant === "warning" ? (
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86l-7.18 12.43A2 2 0 004.84 19h14.32a2 2 0 001.73-2.71L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            ) : variant === "info" ? (
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ) : (
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
          </div>

          <div className="space-y-1.5">
            <h3
              id="pademco-alert-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {resolvedTitle}
            </h3>
            <p
              id="pademco-alert-modal-message"
              className="text-sm text-slate-600 leading-relaxed break-words"
            >
              {message}
            </p>
          </div>
        </div>

        <div className="px-6 pb-6 pt-1">
          <button
            ref={buttonRef}
            type="button"
            onClick={() => onClose?.()}
            className={`w-full h-11 rounded-xl text-sm font-semibold shadow-2xs transition-colors cursor-pointer ${cfg.buttonClass}`}
          >
            {resolvedButton}
          </button>
        </div>
      </div>
    </div>
  );
}
