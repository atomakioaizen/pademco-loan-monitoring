"use client";

import React, { useState, useEffect, useCallback } from "react";

function detectEnvironment() {
  if (typeof window === "undefined") {
    return {
      ready: false,
      isInstalled: false,
      isMobile: false,
      isIOS: false,
      isAndroid: false,
      isInAppBrowser: false,
      inAppName: "",
      isChromeIOS: false,
      isHttps: true,
    };
  }

  const ua = navigator.userAgent || "";
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true ||
    document.referrer.includes("android-app://");

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || window.innerWidth < 768;
  const isChromeIOS = isIOS && /CriOS/i.test(ua);

  let inAppName = "";
  if (/FBAN|FBAV|Messenger/i.test(ua)) inAppName = "Messenger / Facebook";
  else if (/Viber/i.test(ua)) inAppName = "Viber";
  else if (/Instagram/i.test(ua)) inAppName = "Instagram";
  else if (/Line\//i.test(ua)) inAppName = "LINE";
  else if (/BytedanceWebview|TikTok/i.test(ua)) inAppName = "TikTok";

  const isHttps =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

  return {
    ready: true,
    isInstalled: isStandalone,
    isMobile,
    isIOS,
    isAndroid,
    isInAppBrowser: Boolean(inAppName),
    inAppName,
    isChromeIOS,
    isHttps,
  };
}

const DISMISS_KEY = "pademco_install_banner_dismissed_v1";

export default function InstallAppButton({ variant = "login" }) {
  const [env, setEnv] = useState({
    ready: false,
    isInstalled: false,
    isMobile: false,
    isIOS: false,
    isAndroid: false,
    isInAppBrowser: false,
    inAppName: "",
    isChromeIOS: false,
    isHttps: true,
  });
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  useEffect(() => {
    const detected = detectEnvironment();
    const timer = setTimeout(() => {
      setEnv(detected);
      if (window.__pademcoDeferredPrompt) {
        setDeferredPrompt(window.__pademcoDeferredPrompt);
      }
      try {
        if (window.localStorage.getItem(DISMISS_KEY) === "1") {
          setDismissedBanner(true);
        }
      } catch {
        // Ignore storage restrictions
      }
    }, 0);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      window.__pademcoDeferredPrompt = e;
      setDeferredPrompt(e);
    };

    const onPromptReady = () => {
      if (window.__pademcoDeferredPrompt) {
        setDeferredPrompt(window.__pademcoDeferredPrompt);
      }
    };

    const onInstalled = () => {
      window.__pademcoDeferredPrompt = null;
      setDeferredPrompt(null);
      setJustInstalled(true);
      setShowGuideModal(false);
      setEnv((prev) => ({ ...prev, isInstalled: true }));
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("pademco:install-prompt-ready", onPromptReady);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("pademco:install-prompt-ready", onPromptReady);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    const promptObj = deferredPrompt || (typeof window !== "undefined" ? window.__pademcoDeferredPrompt : null);

    if (promptObj && !env.isIOS && !env.isInAppBrowser) {
      try {
        await promptObj.prompt();
        const choice = await promptObj.userChoice;
        if (choice?.outcome === "accepted") {
          setJustInstalled(true);
          setEnv((prev) => ({ ...prev, isInstalled: true }));
        }
        window.__pademcoDeferredPrompt = null;
        setDeferredPrompt(null);
        return;
      } catch {
        // Fall back to visual guide modal
      }
    }

    setCopiedLink(false);
    setShowGuideModal(true);
  }, [deferredPrompt, env.isIOS, env.isInAppBrowser]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleDismissBanner = () => {
    setDismissedBanner(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore
    }
  };

  if (!env.ready) return null;

  if (justInstalled && variant === "login") {
    return (
      <div className="pt-4 border-t border-slate-100 mt-5 text-center">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800">
          PADEMCO App installed. You can now open it directly from your Home Screen.
        </div>
      </div>
    );
  }

  // Auto-hide completely once opened from the installed Home Screen app
  if (env.isInstalled) return null;

  // For mobile-banner variant, show ONLY on mobile devices and if not dismissed
  if (variant === "mobile-banner" && (!env.isMobile || dismissedBanner)) {
    return null;
  }

  const buttonLabel = env.isIOS
    ? "Install on iPhone"
    : env.isAndroid
    ? "Install Phone App"
    : "Install Desktop App";

  const guideModal = showGuideModal ? (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-modal-title"
    >
      <div className="fixed inset-0" onClick={() => setShowGuideModal(false)} />
      <div className="relative z-10 bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#0B162C] flex items-center justify-center shrink-0 overflow-hidden border border-slate-200">
              <img
                src="/icon-192.png"
                alt="PADEMCO App Icon"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                1-Tap Home Screen Access
              </span>
              <h3 id="install-app-modal-title" className="text-base font-bold text-slate-900 truncate">
                {env.isInAppBrowser
                  ? "Open in Browser to Install"
                  : env.isIOS
                  ? "Install PADEMCO on iPhone"
                  : env.isAndroid
                  ? "Install PADEMCO on Android"
                  : "Install PADEMCO App"}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            aria-label="Close"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto text-sm text-slate-600">
          {env.isInAppBrowser ? (
            /* In-App Browser (Messenger / Facebook / Viber) */
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 leading-relaxed">
                You opened this link inside <strong>{env.inAppName}</strong>. Built-in chat browsers hide the install button. Open it in{" "}
                <strong>{env.isIOS ? "Safari" : "Google Chrome"}</strong> first:
              </div>

              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <p className="text-xs text-slate-700 leading-relaxed pt-0.5">
                    {env.isIOS ? (
                      <>
                        Tap the <strong>menu (•••)</strong> or <strong>Safari Compass</strong> icon at the corner of the screen and choose <strong>Open in Safari</strong>.
                      </>
                    ) : (
                      <>
                        Tap the <strong>three dots (⋮)</strong> at the top-right corner and choose <strong>Open in Chrome</strong>.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <p className="text-xs text-slate-700 leading-relaxed pt-0.5">
                    Once open in <strong>{env.isIOS ? "Safari" : "Chrome"}</strong>, tap <strong>{buttonLabel}</strong> to add the PADEMCO icon to your Home Screen.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyUrl}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                {copiedLink ? "Link Copied — Paste in Safari / Chrome" : "Copy App Link"}
              </button>
            </div>
          ) : env.isIOS ? (
            /* iPhone / iPad 3-Step Visual Guide */
            <div className="space-y-3.5">
              <p className="text-xs text-slate-500 leading-relaxed">
                Follow these 3 quick steps in{" "}
                <strong>{env.isChromeIOS ? "Chrome" : "Safari"}</strong> to put the PADEMCO app icon on your iPhone Home Screen:
              </p>

              {/* Step 1: Share */}
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="flex-1 min-w-0 text-xs text-slate-700 leading-relaxed">
                  Tap the <strong className="text-slate-900">Share</strong> button{" "}
                  {env.isChromeIOS ? "at the top-right" : "at the bottom"} of your screen.
                </div>
                <div className="h-10 w-10 rounded-xl bg-white border border-slate-200 text-blue-600 flex items-center justify-center shrink-0 shadow-2xs">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12l-4 4m4-4l4 4" />
                  </svg>
                </div>
              </div>

              {/* Step 2: Add to Home Screen */}
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="flex-1 min-w-0 text-xs text-slate-700 leading-relaxed">
                  Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
                </div>
                <div className="h-10 w-10 rounded-xl bg-white border border-slate-200 text-slate-800 flex items-center justify-center shrink-0 shadow-2xs">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <rect x="4" y="4" width="16" height="16" rx="3" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v8m-4-4h8" />
                  </svg>
                </div>
              </div>

              {/* Step 3: Add */}
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div className="flex-1 min-w-0 text-xs text-slate-700 leading-relaxed">
                  Tap <strong className="text-slate-900">Add</strong> in the top-right corner. The{" "}
                  <strong className="text-slate-900">PADEMCO</strong> icon is now ready on your Home Screen.
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold shrink-0">
                  Add
                </span>
              </div>
            </div>
          ) : env.isAndroid ? (
            /* Android Fallback Guide */
            <div className="space-y-3.5">
              <p className="text-xs text-slate-500 leading-relaxed">
                Add PADEMCO directly to your Android Home Screen for full-screen, 1-tap access:
              </p>
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="flex-1 text-xs text-slate-700 leading-relaxed">
                  Tap the browser menu (<strong className="text-slate-900">⋮</strong>) in the top-right corner of Chrome.
                </div>
              </div>
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="flex-1 text-xs text-slate-700 leading-relaxed">
                  Tap <strong className="text-slate-900">Add to Home screen</strong> or{" "}
                  <strong className="text-slate-900">Install app</strong>, then confirm{" "}
                  <strong className="text-slate-900">Install</strong>.
                </div>
              </div>
              {!env.isHttps && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Note: Automatic 1-tap install pops up directly on the official HTTPS link.
                </p>
              )}
            </div>
          ) : (
            /* Desktop Chrome / Edge Fallback Guide */
            <div className="space-y-3.5">
              <p className="text-xs text-slate-500 leading-relaxed">
                Install PADEMCO as a standalone desktop app on your laptop or computer:
              </p>
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <p className="text-xs text-slate-700 leading-relaxed pt-0.5">
                  Click the <strong>Install</strong> icon on the right side of the Chrome / Edge address bar, or open the browser menu (<strong>⋮</strong>).
                </p>
              </div>
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="h-7 w-7 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <p className="text-xs text-slate-700 leading-relaxed pt-0.5">
                  Choose <strong>Install PADEMCO Loan Monitoring System</strong> (or <strong>Cast, save, and share → Install page as app</strong>).
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (variant === "sidebar") {
    return (
      <>
        <div className="px-3 pb-2.5 shrink-0">
          <button
            type="button"
            onClick={handleInstallClick}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 border border-sky-400/25 text-sky-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <svg className="h-4 w-4 text-sky-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span className="truncate">{buttonLabel}</span>
          </button>
        </div>
        {guideModal}
      </>
    );
  }

  if (variant === "mobile-banner") {
    return (
      <>
        <div className="rounded-xl bg-white border border-slate-200 px-4 py-3 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#0B162C] shrink-0 overflow-hidden border border-slate-200">
              <img
                src="/icon-192.png"
                alt="PADEMCO"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Install PADEMCO App
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {env.isIOS
                  ? "Add to iPhone Home Screen (3 steps)"
                  : "1-tap access from your phone Home Screen"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Install
            </button>
            <button
              type="button"
              onClick={handleDismissBanner}
              aria-label="Dismiss install banner"
              className="h-7 w-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  // Default variant: "login"
  return (
    <>
      <div className="pt-5 border-t border-slate-100 mt-6 text-center space-y-2">
        <button
          type="button"
          onClick={handleInstallClick}
          className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-3 rounded-xl shadow-xs transition-colors text-xs sm:text-sm cursor-pointer"
        >
          <svg
            className="w-4 h-4 text-sky-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
            />
          </svg>
          <span>{buttonLabel}</span>
        </button>
        <p className="text-[11px] text-slate-400">
          {env.isIOS
            ? "Add PADEMCO to your iPhone Home Screen for 1-tap access."
            : env.isAndroid
            ? "Install on your phone for 1-tap full-screen access."
            : "Install for quick 1-click access on your device."}
        </p>
      </div>
      {guideModal}
    </>
  );
}
