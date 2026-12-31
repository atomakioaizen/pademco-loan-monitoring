"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import AlertModal from "@/components/AlertModal";

function BorrowerCombobox({ borrowers, value, onChange, placeholder = "Search or select borrower name..." }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef(null);

  const selectedBorrower = borrowers.find((b) => b.employeeId === value);

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = borrowers.filter((b) => {
    const term = search.toLowerCase().trim();
    if (!term) return true;
    return (
      b.employeeName.toLowerCase().includes(term) ||
      b.employeeOffice.toLowerCase().includes(term)
    );
  });

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => {
            if (prev) setSearch("");
            return !prev;
          });
        }}
        className="w-full flex items-center justify-between rounded-xl border border-slate-350 bg-white px-4 py-2.5 text-left text-slate-900 text-sm font-medium shadow-sm hover:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200 transition-all cursor-pointer select-none"
      >
        {selectedBorrower ? (
          <span className="truncate">
            <span className="font-bold">{selectedBorrower.employeeName}</span>
            <span className="text-[10px] text-slate-400 font-semibold ml-2 font-mono">
              {selectedBorrower.employeeOffice} • {selectedBorrower.loans.length} unpaid
            </span>
          </span>
        ) : (
          <span className="text-slate-400">{placeholder}</span>
        )}
        <svg
          className={`h-4 w-4 text-slate-400 transition-transform shrink-0 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 animate-fadeIn max-h-80 flex flex-col overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/50">
            <div className="relative">
              <input
                type="text"
                autoFocus
                placeholder="Search borrower by name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-250 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-200 transition-all"
              />
              <span className="absolute left-2.5 top-2 text-slate-400">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-50 max-h-56">
            {filtered.length > 0 ? (
              filtered.map((b) => {
                const isSelected = b.employeeId === value;
                return (
                  <button
                    key={b.employeeId}
                    type="button"
                    onClick={() => {
                      onChange(b.employeeId);
                      setSearch("");
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2.5 text-xs hover:bg-slate-50 transition-all flex items-center justify-between gap-2 ${
                      isSelected ? "bg-amber-50 border-l-4 border-amber-500 pl-3" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-800 block truncate">{b.employeeName}</span>
                      <span className="text-[10px] text-slate-400 font-medium">{b.employeeOffice}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block font-mono font-black text-rose-700 text-[11px]">
                        ₱{b.totalRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                      <span className="text-[9px] font-bold text-amber-700">
                        {b.loans.length} ticket(s)
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="px-4 py-6 text-xs text-slate-400 text-center italic">
                No borrowers found matching &quot;{search}&quot;
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OldLoanPaymentForm({ oldLoans, action, onSuccess }) {
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedOldLoanId, setSelectedOldLoanId] = useState("");
  const [paymentType, setPaymentType] = useState("FULL");
  const [amount, setAmount] = useState("");
  const [receiptNumber, setReceiptNumber] = useState("");
  const [remarks, setRemarks] = useState("");

  // Group unpaid old loans by unique borrower so each borrower appears ONCE in the dropdown
  const borrowers = useMemo(() => {
    const map = new Map();
    for (const ol of oldLoans) {
      if (!map.has(ol.employeeId)) {
        map.set(ol.employeeId, {
          employeeId: ol.employeeId,
          employeeName: ol.employeeName,
          employeeOffice: ol.employeeOffice,
          loans: [],
          totalRemaining: 0,
        });
      }
      const entry = map.get(ol.employeeId);
      entry.loans.push(ol);
      entry.totalRemaining += ol.remainingBalance ?? Math.max(0, (ol.estimatedAmount || 0) - (ol.totalPaid || 0));
    }
    return Array.from(map.values()).sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  }, [oldLoans]);

  const selectedBorrower = borrowers.find((b) => b.employeeId === selectedEmployeeId) || null;
  const borrowerLoans = selectedBorrower ? selectedBorrower.loans : [];
  const selectedLoan = borrowerLoans.find((ol) => ol.id === selectedOldLoanId) || null;

  const handleSelectBorrower = (empId) => {
    setSelectedEmployeeId(empId);
    const b = borrowers.find((x) => x.employeeId === empId);
    if (b && b.loans.length > 0) {
      const firstLoan = b.loans[0];
      setSelectedOldLoanId(firstLoan.id);
      if (paymentType === "FULL") {
        setAmount(String(firstLoan.remainingBalance ?? ""));
      } else {
        setAmount("");
      }
    } else {
      setSelectedOldLoanId("");
      setAmount("");
    }
  };

  const handleSelectTicket = (ol) => {
    setSelectedOldLoanId(ol.id);
    if (paymentType === "FULL") {
      setAmount(String(ol.remainingBalance ?? ""));
    }
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("oldLoanId", selectedOldLoanId);
      formData.append("receiptNumber", receiptNumber);
      formData.append("amount", amount);
      formData.append("paymentType", paymentType);
      formData.append("remarks", remarks);

      const res = await action(formData);

      if (res && res.error) {
        setError(res.error);
      } else {
        setSuccess(`Prior loan payment recorded successfully. OR# ${receiptNumber}`);
        setSelectedOldLoanId("");
        setAmount("");
        setReceiptNumber("");
        setRemarks("");
        setPaymentType("FULL");
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
      }
    } catch {
      setError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fadeIn">
      {/* Left: Payment Form Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-6 space-y-5 self-start">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Record Old Loan Payment
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Select a borrower below, then pick the specific prior loan record on the right panel to settle.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Unique Borrower Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Select Borrower (Old Loan)
            </label>
            <BorrowerCombobox
              borrowers={borrowers}
              value={selectedEmployeeId}
              onChange={handleSelectBorrower}
              placeholder="Search or select borrower name..."
            />
          </div>

          {/* Selected Ticket Summary Card */}
          {selectedLoan && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-bold text-amber-900">Borrower:</span>
                <span className="font-mono font-bold text-amber-800">{selectedLoan.employeeName}</span>
              </div>
              {selectedLoan.ticketDate && (
                <div className="flex justify-between">
                  <span className="font-bold text-amber-900">Ticket Date:</span>
                  <span className="font-mono">
                    {new Date(selectedLoan.ticketDate).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
              )}
              {selectedLoan.remarks && (
                <div className="flex justify-between gap-4">
                  <span className="font-bold text-amber-900 shrink-0">Reference / Note:</span>
                  <span className="font-mono text-right truncate text-amber-800">{selectedLoan.remarks}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="font-bold text-amber-900">Total Ticket Value:</span>
                <span className="font-mono font-black">
                  ₱{(selectedLoan.estimatedAmount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between border-t border-amber-200 pt-2 mt-2">
                <span className="font-bold text-emerald-800">Total Paid So Far:</span>
                <span className="font-mono font-black text-emerald-700">
                  ₱{(selectedLoan.totalPaid || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold text-rose-800">Remaining Balance:</span>
                <span className="font-mono font-black text-rose-700">
                  ₱{(selectedLoan.remainingBalance || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </span>
              </div>
              {selectedLoan.payments.length > 0 && (
                <div className="border-t border-amber-200 pt-2">
                  <span className="font-bold text-amber-900 block mb-1">
                    {selectedLoan.payments.length} system payment(s)
                  </span>
                  {selectedLoan.payments.slice(0, 3).map((p) => (
                    <div key={p.id} className="flex justify-between text-[10px] text-amber-700">
                      <span>{p.paymentType} — OR# {p.receiptNumber}</span>
                      <span className="font-mono">₱{p.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Payment Type — Cashier decides */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Payment Type (Cashier Decision)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setPaymentType("FULL");
                  if (selectedLoan) setAmount(String(selectedLoan.remainingBalance ?? ""));
                }}
                className={`py-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                  paymentType === "FULL"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                    : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300"
                }`}
              >
                Full Payment
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentType("PARTIAL");
                  setAmount("");
                }}
                className={`py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  paymentType === "PARTIAL"
                    ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                    : "bg-white text-slate-600 border-slate-200 hover:border-amber-300"
                }`}
              >
                Partial Payment
              </button>
            </div>
            {paymentType === "PARTIAL" && (
              <p className="text-[11px] text-amber-800 mt-1 font-medium">
                Partial payments are allowed for prior loans (2026 &amp; below). Full payment is required for new ticket loans.
              </p>
            )}
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Amount Paid (₱)
            </label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g., 5000.00"
              className="block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono"
            />
          </div>

          {/* OR Number */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Official Receipt (OR) Number
            </label>
            <input
              type="text"
              required
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="e.g., OR-2026-00123"
              className="block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono"
            />
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Remarks (Optional)
            </label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              placeholder="Optional notes..."
              className="block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !selectedOldLoanId}
            className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white py-3 rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? "Processing Old Loan Payment..." : `Post ${paymentType === "FULL" ? "Full" : "Partial"} Payment →`}
          </button>
        </form>
      </div>

      {/* Right: Filtered Old Loan Registry (ONLY shows unpaid tickets of the selected borrower!) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden self-start">
        <div className="px-6 py-4 border-b border-slate-200 bg-amber-50/50 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-amber-900">
              {selectedBorrower ? `${selectedBorrower.employeeName} — Unpaid Old Loans` : "Old Loan Registry"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedBorrower
                ? `${borrowerLoans.length} unpaid ticket(s) • Total Bal: ₱${selectedBorrower.totalRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                : `${borrowers.length} borrower(s) with unpaid old loans (${oldLoans.length} total tickets)`}
            </p>
          </div>
          {selectedBorrower && (
            <button
              type="button"
              onClick={() => {
                setSelectedEmployeeId("");
                setSelectedOldLoanId("");
                setAmount("");
              }}
              className="text-[11px] font-bold text-amber-800 hover:text-amber-950 bg-white border border-amber-200 px-2.5 py-1 rounded-lg cursor-pointer shrink-0"
            >
              Clear
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
          {!selectedBorrower ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-bold text-slate-600">
                Select a borrower on the left
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Only the unpaid old loan tickets under the selected borrower&apos;s name will appear here so you can easily pick which ticket to settle.
              </p>
            </div>
          ) : borrowerLoans.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-sm font-medium">
              No unpaid old loans found for this borrower.
            </div>
          ) : (
            borrowerLoans.map((ol, idx) => {
              const isSelected = selectedOldLoanId === ol.id;
              return (
                <div
                  key={ol.id}
                  onClick={() => handleSelectTicket(ol)}
                  className={`p-4 cursor-pointer transition-all hover:bg-amber-50/70 ${
                    isSelected ? "bg-amber-50 border-l-4 border-amber-500" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-slate-800 flex items-center gap-2">
                        <span>Ticket #{idx + 1}</span>
                        {ol.ticketDate && (
                          <span className="font-mono font-semibold text-slate-500">
                            ({new Date(ol.ticketDate).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })})
                          </span>
                        )}
                      </p>
                      {ol.remarks && (
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{ol.remarks}</p>
                      )}
                    </div>
                    {isSelected ? (
                      <span className="text-[10px] font-black bg-amber-500 text-white px-2 py-0.5 rounded-full">
                        ✓ Selected
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                        Click to Pay
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-slate-500">
                      Ticket: <span className="font-mono font-bold text-slate-700">₱{(ol.estimatedAmount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                    </span>
                    <span className="text-emerald-700">
                      Paid: <span className="font-mono font-bold">₱{(ol.totalPaid || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                    </span>
                    <span className="text-rose-700">
                      Balance: <span className="font-mono font-black">₱{(ol.remainingBalance || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <AlertModal
        open={Boolean(error || success)}
        variant={error ? "error" : "success"}
        title={error ? "Unable to Record Payment" : "Old Loan Payment Recorded"}
        message={error || success}
        onClose={() => {
          const wasSuccess = Boolean(success);
          setError(null);
          setSuccess(null);
          if (wasSuccess && onSuccess) onSuccess();
        }}
      />
    </div>
  );
}
