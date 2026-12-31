"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DataBackupPanel from "@/components/DataBackupPanel";
import AlertModal from "@/components/AlertModal";
import {
  restoreArchivedBookingAction,
  restoreDeletedOldLoanAction,
  reverseErroneousPaymentAction,
  repairBookingStatusAction,
  autoRepairAnomaliesAction,
  rescueResetPasswordAction,
  saveSystemBannerAction,
} from "./actions";

const ROLE_LABELS = {
  DEVELOPER: "Developer",
  ADMIN: "Administrator",
  AGENT: "Booking Agent",
  CASHIER: "Cashier",
  BOOKKEEPER: "Bookkeeper",
  MANAGER: "Manager",
  VIEWER: "Loaner",
};

const CATEGORY_LABELS = {
  HUMAN_ERROR: "Human Error / Wrong Entry",
  LOAN_BALANCE: "Loan / Balance Question",
  PAYMENT_OR: "Payment / OR Issue",
  SYSTEM_BUG: "System Bug / Error",
  ACCOUNT_ACCESS: "Account / Password Help",
  OTHER: "General Concern",
};

export default function DeveloperConsoleClient({
  dbLatencyMs,
  metrics,
  anomalies,
  archivedBookings,
  snapshots,
  recentPayments,
  repairableBookings,
  supportTickets: initialTickets,
  users,
  banner: initialBanner,
  backupMeta,
  recentAudits,
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("HEALTH"); // HEALTH | RECOVERY | SUPPORT | ACCOUNTS | BROADCAST | BACKUP
  const [busy, setBusy] = useState(false);
  const [alertState, setAlertState] = useState({ open: false, variant: "info", title: "", message: "" });

  // Recovery Vault modals
  const [inspectSnapshot, setInspectSnapshot] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState("");
  const [repairTarget, setRepairTarget] = useState(null);
  const [repairStatus, setRepairStatus] = useState("CONFIRMED");
  const [repairReason, setRepairReason] = useState("");

  // Support Inbox state
  const [tickets, setTickets] = useState(initialTickets);
  const [ticketFilter, setTicketFilter] = useState("OPEN_ALL"); // OPEN_ALL | ALL | RESOLVED
  const [replyTarget, setReplyTarget] = useState(null);
  const [replyStatus, setReplyStatus] = useState("RESOLVED");
  const [replyText, setReplyText] = useState("");

  // Account Rescue state
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [rescueTarget, setRescueTarget] = useState(null);
  const [rescuePassword, setRescuePassword] = useState("");
  const [rescueStatus, setRescueStatus] = useState("APPROVED");

  // Broadcast Banner state
  const [bannerForm, setBannerForm] = useState(initialBanner);

  const formatPeso = (v) =>
    `₱${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatDateTime = (iso) =>
    iso
      ? new Date(iso).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "—";

  function notify(variant, title, message) {
    setAlertState({ open: true, variant, title, message });
  }

  async function handleAutoRepair() {
    setBusy(true);
    const res = await autoRepairAnomaliesAction();
    setBusy(false);
    if (res.error) notify("error", "Auto-Repair Failed", res.error);
    else {
      notify("success", "Integrity Check Complete", res.message);
      router.refresh();
    }
  }

  async function handleRestoreBooking(id) {
    setBusy(true);
    const res = await restoreArchivedBookingAction(id);
    setBusy(false);
    if (res.error) notify("error", "Restore Failed", res.error);
    else {
      notify("success", "Booking Restored", res.message);
      router.refresh();
    }
  }

  async function handleRestoreOldLoan(snapshotId) {
    setBusy(true);
    const res = await restoreDeletedOldLoanAction(snapshotId);
    setBusy(false);
    if (res.error) notify("error", "Restore Failed", res.error);
    else {
      notify("success", "Old Loan Restored", res.message);
      router.refresh();
    }
  }

  async function handleConfirmReversePayment(e) {
    e.preventDefault();
    if (!reverseTarget) return;
    setBusy(true);
    const res = await reverseErroneousPaymentAction(reverseTarget.id, reverseReason);
    setBusy(false);
    if (res.error) {
      notify("error", "Reversal Failed", res.error);
    } else {
      setReverseTarget(null);
      setReverseReason("");
      notify("success", "Official Receipt Reversed", res.message);
      router.refresh();
    }
  }

  async function handleConfirmRepairBooking(e) {
    e.preventDefault();
    if (!repairTarget) return;
    setBusy(true);
    const res = await repairBookingStatusAction(repairTarget.id, repairStatus, repairReason);
    setBusy(false);
    if (res.error) {
      notify("error", "Repair Failed", res.error);
    } else {
      setRepairTarget(null);
      setRepairReason("");
      notify("success", "Booking Repaired", res.message);
      router.refresh();
    }
  }

  async function handleUpdateTicket(e) {
    e.preventDefault();
    if (!replyTarget) return;
    setBusy(true);
    try {
      const res = await fetch("/api/support-tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: replyTarget.id,
          status: replyStatus,
          developerReply: replyText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify("error", "Update Failed", json.error || "Unable to update ticket.");
      } else {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === replyTarget.id
              ? {
                  ...t,
                  status: json.ticket.status,
                  developerReply: json.ticket.developerReply,
                  resolvedAt: json.ticket.resolvedAt,
                  resolvedBy: json.ticket.resolvedBy,
                }
              : t
          )
        );
        setReplyTarget(null);
        setReplyText("");
        notify("success", "Ticket Updated", `Ticket ${replyTarget.ticketCode} marked as ${replyStatus}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRescueAccount(e) {
    e.preventDefault();
    if (!rescueTarget) return;
    setBusy(true);
    const res = await rescueResetPasswordAction(rescueTarget.id, rescuePassword, rescueStatus);
    setBusy(false);
    if (res.error) {
      notify("error", "Account Rescue Failed", res.error);
    } else {
      setRescueTarget(null);
      setRescuePassword("");
      notify("success", "Account Updated", res.message);
      router.refresh();
    }
  }

  async function handleSaveBanner(e) {
    e.preventDefault();
    setBusy(true);
    const res = await saveSystemBannerAction(bannerForm);
    setBusy(false);
    if (res.error) {
      notify("error", "Save Failed", res.error);
    } else {
      notify("success", "Broadcast Updated", res.message);
      router.refresh();
    }
  }

  const openTicketCount = tickets.filter((t) => t.status !== "RESOLVED").length;
  const filteredTickets = tickets.filter((t) => {
    if (ticketFilter === "OPEN_ALL") return t.status !== "RESOLVED";
    if (ticketFilter === "RESOLVED") return t.status === "RESOLVED";
    return true;
  });

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.username.toLowerCase().includes(q) ||
      u.name.toLowerCase().includes(q) ||
      (u.employeeName || "").toLowerCase().includes(q) ||
      (u.officeName || "").toLowerCase().includes(q)
    );
  });

  const autoFixableCount = anomalies.filter((a) => a.autoFixable).length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-cyan-700 p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[11px] font-bold uppercase tracking-wider">
              System Developer &amp; Reliability Control
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono font-semibold">
              DB Online • {dbLatencyMs}ms
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1.5">
            Developer Command Center
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Protect financial records, recover human-error deletions or wrong ORs, answer user concerns, rescue locked accounts, and monitor system health across all 6 roles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleAutoRepair}
            className="h-10 px-4 rounded-xl bg-cyan-700 hover:bg-cyan-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {busy ? "Scanning..." : `Run Auto-Repair (${autoFixableCount})`}
          </button>
          <Link
            href="/audit"
            className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center"
          >
            Open Full Audit Trail
          </Link>
        </div>
      </div>

      {/* Top Live Health Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            Open Concerns
          </span>
          <span className={`text-2xl font-bold font-mono mt-1 block ${openTicketCount > 0 ? "text-rose-700" : "text-emerald-700"}`}>
            {openTicketCount}
          </span>
          <span className="text-[11px] text-slate-500">From all 6 roles</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            Data Anomalies
          </span>
          <span className={`text-2xl font-bold font-mono mt-1 block ${anomalies.length > 0 ? "text-amber-700" : "text-emerald-700"}`}>
            {anomalies.length}
          </span>
          <span className="text-[11px] text-slate-500">{autoFixableCount} auto-fixable</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            Recovery Vault
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 mt-1 block">
            {metrics.archivedBookingsCount + metrics.snapshotsCount}
          </span>
          <span className="text-[11px] text-slate-500">Archived + snapshots</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            2027 Active Loans
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 mt-1 block">
            {metrics.activeBookingsCount}
          </span>
          <span className="text-[11px] text-slate-500">{metrics.totalLoansCount} loan rows</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            Legacy Old Loans
          </span>
          <span className="text-2xl font-bold font-mono text-amber-800 mt-1 block">
            {metrics.oldLoansCount}
          </span>
          <span className="text-[11px] text-slate-500">Isolated Pre-2027</span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
            Registered Users
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 mt-1 block">
            {metrics.totalUsers}
          </span>
          <span className="text-[11px] text-slate-500">{metrics.employeesCount} members</span>
        </div>
      </div>

      {/* 6-Tab Horizontal Console Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
        {[
          { id: "HEALTH", label: "Health & Integrity", badge: anomalies.length },
          { id: "RECOVERY", label: "Recovery Vault", badge: archivedBookings.length + snapshots.filter((s) => !s.restoredAt && s.entityType === "OLD_LOAN").length },
          { id: "SUPPORT", label: "User Concerns", badge: openTicketCount, alert: openTicketCount > 0 },
          { id: "ACCOUNTS", label: "Account Rescue", badge: users.length },
          { id: "BROADCAST", label: "Broadcast Notice", badge: bannerForm.enabled ? 1 : 0 },
          { id: "BACKUP", label: "Backup & Audit", badge: 0 },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === tab.id
                ? "bg-white text-cyan-900 shadow-xs border border-slate-200"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
            }`}
          >
            <span className="truncate">{tab.label}</span>
            {tab.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                  tab.alert ? "bg-rose-600 text-white" : "bg-slate-200 text-slate-700"
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* =================================================================
          TAB 1: HEALTH, INTEGRITY SCANNER & CROSS-ROLE PORTAL JUMP
         ================================================================= */}
      {activeTab === "HEALTH" && (
        <div className="space-y-6">
          {/* Cross-Role Quick Portal Inspector */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Quick Role Portal Diagnostics</h2>
                <p className="text-xs text-slate-500">
                  Jump directly into any operational console across all roles to inspect screens, verify numbers, or troubleshoot live issues.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: "Executive Home", href: "/" },
                { label: "Agent Bookings", href: "/bookings" },
                { label: "Cashier Payments", href: "/payments" },
                { label: "Bookkeeper Old", href: "/bookkeeper" },
                { label: "Commissions", href: "/commissions" },
                { label: "Reports Hub", href: "/reports" },
                { label: "Members List", href: "/employees" },
                { label: "Admin Settings", href: "/settings" },
              ].map((lnk) => (
                <Link
                  key={lnk.href}
                  href={lnk.href}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-cyan-50 hover:border-cyan-300 text-slate-800 hover:text-cyan-900 text-xs font-semibold text-center transition-colors"
                >
                  {lnk.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Automated Anomaly Scanner */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Automated Financial &amp; Data Integrity Scanner</h2>
                <p className="text-xs text-slate-500">
                  Scans for negative balances, loan status mismatches, unlinked accounts, and aging queues (&gt;48h proofs / &gt;72h requests).
                </p>
              </div>
              {autoFixableCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAutoRepair}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Fix {autoFixableCount} Safe Mismatch(es)
                </button>
              )}
            </div>

            {anomalies.length === 0 ? (
              <div className="p-10 text-center space-y-1">
                <p className="text-sm font-bold text-emerald-800">All Integrity Checks Passed</p>
                <p className="text-xs text-slate-500">
                  Zero negative balances, zero status mismatches, zero orphan accounts, and no stuck queues detected.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {anomalies.map((a, i) => (
                  <div key={i} className="px-6 py-3.5 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            a.severity === "CRITICAL"
                              ? "bg-rose-100 text-rose-800"
                              : a.severity === "WARNING"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {a.severity}
                        </span>
                        <span className="text-xs font-bold text-slate-900">{a.category}</span>
                      </div>
                      <p className="text-xs text-slate-600">{a.detail}</p>
                    </div>
                    {a.autoFixable && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                        Auto-Fixable
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 2: ZERO-DATA-LOSS RECOVERY VAULT & EMERGENCY UNDO
         ================================================================= */}
      {activeTab === "RECOVERY" && (
        <div className="space-y-6">
          {/* 2A. Archived Bookings (1-Click Restore) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">1. Archived / Soft-Deleted Bookings ({archivedBookings.length})</h2>
              <p className="text-xs text-slate-500">
                Restore accidentally archived 2027 bookings and their linked loans back to Active status in one click.
              </p>
            </div>
            {archivedBookings.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No archived bookings in trash.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-3 text-left">PNR / Airline</th>
                      <th className="px-4 py-3 text-left">Borrower</th>
                      <th className="px-4 py-3 text-left">Route</th>
                      <th className="px-4 py-3 text-right">Principal</th>
                      <th className="px-4 py-3 text-left">Archived On</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {archivedBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {b.referenceNumber}
                          <span className="block text-[10px] font-sans font-normal text-slate-500">{b.airlineName}</span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{b.employeeName}</td>
                        <td className="px-4 py-3 text-slate-600">{b.destination}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">{formatPeso(b.principalAmount)}</td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(b.updatedAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRestoreBooking(b.id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                          >
                            Restore Booking
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2B. Pre-Delete Snapshots Vault */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">2. Automatic Pre-Delete Snapshot Vault ({snapshots.length})</h2>
              <p className="text-xs text-slate-500">
                Every deleted Old Loan, archived Booking, deleted Account, or reversed OR is automatically snapshotted here before removal.
              </p>
            </div>
            {snapshots.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No deleted record snapshots logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-3 text-left">Type</th>
                      <th className="px-4 py-3 text-left">Record Summary</th>
                      <th className="px-4 py-3 text-left">Deleted By</th>
                      <th className="px-4 py-3 text-left">Timestamp</th>
                      <th className="px-4 py-3 text-right">Recovery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshots.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                            {s.entityType}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900 block">{s.label}</span>
                          {s.reason && <span className="text-[11px] text-slate-500">{s.reason}</span>}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {s.deletedBy} <span className="text-slate-400">({s.deletedRole})</span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(s.createdAt)}</td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setInspectSnapshot(s)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                          >
                            View JSON
                          </button>
                          {s.entityType === "OLD_LOAN" && !s.restoredAt && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestoreOldLoan(s.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                            >
                              Restore Old Loan
                            </button>
                          )}
                          {s.restoredAt && (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                              Restored
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2C. Emergency Undo Tools (Horizontal 2-Column Grid) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Reverse Erroneous OR Payment */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-rose-50/60">
                <h2 className="text-sm font-bold text-rose-900">3. Emergency OR Payment Reversal (Undo Cashier Error)</h2>
                <p className="text-xs text-rose-800/80">
                  Safely reverses an erroneous Official Receipt, snapshots it, and restores the loan balance to Active/Overdue.
                </p>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {recentPayments.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 text-center">No 2027 Official Receipt payments recorded.</p>
                ) : (
                  recentPayments.map((p) => (
                    <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-slate-900">OR #{p.receiptNumber}</span>{" "}
                        <span className="text-slate-500">({p.pnr})</span>
                        <p className="font-semibold text-slate-700 truncate">{p.borrowerName}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatPeso(p.amountPaid)} • {p.paymentMethod} • By {p.cashierName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReverseTarget(p);
                          setReverseReason("");
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer shrink-0"
                      >
                        Reverse OR
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Repair Stuck or Wrongly Cancelled Booking Status */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/70">
                <h2 className="text-sm font-bold text-amber-950">4. Booking Status Repair (Undo Wrong Cancel / Stuck Rebook)</h2>
                <p className="text-xs text-amber-900/80">
                  Reset a flight accidentally marked Cancelled or stuck in Rebook/Clearance back to CONFIRMED and re-sync loan balance.
                </p>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {repairableBookings.map((b) => (
                  <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-primary">{b.referenceNumber}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] uppercase">
                          {b.bookingStatus}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-800 truncate">{b.borrowerName} — {b.destination}</p>
                      <p className="text-[11px] text-slate-500">
                        Bal: {formatPeso(b.remainingBalance)} ({b.loanStatus})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRepairTarget(b);
                        setRepairStatus("CONFIRMED");
                        setRepairReason("");
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer shrink-0"
                    >
                      Repair Status
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 3: USER CONCERNS & BUG REPORT INBOX
         ================================================================= */}
      {activeTab === "SUPPORT" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">User Concerns &amp; Support Ticket Inbox</h2>
              <p className="text-xs text-slate-500">
                Issues, human-error rescue requests, and questions submitted from the &ldquo;Report Issue / Help&rdquo; button across all 6 roles.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {[
                { id: "OPEN_ALL", label: `Open (${openTicketCount})` },
                { id: "RESOLVED", label: "Resolved" },
                { id: "ALL", label: `All (${tickets.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTicketFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    ticketFilter === f.id
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No support tickets in this view.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTickets.map((t) => (
                <div key={t.id} className="px-6 py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-900 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded">
                        {t.ticketCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          t.status === "RESOLVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : t.status === "IN_PROGRESS"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {t.status.replace("_", " ")}
                      </span>
                      {t.priority === "URGENT" && (
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase">
                          URGENT
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {CATEGORY_LABELS[t.category] || t.category}
                      </span>
                      <span className="text-xs text-slate-500">
                        By <strong className="text-slate-800">{t.reporterName}</strong> ({ROLE_LABELS[t.reporterRole] || t.reporterRole})
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">{t.subject}</h3>
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{t.description}</p>
                    <p className="text-[11px] text-slate-400">
                      Submitted {formatDateTime(t.createdAt)}
                      {t.pagePath ? ` • Page: ${t.pagePath}` : ""}
                    </p>

                    {t.developerReply && (
                      <div className="mt-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-950">
                        <strong className="block text-[10px] uppercase tracking-wider text-emerald-700 mb-0.5">
                          Developer Reply{t.resolvedBy ? ` (${t.resolvedBy})` : ""}:
                        </strong>
                        {t.developerReply}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReplyTarget(t);
                      setReplyStatus(t.status === "RESOLVED" ? "RESOLVED" : "RESOLVED");
                      setReplyText(t.developerReply || "");
                    }}
                    className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Reply / Update
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 4: EMERGENCY ACCOUNT RESCUE (ALL 6 ROLES)
         ================================================================= */}
      {activeTab === "ACCOUNTS" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Emergency Account Rescue &amp; Password Reset</h2>
              <p className="text-xs text-slate-500">
                Instantly reset forgotten passwords or unlock/approve any account across all roles (including Admin, Cashier, Agent, Bookkeeper, Manager, and Loaners).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Roles</option>
                <option value="VIEWER">Loaner</option>
                <option value="AGENT">Booking Agent</option>
                <option value="CASHIER">Cashier</option>
                <option value="BOOKKEEPER">Bookkeeper</option>
                <option value="ADMIN">Administrator</option>
                <option value="MANAGER">Manager</option>
                <option value="DEVELOPER">Developer</option>
              </select>
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name or username..."
                className="h-9 w-56 rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold">
                <tr>
                  <th className="px-4 py-3 text-left">Account Holder</th>
                  <th className="px-4 py-3 text-left">Username</th>
                  <th className="px-4 py-3 text-left">Role</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Linked Member / Office</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">@{u.username}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-[10px] uppercase text-slate-700">
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          u.status === "APPROVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : u.status === "PENDING"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {u.employeeName ? `${u.employeeName}${u.officeName ? ` • ${u.officeName}` : ""}` : "Staff Account"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setRescueTarget(u);
                          setRescuePassword("");
                          setRescueStatus(u.status);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-cyan-50 hover:border-cyan-300 text-slate-800 font-semibold cursor-pointer"
                      >
                        Reset Password / Status
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 5: GLOBAL SYSTEM ANNOUNCEMENT / MAINTENANCE BANNER
         ================================================================= */}
      {activeTab === "BROADCAST" && (
        <form onSubmit={handleSaveBanner} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Global System Broadcast &amp; Maintenance Banner</h2>
              <p className="text-xs text-slate-500">
                Display an important notice across the top of every logged-in user&apos;s screen (Loaners and all Staff roles).
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(bannerForm.enabled)}
                onChange={(e) => setBannerForm((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4 accent-cyan-700"
              />
              <span className="text-xs font-bold text-slate-800">
                {bannerForm.enabled ? "Banner ACTIVE" : "Banner OFF"}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Banner Style</label>
              <select
                value={bannerForm.tone || "info"}
                onChange={(e) => setBannerForm((p) => ({ ...p, tone: e.target.value }))}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option value="info">Information (Blue)</option>
                <option value="warning">Advisory / Reminder (Amber)</option>
                <option value="maintenance">Scheduled Maintenance (Red)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Short Headline</label>
              <input
                type="text"
                value={bannerForm.title || ""}
                onChange={(e) => setBannerForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g., Scheduled System Update Tonight at 8:00 PM"
                className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Announcement Message</label>
            <textarea
              rows={3}
              value={bannerForm.message || ""}
              onChange={(e) => setBannerForm((p) => ({ ...p, message: e.target.value }))}
              placeholder="Write a clear, calm notice that non-IT users can understand immediately..."
              className="w-full rounded-xl border border-slate-300 p-3.5 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-6 rounded-xl bg-cyan-700 hover:bg-cyan-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {busy ? "Saving..." : "Save Broadcast Settings"}
            </button>
          </div>
        </form>
      )}

      {/* =================================================================
          TAB 6: BACKUP VAULT & LIVE AUDIT STREAM
         ================================================================= */}
      {activeTab === "BACKUP" && (
        <div className="space-y-6">
          <DataBackupPanel {...backupMeta} />

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Latest 35 System-Wide Audit Events</h2>
                <p className="text-xs text-slate-500">Live feed across all roles. Open the full Audit Trail for sorting &amp; date filters.</p>
              </div>
              <Link href="/audit" className="text-xs font-semibold text-primary hover:underline">
                View Full Audit Trail →
              </Link>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {recentAudits.map((a) => (
                <div key={a.id} className="px-6 py-3 flex items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[10px] uppercase">
                        {a.action}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">{a.resource}</span>
                      <span className="font-semibold text-slate-800">{a.actorName}</span>
                      <span className="text-slate-400">({a.actorRole})</span>
                    </div>
                    <p className="text-slate-600">{a.details}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
                    {formatDateTime(a.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          HORIZONTAL PC MODALS (Inspect JSON, Reverse OR, Repair Status, Ticket Reply, Account Rescue)
         ================================================================= */}
      {inspectSnapshot && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Snapshot JSON Inspector</h3>
                <p className="text-xs text-slate-500">{inspectSnapshot.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectSnapshot(null)}
                className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <pre className="p-5 bg-slate-950 text-emerald-300 text-xs font-mono overflow-auto flex-1">
              {(() => {
                try {
                  return JSON.stringify(JSON.parse(inspectSnapshot.payloadJson), null, 2);
                } catch {
                  return inspectSnapshot.payloadJson;
                }
              })()}
            </pre>
          </div>
        </div>
      )}

      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmReversePayment} className="bg-white rounded-2xl w-full max-w-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-rose-50">
              <h3 className="text-base font-bold text-rose-900">Reverse Official Receipt #{reverseTarget.receiptNumber}</h3>
              <p className="text-xs text-rose-800 mt-0.5">
                {reverseTarget.borrowerName} ({reverseTarget.pnr}) • {formatPeso(reverseTarget.amountPaid)} ({reverseTarget.paymentMethod})
              </p>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                This will save a permanent pre-reversal snapshot in the Recovery Vault, remove OR #{reverseTarget.receiptNumber}, restore the loan&apos;s unpaid balance, and log this action in Booking History and the Audit Trail.
              </p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mandatory Reason for Reversal *</label>
                <input
                  type="text"
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="e.g., Cashier selected wrong borrower loan by mistake"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button type="button" onClick={() => setReverseTarget(null)} className="h-9 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-9 px-5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer">
                {busy ? "Reversing..." : "Confirm Reversal"}
              </button>
            </div>
          </form>
        </div>
      )}

      {repairTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmRepairBooking} className="bg-white rounded-2xl w-full max-w-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-amber-50">
              <h3 className="text-base font-bold text-amber-950">Repair Booking Status — {repairTarget.referenceNumber}</h3>
              <p className="text-xs text-amber-900 mt-0.5">
                {repairTarget.borrowerName} • Current Status: <strong>{repairTarget.bookingStatus}</strong>
              </p>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Reset Booking Status To</label>
                <select
                  value={repairStatus}
                  onChange={(e) => setRepairStatus(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm"
                >
                  <option value="CONFIRMED">CONFIRMED (Restore Active Flight &amp; Sync Balance)</option>
                  <option value="REBOOKED">REBOOKED (Restore Active Rebooked Flight)</option>
                  <option value="CANCELLED">CANCELLED (Re-open Member Rebook/Cancel Choice)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Audit Reason</label>
                <input
                  type="text"
                  required
                  value={repairReason}
                  onChange={(e) => setRepairReason(e.target.value)}
                  placeholder="e.g., Agent accidentally cancelled wrong PNR"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button type="button" onClick={() => setRepairTarget(null)} className="h-9 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-9 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
                {busy ? "Repairing..." : "Apply Repair"}
              </button>
            </div>
          </form>
        </div>
      )}

      {replyTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleUpdateTicket} className="bg-white rounded-2xl w-full max-w-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Respond to {replyTarget.ticketCode}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {replyTarget.reporterName} ({ROLE_LABELS[replyTarget.reporterRole] || replyTarget.reporterRole}) — {replyTarget.subject}
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
                {replyTarget.description}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ticket Status</label>
                  <select
                    value={replyStatus}
                    onChange={(e) => setReplyStatus(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Developer Resolution / Reply (Visible to Reporter)</label>
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Explain what was fixed or instruct the user clearly..."
                    className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button type="button" onClick={() => setReplyTarget(null)} className="h-9 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-9 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer">
                {busy ? "Saving..." : "Save Response"}
              </button>
            </div>
          </form>
        </div>
      )}

      {rescueTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleRescueAccount} className="bg-white rounded-2xl w-full max-w-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Account Rescue — @{rescueTarget.username}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {rescueTarget.name} • {ROLE_LABELS[rescueTarget.role] || rescueTarget.role}
              </p>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Set Temporary Password (Optional)</label>
                <input
                  type="text"
                  value={rescuePassword}
                  onChange={(e) => setRescuePassword(e.target.value)}
                  placeholder="Leave blank to keep current password"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Account Approval Status</label>
                <select
                  value={rescueStatus}
                  onChange={(e) => setRescueStatus(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm"
                >
                  <option value="APPROVED">APPROVED (Active Login)</option>
                  <option value="PENDING">PENDING</option>
                  <option value="DECLINED">DECLINED (Blocked)</option>
                </select>
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button type="button" onClick={() => setRescueTarget(null)} className="h-9 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-9 px-5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold cursor-pointer">
                {busy ? "Saving..." : "Apply Rescue"}
              </button>
            </div>
          </form>
        </div>
      )}

      <AlertModal
        open={alertState.open}
        variant={alertState.variant}
        title={alertState.title}
        message={alertState.message}
        onClose={() => setAlertState((p) => ({ ...p, open: false }))}
      />
    </div>
  );
}
