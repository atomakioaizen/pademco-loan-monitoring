"use client";

import React, { useState, useEffect } from "react";

function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function BorrowerGcashUploadCard({ activeLoans = [] }) {
  const [open, setOpen] = useState(false);
  const [submissions, setSubmissions] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("GCASH");
  const [selectedLoanId, setSelectedLoanId] = useState("");
  const [amount, setAmount] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [proofImage, setProofImage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/payment-submissions")
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setSubmissions(d.submissions || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleFileChange(file) {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setProofImage(dataUrl);
    } catch {
      setError("Could not read screenshot image. Please try another photo.");
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/payment-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanId: selectedLoanId || null,
          amount: parseFloat(amount || "0"),
          paymentMethod,
          referenceNumber,
          notes,
          proofImage: proofImage || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to submit payment proof.");
      } else {
        setSuccess("✅ Payment proof sent to PADEMCO Cashier for verification!");
        setSubmissions((prev) => [json.submission, ...prev]);
        setAmount("");
        setReferenceNumber("");
        setNotes("");
        setProofImage("");
        setSelectedLoanId("");
      }
    } catch {
      setError("Network error while submitting payment proof.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest">
            📱 Online Payment Proof Submission
          </span>
          <h3 className="text-base font-black text-slate-800 mt-0.5">
            Pay via GCash / Bank Transfer
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Already transferred your payment to PADEMCO&apos;s GCash or Bank account? Upload your receipt screenshot so the Cashier can verify and issue your Official Receipt (OR).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setError("");
            setSuccess("");
          }}
          className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-black shadow-sm cursor-pointer shrink-0"
        >
          {open ? "Close Form" : "📱 Submit Payment Proof"}
        </button>
      </div>

      {open && (
        <form onSubmit={handleSubmit} className="pt-4 border-t border-slate-100 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              ⚠️ {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {success}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Payment Channel
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-800 bg-white"
              >
                <option value="GCASH">GCash Transfer</option>
                <option value="BANK_TRANSFER">Bank Transfer (LandBank / BDO)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Apply To Loan (Optional)
              </label>
              <select
                value={selectedLoanId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedLoanId(id);
                  const found = activeLoans.find((l) => l.id === id);
                  if (found) setAmount(String(found.remainingBalance));
                }}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 bg-white"
              >
                <option value="">General 2027 System Loan Payment</option>
                {activeLoans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.booking?.referenceNumber} — ₱{l.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Amount Sent (₱)
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 2660.00"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                GCash / Bank Reference Number
              </label>
              <input
                type="text"
                required
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. 902348123456"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Upload Receipt Screenshot
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
              />
              {proofImage && (
                <img
                  src={proofImage}
                  alt="Receipt preview"
                  className="mt-2 h-28 rounded-xl border border-slate-200 object-contain bg-slate-50"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Notes (Optional)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Paid via GCash for Manila flight..."
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Send Proof to Cashier →"}
            </button>
          </div>
        </form>
      )}

      {submissions.length > 0 && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <span className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">
            Your Recent Online Payment Submissions
          </span>
          <div className="space-y-1.5">
            {submissions.slice(0, 5).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-800">{s.paymentMethod}</span>
                  <span className="text-slate-400 mx-1.5">•</span>
                  <span className="font-mono text-slate-600">Ref: {s.referenceNumber}</span>
                  {s.reviewRemarks && (
                    <span className="block text-[10px] text-slate-500 mt-0.5">{s.reviewRemarks}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-black text-slate-800">
                    ₱{Number(s.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      s.status === "APPROVED"
                        ? "bg-emerald-100 text-emerald-800"
                        : s.status === "REJECTED"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
