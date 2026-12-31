"use client";

import React, { useState, useEffect, useCallback } from "react";

const APK_DOWNLOAD_URL = "/downloads/PADEMCO-App.apk";
const DISMISS_KEY = "pademco_android_apk_banner_dismissed_v2";

function detectEnvironment() {
  if (typeof window === "undefined") {
    return {
      ready: false,
      isInstalledApp: false,
      isAndroid: false,
    };
  }

  const ua = navigator.userAgent || "";
  const isCapacitor = Boolean(window.Capacitor?.isNativePlatform?.());
  const isPademcoApk = /PADEMCOAndroidApp/i.test(ua);
  const isStandalone =
    isCapacitor ||
    isPademcoApk ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true ||
    document.referrer.includes("android-app://");

  const isAndroid = /Android/i.test(ua);

  return {
    ready: true,
    isInstalledApp: isStandalone,
    isAndroid,
  };
}

export default function InstallAppButton({ variant = "login" }) {
  const [env, setEnv] = useState({
    ready: false,
    isInstalledApp: false,
    isAndroid: false,
  });
  const [apkInfo, setApkInfo] = useState({ checked: false, available: true, sizeMB: null });
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  useEffect(() => {
    const detected = detectEnvironment();
    const timer = setTimeout(() => {
      setEnv(detected);
      try {
        if (window.localStorage.getItem(DISMISS_KEY) === "1") {
          setDismissedBanner(true);
        }
      } catch {
        // Ignore storage restrictions
      }
    }, 0);

    let active = true;
    if (detected.isAndroid && !detected.isInstalledApp) {
      fetch(APK_DOWNLOAD_URL, { method: "HEAD", cache: "no-store" })
        .then((res) => {
          if (!active) return;
          const bytes = Number(res.headers.get("content-length") || 0);
          setApkInfo({
            checked: true,
            available: res.ok && bytes > 100_000,
            sizeMB: bytes > 0 ? Number((bytes / (1024 * 1024)).toFixed(1)) : null,
          });
        })
        .catch(() => {
          if (active) {
            setApkInfo({ checked: true, available: true, sizeMB: null });
          }
        });
    }

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const triggerApkDownload = useCallback(() => {
    if (typeof window === "undefined") return;
    const link = document.createElement("a");
    link.href = APK_DOWNLOAD_URL;
    link.download = "PADEMCO-App.apk";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const handleDownloadClick = useCallback(() => {
    // Always trigger direct APK download immediately on a single tap
    if (apkInfo.available) {
      triggerApkDownload();
    }
    setShowInstallModal(true);
  }, [apkInfo.available, triggerApkDownload]);

  const handleDismissBanner = () => {
    setDismissedBanner(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore
    }
  };

  // Show ONLY on Android phone browsers; auto-hide inside installed APK, on iPhone, and on PC Desktop
  if (!env.ready || env.isInstalledApp || !env.isAndroid) return null;

  if (variant === "mobile-banner" && dismissedBanner) {
    return null;
  }

  const buttonLabel = "Download Android App";

  const installModal = showInstallModal ? (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-android-apk-title"
    >
      <div className="fixed inset-0" onClick={() => setShowInstallModal(false)} />
      <div className="relative z-10 bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden border border-slate-200 p-1">
              <img
                src="/icon-192.png"
                alt="PADEMCO App Icon"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                PADEMCO Android App
              </span>
              <h3 id="install-android-apk-title" className="text-base font-bold text-slate-900 truncate">
                Downloading Installer...
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowInstallModal(false)}
            aria-label="Close"
            className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Body — Simple 2-Step Direct Install Guide */}
        <div className="px-5 py-4 space-y-3.5 text-sm text-slate-700">
          {!apkInfo.available ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950 leading-relaxed">
              <strong className="block font-bold mb-1">Installer Preparing</strong>
              Please refresh and try again in a moment.
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-950">
                <strong className="font-bold">File:</strong>{" "}
                <span className="font-mono font-semibold">PADEMCO-App.apk</span>
                {apkInfo.sizeMB ? ` (${apkInfo.sizeMB} MB)` : ""}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="h-6 w-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    Wait for download to finish, then tap <strong>Open</strong>.
                  </p>
                </div>

                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="h-6 w-6 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    Tap <strong>Install</strong>{" "}
                    <span className="text-xs text-slate-500 block mt-0.5">
                      If prompted, tap <strong>Allow</strong> once to finish installing.
                    </span>
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center gap-2.5">
          {apkInfo.available && (
            <button
              type="button"
              onClick={triggerApkDownload}
              className="flex-1 h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
            >
              Download Again
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInstallModal(false)}
            className="flex-1 h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
          >
            Done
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
            onClick={handleDownloadClick}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-100 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <svg className="h-4 w-4 text-emerald-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span className="truncate">{buttonLabel}</span>
          </button>
        </div>
        {installModal}
      </>
    );
  }

  if (variant === "mobile-banner") {
    return (
      <>
        <div className="rounded-xl bg-white border border-slate-200 px-4 py-3 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white shrink-0 overflow-hidden border border-slate-200 p-1">
              <img
                src="/icon-192.png"
                alt="PADEMCO"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                PADEMCO Android App
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                Direct download &amp; install (.apk)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadClick}
              className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Download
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
        {installModal}
      </>
    );
  }

  // Default variant: "login" — direct download button below Login card on Android phones
  return (
    <>
      <div className="text-center">
        <button
          type="button"
          onClick={handleDownloadClick}
          className="inline-flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-5 py-2.5 rounded-full shadow-xs transition-colors text-xs cursor-pointer"
        >
          <svg
            className="w-4 h-4 shrink-0"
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
          <span>{buttonLabel} (.apk)</span>
        </button>
      </div>
      {installModal}
    </>
  );
}
