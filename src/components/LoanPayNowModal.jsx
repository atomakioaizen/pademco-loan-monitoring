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

  const [payTab, setPayTab] = useState("ONLINE"); // "ONLINE" | "WALKIN"
  const [paymentMethod, setPaymentMethod] = useState(() => (!hasGcash && hasBank ? "BANK_TRANSFER" : "GCASH"));
  const [proofImage, setProofImage] = useState(null);
  const [fileName, setFileName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedField, setCopiedField] = useState("");
  const [zoomQrSrc, setZoomQrSrc] = useState("");

  if (!booking || !loan) return null;

  const selectedChannelReady = paymentMethod === "GCASH" ? hasGcash : hasBank;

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
    if (!selectedChannelReady) {
      setErrorMsg(
        `Official ${paymentMethod === "GCASH" ? "GCash" : "Bank Transfer"} details have not been set by the Cashier yet. Please pay over the counter.`
      );
      return;
    }
    if (!proofImage) {
      setErrorMsg("Please attach your payment receipt screenshot before submitting.");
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
          paymentMethod,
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
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto no-print">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Clean Institutional White Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">Loan Settlement</h3>
            <p className="text-xs text-slate-500">
              Booking Reference: <span className="font-mono font-semibold text-slate-700">{booking.referenceNumber}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0 ml-2"
            aria-label="Close payment modal"
          >
            ✕
          </button>
        </div>

        {/* Short, Clear Security Advisory Notice */}
        <div className="px-6 py-2.5 bg-amber-50/90 border-b border-amber-200/80 text-[11px] text-amber-950 leading-snug shrink-0">
          <strong className="font-semibold">Security Advisory:</strong> Over-the-counter settlement at the PADEMCO Cashier is strongly recommended. Use online transfer only when walk-in payment is unavailable to help safeguard against unauthorized transactions.
        </div>

        {/* Auto-Loaded Loan Details */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <p className="font-bold text-slate-900 text-sm truncate">{booking.destination}</p>
            <p className="text-xs text-slate-500">
              {booking.airline?.name || "Airline"} • Due:{" "}
              {new Date(loan.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              {breakdown?.isOverdue && (
                <span className="text-rose-700 font-semibold"> • {breakdown.monthsDelayed} mo(s) overdue</span>
              )}
            </p>
          </div>
          <div className="sm:text-right shrink-0 flex sm:block items-baseline justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
              Amount Due
            </span>
            <div>
              <span className="text-xl font-bold font-mono text-slate-900 block leading-tight">
                {formatPeso(exactDue)}
              </span>
              {breakdown?.isOverdue && breakdown.totalPenalty > 0 && (
                <span className="text-[10px] font-semibold text-rose-600 block">
                  Includes {formatPeso(breakdown.totalPenalty)} penalty
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Method Tabs */}
        <div className="px-6 pt-4 shrink-0">
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setPayTab("ONLINE")}
              className={`h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                payTab === "ONLINE" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Online Transfer
            </button>
            <button
              type="button"
              onClick={() => setPayTab("WALKIN")}
              className={`h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                payTab === "WALKIN" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Over-the-Counter (Cashier)
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 text-xs">
          {payTab === "ONLINE" ? (
            <form onSubmit={handleSubmitScreenshot} className="space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Payment Channel
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "GCASH", label: "GCash" },
                    { id: "BANK_TRANSFER", label: "Bank Transfer" },
                  ].map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setPaymentMethod(ch.id)}
                      className={`h-10 rounded-xl border font-semibold text-xs transition-colors cursor-pointer ${
                        paymentMethod === ch.id
                          ? "border-primary bg-blue-50 text-primary"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cashier Official Receiving Details */}
              {paymentMethod === "GCASH" ? (
                hasGcash ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        Official Cashier GCash Details
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Verified by Cashier
                      </span>
                    </div>
                    <div className="bg-white rounded-xl border border-blue-100 p-3 space-y-2">
                      {liveAccounts.gcashName && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Account Name:</span>
                          <span className="font-bold text-slate-900 text-right">
                            {liveAccounts.gcashName}
                          </span>
                        </div>
                      )}
                      {liveAccounts.gcashNumber && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">GCash Number:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 text-sm">
                              {liveAccounts.gcashNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(liveAccounts.gcashNumber, "gcash")}
                              className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                            >
                              {copiedField === "gcash" ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    {liveAccounts.gcashQr && (
                      <div className="text-center space-y-1.5 pt-1">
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
                        <span className="block text-[10px] text-slate-500">
                          Scan QR or tap to enlarge
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
                    <strong className="text-slate-800 block mb-0.5">GCash Details Not Yet Configured</strong>
                    The PADEMCO Cashier has not published an official GCash number yet. Please select{" "}
                    <strong>Bank Transfer</strong> or settle <strong>Over-the-Counter</strong>.
                  </div>
                )
              ) : hasBank ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                      Official Cashier Bank Details
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      Verified by Cashier
                    </span>
                  </div>
                  <div className="bg-white rounded-xl border border-blue-100 p-3 space-y-2">
                    {liveAccounts.bankName && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Bank:</span>
                        <span className="font-bold text-slate-900 text-right">
                          {liveAccounts.bankName}
                        </span>
                      </div>
                    )}
                    {liveAccounts.bankAccountName && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Account Name:</span>
                        <span className="font-semibold text-slate-800 text-right">
                          {liveAccounts.bankAccountName}
                        </span>
                      </div>
                    )}
                    {liveAccounts.bankAccountNumber && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Account Number:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-sm">
                            {liveAccounts.bankAccountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(liveAccounts.bankAccountNumber, "bank")}
                            className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {copiedField === "bank" ? "Copied" : "Copy"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {liveAccounts.bankQr && (
                    <div className="text-center space-y-1.5 pt-1">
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
                      <span className="block text-[10px] text-slate-500">
                        Scan QR or tap to enlarge
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-800 block mb-0.5">Bank Details Not Yet Configured</strong>
                  The PADEMCO Cashier has not published official bank transfer details yet. Please select{" "}
                  <strong>GCash</strong> or settle <strong>Over-the-Counter</strong>.
                </div>
              )}

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Payment Receipt Screenshot *
                </span>
                <label className="block rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100/70 transition-colors p-5 text-center cursor-pointer">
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
                        className="mx-auto max-h-52 rounded-lg border border-slate-200 object-contain bg-white"
                      />
                      <p className="text-xs font-semibold text-emerald-700">
                        Receipt attached{fileName ? ` (${fileName})` : ""}
                      </p>
                      <span className="inline-block px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600">
                        Replace Image
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 py-2">
                      <p className="text-sm font-semibold text-primary">
                        Upload Receipt Image
                      </p>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto">
                        Your account details, booking reference ({booking.referenceNumber}), and exact amount ({formatPeso(exactDue)}) are linked automatically.
                      </p>
                    </div>
                  )}
                </label>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Verification Policy:</strong> Your loan balance will be updated only after the PADEMCO Cashier verifies the submitted receipt and issues an Official Receipt (OR).
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !proofImage || !selectedChannelReady}
                  className="h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white font-semibold shadow-xs cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit Payment Proof"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <p className="font-bold text-slate-900 text-sm">Over-the-Counter Cash Settlement</p>
                <ol className="space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
                  <li>Proceed to the PADEMCO Cashier counter.</li>
                  <li>Present your name and settle the amount for this specific flight loan.</li>
                  <li>Upon payment confirmation by the Cashier, your account and Official Receipt will update immediately.</li>
                </ol>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Member:</span>
                    <span className="font-semibold text-slate-900 text-right">{employee?.fullName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Booking Reference:</span>
                    <span className="font-mono font-bold text-primary">{booking.referenceNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Route:</span>
                    <span className="font-semibold text-slate-800 text-right">{booking.destination}</span>
                  </div>
                  <div className="flex justify-between items-baseline gap-2 pt-2 border-t border-slate-100">
                    <span className="font-semibold text-slate-700">Total Settlement:</span>
                    <span className="font-mono font-bold text-emerald-700 text-sm">{formatPeso(exactDue)}</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Office Address: DENR PENRO Palawan Compound, Sta. Monica, Puerto Princesa City
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          )}
        </div>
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
