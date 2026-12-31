"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import AlertModal from "@/components/AlertModal";

export default function RefundRequestsQueueClient({
  refundBookings = [],
  refundAction,
}) {
  const router = useRouter();
  const [filterTab, setFilterTab] = useState("PENDING"); // "PENDING" | "APPROVED" | "COMPLETED"
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { mode: "APPROVE"|"DECLINE"|"COMPLETE", booking }
  const [outcomeType, setOutcomeType] = useState("COMPLETE_REFUND");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const [notes, setNotes] = useState("");
  const [alertState, setAlertState] = useState({ open: false, variant: "success", title: "", message: "" });
  const [isPending, startTransition] = useTransition();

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

  const pendingList = refundBookings.filter((b) =>
    ["REFUND_REQUESTED", "REFUND_PENDING"].includes(b.bookingStatus)
  );
  const approvedList = refundBookings.filter((b) => b.bookingStatus === "REFUND_APPROVED");
  const completedList = refundBookings.filter((b) =>
    ["REFUNDED", "TRAVEL_FUND", "NON_REFUNDABLE"].includes(b.bookingStatus)
  );

  const visibleList =
    filterTab === "PENDING" ? pendingList : filterTab === "APPROVED" ? approvedList : completedList;

  function openActionModal(mode, booking) {
    setActionModal({ mode, booking });
    setOutcomeType("COMPLETE_REFUND");
    setRefundAmount(
      mode === "COMPLETE"
        ? String(booking.loan?.remainingBalance > 0 ? booking.loan.remainingBalance : booking.loan?.principalAmount || booking.ticketCost || "")
        : ""
    );
    setRefundReference(booking.refundReference || "");
    setNotes("");
  }

  function handleSubmitModal(e) {
    e.preventDefault();
    if (!actionModal || !refundAction) return;

    const { mode, booking } = actionModal;
    const actionType =
      mode === "APPROVE"
        ? "APPROVE_REFUND"
        : mode === "DECLINE"
        ? "DECLINE_REFUND"
        : outcomeType;

    const formData = new FormData();
    formData.append("bookingId", booking.id);
    formData.append("actionType", actionType);
    formData.append("refundAmount", String(refundAmount || "0"));
    formData.append("refundReference", refundReference || "");
    formData.append("notes", notes || "");

    startTransition(async () => {
      const res = await refundAction(formData);
      if (res && res.error) {
        setAlertState({
          open: true,
          variant: "error",
          title: "Unable to Process Refund",
          message: res.error,
        });
      } else {
        setActionModal(null);
        setAlertState({
          open: true,
          variant: "success",
          title: "Refund Status Updated",
          message: res?.message || "Refund request updated successfully.",
        });
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        router.refresh();
      }
    });
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden animate-fadeIn">
      {/* Header + Filter Pills */}
      <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[10px] font-bold uppercase tracking-wider text-primary mb-1.5">
            Cashier Refund Control
          </span>
          <h2 className="text-base font-bold text-slate-900">Member Flight Refund Requests</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review member-submitted refund requests for cancelled flights, approve processing, and record airline refund release.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "PENDING", label: "For Approval", count: pendingList.length, active: "bg-amber-600 text-white", idle: "bg-amber-50 text-amber-900 border border-amber-200" },
            { id: "APPROVED", label: "Approved / Processing", count: approvedList.length, active: "bg-indigo-700 text-white", idle: "bg-indigo-50 text-indigo-800 border border-indigo-200" },
            { id: "COMPLETED", label: "Completed", count: completedList.length, active: "bg-emerald-700 text-white", idle: "bg-emerald-50 text-emerald-800 border border-emerald-200" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                filterTab === tab.id ? tab.active : tab.idle
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${filterTab === tab.id ? "bg-white/20 text-white" : "bg-black/5"}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="divide-y divide-slate-100">
        {visibleList.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1">
            <h3 className="text-sm font-semibold text-slate-800">
              {filterTab === "PENDING"
                ? "No Refund Requests Awaiting Approval"
                : filterTab === "APPROVED"
                ? "No Approved Refunds Pending Release"
                : "No Completed Flight Refunds Yet"}
            </h3>
            <p className="text-xs text-slate-500">
              When a member submits a Refund Request for a cancelled flight, it will appear here for Cashier review.
            </p>
          </div>
        ) : (
          visibleList.map((book) => {
            const isUnpaid = book.loan && book.loan.remainingBalance > 0;
            const isPendingApproval = ["REFUND_REQUESTED", "REFUND_PENDING"].includes(book.bookingStatus);
            const isApproved = book.bookingStatus === "REFUND_APPROVED";
            const showHist = expandedHistoryId === book.id;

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
                          isPendingApproval
                            ? "bg-amber-100 text-amber-900"
                            : isApproved
                            ? "bg-indigo-100 text-indigo-800"
                            : book.bookingStatus === "REFUNDED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isPendingApproval
                          ? "For Cashier Approval"
                          : isApproved
                          ? "Approved — Pending Release"
                          : book.bookingStatus === "REFUNDED"
                          ? `Refunded ${formatPeso(book.refundAmount)}`
                          : book.bookingStatus.replace(/_/g, " ")}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          isUnpaid
                            ? "bg-slate-50 text-slate-700 border-slate-200"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                        }`}
                      >
                        {isUnpaid ? "Unpaid Loan → Loan Deduction" : "Fully Paid → Cash Payout"}
                      </span>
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
                        Ticket Loan:{" "}
                        <strong className="font-mono text-slate-800">
                          {formatPeso(book.loan?.principalAmount ?? book.ticketCost)}
                        </strong>
                      </span>
                      <span>
                        Current Loan Balance:{" "}
                        <strong className="font-mono text-slate-800">
                          {formatPeso(book.loan?.remainingBalance ?? 0)}
                        </strong>
                      </span>
                      {book.refundReference && (
                        <span>
                          Refund Ref: <strong className="font-mono text-slate-800">{book.refundReference}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPendingApproval && (
                      <>
                        <button
                          type="button"
                          onClick={() => openActionModal("APPROVE", book)}
                          className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          Approve Refund
                        </button>
                        <button
                          type="button"
                          onClick={() => openActionModal("DECLINE", book)}
                          className="h-9 px-3.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {isApproved && (
                      <button
                        type="button"
                        onClick={() => openActionModal("COMPLETE", book)}
                        className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold cursor-pointer"
                      >
                        Complete Refund
                      </button>
                    )}
                    {book.histories && book.histories.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedHistoryId(showHist ? null : book.id)}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        {showHist ? "Hide History" : `History (${book.histories.length})`}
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

      {/* Cashier Refund Action Modal */}
      {actionModal && (() => {
        const { mode, booking } = actionModal;
        const isUnpaid = booking.loan && booking.loan.remainingBalance > 0;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {mode === "APPROVE"
                      ? "Approve Member Refund Request"
                      : mode === "DECLINE"
                      ? "Decline Refund Request"
                      : "Complete & Settle Flight Refund"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ref <span className="font-mono font-semibold text-slate-700">{booking.referenceNumber}</span> •{" "}
                    {booking.employee?.fullName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActionModal(null)}
                  className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitModal} className="p-5 space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Flight</span>
                    <span className="font-semibold text-slate-900 text-right">{booking.destination}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Current Loan Balance</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatPeso(booking.loan?.remainingBalance ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                    <span className="text-slate-500">Settlement Type</span>
                    <span className="font-bold text-slate-900">
                      {isUnpaid ? "Loan Balance Deduction" : "Cash Refund Payout"}
                    </span>
                  </div>
                </div>

                {mode === "COMPLETE" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Airline Refund Outcome
                      </label>
                      <select
                        value={outcomeType}
                        onChange={(e) => setOutcomeType(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-800 bg-white focus:border-primary focus:outline-none"
                      >
                        <option value="COMPLETE_REFUND">
                          Airline Refund Released ({isUnpaid ? "Deduct from Loan" : "Cash Payout to Member"})
                        </option>
                        <option value="TRAVEL_FUND">Converted to Airline Travel Fund (Loan Stays Active)</option>
                        <option value="NON_REFUNDABLE">Non-Refundable by Airline (Loan Stays Active)</option>
                      </select>
                    </div>

                    {outcomeType === "COMPLETE_REFUND" && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Actual Refund Amount Released (₱) *
                        </label>
                        <input
                          type="number"
                          required
                          min="1"
                          step="0.01"
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-base font-mono font-bold text-slate-900 focus:border-primary focus:outline-none"
                        />
                        <p className="text-xs text-slate-500 mt-1">
                          {isUnpaid
                            ? "This amount will be deducted automatically from the member's unpaid loan balance. Any remaining difference stays payable."
                            : "Loan is already paid — this amount will be logged as a Cash Refund Payout released to the member."}
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Refund / Voucher Reference No. (Optional)
                      </label>
                      <input
                        type="text"
                        value={refundReference}
                        onChange={(e) => setRefundReference(e.target.value)}
                        placeholder="e.g. REF-2026-001 or Cash Voucher #"
                        className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm font-mono text-slate-900 focus:border-primary focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {mode === "APPROVE" && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Approving this request notifies the Booking Agent to file the airline refund and moves this ticket to{" "}
                    <strong>Approved / Processing</strong> until the airline releases the funds.
                  </p>
                )}

                {mode === "DECLINE" && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Declining returns this cancelled flight back to the member so they can choose{" "}
                    <strong>Request Rebook</strong> instead.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {mode === "DECLINE" ? "Reason for Declining *" : "Cashier Remarks (Optional)"}
                  </label>
                  <textarea
                    rows="2"
                    required={mode === "DECLINE"}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      mode === "DECLINE"
                        ? "Explain why this refund request was declined..."
                        : "Optional remarks for audit log & member history..."
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActionModal(null)}
                    className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className={`h-10 px-4 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                      mode === "DECLINE"
                        ? "bg-rose-700 hover:bg-rose-800"
                        : "bg-emerald-700 hover:bg-emerald-800"
                    }`}
                  >
                    {isPending
                      ? "Saving..."
                      : mode === "APPROVE"
                      ? "Confirm Approval"
                      : mode === "DECLINE"
                      ? "Decline Request"
                      : "Save Refund Settlement"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <AlertModal
        open={alertState.open}
        variant={alertState.variant}
        title={alertState.title}
        message={alertState.message}
        onClose={() => setAlertState({ ...alertState, open: false })}
      />
    </div>
  );
}
