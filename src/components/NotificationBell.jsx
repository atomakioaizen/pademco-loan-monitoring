"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NotificationBell() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [isOffline, setIsOffline] = useState(false);
  const ref = useRef(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      if (Array.isArray(d.notifications)) {
        setNotifications(d.notifications);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    const updateOnline = () => setIsOffline(!navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);

    const timer = setTimeout(() => {
      fetchNotifications();
    }, 0);

    const onRefresh = () => {
      fetchNotifications();
    };
    const onFocus = () => {
      fetchNotifications();
    };

    window.addEventListener("pademco:refresh-notifications", onRefresh);
    window.addEventListener("focus", onFocus);
    const interval = setInterval(fetchNotifications, 20000);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      window.removeEventListener("pademco:refresh-notifications", onRefresh);
      window.removeEventListener("focus", onFocus);
    };
  }, [fetchNotifications, pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const count = notifications.length;

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {isOffline && (
        <span className="px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black uppercase tracking-wider">
          Offline Mode (Cached)
        </span>
      )}

      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) fetchNotifications();
        }}
        className="relative h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-700 transition-all cursor-pointer"
        title="Notifications"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {count > 0 && (
          <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 w-[min(20rem,calc(100vw-1.5rem))] bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden text-slate-900">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Notifications ({count})
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {count === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400 font-medium">
                No active alerts right now.
              </p>
            ) : (
              notifications.map((n) => (
                <Link
                  key={n.id}
                  href={n.href || "/"}
                  onClick={() => setOpen(false)}
                  className="block p-3.5 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                        n.type === "DANGER"
                          ? "bg-rose-500"
                          : n.type === "WARNING"
                          ? "bg-amber-500"
                          : n.type === "SUCCESS"
                          ? "bg-emerald-500"
                          : "bg-blue-500"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-800">{n.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{n.message}</p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
