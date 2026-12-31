"use client";

import React, { useState, useEffect } from "react";
import AlertModal from "./AlertModal";

function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 960;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.74));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function LoanPayNowModal({
  booking,
  breakdown,
  employee,
  cashierPaymentAccounts = {},
  onClose,
  onSuccess,
}) {
  const loan = booking?.loan;
  const exactDue = Math.round((breakdown?.grandTotal ?? loan?.remainingBalance ?? 0) * 100) / 100;

  const [liveAccounts, setLiveAccounts] = useState(cashierPaymentAccounts || {});

  // Always fetch fresh Cashier GCash & Bank details when modal opens (no manual page refresh needed!)
  useEffect(() => {
    let active = true;
    fetch("/api/payment-accounts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.success && json.accounts) {
          setLiveAccounts(json.accounts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const hasGcash = Boolean(liveAccounts?.gcashNumber || liveAccounts?.gcashQr);
  const hasBank = Boolean(liveAccounts?.bankAccountNumber || liveAccounts?.bankQr);

  // Single-level payment method selector: "GCASH" | "BANK_TRANSFER" | "WALKIN"
  const [selectedMode, setSelectedMode] = useState(() =>
    !hasGcash && hasBank ? "BANK_TRANSFER" : "GCASH"
  );
  const [proofImage, setProofImage] = useState(null);
  const [fileName, setFileName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedField, setCopiedField] = useState("");
  const [zoomQrSrc, setZoomQrSrc] = useState("");

  if (!booking || !loan) return null;

  const isOnlineMode = selectedMode === "GCASH" || selectedMode === "BANK_TRANSFER";
  const selectedChannelReady =
    selectedMode === "GCASH" ? hasGcash : selectedMode === "BANK_TRANSFER" ? hasBank : true;

  function handleCopyText(text, fieldKey) {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedField(fieldKey);
      setTimeout(() => setCopiedField(""), 1800);
    }).catch(() => {});
  }

  const formatPeso = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  async function handleFileChange(e) {
    setErrorMsg("");
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setProofImage(dataUrl);
      setFileName(file.name);
    } catch {
      setErrorMsg("Unable to read receipt image. Please upload a valid JPG or PNG file.");
    }
  }

  async function handleSubmitScreenshot(e) {
    e.preventDefault();
    setErrorMsg("");
    if (!isOnlineMode) return;
    if (!selectedChannelReady) {
      setErrorMsg(
        `Official ${selectedMode === "GCASH" ? "GCash" : "Bank Transfer"} details have not been set by the Cashier yet. Please pay Walk-in at the Cashier.`
      );
      return;
    }
    if (!proofImage) {
      setErrorMsg("Please attach your payment receipt photo before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/payment-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanId: loan.id,
          amount: exactDue,
          paymentMethod: selectedMode,
          proofImage,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || "Unable to submit payment proof.");
        return;
      }
      onSuccess(json.submission);
    } catch {
      setErrorMsg("Network error submitting payment proof. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Compact Pinned Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-slate-900 leading-tight">Pay Loan</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Booking Ref:{" "}
              <span className="font-mono font-semibold text-slate-700">
                {booking.referenceNumber}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
            aria-label="Close payment modal"
          >
            ✕
          </button>
        </div>

        {/* Compact Pinned Amount Summary (Always Visible While Scrolling) */}
        <div className="px-5 py-3 bg-slate-50 border-y border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="font-bold text-slate-900 text-sm truncate">{booking.destination}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {booking.airline?.name || "Airline"} • Due{" "}
              {new Date(loan.dueDate).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
              {breakdown?.isOverdue && (
                <span className="text-rose-700 font-semibold">
                  {" "}
                  • {breakdown.monthsDelayed}m overdue
                </span>
              )}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-lg sm:text-xl font-bold font-mono text-slate-900 block leading-tight">
              {formatPeso(exactDue)}
            </span>
            {breakdown?.isOverdue && breakdown.totalPenalty > 0 ? (
              <span className="text-[11px] font-medium text-rose-600 block mt-0.5">
                incl. {formatPeso(breakdown.totalPenalty)} penalty
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 block mt-0.5">Amount Due</span>
            )}
          </div>
        </div>

        {/* Scrollable Content + Sticky Bottom Action Bar */}
        <form
          onSubmit={handleSubmitScreenshot}
          className="flex-1 flex flex-col min-h-0 overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* Short, Clear Security Note */}
            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed">
              <strong className="font-semibold">Security Notice:</strong> Walk-in payment at the
              PADEMCO Cashier is strongly recommended. Use online transfer only when walk-in is
              unavailable.
            </div>

            {/* Single-Row Payment Method Selector (No Nested Sub-Tabs) */}
            <div>
              <span className="block text-xs font-semibold text-slate-500 mb-1.5">
                Choose how to pay
              </span>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                {[
                  { id: "GCASH", label: "GCash" },
                  { id: "BANK_TRANSFER", label: "Bank" },
                  { id: "WALKIN", label: "Walk-in" },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSelectedMode(mode.id)}
                    className={`h-10 rounded-lg text-sm transition-colors cursor-pointer ${
                      selectedMode === mode.id
                        ? "bg-white text-slate-900 font-bold shadow-xs"
                        : "text-slate-600 font-medium hover:text-slate-900"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {isOnlineMode ? (
              <div className="space-y-4">
                {/* STEP 1: Official Receiving Details */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span className="h-6 w-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      Send {formatPeso(exactDue)} via{" "}
                      {selectedMode === "GCASH" ? "GCash" : "Bank Transfer"}
                    </span>
                  </div>

                  {selectedMode === "GCASH" ? (
                    hasGcash ? (
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
                        {liveAccounts.gcashName && (
                          <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                            <span className="text-slate-500">Account Name</span>
                            <span className="font-semibold text-slate-900 text-right">
                              {liveAccounts.gcashName}
                            </span>
                          </div>
                        )}
                        {liveAccounts.gcashNumber && (
                          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
                            <span className="text-slate-500">GCash Number</span>
                            <div className="flex items-center gap-2 ml-auto">
                              <span className="font-mono font-bold text-base text-slate-900 tracking-wide break-all">
                                {liveAccounts.gcashNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyText(liveAccounts.gcashNumber, "gcash")}
                                className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                                  copiedField === "gcash"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                    : "border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800"
                                }`}
                              >
                                {copiedField === "gcash" ? "Copied" : "Copy"}
                              </button>
                            </div>
                          </div>
                        )}
                        {liveAccounts.gcashQr && (
                          <div className="p-4 text-center space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setZoomQrSrc(liveAccounts.gcashQr)}
                              className="inline-block rounded-xl border border-slate-200 bg-white p-2 hover:border-primary transition-colors cursor-pointer"
                              title="Tap to enlarge QR code"
                            >
                              <img
                                src={liveAccounts.gcashQr}
                                alt="Official Cashier GCash QR"
                                className="h-36 w-36 object-contain"
                              />
                            </button>
                            <span className="block text-xs text-slate-500">
                              Scan QR or tap to enlarge
                            </span>
                          </div>
                        )}
                        <div className="px-4 py-2 bg-slate-50/70 flex items-center justify-between text-xs">
                          <span className="text-slate-500">Official PADEMCO Cashier account</span>
                          <span className="font-semibold text-emerald-700">Verified</span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 leading-relaxed">
                        <strong className="text-slate-900 block mb-0.5">
                          GCash Not Available Yet
                        </strong>
                        The Cashier has not set an official GCash number yet. Please select{" "}
                        <strong>Bank</strong> or pay <strong>Walk-in</strong>.
                      </div>
                    )
                  ) : hasBank ? (
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
                      {liveAccounts.bankName && (
                        <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                          <span className="text-slate-500">Bank</span>
                          <span className="font-semibold text-slate-900 text-right">
                            {liveAccounts.bankName}
                          </span>
                        </div>
                      )}
                      {liveAccounts.bankAccountName && (
                        <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                          <span className="text-slate-500">Account Name</span>
                          <span className="font-semibold text-slate-900 text-right">
                            {liveAccounts.bankAccountName}
                          </span>
                        </div>
                      )}
                      {liveAccounts.bankAccountNumber && (
                        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
                          <span className="text-slate-500">Account Number</span>
                          <div className="flex items-center gap-2 ml-auto">
                            <span className="font-mono font-bold text-base text-slate-900 tracking-wide break-all">
                              {liveAccounts.bankAccountNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(liveAccounts.bankAccountNumber, "bank")}
                              className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                                copiedField === "bank"
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                  : "border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800"
                              }`}
                            >
                              {copiedField === "bank" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      )}
                      {liveAccounts.bankQr && (
                        <div className="p-4 text-center space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setZoomQrSrc(liveAccounts.bankQr)}
                            className="inline-block rounded-xl border border-slate-200 bg-white p-2 hover:border-primary transition-colors cursor-pointer"
                            title="Tap to enlarge QR code"
                          >
                            <img
                              src={liveAccounts.bankQr}
                              alt="Official Cashier Bank QR"
                              className="h-36 w-36 object-contain"
                            />
                          </button>
                          <span className="block text-xs text-slate-500">
                            Scan QR or tap to enlarge
                          </span>
                        </div>
                      )}
                      <div className="px-4 py-2 bg-slate-50/70 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Official PADEMCO Cashier account</span>
                        <span className="font-semibold text-emerald-700">Verified</span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 leading-relaxed">
                      <strong className="text-slate-900 block mb-0.5">
                        Bank Transfer Not Available Yet
                      </strong>
                      The Cashier has not set official bank details yet. Please select{" "}
                      <strong>GCash</strong> or pay <strong>Walk-in</strong>.
                    </div>
                  )}
                </div>

                {/* STEP 2: Upload Receipt Photo */}
                {selectedChannelReady && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <span className="h-6 w-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        Upload your receipt screenshot
                      </span>
                    </div>

                    <label className="block rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 transition-colors p-4 text-center cursor-pointer">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      {proofImage ? (
                        <div className="space-y-2.5">
                          <img
                            src={proofImage}
                            alt="Attached payment receipt"
                            className="mx-auto max-h-48 rounded-lg border border-slate-200 object-contain bg-white"
                          />
                          <div className="flex items-center justify-center gap-2">
                            <span className="text-xs font-semibold text-emerald-700 truncate max-w-[200px]">
                              Receipt attached{fileName ? ` (${fileName})` : ""}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 shrink-0">
                              Change Photo
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 py-2">
                          <svg
                            className="w-7 h-7 mx-auto text-primary"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.8}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                            />
                          </svg>
                          <p className="text-sm font-bold text-primary">
                            Tap to Choose Receipt Photo
                          </p>
                          <p className="text-xs text-slate-500">
                            Ref {booking.referenceNumber} &amp; {formatPeso(exactDue)} are linked
                            automatically.
                          </p>
                        </div>
                      )}
                    </label>
                  </div>
                )}

                <p className="text-xs text-slate-500 leading-relaxed">
                  Your loan balance will update once the PADEMCO Cashier verifies your receipt and
                  issues an Official Receipt (OR).
                </p>
              </div>
            ) : (
              /* WALK-IN CASHIER SETTLEMENT */
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
                <div className="p-4 space-y-2.5">
                  <p className="font-bold text-slate-900 text-sm">
                    Pay Over-the-Counter at Cashier
                  </p>
                  <ol className="space-y-1.5 text-sm text-slate-600 list-decimal list-inside leading-relaxed">
                    <li>Proceed to the PADEMCO Cashier counter.</li>
                    <li>
                      Present your name and Ref{" "}
                      <strong className="font-mono text-slate-900">
                        {booking.referenceNumber}
                      </strong>{" "}
                      to settle{" "}
                      <strong className="font-mono text-slate-900">{formatPeso(exactDue)}</strong>.
                    </li>
                    <li>
                      Your balance and Official Receipt (OR) update immediately once recorded.
                    </li>
                  </ol>
                </div>

                <div className="px-4 py-3 space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Member</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {employee?.fullName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Booking Ref</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {booking.referenceNumber}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Route</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {booking.destination}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline gap-3 pt-2 border-t border-slate-100">
                    <span className="font-bold text-slate-900">Total to Pay</span>
                    <span className="font-mono font-bold text-slate-900 text-base">
                      {formatPeso(exactDue)}
                    </span>
                  </div>
                </div>

                <div className="px-4 py-2.5 bg-slate-50/70 text-xs text-slate-500">
                  Office: DENR PENRO Palawan Compound, Sta. Monica, Puerto Princesa City
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Footer — Always Visible, Never Cut Off */}
          <div className="px-5 py-3.5 border-t border-slate-200 bg-white shrink-0">
            {isOnlineMode ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !proofImage || !selectedChannelReady}
                  className="flex-1 h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-sm font-semibold shadow-xs cursor-pointer transition-colors"
                >
                  {submitting ? "Submitting..." : "Submit Payment Proof"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </form>
      </div>

      <AlertModal
        open={Boolean(errorMsg)}
        variant="error"
        title="Unable to Submit Proof"
        message={errorMsg}
        onClose={() => setErrorMsg("")}
      />

      {zoomQrSrc && (
        <div
          className="fixed inset-0 z-[120] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomQrSrc("")}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-sm w-full space-y-3 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={zoomQrSrc}
              alt="Enlarged Official Cashier QR Code"
              className="mx-auto max-h-[65vh] w-auto object-contain rounded-xl border border-slate-200"
            />
            <button
              type="button"
              onClick={() => setZoomQrSrc("")}
              className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Close QR
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
