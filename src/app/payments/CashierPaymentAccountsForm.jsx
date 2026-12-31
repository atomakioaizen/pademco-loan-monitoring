"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import AlertModal from "@/components/AlertModal";

function compressQrImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 560;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function hasSavedDetails(acc) {
  return Boolean(acc?.gcashNumber || acc?.gcashQr || acc?.bankAccountNumber || acc?.bankQr);
}

export default function CashierPaymentAccountsForm({
  initialAccounts = {},
  saveAction,
}) {
  const router = useRouter();
  const [savedAccounts, setSavedAccounts] = useState(initialAccounts);
  const [isEditing, setIsEditing] = useState(() => !hasSavedDetails(initialAccounts));

  const [gcashName, setGcashName] = useState(initialAccounts.gcashName || "");
  const [gcashNumber, setGcashNumber] = useState(initialAccounts.gcashNumber || "");
  const [gcashQr, setGcashQr] = useState(initialAccounts.gcashQr || "");

  const [bankName, setBankName] = useState(initialAccounts.bankName || "");
  const [bankAccountName, setBankAccountName] = useState(initialAccounts.bankAccountName || "");
  const [bankAccountNumber, setBankAccountNumber] = useState(initialAccounts.bankAccountNumber || "");
  const [bankQr, setBankQr] = useState(initialAccounts.bankQr || "");

  const [alertState, setAlertState] = useState({ open: false, variant: "info", title: "", message: "" });
  const [isPending, startTransition] = useTransition();

  function openEditMode() {
    setGcashName(savedAccounts.gcashName || "");
    setGcashNumber(savedAccounts.gcashNumber || "");
    setGcashQr(savedAccounts.gcashQr || "");
    setBankName(savedAccounts.bankName || "");
    setBankAccountName(savedAccounts.bankAccountName || "");
    setBankAccountNumber(savedAccounts.bankAccountNumber || "");
    setBankQr(savedAccounts.bankQr || "");
    setIsEditing(true);
  }

  async function handleQrUpload(file, setter) {
    if (!file) return;
    try {
      const dataUrl = await compressQrImage(file);
      if (dataUrl.length > 420_000) {
        setAlertState({
          open: true,
          variant: "error",
          title: "Image Too Large",
          message: "Please choose a smaller QR code image (JPG or PNG).",
        });
        return;
      }
      setter(dataUrl);
    } catch {
      setAlertState({
        open: true,
        variant: "error",
        title: "Invalid Image",
        message: "Unable to read the selected QR image. Please upload a valid JPG or PNG file.",
      });
    }
  }

  function handleSubmit(e) {
    e.preventDefault();

    const cleanGcashNum = gcashNumber.trim();
    const cleanGcashName = gcashName.trim();
    const cleanBankName = bankName.trim();
    const cleanBankAccName = bankAccountName.trim();
    const cleanBankAccNum = bankAccountNumber.trim();

    if (cleanGcashNum && !cleanGcashName) {
      setAlertState({
        open: true,
        variant: "error",
        title: "GCash Account Name Required",
        message: "Please enter the GCash Account Name alongside your GCash Number.",
      });
      return;
    }

    if ((cleanBankAccNum || cleanBankName) && (!cleanBankName || !cleanBankAccName || !cleanBankAccNum)) {
      setAlertState({
        open: true,
        variant: "error",
        title: "Incomplete Bank Details",
        message: "Please complete Bank Name, Account Name, and Account Number when enabling Bank Transfer.",
      });
      return;
    }

    const fd = new FormData();
    fd.set("gcashName", cleanGcashName);
    fd.set("gcashNumber", cleanGcashNum);
    fd.set("gcashQr", gcashQr || "");
    fd.set("bankName", cleanBankName);
    fd.set("bankAccountName", cleanBankAccName);
    fd.set("bankAccountNumber", cleanBankAccNum);
    fd.set("bankQr", bankQr || "");

    startTransition(async () => {
      try {
        const res = await saveAction(fd);
        if (res?.error) {
          setAlertState({
            open: true,
            variant: "error",
            title: "Unable to Save Accounts",
            message: res.error,
          });
          return;
        }
        const nextAccounts = res?.accounts || {
          gcashName: cleanGcashName,
          gcashNumber: cleanGcashNum,
          gcashQr: gcashQr || "",
          bankName: cleanBankName,
          bankAccountName: cleanBankAccName,
          bankAccountNumber: cleanBankAccNum,
          bankQr: bankQr || "",
          updatedBy: savedAccounts.updatedBy || "Cashier",
          updatedAt: new Date().toISOString(),
        };
        setSavedAccounts(nextAccounts);
        setIsEditing(!hasSavedDetails(nextAccounts));
        setAlertState({
          open: true,
          variant: "success",
          title: "Receiving Accounts Published",
          message:
            "Your official GCash and Bank receiving details have been saved and are now live in the Member Loan Settlement portal.",
        });
        router.refresh();
      } catch {
        setAlertState({
          open: true,
          variant: "error",
          title: "Save Failed",
          message: "Failed to save payment receiving details. Please try again.",
        });
      }
    });
  }

  const published = hasSavedDetails(savedAccounts);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700">
              Cashier-Only Control
            </span>
            {published && !isEditing && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                Active &amp; Live
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-slate-900 mt-1.5">
            Online Payment Receiving Accounts
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Official GCash and Bank receiving details shown to members inside Loan Settlement when walk-in payment is unavailable.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          {savedAccounts.updatedAt && (
            <div className="text-left sm:text-right text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
              <span className="block font-semibold text-slate-700">
                Updated by {savedAccounts.updatedBy || "Cashier"}
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {new Date(savedAccounts.updatedAt).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          )}
          {published && !isEditing && (
            <button
              type="button"
              onClick={openEditMode}
              className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              Edit Details
            </button>
          )}
        </div>
      </div>

      {/* CLEAN PUBLISHED SUMMARY VIEW (Shown immediately after saving so Cashier clearly sees live details) */}
      {published && !isEditing ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Published GCash Card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
              <h4 className="text-sm font-bold text-slate-900">GCash Receiving Account</h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  savedAccounts.gcashNumber || savedAccounts.gcashQr
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
              >
                {savedAccounts.gcashNumber || savedAccounts.gcashQr ? "Published" : "Not Set"}
              </span>
            </div>

            {savedAccounts.gcashNumber || savedAccounts.gcashQr ? (
              <div className="space-y-3 text-sm">
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 font-medium">Account Name</span>
                    <span className="font-bold text-slate-900 text-right">
                      {savedAccounts.gcashName || "—"}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 font-medium">GCash Number</span>
                    <span className="font-mono font-bold text-primary text-right">
                      {savedAccounts.gcashNumber || "—"}
                    </span>
                  </div>
                </div>
                {savedAccounts.gcashQr && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-center">
                    <img
                      src={savedAccounts.gcashQr}
                      alt="Published GCash QR"
                      className="mx-auto max-h-44 rounded-lg border border-slate-100 object-contain"
                    />
                    <span className="block text-[11px] text-slate-500 mt-1.5">
                      Uploaded GCash QR Code
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-4">
                No GCash number configured. Click <strong>Edit Details</strong> to add one.
              </p>
            )}
          </div>

          {/* Published Bank Card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
              <h4 className="text-sm font-bold text-slate-900">Bank Transfer Receiving Account</h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  savedAccounts.bankAccountNumber || savedAccounts.bankQr
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
              >
                {savedAccounts.bankAccountNumber || savedAccounts.bankQr ? "Published" : "Not Set"}
              </span>
            </div>

            {savedAccounts.bankAccountNumber || savedAccounts.bankQr ? (
              <div className="space-y-3 text-sm">
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 font-medium">Bank Name</span>
                    <span className="font-bold text-slate-900 text-right">
                      {savedAccounts.bankName || "—"}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 font-medium">Account Name</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {savedAccounts.bankAccountName || "—"}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 font-medium">Account Number</span>
                    <span className="font-mono font-bold text-primary text-right">
                      {savedAccounts.bankAccountNumber || "—"}
                    </span>
                  </div>
                </div>
                {savedAccounts.bankQr && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-center">
                    <img
                      src={savedAccounts.bankQr}
                      alt="Published Bank QR"
                      className="mx-auto max-h-44 rounded-lg border border-slate-100 object-contain"
                    />
                    <span className="block text-[11px] text-slate-500 mt-1.5">
                      Uploaded Bank QR Code
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-4">
                No bank account configured. Click <strong>Edit Details</strong> to add one.
              </p>
            )}
          </div>
        </div>
      ) : (
        /* EDIT MODE FORM */
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Card 1: GCash Details */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-4">
              <div className="border-b border-slate-200/70 pb-3">
                <h4 className="text-sm font-bold text-slate-900">GCash Receiving Account</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shown to borrowers when they choose GCash inside Loan Settlement.
                </p>
              </div>

              <div>
                <label htmlFor="cashier-gcash-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GCash Account Name
                </label>
                <input
                  id="cashier-gcash-name"
                  type="text"
                  autoComplete="off"
                  value={gcashName}
                  onChange={(e) => setGcashName(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., PADEMCO / Cashier Full Name"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label htmlFor="cashier-gcash-number" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GCash Mobile Number
                </label>
                <input
                  id="cashier-gcash-number"
                  type="text"
                  autoComplete="off"
                  value={gcashNumber}
                  onChange={(e) => setGcashNumber(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., 0917 123 4567"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono font-semibold text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GCash QR Code Image <span className="font-normal text-slate-400">(Optional)</span>
                </span>
                {gcashQr ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col items-center gap-3">
                    <img
                      src={gcashQr}
                      alt="Cashier GCash QR Code"
                      className="max-h-48 rounded-lg border border-slate-200 object-contain"
                    />
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                        Replace QR
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleQrUpload(e.target.files?.[0], setGcashQr)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setGcashQr("")}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="block rounded-xl border-2 border-dashed border-slate-300 bg-white hover:bg-slate-50 transition-colors p-4 text-center cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleQrUpload(e.target.files?.[0], setGcashQr)}
                    />
                    <span className="block text-xs font-semibold text-primary">Upload GCash QR Code</span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">JPG or PNG image</span>
                  </label>
                )}
              </div>
            </div>

            {/* Card 2: Bank Transfer Details */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-4">
              <div className="border-b border-slate-200/70 pb-3">
                <h4 className="text-sm font-bold text-slate-900">Bank Transfer Receiving Account</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shown to borrowers when they choose Bank Transfer inside Loan Settlement.
                </p>
              </div>

              <div>
                <label htmlFor="cashier-bank-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank Name
                </label>
                <input
                  id="cashier-bank-name"
                  type="text"
                  autoComplete="off"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., LandBank of the Philippines / BPI / BDO"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label htmlFor="cashier-bank-acc-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank Account Name
                </label>
                <input
                  id="cashier-bank-acc-name"
                  type="text"
                  autoComplete="off"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., PADEMCO Multi-Purpose Cooperative"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <label htmlFor="cashier-bank-acc-num" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank Account Number
                </label>
                <input
                  id="cashier-bank-acc-num"
                  type="text"
                  autoComplete="off"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., 1234-5678-90"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono font-semibold text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bank QR Code Image <span className="font-normal text-slate-400">(Optional)</span>
                </span>
                {bankQr ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col items-center gap-3">
                    <img
                      src={bankQr}
                      alt="Cashier Bank QR Code"
                      className="max-h-48 rounded-lg border border-slate-200 object-contain"
                    />
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                        Replace QR
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleQrUpload(e.target.files?.[0], setBankQr)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setBankQr("")}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="block rounded-xl border-2 border-dashed border-slate-300 bg-white hover:bg-slate-50 transition-colors p-4 text-center cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleQrUpload(e.target.files?.[0], setBankQr)}
                    />
                    <span className="block text-xs font-semibold text-primary">Upload Bank QR Code</span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">JPG or PNG image</span>
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              All changes are audit-logged and take effect immediately on the Member Loan Settlement window.
            </p>
            <div className="flex items-center gap-2.5 shrink-0">
              {published && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setIsEditing(false)}
                  className="h-11 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isPending}
                className="h-11 px-6 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                {isPending ? "Saving Accounts..." : "Save Receiving Details"}
              </button>
            </div>
          </div>
        </form>
      )}

      <AlertModal
        open={alertState.open}
        variant={alertState.variant}
        title={alertState.title}
        message={alertState.message}
        onClose={() => setAlertState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
