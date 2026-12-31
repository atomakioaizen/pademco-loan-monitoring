"use client";

import React, { useState, useTransition } from "react";
import DeleteButton from "@/components/DeleteButton";
import BorrowerProfileDrawer from "@/components/BorrowerProfileDrawer";
import ConfirmModal from "@/components/ConfirmModal";
import AlertModal from "@/components/AlertModal";
import { DEFAULT_REBOOK_QUOTE_NOTE } from "@/lib/rebookQuote";

export default function BookingTableClient({
  bookings,
  rebookQuotesMap = {},
  airlines,
  session,
  maxActiveFlights = 4,
  cancelBookingAction,
  cancelFlightAction,
  sendRebookOfferAction,
  reviewLoanCancellationAction,
  updateBookingAction,
  settings = {},
}) {
  const [editingBooking, setEditingBooking] = useState(null);
  const [cancelFlightTarget, setCancelFlightTarget] = useState(null);
  const [offerTarget, setOfferTarget] = useState(null); // { booking, isPriceUpdate, options: [...], activeIdx: 0 }
  const [reviewCancelTarget, setReviewCancelTarget] = useState(null); // { booking, decision: "APPROVE"|"DECLINE", clearanceMode: "FULL"|"PARTIAL", clearAmount, referenceNo, notes }
  const [drawerEmployeeId, setDrawerEmployeeId] = useState(null);
  const [historyBooking, setHistoryBooking] = useState(null);
  const [pendingRebook, setPendingRebook] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleOpenHistory = (booking) => {
    setHistoryBooking(booking);
  };

  const handleCloseHistory = () => {
    setHistoryBooking(null);
  };

  // Advanced Ledger Filtering & Pagination States
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Calculate dynamic active outstanding flight counts for each employee borrower on the client side
  const flightCountMap = bookings.reduce((acc, b) => {
    if (b.loan && b.loan.status !== "FULLY_PAID") {
      acc[b.employeeId] = (acc[b.employeeId] || 0) + b.flightCount;
    }
    return acc;
  }, {});

  const handleOpenEdit = (booking) => {
    const defaultRebookFee = parseFloat(settings.rebooking_fee || "200.00");
    const quoteRecord = rebookQuotesMap[booking.id];
    const accepted = quoteRecord?.acceptedOption || null;
    const wasCancelledByAirline = (booking.remarks || "").toLowerCase().includes("airline cancelled");

    setEditingBooking({
      id: booking.id,
      referenceNumber: booking.referenceNumber,
      employeeName: booking.employee?.fullName || "Borrower",
      bookingStatus: booking.bookingStatus || "CONFIRMED",
      airlineId: accepted?.airlineId || booking.airlineId,
      tripType: accepted?.tripType || booking.tripType || "ONE_WAY",
      destination: accepted?.destination || booking.destination,
      travelDate: accepted?.travelDate || new Date(booking.travelDate).toISOString().substring(0, 10),
      outboundTime: accepted?.outboundTime || booking.outboundTime || "",
      returnDate:
        accepted?.returnDate ||
        (booking.returnDate ? new Date(booking.returnDate).toISOString().substring(0, 10) : ""),
      returnTime: accepted?.returnTime || booking.returnTime || "",
      ticketCost: accepted?.price ?? booking.ticketCost,
      serviceFee: booking.serviceFee,
      rebookType: accepted?.rebookType || (wasCancelledByAirline ? "INVOLUNTARY" : "VOLUNTARY"),
      rebookingFee:
        accepted
          ? accepted.rebookType === "INVOLUNTARY"
            ? 0
            : accepted.rebookingFee ?? defaultRebookFee
          : wasCancelledByAirline
          ? 0
          : defaultRebookFee,
      remarks: accepted
        ? `[REBOOKED] ${accepted.airline}${accepted.departFlight ? ` (${accepted.departFlight})` : ""}${accepted.notes ? ` | ${accepted.notes}` : ""}`
        : booking.remarks || "",
      memberRequestSummary:
        booking.bookingStatus === "REBOOK_REQUESTED" || booking.bookingStatus === "REBOOK_ACCEPTED"
          ? booking.remarks || ""
          : "",
      acceptedOffer: accepted,
      histories: booking.histories || [],
    });
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleOpenOfferModal = (booking) => {
    const defaultRebookFee = parseFloat(settings.rebooking_fee || "200.00");
    const existingQuote = rebookQuotesMap[booking.id];
    const isPriceUpdate =
      booking.bookingStatus === "REBOOK_QUOTED" || booking.bookingStatus === "REBOOK_ACCEPTED";
    const wasCancelledByAirline =
      (booking.histories || []).some((h) =>
        (h.changeLog || "").toLowerCase().includes("airline cancelled")
      ) || (booking.remarks || "").toLowerCase().includes("airline cancelled");

    const buildBlankOption = (idx) => ({
      id: `rebook-opt-${idx + 1}`,
      airlineId: booking.airlineId || airlines[0]?.id || "",
      airline: booking.airline?.name || airlines[0]?.name || "",
      tripType: booking.tripType || "ONE_WAY",
      destination: booking.destination || "",
      travelDate: new Date(booking.travelDate).toISOString().substring(0, 10),
      outboundTime: booking.outboundTime || "",
      departFlight: "",
      returnDate: booking.returnDate ? new Date(booking.returnDate).toISOString().substring(0, 10) : "",
      returnTime: booking.returnTime || "",
      returnFlight: "",
      rebookType: wasCancelledByAirline ? "INVOLUNTARY" : "VOLUNTARY",
      rebookingFee: wasCancelledByAirline ? 0 : defaultRebookFee,
      price: String(booking.ticketCost || ""),
      notes: DEFAULT_REBOOK_QUOTE_NOTE,
    });

    const initialOptions =
      existingQuote?.options?.length > 0
        ? existingQuote.options.map((o, idx) => ({
            ...buildBlankOption(idx),
            ...o,
            price: String(o.price || ""),
            notes: o.notes || DEFAULT_REBOOK_QUOTE_NOTE,
          }))
        : [buildBlankOption(0)];

    setOfferTarget({
      booking,
      isPriceUpdate,
      options: initialOptions,
      activeIdx: 0,
    });
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSubmitRebookOffer = (e) => {
    e.preventDefault();
    if (!offerTarget || !sendRebookOfferAction) return;
    setErrorMsg("");
    setSuccessMsg("");

    const cleanedOptions = offerTarget.options.map((opt, idx) => {
      const airObj = airlines.find((a) => a.id === opt.airlineId);
      return {
        ...opt,
        id: opt.id || `rebook-opt-${idx + 1}`,
        airline: airObj?.name || opt.airline || "",
        price: parseFloat(opt.price) || 0,
        rebookingFee: opt.rebookType === "INVOLUNTARY" ? 0 : parseFloat(opt.rebookingFee) || 0,
      };
    });

    const invalid = cleanedOptions.find((o) => !o.airline || !o.travelDate || o.price <= 0);
    if (invalid) {
      setErrorMsg("Please fill in Airline, New Travel Date, and Final Price for every replacement flight option.");
      return;
    }

    const formData = new FormData();
    formData.append("bookingId", offerTarget.booking.id);
    formData.append("optionsJson", JSON.stringify(cleanedOptions));

    startTransition(async () => {
      const res = await sendRebookOfferAction(formData);
      if (res && res.error) {
        setErrorMsg(res.error);
      } else {
        const wasUpdate = offerTarget.isPriceUpdate;
        setOfferTarget(null);
        setSuccessMsg(
          wasUpdate
            ? "Updated replacement flight price sent back to member for re-confirmation."
            : "Replacement flight offer sent to member for confirmation."
        );
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
      }
    });
  };

  const handleCloseEdit = () => {
    setEditingBooking(null);
  };

  const handleOpenCancelFlight = (booking) => {
    setCancelFlightTarget({
      id: booking.id,
      referenceNumber: booking.referenceNumber,
      employeeName: booking.employee?.fullName || "Borrower",
      destination: booking.destination,
      travelDate: booking.travelDate,
      loanBalance: booking.loan?.remainingBalance ?? 0,
      cancelSource: "AIRLINE_CANCELLED",
      cancelReason: "",
    });
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSubmitCancelFlight = async (e) => {
    e.preventDefault();
    if (!cancelFlightTarget || !cancelFlightAction) return;
    setErrorMsg("");
    setSuccessMsg("");

    const formData = new FormData();
    formData.append("bookingId", cancelFlightTarget.id);
    formData.append("cancelSource", cancelFlightTarget.cancelSource);
    formData.append("cancelReason", cancelFlightTarget.cancelReason);

    startTransition(async () => {
      const res = await cancelFlightAction(formData);
      if (res && res.error) {
        setErrorMsg(res.error);
      } else {
        setCancelFlightTarget(null);
        setSuccessMsg(
          "Flight marked as Cancelled. The member has been notified to choose Request Rebook or Cancel Loan & Clear Balance."
        );
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
      }
    });
  };

  const handleOpenReviewCancel = (booking) => {
    setReviewCancelTarget({
      booking,
      decision: "APPROVE",
      clearanceMode: "FULL",
      clearAmount: String(booking.loan?.remainingBalance ?? booking.ticketCost ?? 0),
      referenceNo: booking.refundReference || "",
      notes: "",
    });
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSubmitReviewCancel = (e) => {
    e.preventDefault();
    if (!reviewCancelTarget || !reviewLoanCancellationAction) return;
    setErrorMsg("");
    setSuccessMsg("");

    const formData = new FormData();
    formData.append("bookingId", reviewCancelTarget.booking.id);
    formData.append("decision", reviewCancelTarget.decision);
    formData.append("clearanceMode", reviewCancelTarget.clearanceMode);
    formData.append("clearAmount", String(reviewCancelTarget.clearAmount || "0"));
    formData.append("referenceNo", reviewCancelTarget.referenceNo || "");
    formData.append("notes", reviewCancelTarget.notes || "");

    startTransition(async () => {
      const res = await reviewLoanCancellationAction(formData);
      if (res && res.error) {
        setErrorMsg(res.error);
      } else {
        setReviewCancelTarget(null);
        setSuccessMsg(res?.message || "Loan cancellation request processed.");
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
      }
    });
  };

  const handleSubmitEdit = (e) => {
    e.preventDefault();
    const effectiveFee = editingBooking.rebookType === "INVOLUNTARY" ? 0 : (parseFloat(editingBooking.rebookingFee) || 0);
    const formData = new FormData(e.target);
    formData.set("bookingId", editingBooking.id);
    formData.set("rebookType", editingBooking.rebookType);
    formData.set("rebookingFee", String(effectiveFee));
    setPendingRebook({
      formData,
      effectiveFee,
      referenceNumber: editingBooking.referenceNumber,
      rebookType: editingBooking.rebookType,
    });
  };

  const executeRebookSubmit = () => {
    if (!pendingRebook) return;
    setErrorMsg("");
    setSuccessMsg("");
    const { formData } = pendingRebook;
    setPendingRebook(null);

    startTransition(async () => {
      const res = await updateBookingAction(formData);
      if (res && res.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg("Flight rebooked and loan details updated successfully!");
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        setTimeout(() => {
          setEditingBooking(null);
        }, 1500);
      }
    });
  };

  // Filter bookings based on Search and Status Filter
  const rebookQueueStatuses = ["REBOOK_REQUESTED", "REBOOK_QUOTED", "REBOOK_ACCEPTED"];
  const cancelledLifecycleStatuses = [
    "CANCELLED",
    "REBOOK_REQUESTED",
    "REBOOK_QUOTED",
    "REBOOK_ACCEPTED",
    "CANCEL_CLEAR_REQUESTED",
    "CANCEL_CLEAR_APPROVED",
    "CANCELLED_CLEARED",
    "REFUND_REQUESTED",
    "REFUND_APPROVED",
    "REFUND_PENDING",
    "REFUNDED",
    "TRAVEL_FUND",
    "NON_REFUNDABLE",
  ];

  const filteredBookings = bookings.filter((book) => {
    const loanStatus = book.loan?.status || "NO_LOAN";
    const bStatus = book.bookingStatus || "CONFIRMED";

    if (statusFilter === "PAID_SETTLED") {
      if (loanStatus !== "FULLY_PAID" && !["CANCELLED_CLEARED", "REFUNDED"].includes(bStatus)) {
        return false;
      }
    } else if (statusFilter === "REBOOK_QUEUE") {
      if (!rebookQueueStatuses.includes(bStatus)) return false;
    } else if (statusFilter === "CANCELLED_CLEARANCE") {
      if (!cancelledLifecycleStatuses.includes(bStatus)) return false;
    } else {
      const isInProgressDisruption = [
        "CANCELLED",
        "REBOOK_REQUESTED",
        "REBOOK_QUOTED",
        "REBOOK_ACCEPTED",
        "CANCEL_CLEAR_REQUESTED",
        "CANCEL_CLEAR_APPROVED",
        "REFUND_REQUESTED",
        "REFUND_APPROVED",
      ].includes(bStatus);
      if (loanStatus === "FULLY_PAID" && !isInProgressDisruption) return false;
      if (statusFilter !== "ALL" && loanStatus !== statusFilter) return false;
    }

    const term = searchTerm.toLowerCase().trim();
    const refMatch = (book.referenceNumber || "").toLowerCase().includes(term);
    const empMatch = (book.employee?.fullName || "").toLowerCase().includes(term);
    const empIdMatch = (book.employee?.employeeId || "").toLowerCase().includes(term);
    const officeMatch = (book.employee?.office?.name || "").toLowerCase().includes(term);
    const posMatch = (book.employee?.position || "").toLowerCase().includes(term);
    const destMatch = (book.destination || "").toLowerCase().includes(term);
    const airMatch = (book.airline?.name || "").toLowerCase().includes(term);
    const passNameMatch = (book.passengerName || "").toLowerCase().includes(term);
    const passRelMatch = (book.passengerRelationship || "").toLowerCase().includes(term);
    const agentMatch = (book.bookedBy?.name || "Admin").toLowerCase().includes(term);
    const statusMatch = loanStatus.toLowerCase().includes(term);
    const remarksMatch = (book.remarks || "").toLowerCase().includes(term);
    const tripTypeMatch = (book.tripType || "").toLowerCase().includes(term);
    const travelDateMatch = book.travelDate ? new Date(book.travelDate).toLocaleDateString().toLowerCase().includes(term) : false;
    const dueDateMatch = book.loan?.dueDate ? new Date(book.loan.dueDate).toLocaleDateString().toLowerCase().includes(term) : false;
    const costMatch = String(book.ticketCost || "").includes(term);
    const totalMatch = String(book.loan?.totalAmountPayable || "").includes(term);
    const balanceMatch = String(book.loan?.remainingBalance || "").includes(term);

    const matchesSearch =
      !term ||
      refMatch ||
      empMatch ||
      empIdMatch ||
      officeMatch ||
      posMatch ||
      destMatch ||
      airMatch ||
      passNameMatch ||
      passRelMatch ||
      agentMatch ||
      statusMatch ||
      remarksMatch ||
      tripTypeMatch ||
      travelDateMatch ||
      dueDateMatch ||
      costMatch ||
      totalMatch ||
      balanceMatch;

    return matchesSearch;
  });

  // Count aggregates for navigation tab badges
  const activeOnly = bookings.filter(
    (b) =>
      b.loan?.status !== "FULLY_PAID" ||
      [
        "CANCELLED",
        "REBOOK_REQUESTED",
        "REBOOK_QUOTED",
        "REBOOK_ACCEPTED",
        "CANCEL_CLEAR_REQUESTED",
        "CANCEL_CLEAR_APPROVED",
        "REFUND_REQUESTED",
        "REFUND_APPROVED",
      ].includes(b.bookingStatus)
  );
  const countAll = activeOnly.length;
  const countActive = activeOnly.filter((b) => b.loan?.status === "ACTIVE").length;
  const countOverdue = activeOnly.filter((b) => b.loan?.status === "OVERDUE").length;
  const countRebookQueue = bookings.filter((b) => rebookQueueStatuses.includes(b.bookingStatus)).length;
  const countCancelledClearance = bookings.filter((b) =>
    cancelledLifecycleStatuses.includes(b.bookingStatus || "CONFIRMED")
  ).length;
  const countPaidSettled = bookings.filter(
    (b) => b.loan?.status === "FULLY_PAID" || ["CANCELLED_CLEARED", "REFUNDED"].includes(b.bookingStatus)
  ).length;

  // Pagination indexing calculations
  const totalRecords = filteredBookings.length;
  const totalPages = Math.ceil(totalRecords / pageSize) || 1;
  const activePage = Math.min(currentPage, totalPages);
  const paginatedBookings = filteredBookings.slice((activePage - 1) * pageSize, activePage * pageSize);

  return (
    <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col relative">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
            Booking Ledgers & Loan Accounts Console
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
            Search, filter, and inspect cooperative active flight balances and loan details.
          </p>
        </div>
      </div>

      {/* Advanced Filter, Search, and Page Size Options */}
      <div className="p-4 bg-slate-50/20 border-b border-slate-200 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Input bar */}
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search employee, reference, destination, or airline..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="block w-full rounded-xl border border-slate-250 pl-9 pr-4 py-2 text-slate-900 placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all bg-white font-medium shadow-sm"
            />
          </div>

          {/* Page Size Selector */}
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 shrink-0">
            <span>Show:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(parseInt(e.target.value));
                setCurrentPage(1);
              }}
              className="rounded-lg border border-slate-250 px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-800 bg-white cursor-pointer font-bold font-mono text-xs shadow-sm"
            >
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
            <span>entries</span>
          </div>
        </div>

        {/* Tab Badges for Quick Filtering */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ALL", label: "All Active Debts", count: countAll, bg: "bg-slate-100 text-slate-700 border border-slate-200/50", activeBg: "bg-slate-800 text-white" },
            { id: "ACTIVE", label: "Active Loans", count: countActive, bg: "bg-blue-50 text-blue-700 border border-blue-100/50", activeBg: "bg-blue-600 text-white" },
            { id: "OVERDUE", label: "Overdue Debts", count: countOverdue, bg: "bg-rose-50 text-rose-700 border border-rose-100/50", activeBg: "bg-rose-600 text-white" },
            ...(countRebookQueue > 0
              ? [{ id: "REBOOK_QUEUE", label: "Rebook Queue", count: countRebookQueue, bg: "bg-amber-50 text-amber-800 border border-amber-200", activeBg: "bg-amber-600 text-white" }]
              : []),
            ...(countCancelledClearance > 0
              ? [{ id: "CANCELLED_CLEARANCE", label: "Cancelled / Clearance", count: countCancelledClearance, bg: "bg-rose-50 text-rose-800 border border-rose-200", activeBg: "bg-rose-700 text-white" }]
              : []),
            { id: "PAID_SETTLED", label: "Paid / Settled", count: countPaidSettled, bg: "bg-emerald-50 text-emerald-700 border border-emerald-200/70", activeBg: "bg-emerald-600 text-white" },
          ].map((tab) => {
            const isActive = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setStatusFilter(tab.id);
                  setCurrentPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer select-none shadow-sm ${
                  isActive ? tab.activeBg : `${tab.bg} hover:brightness-95`
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono font-black ${
                  isActive ? "bg-white/20 text-white" : "bg-black/5 text-slate-600"
                }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* HORIZONTAL SCROLL CONTAINER TO PREVENT ELEMENTS HORIZONTAL OVERFLOW */}
      <div className="overflow-x-auto w-full select-none">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider">
            <tr>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Ref No. / Airline</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Employee / Office</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100 text-center">Max Flights</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Destination & Flights</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Ticket Cost</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Loan Payable</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Balance</th>
              <th scope="col" className="px-4 py-3 border-b border-slate-100">Status</th>
              {(session.role === "AGENT" || session.role === "ADMIN") && (
                <th scope="col" className="px-4 py-3 text-right no-print border-b border-slate-100">Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700 bg-white">
            {paginatedBookings.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-slate-400 font-medium">
                  {searchTerm || statusFilter !== "ALL"
                    ? "No records matched your active search and filter criteria."
                    : "No bookings created yet. Complete the form to register one."}
                </td>
              </tr>
            ) : (
              paginatedBookings.map((book) => {
                const loan = book.loan;
                const hasHistories = book.histories && book.histories.length > 0;
                const outstandingFlights = flightCountMap[book.employeeId] || 0;

                return (
                  <tr key={book.id} className="hover:bg-slate-50/50 transition-colors border-l-4 border-transparent hover:border-primary">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="block font-black text-slate-800 font-mono text-xs">{book.referenceNumber}</span>
                      <span className="block text-[10px] font-bold text-slate-400 mt-0.5">{book.airline.name}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDrawerEmployeeId(book.employeeId)}
                          className="font-bold text-primary hover:underline text-xs text-left cursor-pointer"
                          title="Open 360° Borrower Profile Drawer"
                        >
                          {book.employee.fullName}
                        </button>
                        <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono font-black border ${
                          outstandingFlights >= maxActiveFlights 
                            ? "bg-rose-50 text-rose-700 border-rose-100" 
                            : "bg-slate-50 text-slate-700 border-slate-200"
                        }`} title="Outstanding flights / limit">
                          {outstandingFlights}/{maxActiveFlights}
                        </span>
                      </div>
                      <span className="block text-[9px] font-black text-slate-400 mt-0.5 uppercase tracking-wide">{book.employee.office.name}</span>
                      {book.passengerName && (
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-700 bg-rose-50/70 border border-rose-200 px-2 py-0.5 rounded-lg leading-none">
                            Relative: {book.passengerName} ({book.passengerRelationship})
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center whitespace-nowrap font-mono font-bold text-slate-800">
                      <span className={`inline-flex px-2 py-1 rounded text-xs ${
                        outstandingFlights >= maxActiveFlights 
                          ? "bg-rose-50 text-rose-700 border border-rose-100" 
                          : "bg-slate-50 text-slate-700 border border-slate-100"
                      }`}>
                        {outstandingFlights}/{maxActiveFlights}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="block font-bold text-slate-700 text-xs">{book.destination}</span>
                      
                      {/* Separate Outbound and Inbound Trip Information */}
                      <div className="mt-1 space-y-0.5 text-[10px] font-medium text-slate-500">
                        <div className="flex items-center gap-1">
                          <span className="text-primary font-bold">Out:</span>
                          <span>
                            {new Date(book.travelDate).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                          {book.outboundTime && (
                            <span className="font-mono text-slate-400">
                              @{book.outboundTime}
                            </span>
                          )}
                        </div>

                        {(book.tripType === "ROUND_TRIP" || book.tripType === "CONNECTING") && book.returnDate && (
                          <div className="flex items-center gap-1">
                            <span className="text-blue-800 font-bold">
                              {book.tripType === "CONNECTING" ? "Leg 2:" : "Ret:"}
                            </span>
                            <span>
                              {new Date(book.returnDate).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </span>
                            {book.returnTime && (
                              <span className="font-mono text-slate-400">
                                @{book.returnTime}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <span className={`inline-flex mt-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold border uppercase tracking-wider ${
                        book.tripType === "ROUND_TRIP"
                          ? "bg-blue-50 text-blue-700 border-blue-200/50"
                          : "bg-slate-50 text-slate-600 border-slate-200/50"
                      }`}>
                        {book.tripType === "ROUND_TRIP" ? "Round-Trip" : book.tripType === "CONNECTING" ? "Connecting" : "One-Way"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-600 whitespace-nowrap">
                      ₱{book.ticketCost.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      {(book.serviceFee > 0 || (book.baggageFee || 0) > 0) && (
                        <span className="block text-[9px] text-slate-400 font-normal mt-0.5">
                          Incl. ₱{(book.serviceFee || 0).toLocaleString()} markup • ₱{(book.baggageFee || 0).toLocaleString()} bag
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono whitespace-nowrap">
                      {loan ? (
                        <>
                          <span className="block font-bold text-primary">
                            ₱{loan.totalAmountPayable.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </span>
                          <span className="block text-[9px] text-slate-400 mt-0.5 font-medium">
                            ₱{loan.monthlyInstallment.toLocaleString("en-US", { minimumFractionDigits: 2 })}/mo ({loan.monthlyInstallment > 0 ? Math.max(1, Math.round(loan.totalAmountPayable / loan.monthlyInstallment)) : 1}m)
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400 font-medium">No Loan</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {loan ? `₱${loan.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "-"}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {(() => {
                        const bStatus = book.bookingStatus || "CONFIRMED";
                        let badgeLabel = loan?.status === "FULLY_PAID" ? "Fully Paid" : loan?.status === "OVERDUE" ? "Overdue" : "Active";
                        let badgeClass =
                          loan?.status === "FULLY_PAID"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : loan?.status === "OVERDUE"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-blue-50 text-blue-800 border-blue-200";

                        if (bStatus === "CANCELLED") {
                          badgeLabel = "Cancelled";
                          badgeClass = "bg-rose-50 text-rose-700 border-rose-200";
                        } else if (bStatus === "REBOOK_REQUESTED") {
                          badgeLabel = "Rebook Requested";
                          badgeClass = "bg-amber-50 text-amber-900 border-amber-200";
                        } else if (bStatus === "REBOOK_QUOTED") {
                          badgeLabel = "Offer Sent";
                          badgeClass = "bg-blue-50 text-blue-800 border-blue-200";
                        } else if (bStatus === "REBOOK_ACCEPTED") {
                          badgeLabel = "Ready to Rebook";
                          badgeClass = "bg-emerald-50 text-emerald-800 border-emerald-200";
                        } else if (["CANCEL_CLEAR_REQUESTED", "REFUND_REQUESTED", "REFUND_PENDING"].includes(bStatus)) {
                          badgeLabel = "Cancel Requested";
                          badgeClass = "bg-amber-50 text-amber-900 border-amber-200";
                        } else if (["CANCEL_CLEAR_APPROVED", "REFUND_APPROVED"].includes(bStatus)) {
                          badgeLabel = "Clearance Approved";
                          badgeClass = "bg-indigo-50 text-indigo-800 border-indigo-200";
                        } else if (["CANCELLED_CLEARED", "REFUNDED"].includes(bStatus)) {
                          badgeLabel = "Cancelled & Cleared";
                          badgeClass = "bg-slate-100 text-slate-700 border-slate-200";
                        } else if (bStatus === "TRAVEL_FUND") {
                          badgeLabel = "Travel Fund";
                          badgeClass = "bg-indigo-50 text-indigo-800 border-indigo-200";
                        } else if (bStatus === "NON_REFUNDABLE") {
                          badgeLabel = "Non-Cancellable";
                          badgeClass = "bg-rose-50 text-rose-700 border-rose-200";
                        }

                        return (
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}
                            >
                              {badgeLabel}
                            </span>
                            {(bStatus === "REBOOKED" || hasHistories) && (
                              <div className="flex items-center gap-2 text-[10px]">
                                {bStatus === "REBOOKED" && (
                                  <span className="font-semibold text-blue-700">Rebooked</span>
                                )}
                                {hasHistories && (
                                  <button
                                    onClick={() => handleOpenHistory(book)}
                                    type="button"
                                    className="font-semibold text-slate-500 hover:text-primary hover:underline cursor-pointer"
                                    title="View full flight change & cancellation history"
                                  >
                                    History ({book.histories.length})
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    {(session.role === "AGENT" || session.role === "ADMIN") && (() => {
                      const bStatus = book.bookingStatus || "CONFIRMED";
                      const travelDateObj = new Date(book.travelDate);
                      const returnDateObj = book.returnDate ? new Date(book.returnDate) : null;
                      const targetDate = returnDateObj && returnDateObj > travelDateObj ? returnDateObj : travelDateObj;
                      const targetDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
                      const todayStart = new Date();
                      todayStart.setHours(0, 0, 0, 0);
                      const isFlightDatePassed = targetDay < todayStart;
                      const isNormalFlight = bStatus === "CONFIRMED" || bStatus === "REBOOKED";
                      const isFlightCompleted = isNormalFlight && isFlightDatePassed;

                      return (
                        <td className="px-4 py-3.5 text-right no-print space-x-1 whitespace-nowrap">
                          {isFlightCompleted ? (
                            <span className="text-[10px] font-extrabold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg select-none inline-block">
                              Flight Completed
                            </span>
                          ) : bStatus === "REBOOK_REQUESTED" ? (
                            <button
                              type="button"
                              onClick={() => handleOpenOfferModal(book)}
                              className="bg-primary hover:bg-primary-hover text-white font-bold text-[10px] transition-colors py-1.5 px-2.5 rounded-lg cursor-pointer inline-block shadow-2xs"
                            >
                              Offer Replacement
                            </button>
                          ) : bStatus === "REBOOK_QUOTED" ? (
                            <button
                              type="button"
                              onClick={() => handleOpenOfferModal(book)}
                              className="text-amber-800 hover:bg-amber-100 font-semibold text-[10px] transition-colors py-1 px-2.5 rounded-lg bg-amber-50 border border-amber-200 cursor-pointer inline-block"
                              title="Update replacement flight options or price"
                            >
                              Update Offer
                            </button>
                          ) : bStatus === "REBOOK_ACCEPTED" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(book)}
                                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] transition-colors py-1.5 px-2.5 rounded-lg cursor-pointer inline-block shadow-2xs"
                              >
                                Confirm &amp; Rebook
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenOfferModal(book)}
                                className="text-amber-800 hover:bg-amber-100 font-semibold text-[10px] transition-colors py-1 px-2 rounded-lg bg-amber-50 border border-amber-200 cursor-pointer inline-block"
                                title="Send updated price back to member for re-confirmation"
                              >
                                Update Price
                              </button>
                            </>
                          ) : bStatus === "CANCELLED" ? (
                            <button
                              type="button"
                              onClick={() => handleOpenOfferModal(book)}
                              className="text-primary hover:bg-blue-50 font-bold text-[10px] transition-colors py-1 px-2.5 rounded-lg border border-blue-200 cursor-pointer inline-block"
                              title="Send replacement flight options to member"
                            >
                              Offer Replacement
                            </button>
                          ) : [
                              "CANCEL_CLEAR_REQUESTED",
                              "CANCEL_CLEAR_APPROVED",
                              "REFUND_REQUESTED",
                              "REFUND_PENDING",
                              "REFUND_APPROVED",
                            ].includes(bStatus) ? (
                            <button
                              type="button"
                              onClick={() => handleOpenReviewCancel(book)}
                              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] transition-colors py-1.5 px-2.5 rounded-lg cursor-pointer inline-block shadow-2xs"
                            >
                              Review Cancel
                            </button>
                          ) : ["CANCELLED_CLEARED", "REFUNDED", "TRAVEL_FUND", "NON_REFUNDABLE"].includes(bStatus) ? (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg inline-block">
                              {["CANCELLED_CLEARED", "REFUNDED"].includes(bStatus)
                                ? "Balance Cleared"
                                : bStatus === "TRAVEL_FUND"
                                ? "Travel Fund"
                                : "Loan Active"}
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(book)}
                                className="text-primary hover:text-primary-hover font-bold text-[10px] transition-colors py-1 px-2.5 rounded-lg hover:bg-slate-100 border border-slate-200 cursor-pointer inline-block"
                              >
                                Rebook
                              </button>
                              {cancelFlightAction && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenCancelFlight(book)}
                                  className="text-rose-700 hover:bg-rose-100 font-semibold text-[10px] transition-colors py-1 px-2.5 rounded-lg bg-rose-50 border border-rose-200 cursor-pointer inline-block"
                                  title="Mark flight as Cancelled so member can request Rebook or Clear Unpaid Balance"
                                >
                                  Cancel Flight
                                </button>
                              )}
                            </>
                          )}
                          {isNormalFlight && (
                            <DeleteButton
                              id={book.id}
                              action={cancelBookingAction}
                              label="Archive"
                              className="text-slate-500 hover:text-danger font-semibold text-[10px] transition-colors py-1 px-2 rounded-lg hover:bg-rose-50 border border-slate-200 cursor-pointer inline-block disabled:opacity-50"
                              confirmMessage={`Are you sure you want to archive booking reference "${book.referenceNumber}"? This will move the booking and its associated loan to Archived Bookings.`}
                            />
                          )}
                        </td>
                      );
                    })()}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Stateful Client-Side Pagination controls */}
      {totalRecords > 0 && (
        <div className="p-4 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-bold text-slate-500">
          <div>
            Showing <span className="text-slate-800 font-black">{(activePage - 1) * pageSize + 1}</span> to{" "}
            <span className="text-slate-800 font-black">{Math.min(activePage * pageSize, totalRecords)}</span> of{" "}
            <span className="text-slate-800 font-black">{totalRecords}</span> entries
            {searchTerm && <span> (filtered from {countAll} total)</span>}
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto select-none">
            <button
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              disabled={activePage === 1}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer font-bold shadow-sm"
            >
              &larr; Prev
            </button>
            
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - activePage) <= 1)
                .map((page, idx, arr) => {
                  const isEllipsis = idx > 0 && page - arr[idx - 1] > 1;
                  return (
                    <React.Fragment key={page}>
                      {isEllipsis && <span className="px-1 text-slate-400">...</span>}
                      <button
                        onClick={() => setCurrentPage(page)}
                        className={`w-7.5 h-7.5 flex items-center justify-center rounded-lg text-xs font-mono font-black border transition-all cursor-pointer ${
                          activePage === page
                            ? "bg-primary text-white border-primary"
                            : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"
                        }`}
                      >
                        {page}
                      </button>
                    </React.Fragment>
                  );
                })}
            </div>

            <button
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              disabled={activePage === totalPages}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer font-bold shadow-sm"
            >
              Next &rarr;
            </button>
          </div>
        </div>
      )}

      {/* Editing / Rebooking Modal — Wide Horizontal PC Layout */}
      {editingBooking && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center shrink-0">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Rebook Ticket / Edit Details
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ref: <span className="font-mono font-bold text-primary">{editingBooking.referenceNumber}</span>
                  {editingBooking.employeeName && (
                    <> • <span className="font-semibold text-slate-700">{editingBooking.employeeName}</span></>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseEdit}
                className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {editingBooking.memberRequestSummary && (
                  <div
                    className={`rounded-xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      editingBooking.acceptedOffer
                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                        : "bg-amber-50 border-amber-200 text-amber-950"
                    }`}
                  >
                    <div>
                      <span
                        className={`block text-[10px] font-bold uppercase tracking-wider ${
                          editingBooking.acceptedOffer ? "text-emerald-800" : "text-amber-800"
                        }`}
                      >
                        {editingBooking.acceptedOffer
                          ? "Member Accepted Replacement Flight (Pre-Filled)"
                          : "Member Rebook Request Details"}
                      </span>
                      <p className="font-semibold mt-0.5">
                        {editingBooking.memberRequestSummary.replace(/^\[(REBOOK REQUEST|REBOOK ACCEPTED)\]\s*/i, "")}
                      </p>
                    </div>
                  </div>
                )}

                {/* 2-Column Horizontal PC Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {/* LEFT COLUMN: Flight & Schedule Details */}
                  <div className="space-y-4">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Flight &amp; Schedule Details
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                          Partner Airline
                        </label>
                        <select
                          name="airlineId"
                          required
                          defaultValue={editingBooking.airlineId}
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-sm bg-white"
                        >
                          {airlines.map((air) => (
                            <option key={air.id} value={air.id}>
                              {air.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                          Trip Type
                        </label>
                        <select
                          name="tripType"
                          required
                          value={editingBooking.tripType}
                          onChange={(e) => setEditingBooking({ ...editingBooking, tripType: e.target.value })}
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-sm bg-white font-medium"
                        >
                          <option value="ONE_WAY">One-Way (1 Flight)</option>
                          <option value="ROUND_TRIP">Round-Trip (2 Flights)</option>
                          <option value="CONNECTING">Connecting (2 Flights)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Destination / Route
                      </label>
                      <input
                        type="text"
                        name="destination"
                        required
                        autoComplete="off"
                        defaultValue={editingBooking.destination}
                        className="w-full h-10 rounded-xl border border-slate-300 px-3.5 focus:border-primary focus:outline-none text-slate-900 text-sm"
                      />
                    </div>

                    {/* Outbound Travel Details */}
                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-2.5">
                      <span className="block text-[11px] font-bold text-primary uppercase tracking-wider">
                        Outbound Schedule
                      </span>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1 whitespace-nowrap">
                            Departure Date
                          </label>
                          <input
                            type="date"
                            name="travelDate"
                            required
                            defaultValue={editingBooking.travelDate}
                            className="w-full h-10 rounded-lg border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1 whitespace-nowrap">
                            Departure Time
                          </label>
                          <input
                            type="time"
                            name="outboundTime"
                            required
                            defaultValue={editingBooking.outboundTime}
                            className="w-full h-10 rounded-lg border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-xs bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Inbound / Connecting Details */}
                    {(editingBooking.tripType === "ROUND_TRIP" || editingBooking.tripType === "CONNECTING") && (
                      <div className="bg-blue-50/50 p-3.5 rounded-xl border border-blue-200/70 space-y-2.5">
                        <span className="block text-[11px] font-bold text-blue-800 uppercase tracking-wider">
                          {editingBooking.tripType === "ROUND_TRIP" ? "Return Schedule" : "Connecting Leg Schedule"}
                        </span>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-blue-700 mb-1 whitespace-nowrap">
                              Date
                            </label>
                            <input
                              type="date"
                              name="returnDate"
                              required
                              autoComplete="off"
                              defaultValue={editingBooking.returnDate}
                              className="w-full h-10 rounded-lg border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-xs bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-blue-700 mb-1 whitespace-nowrap">
                              Time
                            </label>
                            <input
                              type="time"
                              name="returnTime"
                              required
                              autoComplete="off"
                              defaultValue={editingBooking.returnTime}
                              className="w-full h-10 rounded-lg border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-xs bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN: Fare, Rebook Fee, Remarks & History */}
                  <div className="space-y-4">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Fare Recalculation &amp; Notes
                    </span>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                        Rebook Type
                      </label>
                      <select
                        name="rebookType"
                        value={editingBooking.rebookType}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingBooking({
                            ...editingBooking,
                            rebookType: val,
                            rebookingFee: val === "INVOLUNTARY" ? 0 : parseFloat(settings.rebooking_fee || "200.00"),
                          });
                        }}
                        className="w-full h-10 rounded-xl border border-slate-300 px-3 focus:border-primary focus:outline-none text-slate-900 text-sm font-medium bg-white"
                      >
                        <option value="VOLUNTARY">Voluntary (Passenger Request)</option>
                        <option value="INVOLUNTARY">Involuntary (Airline Change — ₱0 Fee)</option>
                      </select>
                    </div>

                    {/* Perfectly Aligned Side-by-Side Fare & Fee */}
                    <div className="grid grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                          New Total Fare (₱)
                        </label>
                        <input
                          type="number"
                          name="ticketCost"
                          required
                          min="1"
                          step="0.01"
                          autoComplete="off"
                          value={editingBooking.ticketCost}
                          onChange={(e) => setEditingBooking({ ...editingBooking, ticketCost: parseFloat(e.target.value) || 0 })}
                          className="w-full h-10 rounded-xl border border-slate-300 px-3.5 focus:border-primary focus:outline-none text-slate-900 text-sm font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-amber-800 mb-1 whitespace-nowrap">
                          Rebooking Fee (₱)
                        </label>
                        <input
                          type="number"
                          name="rebookingFee"
                          min="0"
                          step="0.01"
                          disabled={editingBooking.rebookType === "INVOLUNTARY"}
                          value={editingBooking.rebookType === "INVOLUNTARY" ? 0 : editingBooking.rebookingFee}
                          onChange={(e) => setEditingBooking({ ...editingBooking, rebookingFee: parseFloat(e.target.value) || 0 })}
                          className="w-full h-10 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-amber-900 text-sm font-bold font-mono disabled:opacity-60"
                        />
                      </div>
                    </div>

                    {/* Calculated New Loan Principal Total */}
                    <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center justify-between text-blue-900">
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-blue-700">
                          New Loan Principal Total
                        </span>
                        <p className="text-[11px] text-blue-700/80">
                          Fare + Rebooking Fee ({editingBooking.rebookType === "INVOLUNTARY" ? "Waived" : "Voluntary"})
                        </p>
                      </div>
                      <span className="text-lg font-black font-mono">
                        ₱{((editingBooking.ticketCost || 0) + (editingBooking.rebookType === "INVOLUNTARY" ? 0 : (parseFloat(editingBooking.rebookingFee) || 0))).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    {/* Remarks */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Remarks / Change Reason
                      </label>
                      <textarea
                        name="remarks"
                        rows="2"
                        defaultValue={editingBooking.remarks}
                        placeholder="Reason for rebooking..."
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 focus:border-primary focus:outline-none text-slate-900 text-xs"
                      />
                    </div>

                    {/* Rebooking History logs */}
                    {editingBooking.histories.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                          Flight History ({editingBooking.histories.length})
                        </span>
                        <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                          {editingBooking.histories.map((hist) => (
                            <div key={hist.id} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-[11px] space-y-0.5">
                              <p className="text-slate-700 leading-snug">{hist.changeLog}</p>
                              <p className="text-slate-400 text-[10px]">
                                {hist.updatedBy} • {new Date(hist.createdAt).toLocaleString()}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseEdit}
                  className="h-10 px-4 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-10 px-5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isPending ? "Processing..." : "Save Changes (Rebook)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 360° Borrower Profile Slide-Over Drawer */}
      <BorrowerProfileDrawer
        employeeId={drawerEmployeeId}
        onClose={() => setDrawerEmployeeId(null)}
      />

      {/* Cancel Flight Modal — Horizontal PC Layout */}
      {cancelFlightTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  Flight Cancellation
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">
                  Mark Flight as Cancelled —{" "}
                  <span className="font-mono text-primary">{cancelFlightTarget.referenceNumber}</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelFlightTarget(null)}
                className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitCancelFlight} className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Affected Booking
                    </span>
                    <p className="font-bold text-slate-900 text-sm">{cancelFlightTarget.employeeName}</p>
                    <p className="font-semibold text-slate-700">{cancelFlightTarget.destination}</p>
                    <p className="text-slate-500">
                      Travel Date:{" "}
                      <strong className="text-slate-800">
                        {new Date(cancelFlightTarget.travelDate).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </strong>
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Once marked <strong>Cancelled</strong>, the member will immediately see options on their dashboard to{" "}
                    <strong>Request Rebook</strong> (replacement flight offers) or{" "}
                    <strong>Cancel Loan &amp; Clear Balance</strong> (routed back to Agent for approval, then logged to Cashier for viewing).
                  </p>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Cancellation Type
                    </label>
                    <select
                      value={cancelFlightTarget.cancelSource}
                      onChange={(e) =>
                        setCancelFlightTarget({ ...cancelFlightTarget, cancelSource: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-800 bg-white focus:border-primary focus:outline-none"
                    >
                      <option value="AIRLINE_CANCELLED">Airline Cancelled Flight (Involuntary)</option>
                      <option value="PASSENGER_REQUESTED">Passenger Requested Cancellation (Voluntary)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Reason / Note to Member *
                    </label>
                    <textarea
                      rows="3"
                      required
                      placeholder="e.g. Cebu Pacific cancelled due to weather disturbance. Called member to choose Rebook or Clear Unpaid Balance."
                      value={cancelFlightTarget.cancelReason}
                      onChange={(e) =>
                        setCancelFlightTarget({ ...cancelFlightTarget, cancelReason: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCancelFlightTarget(null)}
                  className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-10 px-5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isPending ? "Updating..." : "Confirm Cancel Flight"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offer Replacement Flight Modal (Agent sends 1–3 replacement options like regular Flight Quote) */}
      {offerTarget && (() => {
        const { booking, isPriceUpdate, options, activeIdx } = offerTarget;
        const currentOpt = options[activeIdx] || options[0];

        const updateOpt = (patch) => {
          setOfferTarget((prev) => ({
            ...prev,
            options: prev.options.map((o, i) => (i === prev.activeIdx ? { ...o, ...patch } : o)),
          }));
        };

        const addOption = () => {
          if (options.length >= 3) return;
          const nextOpt = {
            ...currentOpt,
            id: `rebook-opt-${options.length + 1}`,
            departFlight: "",
            price: "",
            notes: DEFAULT_REBOOK_QUOTE_NOTE,
          };
          setOfferTarget((prev) => ({
            ...prev,
            options: [...prev.options, nextOpt],
            activeIdx: prev.options.length,
          }));
        };

        const removeOption = (idx) => {
          if (options.length <= 1) return;
          const next = options.filter((_, i) => i !== idx);
          setOfferTarget((prev) => ({
            ...prev,
            options: next,
            activeIdx: Math.min(prev.activeIdx, next.length - 1),
          }));
        };

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {isPriceUpdate ? "Update Replacement Flight Price" : "Offer Replacement Flight"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {booking.employee?.fullName} • Ref{" "}
                    <span className="font-mono font-semibold text-primary">{booking.referenceNumber}</span> •{" "}
                    <span className="font-semibold text-slate-700">{booking.destination}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOfferTarget(null)}
                  className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitRebookOffer} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
                  {booking.remarks && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-950">
                      <strong className="font-semibold">Latest Note / Member Preference:</strong>{" "}
                      {booking.remarks.replace(/^\[(REBOOK REQUEST|CANCELLED|REBOOK OFFER|REBOOK ACCEPTED)\]\s*/i, "")}
                    </div>
                  )}

                  {/* Option Tabs */}
                  <div className="flex flex-wrap items-center gap-2">
                    {options.map((_, idx) => (
                      <div key={idx} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => setOfferTarget({ ...offerTarget, activeIdx: idx })}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                            activeIdx === idx
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          Option {idx + 1}
                        </button>
                        {options.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeOption(idx)}
                            className="ml-1 text-slate-400 hover:text-rose-600 text-xs font-bold px-1 cursor-pointer"
                            title="Remove option"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                    {options.length < 3 && (
                      <button
                        type="button"
                        onClick={addOption}
                        className="h-8 px-3 rounded-lg text-xs font-semibold text-primary hover:bg-blue-50 cursor-pointer"
                      >
                        + Add Option
                      </button>
                    )}
                  </div>

                  {/* Horizontal 2-Column PC Layout */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                    {/* Left: Flight & Schedule */}
                    <div className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                          Airline *
                        </label>
                        <select
                          required
                          value={currentOpt.airlineId}
                          onChange={(e) => {
                            const air = airlines.find((a) => a.id === e.target.value);
                            updateOpt({ airlineId: e.target.value, airline: air?.name || "" });
                          }}
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none"
                        >
                          {airlines.map((air) => (
                            <option key={air.id} value={air.id}>
                              {air.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Route / Destination *
                        </label>
                        <input
                          type="text"
                          required
                          value={currentOpt.destination}
                          onChange={(e) => updateOpt({ destination: e.target.value })}
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-primary focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                            New Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={currentOpt.travelDate}
                            onChange={(e) => updateOpt({ travelDate: e.target.value })}
                            className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-xs text-slate-900 bg-white focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                            Depart Time
                          </label>
                          <input
                            type="time"
                            value={currentOpt.outboundTime}
                            onChange={(e) => updateOpt({ outboundTime: e.target.value })}
                            className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-xs text-slate-900 bg-white focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                            Flight No.
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 5J 643"
                            value={currentOpt.departFlight}
                            onChange={(e) => updateOpt({ departFlight: e.target.value })}
                            className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      {(booking.tripType === "ROUND_TRIP" || booking.tripType === "CONNECTING") && (
                        <div className="grid grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 items-end">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 whitespace-nowrap">
                              Leg 2 Date
                            </label>
                            <input
                              type="date"
                              value={currentOpt.returnDate}
                              onChange={(e) => updateOpt({ returnDate: e.target.value })}
                              className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900 bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 whitespace-nowrap">
                              Time
                            </label>
                            <input
                              type="time"
                              value={currentOpt.returnTime}
                              onChange={(e) => updateOpt({ returnTime: e.target.value })}
                              className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900 bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 whitespace-nowrap">
                              Flight No.
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. 5J 644"
                              value={currentOpt.returnFlight}
                              onChange={(e) => updateOpt({ returnFlight: e.target.value })}
                              className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900 bg-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right: Pricing & Note */}
                    <div className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                          Rebook Type
                        </label>
                        <select
                          value={currentOpt.rebookType}
                          onChange={(e) =>
                            updateOpt({
                              rebookType: e.target.value,
                              rebookingFee:
                                e.target.value === "INVOLUNTARY"
                                  ? 0
                                  : parseFloat(settings.rebooking_fee || "200.00"),
                            })
                          }
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900 bg-white focus:border-primary focus:outline-none"
                        >
                          <option value="INVOLUNTARY">Involuntary / Airline Cancelled (₱0 Fee)</option>
                          <option value="VOLUNTARY">Voluntary Rebook</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3 items-end">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 whitespace-nowrap">
                            Updated Price (₱) *
                          </label>
                          <input
                            type="number"
                            required
                            min="1"
                            step="0.01"
                            placeholder="Enter price"
                            value={currentOpt.price}
                            onChange={(e) => updateOpt({ price: e.target.value })}
                            className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-mono font-bold text-slate-900 focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-amber-800 mb-1 whitespace-nowrap">
                            Rebooking Fee (₱)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={currentOpt.rebookType === "INVOLUNTARY"}
                            value={currentOpt.rebookType === "INVOLUNTARY" ? 0 : currentOpt.rebookingFee}
                            onChange={(e) => updateOpt({ rebookingFee: e.target.value })}
                            className="w-full h-10 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-mono font-bold text-amber-900 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Note to Member (Editable)
                        </label>
                        <textarea
                          rows="2"
                          value={currentOpt.notes}
                          onChange={(e) => updateOpt({ notes: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-primary focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOfferTarget(null)}
                    className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="h-10 px-5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {isPending
                      ? "Sending..."
                      : isPriceUpdate
                      ? "Send Updated Price to Member"
                      : `Send Replacement Offer${options.length > 1 ? ` (${options.length})` : ""}`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Agent Review Member's Cancel Loan Request Modal (Approve & Clear OR Decline for Rebooking) */}
      {reviewCancelTarget && (() => {
        const { booking, decision, clearanceMode, clearAmount, referenceNo, notes } = reviewCancelTarget;
        const currentBal = Number(booking.loan?.remainingBalance ?? 0);
        const partialVal = Math.max(0, parseFloat(clearAmount) || 0);
        const remainingAfterPartial = Math.max(0, Math.round((currentBal - partialVal) * 100) / 100);

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    Booking Agent Review
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">
                    Review Loan Cancellation Request —{" "}
                    <span className="font-mono text-primary">{booking.referenceNumber}</span>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewCancelTarget(null)}
                  className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitReviewCancel} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-1 overflow-y-auto px-6 py-5">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    {/* Left Column: Summary & Decision */}
                    <div className="space-y-4">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Member</span>
                          <span className="font-bold text-slate-900 text-right">{booking.employee?.fullName}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Cancelled Flight</span>
                          <span className="font-semibold text-slate-900 text-right">{booking.destination}</span>
                        </div>
                        <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                          <span className="text-slate-500">Unpaid Loan Balance</span>
                          <span className="font-mono font-bold text-sm text-slate-900">
                            ₱{currentBal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Agent Decision
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setReviewCancelTarget({ ...reviewCancelTarget, decision: "APPROVE" })}
                            className={`h-9 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              decision === "APPROVE"
                                ? "bg-emerald-700 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Approve &amp; Clear Loan
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewCancelTarget({ ...reviewCancelTarget, decision: "DECLINE" })}
                            className={`h-9 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              decision === "DECLINE"
                                ? "bg-rose-700 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Decline (For Rebook)
                          </button>
                        </div>
                      </div>

                      {decision === "APPROVE" ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Agent Remarks (Optional)
                          </label>
                          <textarea
                            rows="3"
                            placeholder="Optional confirmation note for Cashier & member history..."
                            value={notes}
                            onChange={(e) =>
                              setReviewCancelTarget({ ...reviewCancelTarget, notes: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-primary focus:outline-none"
                          />
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600 leading-relaxed bg-rose-50/70 border border-rose-200 rounded-xl p-3.5">
                          Declining keeps the flight cancelled (loan balance stays active) so you can call{" "}
                          <strong>{booking.employee?.fullName}</strong> to arrange a replacement flight (rebooking).
                        </p>
                      )}
                    </div>

                    {/* Right Column: Clearance Scope OR Decline Reason */}
                    <div className="space-y-4">
                      {decision === "APPROVE" ? (
                        <>
                          <div className="space-y-2">
                            <label className="block text-xs font-semibold text-slate-700">
                              Balance Clearance Scope
                            </label>
                            <label
                              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                                clearanceMode === "FULL"
                                  ? "border-emerald-300 bg-emerald-50/40"
                                  : "border-slate-200 bg-white"
                              }`}
                            >
                              <input
                                type="radio"
                                name="clearanceMode"
                                checked={clearanceMode === "FULL"}
                                onChange={() =>
                                  setReviewCancelTarget({
                                    ...reviewCancelTarget,
                                    clearanceMode: "FULL",
                                    clearAmount: String(currentBal),
                                  })
                                }
                                className="mt-0.5 accent-emerald-700"
                              />
                              <div className="text-xs">
                                <span className="font-bold text-slate-900 block">
                                  Clear Full Unpaid Balance (₱{currentBal.toLocaleString("en-US", { minimumFractionDigits: 2 })} → ₱0.00)
                                </span>
                                <span className="text-slate-500">
                                  Clears balance, restores 1 flight slot, and logs to Cashier Cancelled Loans (View-Only).
                                </span>
                              </div>
                            </label>

                            {currentBal > 0 && (
                              <label
                                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                                  clearanceMode === "PARTIAL"
                                    ? "border-amber-300 bg-amber-50/40"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="clearanceMode"
                                  checked={clearanceMode === "PARTIAL"}
                                  onChange={() =>
                                    setReviewCancelTarget({
                                      ...reviewCancelTarget,
                                      clearanceMode: "PARTIAL",
                                    })
                                  }
                                  className="mt-0.5 accent-amber-700"
                                />
                                <div className="text-xs">
                                  <span className="font-bold text-slate-900 block">
                                    Partial Clearance (Airline Cancellation Fee Applies)
                                  </span>
                                  <span className="text-slate-500">
                                    Deduct only the net amount waived; remaining airline penalty stays payable.
                                  </span>
                                </div>
                              </label>
                            )}
                          </div>

                          {clearanceMode === "PARTIAL" && currentBal > 0 && (
                            <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3.5 space-y-2">
                              <label className="block text-xs font-semibold text-amber-950">
                                Net Amount Cleared by Airline (₱) *
                              </label>
                              <input
                                type="number"
                                required
                                min="1"
                                max={currentBal}
                                step="0.01"
                                value={clearAmount}
                                onChange={(e) =>
                                  setReviewCancelTarget({ ...reviewCancelTarget, clearAmount: e.target.value })
                                }
                                className="w-full h-10 rounded-xl border border-amber-300 bg-white px-3 text-sm font-mono font-bold text-slate-900 focus:border-primary focus:outline-none"
                              />
                              <p className="text-xs text-amber-900">
                                Remaining fee payable by member:{" "}
                                <strong className="font-mono">
                                  ₱{remainingAfterPartial.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                                </strong>
                              </p>
                            </div>
                          )}

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Airline Cancellation Ref No. (Optional)
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. CXL-5J-2026-001"
                              value={referenceNo}
                              onChange={(e) =>
                                setReviewCancelTarget({ ...reviewCancelTarget, referenceNo: e.target.value })
                              }
                              className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-primary focus:outline-none"
                            />
                          </div>
                        </>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Reason for Declining (Visible to Member) *
                          </label>
                          <textarea
                            rows="5"
                            required
                            placeholder="e.g. Non-refundable airline promo fare — rebooking only. Your Booking Agent will call you to arrange a replacement flight."
                            value={notes}
                            onChange={(e) =>
                              setReviewCancelTarget({ ...reviewCancelTarget, notes: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setReviewCancelTarget(null)}
                    className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className={`h-10 px-5 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                      decision === "DECLINE"
                        ? "bg-rose-700 hover:bg-rose-800"
                        : "bg-emerald-700 hover:bg-emerald-800"
                    }`}
                  >
                    {isPending
                      ? "Processing..."
                      : decision === "DECLINE"
                      ? "Decline & Call for Rebook"
                      : "Approve & Clear Loan"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Rebooking History Details modal */}
      {historyBooking && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in no-print">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-3xl w-full max-h-[85vh] overflow-hidden flex flex-col p-6 space-y-5">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Rebooking &amp; Change History
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Reference Code: <span className="font-mono font-bold text-primary">{historyBooking.referenceNumber}</span> &bull; Employee: <span className="font-bold text-slate-700">{historyBooking.employee.fullName}</span>
                </p>
              </div>
              <button
                onClick={handleCloseHistory}
                className="text-slate-400 hover:text-slate-600 text-2xl font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              {historyBooking.histories.length === 0 ? (
                <p className="text-slate-400 text-center py-6">No change history logged.</p>
              ) : (
                historyBooking.histories.map((hist, idx) => (
                  <div key={hist.id} className="relative pl-6 pb-2 border-l border-slate-200 last:border-0 last:pb-0">
                    <div className="absolute -left-1.5 top-1 w-3 h-3 rounded-full bg-amber-500 border border-white shadow-sm" />
                    <div className="p-4 bg-amber-50/20 hover:bg-amber-50/40 border border-amber-100/50 rounded-xl space-y-2.5 transition-all">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                        <span className="font-black text-amber-800 bg-amber-100/60 px-2 py-0.5 rounded-full text-[10px]">
                          Revision #{historyBooking.histories.length - idx}
                        </span>
                        <span className="text-slate-400 font-mono text-[10px]">
                          {new Date(hist.createdAt).toLocaleString()} &bull; By {hist.updatedBy}
                        </span>
                      </div>
                      
                      <div className="text-xs text-slate-750 font-medium leading-relaxed bg-white border border-slate-100 p-3 rounded-lg space-y-1">
                        <p className="font-bold text-slate-800 mb-1 text-[10px] uppercase tracking-wider text-slate-400">Details of Modifications:</p>
                        {hist.changeLog.includes("modified:") ? (
                          hist.changeLog.split("modified:")[1].split(";").map((change, cIdx) => (
                            <div key={cIdx} className="flex items-center gap-1.5 pl-2 py-0.5 border-l-2 border-amber-300">
                              <span className="font-semibold text-slate-850">{change.trim()}</span>
                            </div>
                          ))
                        ) : (
                          <p>{hist.changeLog}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleCloseHistory}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
              >
                Close History Details
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingRebook)}
        eyebrow={pendingRebook?.referenceNumber}
        title="Confirm Flight Rebooking"
        description={
          pendingRebook?.effectiveFee > 0
            ? "Proceed with Voluntary Rebooking? The rebooking fee below will be added to the updated fare."
            : "Proceed with Involuntary / Free Rebooking?"
        }
        details={
          pendingRebook
            ? [
                {
                  label: "Rebooking Type",
                  value: pendingRebook.effectiveFee > 0 ? "Voluntary Rebooking" : "Involuntary / Free Rebooking",
                },
                {
                  label: "Rebooking Fee",
                  value: `₱${Number(pendingRebook.effectiveFee || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
                  highlight: true,
                },
              ]
            : []
        }
        confirmLabel="Confirm Rebooking"
        tone="primary"
        busy={isPending}
        onCancel={() => setPendingRebook(null)}
        onConfirm={executeRebookSubmit}
      />

      <AlertModal
        open={Boolean(errorMsg || successMsg)}
        variant={errorMsg ? "error" : "success"}
        title={errorMsg ? "Unable to Update Booking" : "Booking Updated"}
        message={errorMsg || successMsg}
        onClose={() => {
          setErrorMsg("");
          setSuccessMsg("");
        }}
      />
    </div>
  );
}
