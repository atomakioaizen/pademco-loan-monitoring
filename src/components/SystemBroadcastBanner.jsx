"use client";

import React, { useEffect, useState } from "react";

export default function SystemBroadcastBanner() {
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    let active = true;
    fetch("/api/system-banner", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.banner?.enabled && json?.banner?.message) {
          setBanner(json.banner);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!banner) return null;

  const toneStyles =
    banner.tone === "maintenance"
      ? "bg-rose-50 border-rose-200 border-l-rose-600 text-rose-950"
      : banner.tone === "warning"
      ? "bg-amber-50 border-amber-200 border-l-amber-500 text-amber-950"
      : "bg-sky-50 border-sky-200 border-l-sky-600 text-sky-950";

  return (
    <div
      className={`mb-5 rounded-xl border border-l-4 px-4 py-3 text-xs sm:text-sm leading-relaxed shadow-2xs ${toneStyles}`}
    >
      <strong className="font-bold mr-1.5">{banner.title || "System Notice"}:</strong>
      <span>{banner.message}</span>
    </div>
  );
}
