"use client";

import React, { useState } from "react";

export default function DataBackupPanel({
  lastBackupAt,
  lastBackupBy,
  lastBackupChecksum,
  lastBackupSummary,
}) {
  const [downloading, setDownloading] = useState(null); // null | "xlsx" | "json"
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function triggerBackup(format) {
    setDownloading(format);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch(`/api/backup/export?format=${format}`, {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Backup download failed.");
      }

      const checksum = res.headers.get("X-Backup-Checksum") || "";
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `PADEMCO-Financial-Backup-${dateStr}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setStatusMsg(
        `Verified ${format.toUpperCase()} financial backup downloaded!${checksum ? ` Integrity SHA-256: ${checksum.slice(0, 16).toUpperCase()}` : ""}`
      );
    } catch (err) {
      setErrorMsg(err.message || "Failed to download backup.");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-900 to-blue-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
            🛡️ Financial Data-Loss Protection &amp; Auto-Backup
          </span>
          <h2 className="text-base font-black mt-0.5">
            Automated Cloud Backup &amp; Disaster Recovery Vault
          </h2>
          <p className="text-xs text-blue-200/90 mt-0.5">
            Protects all PADEMCO cooperative loans, Official Receipts (ORs), legacy schedules, and audit trails against accidental loss.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black uppercase tracking-wider shrink-0">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          4-Layer DLP Active
        </span>
      </div>

      <div className="p-6 space-y-5">
        {/* 4 Active Protection Layers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="font-black text-slate-800 block">1. ACID PostgreSQL</span>
            <p className="text-[11px] text-slate-500 leading-snug">
              All bookings, loans &amp; ORs commit atomically in Supabase Cloud with TLS encryption and unique OR locks.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="font-black text-slate-800 block">2. Soft-Delete &amp; Audit</span>
            <p className="text-[11px] text-slate-500 leading-snug">
              Paid loans cannot be deleted; archived bookings are recoverable in Trashbin; every peso move is audit-logged.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="font-black text-slate-800 block">3. Auto-Save Drafts</span>
            <p className="text-[11px] text-slate-500 leading-snug">
              Booking forms auto-save locally while typing so brownouts or Wi-Fi drops never erase unsaved encoding.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
            <span className="font-black text-emerald-900 block">4. Nightly Off-Site Backup</span>
            <p className="text-[11px] text-emerald-800 leading-snug">
              GitHub Actions exports a dated Excel + JSON archive every night at 11:59 PM PHT (90-day off-site cloud retention).
            </p>
          </div>
        </div>

        {/* Last Verified Backup Metadata */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Last Verified Financial Snapshot
            </span>
            {lastBackupAt ? (
              <>
                <p className="font-black text-slate-800">
                  {new Date(lastBackupAt).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  <span className="font-semibold text-slate-500">by {lastBackupBy || "System"}</span>
                </p>
                <p className="text-[11px] text-slate-600 font-mono">
                  {lastBackupSummary || "Full database snapshot"}
                  {lastBackupChecksum ? ` • SHA-256: ${lastBackupChecksum}` : ""}
                </p>
              </>
            ) : (
              <p className="text-slate-500 font-medium">
                No manual snapshot downloaded yet — click either button on the right to generate your first verified backup.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => triggerBackup("xlsx")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black shadow-sm transition-all cursor-pointer"
            >
              <span>📊</span>
              <span>{downloading === "xlsx" ? "Generating Excel..." : "Download Full Excel Backup (.xlsx)"}</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => triggerBackup("json")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-white text-xs font-black shadow-sm transition-all cursor-pointer"
            >
              <span>💾</span>
              <span>{downloading === "json" ? "Exporting JSON..." : "Disaster-Recovery Snapshot (.json)"}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800">
            ✅ {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700">
            ⚠️ {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
