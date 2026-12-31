"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LoanerTicketRequestModal from "@/components/LoanerTicketRequestModal";
import LoanPayNowModal from "@/components/LoanPayNowModal";
import ConfirmModal from "@/components/ConfirmModal";
import AlertModal from "@/components/AlertModal";
import InstallAppButton from "@/components/InstallAppButton";
import { openPrintableTicketRequestSlip } from "@/components/PrintableTicketRequestSlip";
import { parseQuotedOptions } from "@/lib/quoteOptions";
import { addCalendarMonths } from "@/lib/dates";
import {
  calculateAccruedPenalty,
  getEffectivePenaltyRate,
  getMonthsDelayed,
} from "@/lib/penalty";

export default function ViewerDashboardClient({
  bookings = [],
  loans = [],
  payments = [],
  employee,
  maxActiveFlights = 4,
  interestRatePercent = 1,
  activeFlights = 0,
  totalPayable = 0,
  totalOutstanding = 0,
  totalPaid = 0,
  hasOverdue = false,
  hasUnpaidOldLoans = false,
  ticketRequests: initialTicketRequests = [],
  paymentSubmissions: initialSubmissions = [],
  cashierPaymentAccounts = {},
  rebookQuotesMap = {},
}) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("LOANS"); // "LOANS" | "REQUESTS" | "HISTORY" | "CANCELLED"
  const [historyFilter, setHistoryFilter] = useState("ALL"); // "ALL" | "RECEIPTS" | "PROOFS" | "FINISHED"
  const [expandedBookingId, setExpandedBookingId] = useState(null);
  const [historyOpenById, setHistoryOpenById] = useState({});
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [payBooking, setPayBooking] = useState(null);
  const [bookingOverrides, setBookingOverrides] = useState({});
  const [rebookQuoteOverrides, setRebookQuoteOverrides] = useState({});
  const [rebookModalBooking, setRebookModalBooking] = useState(null);
  const [rebookForm, setRebookForm] = useState({
    preferredDate: "",
    preferredReturnDate: "",
    preferredTime: "Any Time",
    notes: "",
  });
  const [clearanceModalBooking, setClearanceModalBooking] = useState(null);
  const [clearanceNote, setClearanceNote] = useState("");
  const [memberActionBusy, setMemberActionBusy] = useState(false);
  const [memberActionError, setMemberActionError] = useState("");
  const [ticketRequests, setTicketRequests] = useState(initialTicketRequests);
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [cancellingReqId, setCancellingReqId] = useState(null);
  const [quoteActionId, setQuoteActionId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [toastMsg, setToastMsg] = useState("");

  const formatCurrency = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatDate = (dateStr) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  // Accurate overdue penalty calculation per loan (uses locked loan rate or Admin default rate)
  const getOverdueBreakdown = (loan) => {
    const today = new Date();
    const dueDate = new Date(loan.dueDate);
    const amountPaid = Math.max(0, (loan.totalAmountPayable || 0) - (loan.remainingBalance || 0));

    let payStatus = "UNPAID";
    if (loan.remainingBalance <= 0) payStatus = "PAID";
    else if (amountPaid > 0) payStatus = "PARTIAL";

    const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
    const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const isPastDueDate = dueDay < todayDay;

    const effectiveRate = getEffectivePenaltyRate(loan, interestRatePercent);
    const totalPenalty = calculateAccruedPenalty(loan, interestRatePercent, today);
    const isOverdue = payStatus !== "PAID" && (totalPenalty > 0 || isPastDueDate);
    const monthsDelayed = isOverdue ? Math.max(1, getMonthsDelayed(loan.dueDate, today)) : 0;

    const penaltyPerMonth = Math.round((loan.remainingBalance || 0) * (effectiveRate / 100) * 100) / 100;
    const grandTotal = Math.round(((loan.remainingBalance || 0) + totalPenalty) * 100) / 100;

    // Simple month-by-month overdue penalty list — ONLY generated once actually overdue with real penalty
    const penaltySchedule =
      isOverdue && totalPenalty > 0
        ? Array.from({ length: monthsDelayed }, (_, idx) => {
            const periodStart = addCalendarMonths(dueDate, idx);
            periodStart.setDate(periodStart.getDate() + 1);
            return {
              monthNumber: idx + 1,
              fromDate: periodStart,
              amount: penaltyPerMonth,
            };
          })
        : [];

    return {
      payStatus,
      amountPaid,
      isOverdue,
      monthsDelayed,
      effectiveRate,
      penaltyPerMonth,
      totalPenalty,
      grandTotal,
      dueDate,
      penaltySchedule,
    };
  };

  const bookingsList = bookings.map((b) => bookingOverrides[b.id] || b);
  const effectiveRebookQuotes = { ...rebookQuotesMap, ...rebookQuoteOverrides };
  const approvedCancelledStatuses = [
    "CANCELLED_CLEARED",
    "REFUNDED",
    "CANCEL_CLEAR_APPROVED",
    "REFUND_APPROVED",
    "TRAVEL_FUND",
    "NON_REFUNDABLE",
  ];
  const approvedCancelledBookings = bookingsList.filter((b) =>
    approvedCancelledStatuses.includes(b.bookingStatus)
  );
  const activeBookings = bookingsList.filter(
    (b) =>
      b.loan &&
      b.loan.status !== "FULLY_PAID" &&
      !["CANCEL_CLEAR_APPROVED", "REFUND_APPROVED"].includes(b.bookingStatus)
  );
  const paidBookings = bookingsList.filter(
    (b) =>
      b.loan &&
      b.loan.status === "FULLY_PAID" &&
      !approvedCancelledStatuses.includes(b.bookingStatus)
  );
  // Top action banner ONLY shows flights that require an immediate click from the member
  // (CANCELLED -> choose Rebook or Cancel Loan; REBOOK_QUOTED -> accept or decline replacement offer).
  // Already-submitted states (REBOOK_REQUESTED, REBOOK_ACCEPTED, CANCEL_CLEAR_REQUESTED) appear cleanly
  // inside the Active Loans list below with zero duplicate top cards.
  const disruptedBookings = bookingsList.filter((b) =>
    ["CANCELLED", "REBOOK_QUOTED"].includes(b.bookingStatus)
  );
  const activeLoans = loans.filter((l) => l.remainingBalance > 0);

  const totalAmountDue = activeLoans.reduce(
    (sum, l) => sum + getOverdueBreakdown(l).grandTotal,
    0
  );

  const earliestDueDate =
    activeLoans.length > 0
      ? activeLoans.map((l) => new Date(l.dueDate)).sort((a, b) => a - b)[0]
      : null;

  const activeRequestStatuses = ["ASSIGNED", "OPEN_POOL", "QUOTED", "PRICE_ACCEPTED"];
  const visibleRequests = ticketRequests.filter((r) =>
    [...activeRequestStatuses, "DECLINED"].includes(r.status)
  );
  const quotedRequests = ticketRequests.filter((r) => r.status === "QUOTED");
  const openRequestsCount = ticketRequests.filter((r) =>
    activeRequestStatuses.includes(r.status)
  ).length;

  const remainingFlights = Math.max(0, maxActiveFlights - activeFlights);
  const isInactive = employee?.status === "INACTIVE";

  const bookingByLoanId = bookingsList.reduce((acc, b) => {
    if (b.loan?.id) acc[b.loan.id] = b;
    return acc;
  }, {});

  function openMemberRebookModal(booking) {
    setMemberActionError("");
    setRebookForm({
      preferredDate: "",
      preferredReturnDate: "",
      preferredTime: "Any Time",
      notes: "",
    });
    setRebookModalBooking(booking);
  }

  function openMemberClearanceModal(booking) {
    setMemberActionError("");
    setClearanceNote("");
    setClearanceModalBooking(booking);
  }

  async function handleSubmitMemberRebook(e) {
    e.preventDefault();
    if (!rebookModalBooking) return;
    setMemberActionError("");
    if (!rebookForm.preferredDate) {
      setMemberActionError("Please select your preferred new travel date.");
      return;
    }

    setMemberActionBusy(true);
    try {
      const res = await fetch("/api/bookings/member-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: rebookModalBooking.id,
          action: "REQUEST_REBOOK",
          preferredDate: rebookForm.preferredDate,
          preferredReturnDate: rebookForm.preferredReturnDate,
          preferredTime: rebookForm.preferredTime,
          notes: rebookForm.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMemberActionError(json.error || "Unable to submit rebook request.");
        return;
      }
      setBookingOverrides((prev) => ({ ...prev, [rebookModalBooking.id]: json.booking }));
      setRebookQuoteOverrides((prev) => ({ ...prev, [rebookModalBooking.id]: null }));
      setRebookModalBooking(null);
      setToastMsg(json.message);
      window.dispatchEvent(new Event("pademco:refresh-notifications"));
      router.refresh();
    } catch {
      setMemberActionError("Network error submitting rebook request. Please try again.");
    } finally {
      setMemberActionBusy(false);
    }
  }

  async function handleRebookOfferDecision(booking, decisionAction, chosenOpt = null) {
    setMemberActionError("");
    setMemberActionBusy(true);
    try {
      const res = await fetch("/api/bookings/member-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: booking.id,
          action: decisionAction, // "ACCEPT_REBOOK_QUOTE" | "DECLINE_REBOOK_QUOTE"
          selectedOptionId: chosenOpt?.id || "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMemberActionError(json.error || "Unable to update replacement flight offer.");
        return;
      }
      setBookingOverrides((prev) => ({ ...prev, [booking.id]: json.booking }));
      setRebookQuoteOverrides((prev) => ({ ...prev, [booking.id]: json.rebookQuote ?? null }));
      setToastMsg(json.message);
      window.dispatchEvent(new Event("pademco:refresh-notifications"));
      router.refresh();
    } catch {
      setMemberActionError("Network error communicating with the server. Please try again.");
    } finally {
      setMemberActionBusy(false);
    }
  }

  async function handleSubmitMemberClearance(e) {
    e.preventDefault();
    if (!clearanceModalBooking) return;
    setMemberActionError("");

    setMemberActionBusy(true);
    try {
      const res = await fetch("/api/bookings/member-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: clearanceModalBooking.id,
          action: "REQUEST_CLEARANCE",
          notes: clearanceNote,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMemberActionError(json.error || "Unable to submit loan cancellation request.");
        return;
      }
      setBookingOverrides((prev) => ({ ...prev, [clearanceModalBooking.id]: json.booking }));
      setClearanceModalBooking(null);
      setToastMsg(json.message);
      window.dispatchEvent(new Event("pademco:refresh-notifications"));
      router.refresh();
    } catch {
      setMemberActionError("Network error submitting cancellation clearance request. Please try again.");
    } finally {
      setMemberActionBusy(false);
    }
  }

  const pendingSubmissionByLoan = submissions.reduce((acc, s) => {
    if (s.status === "PENDING" && s.loanId) {
      acc[s.loanId] = s;
    }
    return acc;
  }, {});

  const nonApprovedSubmissions = submissions.filter((s) => s.status !== "APPROVED");
  const paidLoanIds = new Set(payments.map((p) => p.loanId).filter(Boolean));
  const settledWithoutReceiptBookings = paidBookings.filter(
    (b) => b.loan?.id && !paidLoanIds.has(b.loan.id)
  );
  const totalHistoryItems =
    payments.length + nonApprovedSubmissions.length + settledWithoutReceiptBookings.length;

  function handleQuoteDecision(req, action, chosenOption = null) {
    const isAccept = action === "ACCEPT_QUOTE";
    const options = parseQuotedOptions(req);
    const chosen = chosenOption || options[0] || null;

    if (isAccept) {
      const details = [{ label: "Route", value: req.departRoute }];
      if (chosen) {
        details.push({ label: "Airline", value: chosen.airline });
        details.push({ label: "Flight", value: chosen.departFlight });
        if (chosen.returnFlight) {
          details.push({
            label: req.tripType === "CONNECTING" ? "Second Flight" : "Return Flight",
            value: chosen.returnFlight,
          });
        }
        details.push({ label: "Final Price", value: formatCurrency(chosen.price), highlight: true });
      } else {
        details.push({ label: "Quoted Fare", value: formatCurrency(req.quotedAmount), highlight: true });
      }

      setConfirmDialog({
        kind: "QUOTE",
        req,
        action,
        chosen,
        eyebrow: req.requestCode,
        title: "Confirm Flight Quote",
        description: "Please review your selected flight option before confirming.",
        details,
        note: "Once confirmed, your Booking Agent will proceed with ticket issuance.",
        confirmLabel: "Confirm & Accept",
        tone: "emerald",
      });
    } else {
      setConfirmDialog({
        kind: "QUOTE",
        req,
        action,
        chosen,
        eyebrow: req.requestCode,
        title: "Decline Flight Quote",
        description: "Are you sure you want to decline the quoted flight option(s) and cancel this request?",
        details: [{ label: "Route", value: req.departRoute }],
        note: "You can submit a new flight ticket request at any time.",
        confirmLabel: "Decline & Cancel",
        tone: "danger",
      });
    }
  }

  async function executeQuoteDecision(req, action, chosen) {
    const isAccept = action === "ACCEPT_QUOTE";
    setQuoteActionId(req.id);
    try {
      const res = await fetch("/api/ticket-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: req.id,
          action,
          ...(isAccept && chosen?.id ? { selectedOptionId: chosen.id } : {}),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setTicketRequests((prev) =>
          prev.map((r) =>
            r.id === req.id
              ? {
                  ...r,
                  status: isAccept ? "PRICE_ACCEPTED" : "CANCELLED",
                  quoteAcceptedAt: isAccept ? new Date().toISOString() : r.quoteAcceptedAt,
                  ...(isAccept && chosen
                    ? {
                        quotedAmount: chosen.price,
                        departAirlinePref: chosen.airline,
                        departTimePref: chosen.departFlight,
                        returnAirlinePref:
                          r.tripType !== "ONE_WAY" ? chosen.returnAirline || chosen.airline : r.returnAirlinePref,
                        returnTimePref:
                          r.tripType !== "ONE_WAY" && chosen.returnFlight
                            ? chosen.returnFlight
                            : r.returnTimePref,
                        quoteNotes: chosen.notes || r.quoteNotes,
                      }
                    : {}),
                }
              : r
          )
        );
        setToastMsg(
          isAccept
            ? `Flight quote accepted (${chosen?.airline || "Confirmed"}, ${formatCurrency(chosen?.price ?? req.quotedAmount)}). Your Booking Agent has been notified.`
            : "Flight quote declined and request cancelled."
        );
        setConfirmDialog(null);
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        router.refresh();
      }
    } finally {
      setQuoteActionId(null);
    }
  }

  function handleCancelRequest(id) {
    const targetReq = ticketRequests.find((r) => r.id === id);
    setConfirmDialog({
      kind: "CANCEL_REQUEST",
      reqId: id,
      eyebrow: targetReq?.requestCode || "Flight Request",
      title: "Cancel Ticket Request",
      description: "Are you sure you want to cancel this pending flight ticket request?",
      details: targetReq
        ? [
            { label: "Route", value: targetReq.departRoute },
            { label: "Travel Date", value: formatDate(targetReq.departDate) },
          ]
        : [],
      confirmLabel: "Cancel Request",
      tone: "danger",
    });
  }

  async function executeCancelRequest(id) {
    setCancellingReqId(id);
    try {
      const res = await fetch("/api/ticket-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "CANCEL" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setTicketRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status: "CANCELLED" } : r)));
        setToastMsg("Flight ticket request cancelled.");
        setConfirmDialog(null);
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        router.refresh();
      }
    } finally {
      setCancellingReqId(null);
    }
  }

  return (
    <div className="space-y-6 animate-fadeIn max-w-5xl mx-auto font-sans">
      {/* Top Prior Old Loan Notice (ONLY when borrower has unsettled prior loan records) */}
      {hasUnpaidOldLoans && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 px-4 sm:px-5 py-3.5 text-xs sm:text-sm text-amber-950 leading-relaxed shadow-2xs">
          <strong className="font-bold">Prior Loan Notice:</strong> You have unsettled old loan record(s). Please visit the{" "}
          <strong className="underline">Bookkeeper</strong> first to clarify your list of payments, then proceed to the{" "}
          <strong className="underline">Cashier</strong> for settlement.
        </div>
      )}

      {/* Mobile-only 1-Tap App Install Banner (auto-hides on desktop or once installed) */}
      <InstallAppButton variant="mobile-banner" />

      {/* Inactive Account Notice */}
      {isInactive && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-5 py-4 text-xs sm:text-sm text-rose-800 space-y-0.5">
          <p className="font-bold uppercase tracking-wide text-rose-900">Account Inactive</p>
          <p>
            New flight ticket loan requests are currently disabled on this profile. Please coordinate with the PADEMCO office.
          </p>
        </div>
      )}

      {/* ===================================================================
          1. EXECUTIVE ACCOUNT SUMMARY CARD (Cohesive Corporate White Surface)
         =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-primary shadow-xs overflow-hidden">
        {/* Account Header Row */}
        <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
              {employee.fullName}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {employee.office?.name || "DENR"} • Member ID:{" "}
              <span className="font-mono font-semibold text-slate-700">{employee.employeeId}</span>
            </p>
          </div>

          <button
            type="button"
            disabled={isInactive || remainingFlights === 0}
            onClick={() => setShowRequestModal(true)}
            className="w-full sm:w-auto h-11 inline-flex items-center justify-center px-5 rounded-xl bg-primary hover:bg-primary-hover disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
          >
            {remainingFlights === 0
              ? `Flight Limit Reached (${activeFlights}/${maxActiveFlights})`
              : "Request Flight Ticket"}
          </button>
        </div>

        {/* Primary Hero Row: Adaptive for Mobile (Stacked 2-Tier) & PC (Balanced Horizontal) */}
        <div className="p-4 sm:p-6 flex items-stretch md:items-center justify-between gap-3 sm:gap-5">
          <div className="flex items-stretch md:items-center justify-between md:justify-start gap-3 md:gap-8 w-full md:w-auto">
            <div className="min-w-0 flex-1 md:flex-none flex flex-col justify-center space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Amount Due
              </span>
              <span
                className={`text-[26px] sm:text-4xl font-extrabold font-mono tracking-tighter whitespace-nowrap block leading-tight ${
                  totalOutstanding > 0 && hasOverdue ? "text-rose-700" : "text-slate-900"
                }`}
              >
                {formatCurrency(totalAmountDue > 0 ? totalAmountDue : totalOutstanding)}
              </span>
              {totalOutstanding > 0 && hasOverdue ? (
                <span className="inline-block text-xs font-semibold text-rose-700">
                  Overdue — please settle soon
                </span>
              ) : totalOutstanding > 0 && earliestDueDate ? (
                <span className="inline-block text-xs text-slate-500">
                  Next due: <strong className="text-slate-700">{formatDate(earliestDueDate)}</strong>
                </span>
              ) : (
                <span className="inline-block text-xs text-emerald-700 font-medium">
                  No unpaid balance
                </span>
              )}
            </div>

            <div className="hidden md:block h-14 w-px bg-slate-200 shrink-0" />

            <div
              className={`shrink-0 rounded-2xl border px-3 sm:px-5 py-2.5 sm:py-3 flex flex-col justify-center text-right md:text-left ${
                remainingFlights === 0
                  ? "bg-amber-50/70 border-amber-200"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 block whitespace-nowrap">
                Max Flights
              </span>
              <span className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-900 leading-tight mt-0.5 whitespace-nowrap">
                {activeFlights}
                <span className="text-sm sm:text-lg font-semibold text-slate-400">/{maxActiveFlights}</span>
              </span>
              <span
                className={`text-[10px] sm:text-[11px] font-medium mt-0.5 whitespace-nowrap ${
                  remainingFlights === 0 ? "text-amber-800" : "text-slate-500"
                }`}
              >
                {remainingFlights === 0 ? "Limit reached" : `${remainingFlights} left`}
              </span>
            </div>
          </div>

          {/* Desktop-Only Quiet Secondary Totals (Clearly Smaller & Tucked on Right) */}
          <div className="hidden md:flex items-center gap-6 shrink-0 pl-6 border-l border-slate-100 text-right">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Borrowed
              </span>
              <span className="font-mono text-sm font-semibold text-slate-600 block mt-0.5 whitespace-nowrap">
                {formatCurrency(totalPayable)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Paid
              </span>
              <span className="font-mono text-sm font-semibold text-emerald-700 block mt-0.5 whitespace-nowrap">
                {formatCurrency(totalPaid)}
              </span>
            </div>
          </div>
        </div>

        {/* Mobile-Only Quiet Secondary Summary Strip: Borrowed & Paid */}
        <div className="md:hidden bg-slate-50/80 border-t border-slate-100 px-4 py-2.5 flex items-center justify-between gap-3 text-[11px]">
          <div className="flex items-baseline gap-1 min-w-0">
            <span className="text-slate-500 whitespace-nowrap">Borrowed:</span>
            <span className="font-mono font-semibold text-slate-700 truncate">
              {formatCurrency(totalPayable)}
            </span>
          </div>
          <div className="flex items-baseline gap-1 shrink-0">
            <span className="text-slate-500 whitespace-nowrap">Paid:</span>
            <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap">
              {formatCurrency(totalPaid)}
            </span>
          </div>
        </div>
      </div>

      {/* CANCELLED FLIGHT / REBOOK OFFERS & BALANCE CLEARANCE CARDS */}
      {disruptedBookings.length > 0 && (
        <div className="space-y-4">
          {disruptedBookings.map((book) => {
            const bStatus = book.bookingStatus;
            const isCancelled = bStatus === "CANCELLED";
            const isRebookReq = bStatus === "REBOOK_REQUESTED";
            const isRebookQuoted = bStatus === "REBOOK_QUOTED";
            const isRebookAccepted = bStatus === "REBOOK_ACCEPTED";
            const isClearanceReq = bStatus === "CANCEL_CLEAR_REQUESTED" || bStatus === "REFUND_REQUESTED";
            const isClearanceApp = bStatus === "CANCEL_CLEAR_APPROVED" || bStatus === "REFUND_APPROVED";
            const quoteRecord = effectiveRebookQuotes[book.id] || null;
            const offerOptions = quoteRecord?.options || [];
            const isMultiOffer = offerOptions.length > 1;
            const lowestOfferPrice =
              offerOptions.length > 0
                ? Math.min(
                    ...offerOptions.map(
                      (o) => o.price + (o.rebookType === "INVOLUNTARY" ? 0 : o.rebookingFee || 0)
                    )
                  )
                : 0;
            const cleanRemark = (book.remarks || "")
              .replace(/^\[(CANCELLED|CANCEL DECLINED|REBOOK REQUEST|REBOOK OFFER|REBOOK ACCEPTED|CLEARANCE REQUEST|REFUND REQUEST)\]\s*/i, "")
              .trim();
            const wasCancelDeclined = (book.remarks || "").startsWith("[CANCEL DECLINED]");

            if (isRebookQuoted && offerOptions.length > 0) {
              return (
                <div
                  key={`rebook-offer-${book.id}`}
                  className="rounded-2xl bg-white border-2 border-blue-300 shadow-sm overflow-hidden animate-fadeIn"
                >
                  <div className="bg-blue-50/70 px-5 sm:px-6 py-4 border-b border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded bg-primary text-white text-[10px] font-bold uppercase tracking-wider">
                        {isMultiOffer
                          ? `${offerOptions.length} Replacement Flight Options Ready`
                          : "Replacement Flight Offer Ready"}
                      </span>
                      <h2 className="text-base font-bold text-slate-900 mt-1">
                        Replacement for Cancelled Flight {book.referenceNumber}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Original: {book.destination} ({formatDate(book.travelDate)})
                        {quoteRecord?.quotedBy ? ` • Prepared by ${quoteRecord.quotedBy}` : ""}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700 bg-white border border-blue-200 px-2.5 py-1 rounded-lg self-start shrink-0">
                      {book.referenceNumber}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 space-y-3">
                    {offerOptions.map((opt, idx) => {
                      const totalPayableOpt =
                        opt.price + (opt.rebookType === "INVOLUNTARY" ? 0 : opt.rebookingFee || 0);
                      const isLowest = isMultiOffer && totalPayableOpt === lowestOfferPrice;
                      return (
                        <div
                          key={opt.id || idx}
                          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                            isLowest ? "border-emerald-300 bg-emerald-50/20" : "border-slate-200 bg-slate-50/40"
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              {isMultiOffer && (
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold uppercase">
                                  Option {idx + 1}
                                </span>
                              )}
                              {isLowest && (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                                  Lowest Fare
                                </span>
                              )}
                              <span className="text-sm font-bold text-primary">{opt.airline}</span>
                              {opt.rebookType === "INVOLUNTARY" && (
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-semibold">
                                  ₱0 Rebook Fee
                                </span>
                              )}
                            </div>

                            <p className="text-sm font-semibold text-slate-900">
                              {opt.destination} • {formatDate(opt.travelDate)}
                              {opt.outboundTime ? ` @${opt.outboundTime}` : ""}
                              {opt.departFlight ? ` (${opt.departFlight})` : ""}
                            </p>

                            {opt.returnDate && (
                              <p className="text-xs font-medium text-slate-700">
                                Return / Leg 2: {formatDate(opt.returnDate)}
                                {opt.returnTime ? ` @${opt.returnTime}` : ""}
                                {opt.returnFlight ? ` (${opt.returnFlight})` : ""}
                              </p>
                            )}

                            {opt.notes && <p className="text-xs text-slate-500">{opt.notes}</p>}
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <div className="sm:text-right">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                                Updated Loan Total
                              </span>
                              <span className="text-xl font-bold font-mono text-slate-900">
                                {formatCurrency(totalPayableOpt)}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={memberActionBusy}
                              onClick={() =>
                                handleRebookOfferDecision(book, "ACCEPT_REBOOK_QUOTE", opt)
                              }
                              className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              {memberActionBusy
                                ? "Confirming..."
                                : isMultiOffer
                                ? `Accept Option ${idx + 1}`
                                : "Accept Replacement"}
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100">
                      <span className="text-xs text-slate-500">
                        Your prior cancellation &amp; rebook history will remain recorded on your loan details.
                      </span>
                      <button
                        type="button"
                        disabled={memberActionBusy}
                        onClick={() => handleRebookOfferDecision(book, "DECLINE_REBOOK_QUOTE")}
                        className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Request Different Option
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`disrupted-${book.id}`}
                className={`rounded-2xl bg-white border shadow-xs overflow-hidden ${
                  isCancelled
                    ? "border-rose-300"
                    : isRebookAccepted || isClearanceApp
                    ? "border-emerald-300"
                    : "border-amber-300"
                }`}
              >
                <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                          isCancelled
                            ? "bg-rose-100 text-rose-800"
                            : isRebookAccepted || isClearanceApp
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {isCancelled
                          ? "Flight Cancelled — Action Needed"
                          : isRebookReq
                          ? "Rebook Request Sent to Agent"
                          : isRebookAccepted
                          ? "Replacement Flight Confirmed"
                          : isClearanceReq
                          ? "Loan Cancellation Pending Agent"
                          : "Loan Cancellation Approved"}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {book.referenceNumber}
                      </span>
                    </div>

                    <p className="text-base font-bold text-slate-900">
                      {book.destination}{" "}
                      <span className="text-sm font-normal text-slate-500">
                        ({book.airline?.name || "Airline"} • {formatDate(book.travelDate)})
                      </span>
                    </p>

                    {cleanRemark && (
                      <p className={`text-sm leading-relaxed ${wasCancelDeclined ? "text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5" : "text-slate-600"}`}>
                        {wasCancelDeclined && <strong className="block text-xs uppercase tracking-wider text-amber-800 mb-0.5">Agent Update (Cancellation Declined):</strong>}
                        {cleanRemark}
                      </p>
                    )}

                    {isCancelled && (
                      <p className="text-xs text-slate-500">
                        Choose <strong>Request Rebook</strong> (your Booking Agent will call you and offer replacement flights) or{" "}
                        <strong>Cancel Loan &amp; Clear Balance</strong> (sent to your Booking Agent for approval to clear your unpaid balance).
                      </p>
                    )}
                    {isRebookReq && (
                      <p className="text-xs text-slate-600">
                        <strong>Your Booking Agent will call you</strong> for the new flight details and send replacement flight options here for your confirmation.
                      </p>
                    )}
                    {isRebookAccepted && (
                      <p className="text-xs text-emerald-800">
                        You confirmed the replacement flight. Your Booking Agent is finalizing the rebooked ticket — your updated flight and history will appear automatically.
                      </p>
                    )}
                    {isClearanceReq && (
                      <p className="text-xs text-slate-500">
                        Your request to cancel this flight loan and clear the unpaid balance is awaiting <strong>Booking Agent approval</strong>. Once approved, your balance and flight count will update automatically.
                      </p>
                    )}
                    {isClearanceApp && (
                      <p className="text-xs text-emerald-800">
                        Loan cancellation approved. Your balance clearance is being finalized.
                      </p>
                    )}
                  </div>

                  {isCancelled && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openMemberRebookModal(book)}
                        className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Request Rebook
                      </button>
                      <button
                        type="button"
                        onClick={() => openMemberClearanceModal(book)}
                        className="h-11 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Cancel Loan &amp; Clear Balance
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QUOTED FLIGHT OPTIONS PANEL (Only visible when Agent has sent 1–3 quote options) */}
      {quotedRequests.length > 0 && (
        <div id="quoted-options-banner" className="space-y-4">
          {quotedRequests.map((req) => {
            const options = parseQuotedOptions(req);
            const lowestPrice =
              options.length > 0 ? Math.min(...options.map((o) => o.price)) : Number(req.quotedAmount || 0);
            const isMulti = options.length > 1;
            const secondLegLabel = req.tripType === "CONNECTING" ? "Second Flight" : "Return Flight";

            return (
              <div
                key={`quote-alert-${req.id}`}
                className="rounded-2xl bg-white border-2 border-amber-300 shadow-sm overflow-hidden animate-fadeIn"
              >
                <div className="bg-amber-50 px-5 sm:px-6 py-4 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold uppercase tracking-wider">
                      {isMulti ? `${options.length} Flight Quotes Available` : "Flight Quote Ready"}
                    </span>
                    <h2 className="text-base font-bold text-slate-900 mt-1">
                      {req.departRoute.replace(" to ", " → ")} ({formatDate(req.departDate)})
                    </h2>
                    {req.returnRoute && req.returnDate && (
                      <p className="text-xs font-medium text-slate-700 mt-0.5">
                        {secondLegLabel}: {req.returnRoute.replace(" to ", " → ")} ({formatDate(req.returnDate)})
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-0.5">
                      Baggage: {req.departBaggage}
                      {req.assignedAgent?.name ? ` • Prepared by ${req.assignedAgent.name}` : ""}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-600 bg-white border border-amber-200 px-2.5 py-1 rounded-lg self-start shrink-0">
                    {req.requestCode}
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-3">
                  {options.map((opt, idx) => {
                    const isLowest = isMulti && opt.price === lowestPrice;
                    return (
                      <div
                        key={opt.id || idx}
                        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                          isLowest ? "border-emerald-300 bg-emerald-50/20" : "border-slate-200 bg-slate-50/40"
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {isMulti && (
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold uppercase">
                                Option {idx + 1}
                              </span>
                            )}
                            {isLowest && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                                Lowest Fare
                              </span>
                            )}
                            <span className="text-sm font-bold text-primary">{opt.airline}</span>
                          </div>

                          <p className="text-sm font-semibold text-slate-900">
                            Departure: {opt.departFlight}
                          </p>

                          {req.tripType !== "ONE_WAY" && opt.returnFlight && (
                            <p className="text-xs font-medium text-slate-700">
                              {secondLegLabel}: {opt.returnFlight}
                              {opt.returnAirline && opt.returnAirline !== opt.airline ? ` (${opt.returnAirline})` : ""}
                            </p>
                          )}

                          {opt.notes && (
                            <p className="text-xs text-slate-500">{opt.notes}</p>
                          )}
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                          <div className="sm:text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                              Final Payable Price
                            </span>
                            <span className="text-xl font-bold font-mono text-slate-900">
                              {formatCurrency(opt.price)}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={quoteActionId === req.id}
                            onClick={() => handleQuoteDecision(req, "ACCEPT_QUOTE", opt)}
                            className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {quoteActionId === req.id
                              ? "Confirming..."
                              : isMulti
                              ? `Select Option ${idx + 1}`
                              : "Accept Quote"}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      Ticket will only be booked after you confirm a quoted fare.
                    </span>
                    <button
                      type="button"
                      disabled={quoteActionId === req.id}
                      onClick={() => handleQuoteDecision(req, "REJECT_QUOTE")}
                      className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      Decline Quote
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================
          2. CLEAN SINGLE-ROW 4-TAB RECORDS PANEL (Zero Stacking on Mobile)
         =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Single-Row 4-Column Segmented Navigation Bar */}
        <div className="p-2 border-b border-slate-200 bg-slate-100/80 grid grid-cols-4 gap-1.5">
          {[
            {
              id: "LOANS",
              label: "Active Loans",
              shortLabel: "Loans",
              count: activeBookings.length,
              dotColor: "text-primary",
            },
            {
              id: "REQUESTS",
              label: "Flight Requests",
              shortLabel: "Requests",
              count: visibleRequests.length,
              dotColor: openRequestsCount > 0 ? "text-amber-600" : "text-slate-600",
            },
            {
              id: "HISTORY",
              label: "Payment History",
              shortLabel: "Payments",
              count: totalHistoryItems,
              dotColor: "text-slate-600",
            },
            {
              id: "CANCELLED",
              label: "Approved Cancelled",
              shortLabel: "Cancelled",
              count: approvedCancelledBookings.length,
              dotColor: approvedCancelledBookings.length > 0 ? "text-emerald-700" : "text-slate-600",
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-xl px-1.5 sm:px-3.5 py-2 sm:py-2.5 transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-center ${
                  isActive
                    ? "bg-primary text-white shadow-sm"
                    : "bg-white/75 text-slate-600 hover:bg-white hover:text-slate-900 border border-slate-200/70"
                }`}
              >
                <span
                  className={`sm:order-2 font-mono text-sm sm:text-xs font-extrabold leading-none sm:px-2 sm:py-0.5 sm:rounded-full ${
                    isActive
                      ? "text-white sm:bg-white/20"
                      : `${tab.dotColor} sm:bg-slate-100`
                  }`}
                >
                  {tab.count}
                </span>
                <span className="sm:order-1 text-[11px] sm:text-sm font-semibold leading-tight truncate max-w-full">
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: ACTIVE LOANS (Distinct Individual Loan Cards + Clear Framed Details Dropdown) */}
        {activeTab === "LOANS" && (
          <div>
            {activeBookings.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1">
                <h3 className="text-sm font-semibold text-slate-800">No Active Flight Loans</h3>
                <p className="text-xs text-slate-500">
                  Your confirmed airline ticket loans will appear here once issued.
                </p>
              </div>
            ) : (
              <div className="p-3 sm:p-5 bg-slate-50/70 space-y-3.5">
                {activeBookings.map((book) => {
                  const loan = book.loan;
                  const bd = getOverdueBreakdown(loan);
                  const isExpanded = expandedBookingId === book.id;
                  const isHistoryOpen = Boolean(historyOpenById[book.id]);
                  const pendingProof = pendingSubmissionByLoan[loan.id];
                  const acceptedOpt =
                    book.bookingStatus === "REBOOK_ACCEPTED"
                      ? effectiveRebookQuotes[book.id]?.acceptedOption || null
                      : null;
                  const acceptedNewFare = acceptedOpt
                    ? acceptedOpt.price +
                      (acceptedOpt.rebookType === "INVOLUNTARY" ? 0 : acceptedOpt.rebookingFee || 0)
                    : null;
                  const isPayPaused = [
                    "CANCELLED",
                    "REBOOK_REQUESTED",
                    "REBOOK_QUOTED",
                    "REBOOK_ACCEPTED",
                    "CANCEL_CLEAR_REQUESTED",
                    "REFUND_REQUESTED",
                  ].includes(book.bookingStatus);

                  const secondaryStatusLabel =
                    book.bookingStatus && book.bookingStatus !== "CONFIRMED"
                      ? book.bookingStatus === "CANCELLED"
                        ? "Cancelled"
                        : book.bookingStatus === "REBOOK_REQUESTED"
                        ? "Rebook Requested"
                        : book.bookingStatus === "REBOOK_QUOTED"
                        ? "Replacement Offer Ready"
                        : book.bookingStatus === "REBOOK_ACCEPTED"
                        ? "Replacement Confirmed"
                        : book.bookingStatus === "REBOOKED"
                        ? "Rebooked"
                        : ["CANCEL_CLEAR_REQUESTED", "REFUND_REQUESTED"].includes(book.bookingStatus)
                        ? "Clearance Pending"
                        : ["CANCEL_CLEAR_APPROVED", "REFUND_APPROVED"].includes(book.bookingStatus)
                        ? "Clearance Approved"
                        : ["CANCELLED_CLEARED", "REFUNDED"].includes(book.bookingStatus)
                        ? "Balance Cleared"
                        : book.bookingStatus.replace(/_/g, " ")
                      : null;

                  return (
                    <div
                      key={book.id}
                      className={`rounded-2xl bg-white overflow-hidden transition-all ${
                        isExpanded
                          ? "border-2 border-primary ring-4 ring-primary/10 shadow-md"
                          : "border border-slate-200 shadow-2xs hover:border-slate-300"
                      }`}
                    >
                      {/* Top Card Face: Vertical on Android Mobile, Horizontal 1-Row Grid on PC */}
                      <div
                        className={`p-4 sm:p-5 space-y-3.5 md:space-y-0 md:grid md:grid-cols-12 md:items-center md:gap-5 ${
                          isExpanded ? "bg-blue-50/30" : ""
                        }`}
                      >
                        {/* Flight Header */}
                        <div className="space-y-1.5 md:col-span-5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-primary bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md">
                              {book.referenceNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                                bd.isOverdue
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {bd.isOverdue ? `Overdue (${bd.monthsDelayed}m)` : "Active"}
                            </span>
                            {secondaryStatusLabel && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                                  book.bookingStatus === "CANCELLED"
                                    ? "bg-rose-100 text-rose-800"
                                    : book.bookingStatus === "REBOOKED" || book.bookingStatus === "REBOOK_QUOTED"
                                    ? "bg-blue-100 text-blue-800"
                                    : ["REBOOK_ACCEPTED", "CANCEL_CLEAR_APPROVED", "REFUND_APPROVED"].includes(book.bookingStatus)
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {secondaryStatusLabel}
                              </span>
                            )}
                          </div>

                          <h3 className="font-bold text-slate-900 text-base leading-snug md:truncate">
                            {book.destination}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {book.airline?.name || "Airline"} • Travel: {formatDate(book.travelDate)}
                            {book.passengerName && (
                              <span className="text-slate-700 font-medium">
                                {" "}• {book.passengerName} ({book.passengerRelationship})
                              </span>
                            )}
                          </p>

                          {book.bookingStatus === "REBOOK_ACCEPTED" && (
                            <p className="text-xs text-emerald-800 font-medium pt-0.5">
                              Pending Agent ticket issuance
                              {acceptedOpt
                                ? `: ${acceptedOpt.airline} • ${formatDate(acceptedOpt.travelDate)}${acceptedOpt.departFlight ? ` (${acceptedOpt.departFlight})` : ""}`
                                : "."}
                            </p>
                          )}
                          {book.bookingStatus === "REBOOK_REQUESTED" && (
                            <p className="text-xs text-amber-800 pt-0.5">
                              Rebook requested — your Booking Agent will call you with replacement flight options.
                            </p>
                          )}
                          {(book.bookingStatus === "CANCEL_CLEAR_REQUESTED" ||
                            book.bookingStatus === "REFUND_REQUESTED") && (
                            <p className="text-xs text-amber-800 pt-0.5">
                              Loan cancellation request sent to your Booking Agent for approval.
                            </p>
                          )}
                        </div>

                        {/* Key Numbers: Tinted Box on Mobile, Clean Inline Columns on PC */}
                        <div className="md:col-span-4 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-3 flex items-center justify-between gap-3 md:bg-transparent md:border-0 md:p-0 md:grid md:grid-cols-2 md:gap-4">
                          <div>
                            <span className="block text-[11px] font-semibold text-slate-500">
                              Due Date
                            </span>
                            <span
                              className={`text-sm font-bold block mt-0.5 whitespace-nowrap ${
                                bd.isOverdue ? "text-rose-700" : "text-slate-900"
                              }`}
                            >
                              {formatDate(loan.dueDate)}
                            </span>
                            {bd.isOverdue && (
                              <span className="text-[11px] font-semibold text-rose-600 block">
                                Past due
                              </span>
                            )}
                          </div>

                          <div className="text-right">
                            <span className="block text-[11px] font-semibold text-slate-500">
                              Amount Due
                            </span>
                            <span className="font-mono text-lg font-extrabold text-slate-900 block mt-0.5 whitespace-nowrap">
                              {formatCurrency(bd.grandTotal)}
                            </span>
                            {acceptedNewFare !== null && acceptedNewFare !== bd.grandTotal && (
                              <span className="text-[11px] font-semibold text-emerald-700 block whitespace-nowrap">
                                Updating to {formatCurrency(acceptedNewFare)}
                              </span>
                            )}
                            {bd.isOverdue && bd.totalPenalty > 0 && (
                              <span className="text-[11px] font-medium text-rose-600 block whitespace-nowrap">
                                incl. {formatCurrency(bd.totalPenalty)} penalty
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Action Buttons: Full-Width on Mobile, Compact Right-Aligned on PC */}
                        <div className="md:col-span-3 flex items-center md:justify-end gap-2.5">
                          {pendingProof ? (
                            <span className="flex-1 md:flex-none h-10 inline-flex items-center justify-center px-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold whitespace-nowrap">
                              For Verification
                            </span>
                          ) : isPayPaused ? (
                            <span className="flex-1 md:flex-none h-10 inline-flex items-center justify-center px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold whitespace-nowrap">
                              {book.bookingStatus === "REBOOK_ACCEPTED"
                                ? "Finalizing Rebook"
                                : book.bookingStatus === "CANCEL_CLEAR_REQUESTED" ||
                                  book.bookingStatus === "REFUND_REQUESTED"
                                ? "Pending Approval"
                                : "Pending Agent"}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPayBooking({ booking: book, breakdown: bd })}
                              className="flex-1 md:flex-none h-10 px-4 md:px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Pay Loan
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setExpandedBookingId(isExpanded ? null : book.id)}
                            className={`h-10 px-4 rounded-xl text-sm font-semibold cursor-pointer shrink-0 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                              isExpanded
                                ? "bg-primary text-white hover:bg-primary-hover"
                                : "border border-slate-300 bg-white hover:bg-slate-100 text-slate-800"
                            }`}
                          >
                            <span>{isExpanded ? "Hide" : "Details"}</span>
                            <svg
                              className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={2.5}
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {/* Expanded Details — Clearly Bound Inside This Exact Loan Card (Vertical Mobile, 2-Col PC) */}
                      {isExpanded && (
                        <div className="border-t-2 border-primary/20 bg-white">
                          {/* Explicit Loan Identifier Strip */}
                          <div className="px-4 sm:px-5 py-2.5 bg-primary/5 border-b border-primary/15 flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary">
                              Details for {book.referenceNumber}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 truncate">
                              {book.destination}
                            </span>
                          </div>

                          <div className="p-4 sm:p-5 space-y-4">
                            {/* Adaptive Grid: Payment Breakdown first on Mobile, 2-Column Side-by-Side on PC */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-0 md:divide-x md:divide-slate-100">
                              {/* Payment Breakdown (Top on Mobile, Right on PC) */}
                              <div className="order-1 md:order-2 md:pl-6 space-y-2 text-sm">
                                <span className="hidden md:block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                  Payment Breakdown
                                </span>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-600">Loan Principal</span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    {formatCurrency(loan.principalAmount)}
                                  </span>
                                </div>

                                {bd.isOverdue && bd.monthsDelayed > 0 && bd.totalPenalty > 0 ? (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-slate-600">
                                        Late Penalty ({bd.effectiveRate}%/month)
                                      </span>
                                      <span className="font-mono font-semibold text-rose-700">
                                        +{formatCurrency(bd.totalPenalty)}
                                      </span>
                                    </div>
                                    <div className="pl-3 border-l-2 border-rose-200 space-y-1 text-xs text-slate-600">
                                      {bd.penaltySchedule.map((item) => (
                                        <div
                                          key={item.monthNumber}
                                          className="flex items-center justify-between gap-4"
                                        >
                                          <span>
                                            Month {item.monthNumber} (from {formatDate(item.fromDate)})
                                          </span>
                                          <span className="font-mono font-semibold text-rose-700">
                                            +{formatCurrency(item.amount)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-slate-600">Late Penalty</span>
                                      <span className="font-mono font-semibold text-emerald-700">
                                        {formatCurrency(0)}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-500">
                                      Pay on or before {formatDate(loan.dueDate)} to avoid a {bd.effectiveRate}% monthly penalty ({formatCurrency(bd.penaltyPerMonth)}/mo).
                                    </p>
                                  </div>
                                )}

                                <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-4">
                                  <span className="font-bold text-slate-900">Total to Pay</span>
                                  <span className="font-mono text-base font-extrabold text-slate-900">
                                    {formatCurrency(bd.grandTotal)}
                                  </span>
                                </div>
                              </div>

                              {/* Key Loan Dates & Agent (Below on Mobile, Left on PC) */}
                              <div className="order-2 md:order-1 pt-3 md:pt-0 md:pr-6 border-t md:border-t-0 border-slate-100 space-y-2 text-sm">
                                <span className="hidden md:block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                  Loan Information
                                </span>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-500">Loan Start Date</span>
                                  <span className="font-semibold text-slate-800">{formatDate(loan.createdAt)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-500">Payment Due Date</span>
                                  <span className={`font-semibold ${bd.isOverdue ? "text-rose-700" : "text-slate-800"}`}>
                                    {formatDate(loan.dueDate)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-500">Booking Agent</span>
                                  <span className="font-semibold text-slate-800 text-right">
                                    {book.bookedBy?.name || "PADEMCO Admin"}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Section 3: Collapsible Flight Activity History (Kept Short by Default) */}
                            {book.histories && book.histories.length > 0 && (
                              <div className="pt-3 border-t border-slate-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setHistoryOpenById((prev) => ({
                                      ...prev,
                                      [book.id]: !prev[book.id],
                                    }))
                                  }
                                  className="w-full flex items-center justify-between gap-2 text-left text-xs font-bold text-slate-700 hover:text-primary py-1 cursor-pointer"
                                >
                                  <span>Flight Activity History ({book.histories.length})</span>
                                  <span className="text-primary font-semibold">
                                    {isHistoryOpen ? "Hide ▲" : "View ▼"}
                                  </span>
                                </button>

                                {isHistoryOpen && (
                                  <div className="mt-2.5 space-y-2.5">
                                    {book.histories.map((hist) => (
                                      <div
                                        key={hist.id}
                                        className="pl-3 border-l-2 border-slate-200 space-y-0.5 text-xs"
                                      >
                                        <p className="text-slate-800 leading-relaxed">{hist.changeLog}</p>
                                        <p className="text-[11px] text-slate-400">
                                          {new Date(hist.createdAt).toLocaleString("en-US", {
                                            month: "short",
                                            day: "numeric",
                                            year: "numeric",
                                            hour: "numeric",
                                            minute: "2-digit",
                                          })}{" "}
                                          • By {hist.updatedBy}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            {pendingProof && (
                              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                                Your <strong>{pendingProof.paymentMethod}</strong> receipt for{" "}
                                <strong className="font-mono">{formatCurrency(pendingProof.amount)}</strong> is awaiting Cashier verification.
                              </div>
                            )}

                            {/* Clear Bottom Close Button (Full-Width Mobile, Neat Right-Aligned PC) */}
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => setExpandedBookingId(null)}
                                className="w-full md:w-auto h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                Close Details for {book.referenceNumber} ▲
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FLIGHT TICKET REQUESTS (Active / Pending Requests Only — Booked Flights Move to Active Loans) */}
        {activeTab === "REQUESTS" && (
          <div>
            {visibleRequests.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1">
                <h3 className="text-sm font-semibold text-slate-800">No Pending Flight Requests</h3>
                <p className="text-xs text-slate-500">
                  Submitted flight requests awaiting quotes or booking will appear here. Once booked, they move to Active Loans.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {visibleRequests.map((req) => {
                  const reqOptions = parseQuotedOptions(req);
                  const showAirlinePref =
                    req.departAirlinePref && req.departAirlinePref !== "Any / Cheapest";
                  const showReturnAirlinePref =
                    req.returnAirlinePref && req.returnAirlinePref !== "Any / Cheapest";
                  const leg2Title = req.tripType === "CONNECTING" ? "Second Flight" : "Return Flight";

                  return (
                    <div
                      key={req.id}
                      className="px-5 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              req.status === "QUOTED"
                                ? "bg-amber-600 text-white"
                                : req.status === "PRICE_ACCEPTED"
                                ? "bg-indigo-100 text-indigo-800"
                                : req.status === "ASSIGNED" || req.status === "OPEN_POOL"
                                ? "bg-blue-50 text-primary border border-blue-200"
                                : req.status === "BOOKED"
                                ? "bg-emerald-100 text-emerald-800"
                                : req.status === "DECLINED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {req.status === "QUOTED"
                              ? reqOptions.length > 1
                                ? `${reqOptions.length} Options Ready (From ${formatCurrency(req.quotedAmount)})`
                                : `Quote Ready: ${formatCurrency(req.quotedAmount)}`
                              : req.status === "PRICE_ACCEPTED"
                              ? `Quote Accepted (${formatCurrency(req.quotedAmount)})`
                              : req.status === "ASSIGNED" || req.status === "OPEN_POOL"
                              ? "Pending Quote"
                              : req.status === "BOOKED"
                              ? `Booked${req.booking?.referenceNumber ? ` • ${req.booking.referenceNumber}` : ""}`
                              : req.status}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {req.tripType.replace("_", "-")}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {req.requestCode}
                          </span>
                        </div>

                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900 text-sm">
                            {req.departRoute.replace(" to ", " → ")}
                          </p>
                          <p className="text-xs text-slate-600">
                            {formatDate(req.departDate)} • {req.departTimePref}
                            {showAirlinePref ? ` • ${req.departAirlinePref}` : ""}
                          </p>
                        </div>

                        {req.tripType !== "ONE_WAY" && req.returnRoute && (
                          <div className="pl-3 border-l-2 border-slate-200 space-y-0.5">
                            <p className="font-semibold text-slate-800 text-xs">
                              {leg2Title}: {req.returnRoute.replace(" to ", " → ")}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatDate(req.returnDate)} • {req.returnTimePref || "Any time"}
                              {showReturnAirlinePref ? ` • ${req.returnAirlinePref}` : ""}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span>Baggage: {req.departBaggage}</span>
                          {req.isForRelative && req.passengerName && (
                            <span className="font-semibold text-slate-700">
                              Passenger: {req.passengerName} ({req.passengerRelationship})
                            </span>
                          )}
                          {req.assignedAgent && (
                            <span>Assigned Agent: {req.assignedAgent.name}</span>
                          )}
                        </div>

                        {req.status === "DECLINED" && req.declineReason && (
                          <p className="text-xs text-rose-700">
                            Reason: {req.declineReason}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {req.status === "QUOTED" && (
                          <>
                            {reqOptions.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  document.getElementById("quoted-options-banner")?.scrollIntoView({ behavior: "smooth" });
                                }}
                                className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs cursor-pointer"
                              >
                                Review Options
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={quoteActionId === req.id}
                                onClick={() => handleQuoteDecision(req, "ACCEPT_QUOTE", reqOptions[0])}
                                className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                              >
                                Accept Quote
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={quoteActionId === req.id}
                              onClick={() => handleQuoteDecision(req, "REJECT_QUOTE")}
                              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 font-semibold text-xs cursor-pointer disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openPrintableTicketRequestSlip(req)}
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
                        >
                          Print Slip
                        </button>
                        {(req.status === "ASSIGNED" || req.status === "OPEN_POOL") && (
                          <button
                            type="button"
                            disabled={cancellingReqId === req.id}
                            onClick={() => handleCancelRequest(req.id)}
                            className="h-9 px-3 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {cancellingReqId === req.id ? "Cancelling..." : "Cancel"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PAYMENT HISTORY */}
        {activeTab === "HISTORY" && (
          <div>
            <div className="px-5 sm:px-6 py-3 border-b border-slate-100 bg-slate-50/40 flex flex-wrap items-center gap-1.5">
              {[
                { id: "ALL", label: "All Records" },
                { id: "RECEIPTS", label: `Official Receipts (${payments.length})` },
                { id: "PROOFS", label: `Online Proofs (${submissions.length})` },
                { id: "FINISHED", label: `Settled Loans (${paidBookings.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    historyFilter === f.id
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {(historyFilter === "ALL" || historyFilter === "RECEIPTS") &&
                payments.map((pay) => (
                  <div
                    key={`or-${pay.id}`}
                    className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/60"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">OR #{pay.receiptNumber}</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold uppercase">
                          Paid
                        </span>
                        <span className="text-[11px] text-slate-500">{pay.paymentMethod}</span>
                      </div>
                      {(pay.loanDestination || pay.destination) && (
                        <p className="font-semibold text-slate-800 truncate">
                          {pay.loanDestination || pay.destination}
                        </p>
                      )}
                      <p className="text-slate-500 truncate">
                        {pay.loanReference ? `PNR: ${pay.loanReference}` : "Flight Loan Payment"}
                        {pay.loanAirline ? ` • ${pay.loanAirline}` : ""}
                        {" • "}Paid on {formatDate(pay.paymentDate)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-mono font-bold text-emerald-700 text-sm">
                        {formatCurrency(pay.amountPaid)}
                      </span>
                      <Link
                        href={`/payments/receipt/${pay.id}`}
                        target="_blank"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-primary font-semibold text-xs transition-colors"
                      >
                        View OR
                      </Link>
                    </div>
                  </div>
                ))}

              {(historyFilter === "ALL" ? nonApprovedSubmissions : historyFilter === "PROOFS" ? submissions : []).map((sub) => {
                  const linkedBooking = sub.loanId ? bookingByLoanId[sub.loanId] : null;
                  return (
                    <div
                      key={`sub-${sub.id}`}
                      className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/60"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{sub.paymentMethod} Proof</span>
                          <span className="font-mono text-[11px] text-slate-500">{sub.referenceNumber}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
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
                        <p className="text-slate-500 truncate">
                          {linkedBooking ? `${linkedBooking.referenceNumber} (${linkedBooking.destination}) • ` : ""}
                          Submitted {formatDate(sub.createdAt)}
                          {sub.reviewRemarks ? ` • Note: ${sub.reviewRemarks}` : ""}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-slate-800 text-sm shrink-0">
                        {formatCurrency(sub.amount)}
                      </span>
                    </div>
                  );
                })}

              {(historyFilter === "FINISHED"
                ? paidBookings
                : historyFilter === "ALL"
                ? settledWithoutReceiptBookings
                : []
              ).map((book) => {
                  const latestPay = payments.find((p) => p.loanReference === book.referenceNumber);
                  const isCancelledCleared =
                    book.bookingStatus === "CANCELLED_CLEARED" || book.bookingStatus === "REFUNDED";
                  return (
                    <div
                      key={`fin-${book.id}`}
                      className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/60"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-primary bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                            {book.referenceNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              isCancelledCleared
                                ? "bg-slate-100 text-slate-700"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {isCancelledCleared ? "Cancelled & Cleared" : "Fully Paid"}
                          </span>
                          {latestPay?.receiptNumber && (
                            <span className="font-mono text-[11px] text-slate-600">
                              OR #{latestPay.receiptNumber}
                            </span>
                          )}
                        </div>
                        <p className="font-semibold text-slate-900 truncate">{book.destination}</p>
                        <p className="text-[11px] text-slate-500">
                          {book.airline?.name || "Airline"} • Travel Date: {formatDate(book.travelDate)}
                          {latestPay?.paymentDate && (
                            <span className="text-emerald-700 font-semibold">
                              {" "}• Paid on {formatDate(latestPay.paymentDate)}
                            </span>
                          )}
                          {isCancelledCleared && book.refundedAt && (
                            <span className="text-slate-600 font-semibold">
                              {" "}• Balance cleared on {formatDate(book.refundedAt)}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span className={`font-mono font-bold text-sm ${isCancelledCleared ? "text-slate-700" : "text-emerald-700"}`}>
                          {formatCurrency(
                            isCancelledCleared
                              ? book.refundAmount || book.loan?.totalAmountPayable || book.ticketCost
                              : latestPay?.amountPaid || book.loan?.totalAmountPayable || book.ticketCost
                          )}
                        </span>
                        {latestPay?.id && (
                          <Link
                            href={`/payments/receipt/${latestPay.id}`}
                            target="_blank"
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-primary font-semibold text-xs transition-colors"
                          >
                            View OR
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}

              {((historyFilter === "ALL" && totalHistoryItems === 0) ||
                (historyFilter === "RECEIPTS" && payments.length === 0) ||
                (historyFilter === "PROOFS" && submissions.length === 0) ||
                (historyFilter === "FINISHED" && paidBookings.length === 0)) && (
                <div className="px-6 py-12 text-center text-slate-400">
                  No payment records available.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: APPROVED CANCELLED LOANS */}
        {activeTab === "CANCELLED" && (
          <div>
            {approvedCancelledBookings.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1">
                <h3 className="text-sm font-semibold text-slate-800">No Approved Cancelled Loans</h3>
                <p className="text-xs text-slate-500">
                  Flight loans whose cancellation and balance clearance have been approved will appear here for your records.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {approvedCancelledBookings.map((book) => {
                  const isExpanded = expandedBookingId === `cancelled-${book.id}`;
                  const remainingBal = Number(book.loan?.remainingBalance ?? 0);
                  const clearedAmt = Number(
                    book.refundAmount || (remainingBal <= 0 ? book.loan?.principalAmount || book.ticketCost : 0)
                  );
                  const cleanNote = (book.remarks || "")
                    .replace(/^\[(CANCELLED & CLEARED|CANCELLED|CLEARANCE REQUEST|REFUND REQUEST|CANCEL_CLEAR_APPROVED|REFUND_APPROVED)\]\s*/i, "")
                    .trim();

                  return (
                    <div key={`appr-cancel-${book.id}`} className="transition-colors hover:bg-slate-50/50">
                      <div className="px-5 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-primary bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                              {book.referenceNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
                              {book.bookingStatus === "TRAVEL_FUND"
                                ? "Travel Fund"
                                : book.bookingStatus === "NON_REFUNDABLE"
                                ? "Non-Cancellable"
                                : remainingBal <= 0
                                ? "Cancelled & Cleared"
                                : "Cancellation Approved"}
                            </span>
                            {book.refundedAt && (
                              <span className="text-[11px] text-slate-500">
                                Cleared {formatDate(book.refundedAt)}
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-slate-900 text-sm truncate">
                            {book.destination}
                          </p>
                          <p className="text-xs text-slate-500">
                            {book.airline?.name || "Airline"} • Original Travel Date: {formatDate(book.travelDate)}
                          </p>
                          {cleanNote && (
                            <p className="text-xs text-slate-600">{cleanNote}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                          <div className="md:text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                              Cleared Balance
                            </span>
                            <span className="font-mono text-sm font-bold text-slate-900 block">
                              {formatCurrency(clearedAmt)}
                            </span>
                            <span className="text-[11px] text-emerald-700 font-medium block">
                              Remaining: {formatCurrency(remainingBal)}
                            </span>
                          </div>
                          {book.histories && book.histories.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBookingId(isExpanded ? null : `cancelled-${book.id}`)
                              }
                              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
                            >
                              {isExpanded ? "Hide" : "History"}
                            </button>
                          )}
                        </div>
                      </div>

                      {isExpanded && book.histories && book.histories.length > 0 && (
                        <div className="px-5 sm:px-6 pb-5 pt-2 bg-slate-50/70 border-t border-slate-100">
                          <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 space-y-3">
                            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Flight Activity History ({book.histories.length})
                            </span>
                            <div className="space-y-2.5">
                              {book.histories.map((hist) => (
                                <div
                                  key={hist.id}
                                  className="pl-3 border-l-2 border-slate-200 space-y-0.5 text-sm"
                                >
                                  <p className="text-slate-800 leading-relaxed">{hist.changeLog}</p>
                                  <p className="text-xs text-slate-400">
                                    {new Date(hist.createdAt).toLocaleString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}{" "}
                                    • By {hist.updatedBy}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODALS */}
      {showRequestModal && (
        <LoanerTicketRequestModal
          employee={employee}
          activeFlights={activeFlights}
          maxActiveFlights={maxActiveFlights}
          totalOutstanding={totalOutstanding}
          lastBookingDate={bookings[0]?.createdAt || null}
          onClose={() => setShowRequestModal(false)}
          onSubmitted={(newReq) => {
            setTicketRequests((prev) => [newReq, ...prev]);
            setShowRequestModal(false);
            setActiveTab("REQUESTS");
            setToastMsg(
              `Ticket request ${newReq.requestCode} submitted.${
                newReq.assignedAgent?.name ? ` Assigned to ${newReq.assignedAgent.name}.` : ""
              }`
            );
            window.dispatchEvent(new Event("pademco:refresh-notifications"));
            router.refresh();
          }}
        />
      )}

      {payBooking && (
        <LoanPayNowModal
          booking={payBooking.booking}
          breakdown={payBooking.breakdown}
          employee={employee}
          cashierPaymentAccounts={cashierPaymentAccounts}
          onClose={() => setPayBooking(null)}
          onSuccess={(newSub) => {
            setSubmissions((prev) => [newSub, ...prev]);
            setPayBooking(null);
            setToastMsg(
              `Payment proof submitted for booking ${payBooking.booking.referenceNumber}. Balance will update upon Cashier confirmation.`
            );
            window.dispatchEvent(new Event("pademco:refresh-notifications"));
            router.refresh();
          }}
        />
      )}

      {/* MEMBER REQUEST REBOOK MODAL (Sent to Booking Agent) */}
      {rebookModalBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Request Rebook</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ref <span className="font-mono font-semibold text-slate-700">{rebookModalBooking.referenceNumber}</span> • Sent to Booking Agent
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRebookModalBooking(null)}
                className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitMemberRebook} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm space-y-0.5">
                  <p className="font-bold text-slate-900">{rebookModalBooking.destination}</p>
                  <p className="text-xs text-slate-500">
                    Original Flight: {rebookModalBooking.airline?.name || "Airline"} • {formatDate(rebookModalBooking.travelDate)}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Preferred New Travel Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={rebookForm.preferredDate}
                    onChange={(e) => setRebookForm({ ...rebookForm, preferredDate: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                  />
                </div>

                {(rebookModalBooking.tripType === "ROUND_TRIP" || rebookModalBooking.tripType === "CONNECTING") && (
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Preferred Return / Second Flight Date
                    </label>
                    <input
                      type="date"
                      value={rebookForm.preferredReturnDate}
                      onChange={(e) => setRebookForm({ ...rebookForm, preferredReturnDate: e.target.value })}
                      className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Preferred Time
                  </label>
                  <select
                    value={rebookForm.preferredTime}
                    onChange={(e) => setRebookForm({ ...rebookForm, preferredTime: e.target.value })}
                    className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                  >
                    <option value="Any Time">Any Time</option>
                    <option value="Morning (5:00 AM – 11:59 AM)">Morning (5:00 AM – 11:59 AM)</option>
                    <option value="Afternoon (12:00 PM – 5:59 PM)">Afternoon (12:00 PM – 5:59 PM)</option>
                    <option value="Evening (6:00 PM – 11:59 PM)">Evening (6:00 PM – 11:59 PM)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Note to Booking Agent (Optional)
                  </label>
                  <textarea
                    rows="2"
                    placeholder="Any preferred airline or schedule note..."
                    value={rebookForm.notes}
                    onChange={(e) => setRebookForm({ ...rebookForm, notes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-950 leading-relaxed">
                  <strong>Next Step:</strong> Your Booking Agent will call you to discuss new flight details and send replacement flight options with the updated fare for your confirmation.
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setRebookModalBooking(null)}
                  className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={memberActionBusy}
                  className="flex-1 h-11 px-4 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {memberActionBusy ? "Sending..." : "Send Rebook Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MEMBER CANCEL LOAN & CLEAR BALANCE MODAL (Sent to Cashier for Approval) */}
      {clearanceModalBooking && (() => {
        const remainingBal = clearanceModalBooking.loan?.remainingBalance ?? 0;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
            <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full max-h-[92dvh] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Cancel Loan &amp; Clear Balance</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ref <span className="font-mono font-semibold text-slate-700">{clearanceModalBooking.referenceNumber}</span> • For Booking Agent Approval
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClearanceModalBooking(null)}
                  className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitMemberClearance} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Cancelled Flight</span>
                      <span className="font-semibold text-slate-900 text-right">{clearanceModalBooking.destination}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">Unpaid Loan Balance</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(remainingBal)}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">
                    Choose this if you do <strong>not</strong> want to rebook this cancelled flight. Your request will be sent to your <strong>Booking Agent</strong> for approval. Once approved, your unpaid balance will be cleared, your flight count will update automatically, and the record will be forwarded to the Cashier for reference.
                  </p>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Note to Booking Agent (Optional)
                    </label>
                    <textarea
                      rows="2"
                      placeholder="Optional note regarding this cancellation..."
                      value={clearanceNote}
                      onChange={(e) => setClearanceNote(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setClearanceModalBooking(null)}
                    className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={memberActionBusy}
                    className="flex-1 h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {memberActionBusy ? "Submitting..." : "Submit Cancellation Request"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <AlertModal
        open={Boolean(memberActionError)}
        variant="error"
        title="Unable to Submit Request"
        message={memberActionError}
        onClose={() => setMemberActionError("")}
      />

      <ConfirmModal
        open={Boolean(confirmDialog)}
        eyebrow={confirmDialog?.eyebrow}
        title={confirmDialog?.title || ""}
        description={confirmDialog?.description}
        details={confirmDialog?.details || []}
        note={confirmDialog?.note}
        confirmLabel={confirmDialog?.confirmLabel || "Confirm"}
        tone={confirmDialog?.tone || "primary"}
        busy={Boolean(quoteActionId || cancellingReqId)}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => {
          if (!confirmDialog) return;
          if (confirmDialog.kind === "QUOTE") {
            executeQuoteDecision(confirmDialog.req, confirmDialog.action, confirmDialog.chosen);
          } else if (confirmDialog.kind === "CANCEL_REQUEST") {
            executeCancelRequest(confirmDialog.reqId);
          }
        }}
      />
      <AlertModal
        open={Boolean(toastMsg)}
        variant="success"
        title="Notification"
        message={toastMsg}
        onClose={() => setToastMsg("")}
      />
    </div>
  );
}
