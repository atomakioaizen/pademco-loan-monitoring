"use client";

import React, { useState, useEffect } from "react";

export default function PaymentProofsQueueClient({ onApproved }) {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orMap, setOrMap] = useState({});
  const [remarkMap, setRemarkMap] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [previewImg, setPreviewImg] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function loadSubmissions() {
    try {
      const res = await fetch("/api/payment-submissions");
      const json = await res.json();
      if (json.success) setSubmissions(json.submissions || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/payment-submissions")
      .then((r) => r.json())
      .then((json) => {
        if (active && json.success) setSubmissions(json.submissions || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDecision(id, decision) {
    setError("");
    setFeedback("");
    const receiptNumber = (orMap[id] || "").trim();
    if (decision === "APPROVED" && !receiptNumber) {
      setError("Please enter an Official Receipt (OR) Number before approving.");
      return;
    }

    setBusyId(id);
    try {
      const res = await fetch("/api/payment-submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          decision,
          receiptNumber,
          reviewRemarks: remarkMap[id] || "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Action failed.");
      } else {
        setFeedback(
          decision === "APPROVED"
            ? `✅ Payment proof approved and posted (OR# ${receiptNumber}).`
            : "Payment proof marked as rejected."
        );
        await loadSubmissions();
        if (decision === "APPROVED" && onApproved) onApproved();
      }
    } catch {
      setError("Network error while verifying submission.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden space-y-4 p-6">
      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-black text-slate-800">
            📱 Borrower GCash / Bank Payment Proofs Queue
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify borrower-uploaded payment screenshots, enter the Official Receipt (OR) Number, and approve in 1 click.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSubmissions}
          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          ↻ Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
          ⚠️ {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
          {feedback}
        </div>
      )}

      {loading ? (
        <p className="text-center text-xs text-slate-400 py-10">Loading borrower payment proofs...</p>
      ) : submissions.length === 0 ? (
        <div className="text-center py-12 space-y-1">
          <div className="text-3xl">📱</div>
          <p className="text-sm font-bold text-slate-600">No GCash / Bank payment proofs yet</p>
          <p className="text-xs text-slate-400">
            When borrowers upload payment receipts from their portal, they will appear here for 1-click Cashier verification.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div
              key={sub.id}
              className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4">
                {sub.proofImage ? (
                  <img
                    src={sub.proofImage}
                    alt="Proof"
                    onClick={() => setPreviewImg(sub.proofImage)}
                    className="h-20 w-20 rounded-xl object-cover border border-slate-200 cursor-pointer hover:opacity-80 shrink-0 bg-white"
                    title="Click to zoom receipt"
                  />
                ) : (
                  <div className="h-20 w-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400 shrink-0">
                    No Img
                  </div>
                )}
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-slate-800 text-sm">
                      {sub.employee?.fullName || "Borrower"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        sub.status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-800"
                          : sub.status === "REJECTED"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {sub.status}
                    </span>
                  </div>
                  <p className="text-slate-600 font-medium">
                    <span className="font-bold">{sub.paymentMethod}</span> • Ref:{" "}
                    <span className="font-mono font-bold text-slate-800">{sub.referenceNumber}</span> • Amount:{" "}
                    <span className="font-mono font-black text-emerald-700">
                      ₱{Number(sub.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                  </p>
                  {sub.notes && <p className="text-[11px] text-slate-500 italic">&quot;{sub.notes}&quot;</p>}
                  <p className="text-[10px] text-slate-400">
                    Submitted {new Date(sub.createdAt).toLocaleString()}
                    {sub.reviewRemarks ? ` • ${sub.reviewRemarks}` : ""}
                  </p>
                </div>
              </div>

              {sub.status === "PENDING" && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Enter OR#..."
                    value={orMap[sub.id] || ""}
                    onChange={(e) => setOrMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono w-full sm:w-36"
                  />
                  <input
                    type="text"
                    placeholder="Remarks (optional)"
                    value={remarkMap[sub.id] || ""}
                    onChange={(e) => setRemarkMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs w-full sm:w-36"
                  />
                  <button
                    type="button"
                    disabled={busyId === sub.id}
                    onClick={() => handleDecision(sub.id, "APPROVED")}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                  >
                    ✓ Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === sub.id}
                    onClick={() => handleDecision(sub.id, "REJECTED")}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    ✕ Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 bg-slate-900/75 z-50 flex items-center justify-center p-4 cursor-pointer"
        >
          <img
            src={previewImg}
            alt="Full receipt preview"
            className="max-h-[85vh] max-w-[90vw] rounded-2xl shadow-2xl border-2 border-white bg-white"
          />
        </div>
      )}
    </div>
  );
}
