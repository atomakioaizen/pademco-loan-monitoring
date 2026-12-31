"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import ConfirmModal from "@/components/ConfirmModal";
import AlertModal from "@/components/AlertModal";

export default function PaymentProofsQueueClient({ onApproved }) {
  const router = useRouter();
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orMap, setOrMap] = useState({});
  const [remarkMap, setRemarkMap] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [previewImg, setPreviewImg] = useState(null);
  const [confirmApproval, setConfirmApproval] = useState(null);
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

  function handleDecision(sub, decision) {
    setError("");
    setFeedback("");
    const receiptNumber = (orMap[sub.id] || "").trim();
    if (decision === "APPROVED" && !receiptNumber) {
      setError("Please enter the Official Receipt (OR) Number before approving and marking as paid.");
      return;
    }

    if (decision === "APPROVED") {
      setConfirmApproval({ sub, receiptNumber });
      return;
    }

    executeDecision(sub, decision, receiptNumber);
  }

  async function executeDecision(sub, decision, receiptNumber) {
    setBusyId(sub.id);
    try {
      const res = await fetch("/api/payment-submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sub.id,
          decision,
          receiptNumber,
          reviewRemarks: remarkMap[sub.id] || "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Action failed.");
      } else {
        setFeedback(
          decision === "APPROVED"
            ? `Payment verified and posted (OR #${receiptNumber}). Borrower balance updated.`
            : "Payment proof rejected. Borrower loan balance remains unchanged."
        );
        setConfirmApproval(null);
        await loadSubmissions();
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        router.refresh();
      }
    } catch {
      setError("Network error while verifying submission.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Online Payment Proofs Verification
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect the uploaded receipt screenshot, enter the Official Receipt (OR) Number, and confirm to post the payment.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSubmissions}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {loading ? (
        <p className="text-center text-xs text-slate-400 py-10">Loading borrower payment screenshots...</p>
      ) : submissions.length === 0 ? (
        <div className="text-center py-12 space-y-1">
          <p className="text-sm font-semibold text-slate-700">No pending online payment proofs</p>
          <p className="text-xs text-slate-400">
            Payment receipts uploaded by members will appear here for Cashier verification.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div
              key={sub.id}
              className={`p-4 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                sub.status === "PENDING"
                  ? "border-amber-200 bg-amber-50/25"
                  : "border-slate-200 bg-slate-50/40"
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                {sub.proofImage ? (
                  <button
                    type="button"
                    onClick={() => setPreviewImg(sub.proofImage)}
                    className="group relative h-24 w-20 rounded-xl overflow-hidden border-2 border-blue-200 shrink-0 bg-white cursor-pointer"
                    title="Click to inspect full screenshot"
                  >
                    <img
                      src={sub.proofImage}
                      alt="Payment screenshot"
                      className="h-full w-full object-cover group-hover:opacity-80"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[9px] font-semibold py-0.5 text-center">
                      Inspect
                    </span>
                  </button>
                ) : (
                  <div className="h-24 w-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400 shrink-0">
                    No Img
                  </div>
                )}

                <div className="space-y-1 text-xs min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-slate-900 text-sm">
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
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-primary text-[10px] font-black">
                      {sub.paymentMethod}
                    </span>
                  </div>

                  {/* Specific Flight Loan Linked to this Screenshot */}
                  {sub.loanInfo?.booking && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px]">
                      <span className="font-mono font-black text-primary">
                        PNR: {sub.loanInfo.booking.referenceNumber}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="font-bold text-slate-800">
                        {sub.loanInfo.booking.destination}
                      </span>
                      {sub.loanInfo.booking.airline?.name && (
                        <>
                          <span className="text-slate-400">•</span>
                          <span className="text-slate-500">{sub.loanInfo.booking.airline.name}</span>
                        </>
                      )}
                    </div>
                  )}

                  <p className="text-slate-700 font-semibold">
                    Amount:{" "}
                    <span className="font-mono font-black text-emerald-700 text-sm">
                      ₱{Number(sub.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                  </p>
                  {sub.notes && <p className="text-[11px] text-slate-500 italic">&quot;{sub.notes}&quot;</p>}
                  <p className="text-[10px] text-slate-400">
                    Uploaded {new Date(sub.createdAt).toLocaleString()}
                    {sub.reviewRemarks ? ` • ${sub.reviewRemarks}` : ""}
                  </p>
                </div>
              </div>

              {sub.status === "PENDING" && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Official Receipt (OR#) *"
                    value={orMap[sub.id] || ""}
                    onChange={(e) => setOrMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-xs font-mono w-full sm:w-40"
                  />
                  <input
                    type="text"
                    placeholder="Remarks (optional)"
                    value={remarkMap[sub.id] || ""}
                    onChange={(e) => setRemarkMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-xs w-full sm:w-36"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => handleDecision(sub, "APPROVED")}
                      className="flex-1 sm:flex-none h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Approve &amp; Post
                    </button>
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => handleDecision(sub, "REJECTED")}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      ✕ Reject
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 bg-slate-900/80 z-50 flex flex-col items-center justify-center p-4 gap-3 cursor-pointer"
        >
          <img
            src={previewImg}
            alt="Full receipt preview"
            className="max-h-[82dvh] max-w-[92vw] rounded-2xl shadow-2xl border-2 border-white bg-white object-contain"
          />
          <span className="px-4 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold">
            Tap anywhere to close preview
          </span>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmApproval)}
        eyebrow="Payment Verification"
        title="Confirm & Post Payment"
        description="Confirm that the uploaded payment proof is verified and post this payment to the member's loan account."
        details={
          confirmApproval
            ? [
                { label: "Borrower", value: confirmApproval.sub.employee?.fullName || "Member" },
                { label: "Payment Method", value: confirmApproval.sub.paymentMethod || "GCash" },
                { label: "Official Receipt (OR#)", value: confirmApproval.receiptNumber },
                {
                  label: "Amount to Post",
                  value: `₱${Number(confirmApproval.sub.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
                  highlight: true,
                },
              ]
            : []
        }
        confirmLabel="Approve & Post Payment"
        tone="emerald"
        busy={Boolean(busyId)}
        onCancel={() => setConfirmApproval(null)}
        onConfirm={() => {
          if (!confirmApproval) return;
          executeDecision(confirmApproval.sub, "APPROVED", confirmApproval.receiptNumber);
        }}
      />

      <AlertModal
        open={Boolean(error || feedback)}
        variant={error ? "error" : "success"}
        title={error ? "Verification Notice" : "Payment Proof Updated"}
        message={error || feedback}
        onClose={() => {
          const approvedSuccess = Boolean(feedback && feedback.includes("OR #"));
          setError("");
          setFeedback("");
          if (approvedSuccess && onApproved) onApproved();
        }}
      />
    </div>
  );
}
