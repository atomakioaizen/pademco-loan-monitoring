"use client";

import React, { useState } from "react";

export default function RefundRequestsQueueClient({ cancelledLoans = [] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);

  const formatPeso = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatDate = (dateStr) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const filtered = cancelledLoans.filter((book) => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    return (
      (book.referenceNumber || "").toLowerCase().includes(q) ||
      (book.employee?.fullName || "").toLowerCase().includes(q) ||
      (book.employee?.office?.name || "").toLowerCase().includes(q) ||
      (book.destination || "").toLowerCase().includes(q) ||
      (book.airline?.name || "").toLowerCase().includes(q) ||
      (book.refundReference || "").toLowerCase().includes(q)
    );
  });

  const totalClearedAmount = cancelledLoans.reduce(
    (sum, b) => sum + Number(b.refundAmount || 0),
    0
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden animate-fadeIn">
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-md bg-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            View-Only Audit Record
          </span>
          <h2 className="text-base font-bold text-slate-900">Cancelled Flight Loans Registry</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Flight loans approved for cancellation and balance clearance by Booking Agents appear here automatically for Cashier reference and reconciliation.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          <div className="rounded-xl bg-white border border-slate-200 px-4 py-2 text-right">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Total Cleared ({cancelledLoans.length})
            </span>
            <span className="font-mono text-sm font-bold text-slate-900">
              {formatPeso(totalClearedAmount)}
            </span>
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search member, Ref #, route..."
            className="w-full sm:w-60 h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 placeholder-slate-400 focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {/* View-Only List */}
      <div className="divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <h3 className="text-sm font-semibold text-slate-800">
              {searchTerm ? "No Matching Cancelled Loan Records" : "No Cancelled Flight Loans Yet"}
            </h3>
            <p className="text-xs text-slate-500">
              When a Booking Agent approves a member&apos;s loan cancellation request, the cleared record will automatically appear here for viewing.
            </p>
          </div>
        ) : (
          filtered.map((book) => {
            const isCleared = ["CANCELLED_CLEARED", "REFUNDED"].includes(book.bookingStatus);
            const remainingBal = Number(book.loan?.remainingBalance ?? 0);
            const showHist = expandedHistoryId === book.id;
            const approvalEntry = (book.histories || []).find((h) =>
              (h.changeLog || "").includes("Cleared") || (h.changeLog || "").includes("Approved")
            );

            return (
              <div key={book.id} className="p-5 sm:p-6 space-y-3 hover:bg-slate-50/40 transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {book.referenceNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isCleared && remainingBal <= 0
                            ? "bg-emerald-100 text-emerald-800"
                            : isCleared
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isCleared && remainingBal <= 0
                          ? "Cancelled & Cleared (₱0.00)"
                          : isCleared
                          ? "Partial Clearance (Fee Remains)"
                          : book.bookingStatus.replace(/_/g, " ")}
                      </span>
                      {book.refundedAt && (
                        <span className="text-[11px] text-slate-500">
                          Cleared on {formatDate(book.refundedAt)}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-bold text-slate-900">
                      {book.employee?.fullName || "Member"}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        ({book.employee?.office?.name || "DENR"})
                      </span>
                    </p>

                    <p className="text-xs text-slate-600">
                      <strong>{book.destination}</strong> • {book.airline?.name || "Airline"} • Travel Date:{" "}
                      {formatDate(book.travelDate)}
                    </p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        Original Loan:{" "}
                        <strong className="font-mono text-slate-800">
                          {formatPeso(book.loan?.principalAmount ?? book.ticketCost)}
                        </strong>
                      </span>
                      <span>
                        Cleared Amount:{" "}
                        <strong className="font-mono text-emerald-700">
                          {formatPeso(book.refundAmount || 0)}
                        </strong>
                      </span>
                      <span>
                        Remaining Balance:{" "}
                        <strong className="font-mono text-slate-800">{formatPeso(remainingBal)}</strong>
                      </span>
                      {book.refundReference && (
                        <span>
                          Airline Ref:{" "}
                          <strong className="font-mono text-slate-800">{book.refundReference}</strong>
                        </span>
                      )}
                      {(approvalEntry?.updatedBy || book.bookedBy?.name) && (
                        <span>
                          Approved By:{" "}
                          <strong className="text-slate-700">
                            {approvalEntry?.updatedBy || book.bookedBy?.name}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: View History only (Read-Only for Cashier) */}
                  <div className="flex items-center gap-2 shrink-0">
                    {book.histories && book.histories.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedHistoryId(showHist ? null : book.id)}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        {showHist ? "Hide History" : `View History (${book.histories.length})`}
                      </button>
                    )}
                  </div>
                </div>

                {showHist && book.histories && book.histories.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Flight Activity History
                    </span>
                    {book.histories.map((h) => (
                      <div key={h.id} className="pl-3 border-l-2 border-slate-300 text-xs space-y-0.5">
                        <p className="text-slate-800 leading-relaxed">{h.changeLog}</p>
                        <p className="text-[11px] text-slate-400">
                          {new Date(h.createdAt).toLocaleString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}{" "}
                          • By {h.updatedBy}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
