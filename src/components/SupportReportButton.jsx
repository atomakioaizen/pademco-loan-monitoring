"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import AlertModal from "@/components/AlertModal";

export default function SupportReportButton({ user }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("NEW"); // NEW | HISTORY
  const [category, setCategory] = useState("HUMAN_ERROR");
  const [priority, setPriority] = useState("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [myTickets, setMyTickets] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [feedback, setFeedback] = useState({ open: false, variant: "success", title: "", message: "" });

  // Developer manages tickets inside /developer instead of reporting to themselves
  if (!user || user.role === "DEVELOPER") return null;

  const isLoaner = user.role === "VIEWER";

  async function loadMyTickets() {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/support-tickets", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && Array.isArray(json.tickets)) {
        setMyTickets(json.tickets);
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  function openModal() {
    setTab("NEW");
    setOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/support-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          priority,
          subject,
          description,
          pagePath: pathname || "/",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          open: true,
          variant: "error",
          title: "Unable to Submit",
          message: json.error || "Please complete all fields and try again.",
        });
        return;
      }
      setSubject("");
      setDescription("");
      setCategory("HUMAN_ERROR");
      setPriority("NORMAL");
      setOpen(false);
      setFeedback({
        open: true,
        variant: "success",
        title: "Sent to System Developer",
        message: `Ticket ${json.ticket.ticketCode} has been received by the System Developer. You can check their reply anytime under Help / Report Issue -> My Tickets.`,
      });
    } catch {
      setFeedback({
        open: true,
        variant: "error",
        title: "Network Error",
        message: "Could not reach the server. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="px-3 pb-2.5 shrink-0">
        <button
          type="button"
          onClick={openModal}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <svg className="h-4 w-4 text-sky-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
          <span className="truncate">Help / Report Issue</span>
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[85] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="fixed inset-0" onClick={() => setOpen(false)} />
          <div
            className={`relative z-10 bg-white w-full ${
              isLoaner ? "max-w-md rounded-t-3xl sm:rounded-2xl" : "max-w-2xl rounded-2xl"
            } border border-slate-200 shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col animate-fadeIn`}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-primary">
                  Direct Developer Support
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Help &amp; Issue Reporting
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Sub-tabs */}
            <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTab("NEW")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === "NEW"
                    ? "bg-primary text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                Report a Concern
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("HISTORY");
                  loadMyTickets();
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  tab === "HISTORY"
                    ? "bg-primary text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                My Tickets &amp; Replies
              </button>
            </div>

            {tab === "NEW" ? (
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 overflow-y-auto space-y-4">
                  <div className={`grid grid-cols-1 ${isLoaner ? "" : "md:grid-cols-2"} gap-4`}>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        What happened?
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
                      >
                        <option value="HUMAN_ERROR">Wrong Entry / Accidental Delete</option>
                        <option value="LOAN_BALANCE">Loan or Balance Question</option>
                        <option value="PAYMENT_OR">Payment or Official Receipt Issue</option>
                        <option value="SYSTEM_BUG">System Bug / Screen Error</option>
                        <option value="ACCOUNT_ACCESS">Password / Account Help</option>
                        <option value="OTHER">Other Concern</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Urgency Level
                      </label>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
                      >
                        <option value="NORMAL">Normal</option>
                        <option value="URGENT">Urgent (Needs Immediate Fix)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Short Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g., Accidentally marked wrong loan paid / Cannot see flight"
                      className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Details (Include PNR, OR #, or Borrower Name if applicable) *
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe clearly what happened so the System Developer can fix it quickly..."
                      className="w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900"
                    />
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Your name, role, and current screen (<span className="font-mono">{pathname || "/"}</span>) are attached automatically.
                  </p>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-10 px-5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {busy ? "Sending..." : "Send to Developer"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 overflow-y-auto space-y-3 flex-1">
                {loadingHistory ? (
                  <p className="text-xs text-slate-500 text-center py-6">Loading your tickets...</p>
                ) : myTickets.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    You have not submitted any support tickets yet.
                  </p>
                ) : (
                  myTickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-primary">{t.ticketCode}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            t.status === "RESOLVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : t.status === "IN_PROGRESS"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {t.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="font-bold text-slate-900">{t.subject}</p>
                      <p className="text-slate-600">{t.description}</p>
                      {t.developerReply && (
                        <div className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-emerald-950">
                          <strong className="block text-[10px] uppercase tracking-wider text-emerald-700 mb-0.5">
                            Developer Reply:
                          </strong>
                          {t.developerReply}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <AlertModal
        open={feedback.open}
        variant={feedback.variant}
        title={feedback.title}
        message={feedback.message}
        onClose={() => setFeedback((p) => ({ ...p, open: false }))}
      />
    </>
  );
}
