"use client";

import React, { useState, useTransition } from "react";
import { approveUserAction, declineUserAction } from "./actions/adminApprovals";
import DueDateCalendarModal from "@/components/DueDateCalendarModal";
import AlertModal from "@/components/AlertModal";
import {
  calculateAccruedPenalty,
  computeLoanEarnings,
  getEffectivePenaltyRate,
  getMonthsDelayed,
} from "@/lib/penalty";

export default function AdminDashboardClient({ loans, payments, session, stats, pendingUsers = [], oldLoans = [], pendingBookingRequests = [] }) {
  const [activeModal, setActiveModal] = useState(null); // null | 'outstanding' | 'collections' | 'profit' | 'overdue' | 'pending_registrations' | 'old_loans'
  const [showCalendar, setShowCalendar] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isPending, startTransition] = useTransition();
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [confirmingAction, setConfirmingAction] = useState(null); // null | { id, type: 'approve' | 'decline' }

  const formatCurrency = (val) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "PHP",
    }).format(val);
  };

  const formatDate = (dateInput) => {
    if (!dateInput) return "N/A";
    const d = new Date(dateInput);
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const getDaysOverdue = (dueDate) => {
    const diffTime = Math.max(0, Date.now() - new Date(dueDate).getTime());
    return Math.floor(diffTime / (1000 * 60 * 60 * 24));
  };

  const getRoleSubtext = (role) => {
    switch (role) {
      case "ADMIN":
        return "Executive Administrator Portal — Complete system oversight, user registration approvals, financial performance reports, audit trail logs, and cooperative system settings.";
      case "BOOKKEEPER":
        return "Bookkeeper Operations Console — Encode pre-existing old loans, review ticket approval clearance requests, inspect borrower financial ledgers, and manage approval decisions.";
      case "CASHIER":
        return "Cashier Collection Portal — Issue Official Receipts (OR), process cash and bank collections, and record loan repayments.";
      case "AGENT":
        return "Booking Agent Portal — Process airline flight ticket bookings, passenger loan applications, and manage active booking requests.";
      case "VIEWER":
        return "Borrower Account Portal — Monitor active flight ticket loans, payment schedules, outstanding balance, and account SOA.";
      default:
        return "PADEMCO Multi-Purpose Cooperative Financial Monitoring & Borrower Ledgers System.";
    }
  };

  // Helper function to check if loan matches search query across ALL fields/columns
  const matchLoanSearch = (l, query) => {
    if (!query) return true;
    const q = query.toLowerCase().trim();
    const empName = (l.booking?.employee?.fullName || "").toLowerCase();
    const empId = (l.booking?.employee?.employeeId || "").toLowerCase();
    const officeName = (l.booking?.employee?.office?.name || "").toLowerCase();
    const position = (l.booking?.employee?.position || "").toLowerCase();
    const dest = (l.booking?.destination || "").toLowerCase();
    const refNum = (l.booking?.referenceNumber || "").toLowerCase();
    const passName = (l.booking?.passengerName || "").toLowerCase();
    const passRel = (l.booking?.passengerRelationship || "").toLowerCase();
    const agentName = (l.booking?.bookedBy?.name || "Admin").toLowerCase();
    const status = (l.status || "").toLowerCase();
    const remarks = (l.booking?.remarks || "").toLowerCase();
    const dueDateStr = l.dueDate ? new Date(l.dueDate).toLocaleDateString().toLowerCase() : "";
    const ticketCostStr = String(l.booking?.ticketCost || "");
    const totalAmountStr = String(l.totalAmountPayable || "");
    const balanceStr = String(l.remainingBalance || "");

    return (
      empName.includes(q) ||
      empId.includes(q) ||
      officeName.includes(q) ||
      position.includes(q) ||
      dest.includes(q) ||
      refNum.includes(q) ||
      passName.includes(q) ||
      passRel.includes(q) ||
      agentName.includes(q) ||
      status.includes(q) ||
      remarks.includes(q) ||
      dueDateStr.includes(q) ||
      ticketCostStr.includes(q) ||
      totalAmountStr.includes(q) ||
      balanceStr.includes(q)
    );
  };

  // Filters for modals searching across ALL columns
  const filteredOutstanding = loans
    .filter((l) => l.remainingBalance > 0)
    .filter((l) => matchLoanSearch(l, searchQuery));

  const filteredCollections = payments.filter((p) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase().trim();
    const empName = (p.loan?.booking?.employee?.fullName || "").toLowerCase();
    const empId = (p.loan?.booking?.employee?.employeeId || "").toLowerCase();
    const officeName = (p.loan?.booking?.employee?.office?.name || "").toLowerCase();
    const orNum = (p.receiptNumber || "").toLowerCase();
    const cashierName = (p.cashier?.name || "").toLowerCase();
    const dest = (p.loan?.booking?.destination || "").toLowerCase();
    const refNum = (p.loan?.booking?.referenceNumber || "").toLowerCase();
    const method = (p.paymentMethod || "").toLowerCase();
    const amountStr = String(p.amountPaid || "");
    const remarks = (p.remarks || "").toLowerCase();
    const payDateStr = p.paymentDate ? new Date(p.paymentDate).toLocaleDateString().toLowerCase() : "";

    return (
      empName.includes(q) ||
      empId.includes(q) ||
      officeName.includes(q) ||
      orNum.includes(q) ||
      cashierName.includes(q) ||
      dest.includes(q) ||
      refNum.includes(q) ||
      method.includes(q) ||
      amountStr.includes(q) ||
      remarks.includes(q) ||
      payDateStr.includes(q)
    );
  });

  const filteredProfit = loans.filter((l) => matchLoanSearch(l, searchQuery));

  const filteredOverdue = loans
    .filter((l) => l.status === "OVERDUE")
    .filter((l) => matchLoanSearch(l, searchQuery));

  const filteredPending = pendingUsers.filter((u) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase().trim();
    const name = (u.name || "").toLowerCase();
    const username = (u.username || "").toLowerCase();
    const role = (u.role || "").toLowerCase();
    const status = (u.status || "").toLowerCase();
    const officeName = (u.employee?.office?.name || "").toLowerCase();
    const empId = (u.employee?.employeeId || "").toLowerCase();
    const position = (u.employee?.position || "").toLowerCase();
    const contact = (u.employee?.contactNumber || "").toLowerCase();

    return (
      name.includes(q) ||
      username.includes(q) ||
      role.includes(q) ||
      status.includes(q) ||
      officeName.includes(q) ||
      empId.includes(q) ||
      position.includes(q) ||
      contact.includes(q)
    );
  });

  // Derived data for secondary stat card modals
  const filteredActiveLoans = loans
    .filter((l) => l.status === "ACTIVE")
    .filter((l) => matchLoanSearch(l, searchQuery));

  const filteredFullyPaid = loans
    .filter((l) => l.status === "FULLY_PAID")
    .filter((l) => matchLoanSearch(l, searchQuery));

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  const filteredDueThisMonth = loans
    .filter((l) => {
      const d = new Date(l.dueDate);
      return l.remainingBalance > 0 && d >= startOfMonth && d <= endOfMonth;
    })
    .filter((l) => matchLoanSearch(l, searchQuery));

  // Unique employees with loans
  const uniqueBorrowers = Object.values(
    loans.reduce((acc, l) => {
      const emp = l.booking.employee;
      if (!acc[emp.id]) acc[emp.id] = { employee: emp, loanCount: 0, totalBalance: 0 };
      acc[emp.id].loanCount++;
      acc[emp.id].totalBalance += l.remainingBalance;
      return acc;
    }, {})
  ).filter((b) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase().trim();
    const empName = (b.employee.fullName || "").toLowerCase();
    const empId = (b.employee.employeeId || "").toLowerCase();
    const officeName = (b.employee.office?.name || "").toLowerCase();
    const position = (b.employee.position || "").toLowerCase();

    return empName.includes(q) || empId.includes(q) || officeName.includes(q) || position.includes(q);
  });

  const filteredOldLoans = oldLoans.filter((ol) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase().trim();
    const empName = (ol.employee?.fullName || "").toLowerCase();
    const empId = (ol.employee?.employeeId || "").toLowerCase();
    const officeName = (ol.employee?.office?.name || "").toLowerCase();
    const remarks = (ol.remarks || "").toLowerCase();
    const amountStr = String(ol.estimatedAmount || "");
    const dateStr = ol.dateSince ? new Date(ol.dateSince).toLocaleDateString().toLowerCase() : "";

    return (
      empName.includes(q) ||
      empId.includes(q) ||
      officeName.includes(q) ||
      remarks.includes(q) ||
      amountStr.includes(q) ||
      dateStr.includes(q)
    );
  });

  const openModal = (type) => {
    setActiveModal(type);
    setSearchQuery("");
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Clean 1-Row Executive Header */}
      <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] bg-blue-50 border border-blue-200 text-primary px-2.5 py-0.5 rounded font-bold uppercase tracking-wider">
              {session.role}
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
            {session.name || "User"}
          </h1>
          <p className="text-xs text-slate-500">
            {getRoleSubtext(session.role)}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setShowCalendar(true)}
            className="inline-flex items-center px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            Due-Date Calendar
          </button>
          {(session.role === "AGENT" || session.role === "ADMIN") && (
            <a
              href="/bookings"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-2xs transition-colors"
            >
              Bookings &amp; Requests
            </a>
          )}
          {session.role === "CASHIER" && (
            <a
              href="/payments"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-2xs transition-colors"
            >
              Record Payment
            </a>
          )}
          {session.role === "BOOKKEEPER" && (
            <a
              href="/bookkeeper"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-2xs transition-colors"
            >
              Old Loans Schedule
            </a>
          )}
        </div>
      </div>

      {showCalendar && (
        <DueDateCalendarModal loans={loans} onClose={() => setShowCalendar(false)} />
      )}

      {/* Primary 4 KPI Cards (Clean, Scannable, Clickable for Full Breakdown) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-black text-slate-400 uppercase tracking-widest">
            Financial Overview
          </h2>
          <span className="text-[11px] text-slate-400 font-medium">Click any card for breakdown</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* CARD 1: Outstanding Balance */}
          <div
            onClick={() => openModal("outstanding")}
            className="group bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-sm hover:border-primary/40 transition-all cursor-pointer flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
            <div className="mt-3">
              <span className="text-2xl font-bold text-slate-900 group-hover:text-primary transition-colors block font-mono">
                {formatCurrency(stats.totalOutstandingBalance)}
              </span>
              <span className="text-xs text-slate-400 block mt-0.5">
                {stats.activeLoansCount} active loan(s)
              </span>
            </div>
          </div>

          {/* CARD 2: Total Collections */}
          <div
            onClick={() => openModal("collections")}
            className="group bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-sm hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Collections</span>
            <div className="mt-3">
              <span className="text-2xl font-bold text-slate-900 group-hover:text-emerald-700 transition-colors block font-mono">
                {formatCurrency(stats.totalCollections)}
              </span>
              <span className="text-xs text-slate-400 block mt-0.5">
                Official Receipt payments
              </span>
            </div>
          </div>

          {/* CARD 3: PADEMCO Earnings */}
          <div
            onClick={() => openModal("profit")}
            className="group bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-sm hover:border-primary/40 transition-all cursor-pointer flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">PADEMCO Earnings</span>
            <div className="mt-3">
              <span className="text-2xl font-bold text-slate-900 group-hover:text-primary transition-colors block font-mono">
                {formatCurrency(stats.totalProfit)}
              </span>
              <span className="text-xs text-slate-500 block mt-0.5">
                {(stats.earningsBreakdown?.pendingMarkup || 0) > 0
                  ? `Collected • Pending markup: ${formatCurrency(stats.earningsBreakdown.pendingMarkup)}`
                  : "Markup & late penalty income"}
              </span>
            </div>
          </div>

          {/* CARD 4: Overdue Accounts */}
          <div
            onClick={() => openModal("overdue")}
            className={`group bg-white rounded-2xl p-5 border shadow-xs hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between ${
              stats.overdueCount > 0 ? "border-rose-300 bg-rose-50/20 hover:border-rose-400" : "border-slate-200 hover:border-rose-300"
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Overdue Accounts</span>
            <div className="mt-3">
              <span className={`text-2xl font-bold transition-colors block font-mono ${stats.overdueCount > 0 ? "text-rose-700" : "text-slate-900 group-hover:text-rose-700"}`}>
                {stats.overdueCount}
              </span>
              <span className="text-xs text-slate-400 block mt-0.5">
                Past payment due date
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Operational Portfolio Metrics */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 text-xs">
        <button
          type="button"
          onClick={() => openModal("active_loans")}
          className="p-3.5 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between text-left cursor-pointer group"
        >
          <div>
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Active Loans</span>
            <span className="text-base font-bold text-slate-900 font-mono">{stats.activeLoansCount}</span>
          </div>
          <span className="text-xs text-slate-400 group-hover:text-primary">View</span>
        </button>

        <button
          type="button"
          onClick={() => openModal("fully_paid")}
          className="p-3.5 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between text-left cursor-pointer group"
        >
          <div>
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Fully Paid</span>
            <span className="text-base font-bold text-slate-900 font-mono">{stats.fullyPaidCount}</span>
          </div>
          <span className="text-xs text-slate-400 group-hover:text-emerald-700">View</span>
        </button>

        <button
          type="button"
          onClick={() => openModal("due_this_month")}
          className="p-3.5 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between text-left cursor-pointer group"
        >
          <div>
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Due This Month</span>
            <span className="text-base font-bold text-slate-900 font-mono">{stats.dueThisMonthCount}</span>
          </div>
          <span className="text-xs text-slate-400 group-hover:text-amber-700">View</span>
        </button>

        <button
          type="button"
          onClick={() => openModal("total_borrowers")}
          className="p-3.5 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between text-left cursor-pointer group"
        >
          <div>
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Borrowers</span>
            <span className="text-base font-bold text-slate-900 font-mono">{stats.employeesWithLoansCount}</span>
          </div>
          <span className="text-xs text-slate-400 group-hover:text-primary">View</span>
        </button>
      </div>

      {/* Main Workspace Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2/3): Active Loan Portfolio */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Active Flight Loan Portfolio</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Current outstanding flight ticket loan agreements.
                </p>
              </div>

              <a
                href="/reports"
                className="inline-flex items-center px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors shrink-0"
              >
                Open Reports Hub
              </a>
            </div>

            {/* Loans Directory Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left">Borrower Name</th>
                    <th scope="col" className="px-4 py-3 text-left">Flight Sector / PNR</th>
                    <th scope="col" className="px-4 py-3 text-center">Due Date</th>
                    <th scope="col" className="px-4 py-3 text-center">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Remaining Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white font-medium">
                  {loans.filter(l => l.remainingBalance > 0).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400 font-medium">
                        No active outstanding ticket loans found.
                      </td>
                    </tr>
                  ) : (
                    loans.filter(l => l.remainingBalance > 0).map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-extrabold text-slate-800 block text-xs">{l.booking.employee.fullName}</span>
                          <span className="text-[10px] text-slate-400">{l.booking.employee.office.name}</span>
                          {l.booking.passengerName && (
                            <span className="block text-[10px] font-medium text-slate-600 mt-0.5">
                              Passenger: {l.booking.passengerName}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-bold text-slate-700 block truncate max-w-[200px]" title={l.booking.destination}>
                            {l.booking.destination}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">Ref: {l.booking.referenceNumber}</span>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap font-mono text-slate-600">
                          {new Date(l.dueDate).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border uppercase tracking-wider ${
                            l.status === "OVERDUE"
                              ? "bg-rose-100 text-rose-800 border-rose-200 animate-pulse"
                              : "bg-blue-100 text-blue-800 border-blue-200"
                          }`}>
                            {l.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-black font-mono text-slate-900">
                          ₱{l.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column (1/3): Quick Hub & Verification Panel */}
        <div className="space-y-6">
          {/* Pending User Registrations Card — ADMIN ONLY */}
          {session.role === "ADMIN" && (
            pendingUsers.length > 0 ? (
              <div
                onClick={() => openModal("pending_registrations")}
                className="bg-white rounded-2xl p-5 border-2 border-amber-300 shadow-xs space-y-3 cursor-pointer hover:border-amber-400 transition-colors"
              >
                <div className="space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
                    Approval Required
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">Pending Member Registrations</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>{pendingUsers.length} account registration(s)</strong> awaiting administrator verification.
                  </p>
                </div>
                <button className="w-full bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-center">
                  Review Registrations ({pendingUsers.length})
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1 shadow-xs">
                <span className="text-xs font-bold text-slate-800 block">
                  Member Registrations
                </span>
                <p className="text-xs text-slate-500">
                  No pending member registration requests.
                </p>
              </div>
            )
          )}

          {/* Role-Based Quick Navigation */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {session.role === "ADMIN"
                ? "Administration"
                : session.role === "BOOKKEEPER"
                ? "Bookkeeper Operations"
                : session.role === "CASHIER"
                ? "Cashier Operations"
                : session.role === "AGENT"
                ? "Booking Operations"
                : "Management"}
            </h4>

            <div className="space-y-2 text-xs font-semibold">
              {session.role === "ADMIN" && (
                <>
                  <a href="/bookkeeper" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Old Loans Schedule</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/employees" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Members Directory</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/commissions" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Agent Commissions</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/settings" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>System Settings &amp; Rates</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/audit" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Audit Trail Log</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                </>
              )}

              {session.role === "BOOKKEEPER" && (
                <>
                  <a href="/bookkeeper?tab=requests" className="w-full bg-amber-50 hover:bg-amber-100/80 text-amber-950 px-3.5 py-3 rounded-xl border border-amber-200 flex items-center justify-between transition-colors">
                    <span className="font-bold">Booking Clearance Queue</span>
                    {pendingBookingRequests.length > 0 ? (
                      <span className="bg-amber-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                        {pendingBookingRequests.length} Pending
                      </span>
                    ) : (
                      <span className="text-emerald-700 text-[11px] font-semibold">Cleared</span>
                    )}
                  </a>
                  <a href="/bookkeeper" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Old Loans Schedule</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/employees" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Members Directory</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/reports" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Financial Reports</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                </>
              )}

              {session.role === "AGENT" && (
                <>
                  <a href="/bookings?tab=requests" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Ticket Requests &amp; Quotes</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/bookings" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>New Flight Booking</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/commissions" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Agent Commissions</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                </>
              )}

              {session.role === "CASHIER" && (
                <>
                  <a href="/payments" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Record Payment &amp; Issue OR</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/reports?type=collections" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Collections &amp; Receipts Report</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/commissions" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Agent Commissions</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                </>
              )}

              {session.role === "MANAGER" && (
                <>
                  <a href="/reports" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Financial Reports</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                  <a href="/bookkeeper" className="w-full bg-slate-50 hover:bg-slate-100 text-slate-800 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between transition-colors">
                    <span>Old Loans Schedule</span>
                    <span className="text-slate-400">Open</span>
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modals for Breakdowns */}
      {activeModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-6xl w-full max-h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-slate-100">             {/* Modal Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-slate-800">
                  {activeModal === "outstanding" && "Outstanding Balance Breakdown"}
                  {activeModal === "collections" && "Total Collections Ledger"}
                  {activeModal === "profit" && "Profit & Interest Earnings"}
                  {activeModal === "overdue" && "Overdue Loan Accounts"}
                  {activeModal === "pending_registrations" && "Pending Registration Requests"}
                  {activeModal === "active_loans" && "Active Loan List"}
                  {activeModal === "fully_paid" && "Fully Paid Loan List"}
                  {activeModal === "due_this_month" && "Loans Due This Month"}
                  {activeModal === "total_borrowers" && "Cooperative Borrowers Directory"}
                  {activeModal === "old_loans" && "Borrowers with Pre-existing Old Loans"}
                </h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                  {activeModal === "outstanding" && "List of all active loans with remaining balance."}
                  {activeModal === "collections" && "Audit log of all payments collected."}
                  {activeModal === "profit" && "Detailed report of cooperative profit earned via interest."}
                  {activeModal === "overdue" && "List of accounts that have missed their payment schedules."}
                  {activeModal === "pending_registrations" && "Review and approve/decline self-registered borrower profiles."}
                  {activeModal === "active_loans" && "All loan agreements currently running with a balance."}
                  {activeModal === "fully_paid" && "Archived loan agreements that are 100% paid."}
                  {activeModal === "due_this_month" && "Active loans scheduled to be collected during this current calendar month."}
                  {activeModal === "total_borrowers" && "Full registry of DENR employees who have created system profiles."}
                  {activeModal === "old_loans" && "List of registered borrowers with outstanding unpaid old loans."}
                </p>
              </div>
              <button
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-2 rounded-xl transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Subheader with Search */}
            <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-100 flex items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder={
                    activeModal === "collections"
                      ? "Search by OR #, Employee, or Cashier..."
                      : activeModal === "profit"
                      ? "Search by Employee, Route, or Office..."
                      : activeModal === "pending_registrations"
                      ? "Search by Name, Username, or Office..."
                      : activeModal === "total_borrowers"
                      ? "Search by Name, Office, or Position..."
                      : activeModal === "old_loans"
                      ? "Search by Name, ID, or Office..."
                      : "Search by Employee or Office..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-xs border border-slate-250 rounded-2xl focus:outline-none focus:border-teal-500 bg-white font-semibold placeholder:font-medium placeholder:text-slate-400"
                />
              </div>
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="text-xs font-bold text-slate-500 hover:text-slate-700 bg-white border border-slate-200 px-3 py-2 rounded-xl transition-all"
                >
                  Clear Filter
                </button>
              )}
            </div>

            {/* Modal Scrollable Content Table */}
            <div className="flex-1 overflow-auto">
              {activeModal === "outstanding" && (
                <div className="p-4 space-y-4">
                  {filteredOutstanding.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No records found matching the query.
                    </p>
                  ) : (
                    Object.values(
                      filteredOutstanding.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <OutstandingAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "collections" && (
                <div className="p-4 space-y-4">
                  {filteredCollections.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No collections recorded matching the query.
                    </p>
                  ) : (
                    Object.values(
                      filteredCollections.reduce((acc, p) => {
                        const empId = p.loan.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: p.loan.booking.employee,
                            payments: [],
                          };
                        }
                        acc[empId].payments.push(p);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <CollectionsAccordionGroup key={group.employee.id} group={group} />
                    ))
                  )}
                </div>
              )}

              {activeModal === "profit" && (
                <div className="p-4 space-y-4">
                  {/* Executive PADEMCO Earnings & Fee Breakdown Summary Strip */}
                  {(() => {
                    const rate = stats.defaultPenaltyRate || 1;
                    const totals = filteredProfit.reduce(
                      (acc, l) => {
                        const e = computeLoanEarnings(l, rate);
                        acc.totalLoan += e.totalLoan;
                        acc.netBaseFare += e.netBaseFare;
                        acc.declaredMarkup += e.coopMarkup;
                        acc.realizedMarkup += e.realizedMarkup;
                        acc.pendingMarkup += e.pendingMarkup;
                        acc.baggage += e.baggageCharge;
                        acc.paidPenalty += e.paidPenalty;
                        acc.accruedPenalty += e.accruedPenalty;
                        acc.realizedEarnings += e.realizedEarnings;
                        return acc;
                      },
                      {
                        totalLoan: 0,
                        netBaseFare: 0,
                        declaredMarkup: 0,
                        realizedMarkup: 0,
                        pendingMarkup: 0,
                        baggage: 0,
                        paidPenalty: 0,
                        accruedPenalty: 0,
                        realizedEarnings: 0,
                      }
                    );
                    return (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5">
                          <span className="block text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                            PADEMCO Earned (Collected)
                          </span>
                          <span className="block text-lg font-black text-emerald-800 font-mono mt-1">
                            {formatCurrency(totals.realizedEarnings)}
                          </span>
                          <span className="block text-[10px] text-emerald-700 mt-0.5">
                            Markup {formatCurrency(totals.realizedMarkup)} + Penalty {formatCurrency(totals.paidPenalty)}
                          </span>
                        </div>
                        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5">
                          <span className="block text-[10px] font-bold text-blue-900 uppercase tracking-wider">
                            Cooperative Markup (Total)
                          </span>
                          <span className="block text-lg font-black text-primary font-mono mt-1">
                            {formatCurrency(totals.declaredMarkup)}
                          </span>
                          <span className="block text-[10px] text-slate-600 mt-0.5">
                            Collected {formatCurrency(totals.realizedMarkup)} • Pending {formatCurrency(totals.pendingMarkup)}
                          </span>
                        </div>
                        <div className="bg-rose-50/60 border border-rose-200 rounded-2xl p-3.5">
                          <span className="block text-[10px] font-bold text-rose-800 uppercase tracking-wider">
                            Late Penalties ({rate}%/mo)
                          </span>
                          <span className="block text-lg font-black text-rose-700 font-mono mt-1">
                            {formatCurrency(totals.paidPenalty)}
                          </span>
                          <span className="block text-[10px] text-rose-700/80 mt-0.5">
                            Collected • Unpaid overdue: {formatCurrency(totals.accruedPenalty)}
                          </span>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                          <span className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                            Baggage &amp; Base Fares
                          </span>
                          <span className="block text-lg font-black text-slate-900 font-mono mt-1">
                            {formatCurrency(totals.baggage)}
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            Baggage • Base Fares: {formatCurrency(totals.netBaseFare)}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {filteredProfit.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No records found matching the query.
                    </p>
                  ) : (
                    Object.values(
                      filteredProfit.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <ProfitAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "overdue" && (
                <div className="p-4 space-y-4">
                  {filteredOverdue.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No overdue loan accounts found.
                    </p>
                  ) : (
                    Object.values(
                      filteredOverdue.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <OverdueAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "active_loans" && (
                <div className="p-4 space-y-4">
                  {filteredActiveLoans.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No active loans found.
                    </p>
                  ) : (
                    Object.values(
                      filteredActiveLoans.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <OutstandingAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "fully_paid" && (
                <div className="p-4 space-y-4">
                  {filteredFullyPaid.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No fully paid loans found.
                    </p>
                  ) : (
                    Object.values(
                      filteredFullyPaid.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <OutstandingAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "due_this_month" && (
                <div className="p-4 space-y-4">
                  {filteredDueThisMonth.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No loans due this month.
                    </p>
                  ) : (
                    Object.values(
                      filteredDueThisMonth.reduce((acc, l) => {
                        const empId = l.booking.employee.id;
                        if (!acc[empId]) {
                          acc[empId] = {
                            employee: l.booking.employee,
                            loans: [],
                          };
                        }
                        acc[empId].loans.push(l);
                        return acc;
                      }, {})
                    ).map((group) => (
                      <OutstandingAccordionGroup
                        key={group.employee.id}
                        group={group}
                        defaultPenaltyRate={stats.defaultPenaltyRate || 1}
                      />
                    ))
                  )}
                </div>
              )}

              {activeModal === "total_borrowers" && (
                <div className="p-4 space-y-4">
                  {uniqueBorrowers.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No borrowers directory profiles found.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold">
                          <tr>
                            <th scope="col" className="px-6 py-3">Employee Name</th>
                            <th scope="col" className="px-6 py-3">Office Station</th>
                            <th scope="col" className="px-6 py-3">Position</th>
                            <th scope="col" className="px-6 py-3 text-center">Total Loans Logged</th>
                            <th scope="col" className="px-6 py-3 text-right">Current Outstanding</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-slate-700 bg-white font-medium">
                          {uniqueBorrowers.map((b) => (
                            <tr key={b.employee.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-4">
                                <span className="font-extrabold text-slate-800 text-sm block">{b.employee.fullName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">ID: {b.employee.employeeId}</span>
                              </td>
                              <td className="px-6 py-4 text-xs font-semibold uppercase tracking-wider text-slate-600">{b.employee.office.name}</td>
                              <td className="px-6 py-4 text-slate-500">{b.employee.position}</td>
                              <td className="px-6 py-4 text-center font-bold">{b.loanCount} Loan(s)</td>
                              <td className="px-6 py-4 text-right font-black font-mono text-slate-900">
                                ₱{b.totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeModal === "old_loans" && (
                <div className="p-4 space-y-4">
                  {filteredOldLoans.length === 0 ? (
                    <p className="text-center text-slate-400 font-bold py-12">
                      No borrowers with old loans found.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold">
                          <tr>
                            <th scope="col" className="px-6 py-3">Borrower / Employee</th>
                            <th scope="col" className="px-6 py-3">Office Station</th>
                            <th scope="col" className="px-6 py-3 text-right">Pre-existing Debt Principal</th>
                            <th scope="col" className="px-6 py-3 text-center">Debt Date Recorded</th>
                            <th scope="col" className="px-6 py-3">Encoded By & Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-slate-700 bg-white font-medium">
                          {filteredOldLoans.map((ol) => (
                            <tr key={ol.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-4">
                                <span className="font-extrabold text-slate-800 text-sm block">{ol.employee.fullName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">ID: {ol.employee.employeeId}</span>
                              </td>
                              <td className="px-6 py-4 text-xs font-semibold uppercase tracking-wider text-slate-600">
                                {ol.employee.office?.name || "DENR"}
                              </td>
                              <td className="px-6 py-4 text-right font-mono font-black text-rose-700 text-sm">
                                ₱{(ol.unpaidBalance ?? ol.totalTicketAmount ?? ol.estimatedAmount ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                              </td>
                              <td className="px-6 py-4 text-center text-slate-600 font-medium font-mono">
                                {new Date(ol.dateSince).toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric"
                                })}
                              </td>
                              <td className="px-6 py-4 text-xs text-slate-500">
                                <span className="font-bold text-slate-700">{ol.encodedBy?.name || "Bookkeeper"}</span>
                                {ol.remarks && <span className="block text-[10px] text-slate-500 italic mt-0.5">&ldquo;{ol.remarks}&rdquo;</span>}
                                <span className="block text-[9px] text-slate-400 mt-0.5">Encoded on {new Date(ol.createdAt).toLocaleDateString()}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeModal === "pending_registrations" && (
                <div className="p-6 space-y-6">
                  {filteredPending.length === 0 ? (
                    <div className="text-center py-14">
                      <p className="text-slate-600 font-semibold text-sm">
                        No pending registration requests.
                      </p>
                      <p className="text-slate-400 text-xs mt-1">
                        All self-registered member accounts have been reviewed.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {filteredPending.map((u) => {
                        const handleApprove = () => {
                          setConfirmingAction({ id: u.id, type: "approve" });
                        };
                        const handleDecline = () => {
                          setConfirmingAction({ id: u.id, type: "decline" });
                        };
                        const executeApprove = () => {
                          setConfirmingAction(null);
                          setActionError(null);
                          setActionSuccess(null);
                          startTransition(async () => {
                            const result = await approveUserAction(u.id);
                            if (result && result.error) {
                              setActionError(result.error);
                            } else {
                              setActionSuccess(`Account for "${u.name}" has been approved.`);
                            }
                          });
                        };
                        const executeDecline = () => {
                          setConfirmingAction(null);
                          setActionError(null);
                          setActionSuccess(null);
                          startTransition(async () => {
                            const result = await declineUserAction(u.id);
                            if (result && result.error) {
                              setActionError(result.error);
                            } else {
                              setActionSuccess(`Registration request for "${u.name}" has been declined.`);
                            }
                          });
                        };
                        const cancelConfirm = () => {
                          setConfirmingAction(null);
                        };

                        return (
                          <div key={u.id} className="border border-slate-200 rounded-3xl p-5 bg-white shadow-sm flex flex-col justify-between hover:border-amber-400 transition-all">
                            <div className="space-y-4">
                              {/* Header Profile */}
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 font-bold text-lg">
                                  {u.name.charAt(0)}
                                </div>
                                <div>
                                  <h4 className="font-extrabold text-slate-800 text-sm">{u.name}</h4>
                                  <p className="text-[10px] text-slate-400 font-bold">Username: <strong className="font-mono text-slate-600">{u.username}</strong></p>
                                </div>
                              </div>

                              {/* Details Grid */}
                              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-[11px]">
                                <div>
                                  <span className="block text-slate-400 font-bold uppercase tracking-wider text-[9px]">Employee ID</span>
                                  <strong className="text-slate-700 font-mono">{u.employee?.employeeId || "N/A"}</strong>
                                </div>
                                <div>
                                  <span className="block text-slate-400 font-bold uppercase tracking-wider text-[9px]">Office</span>
                                  <strong className="text-slate-700">{u.employee?.office?.name || "N/A"}</strong>
                                </div>
                                <div>
                                  <span className="block text-slate-400 font-bold uppercase tracking-wider text-[9px]">Position</span>
                                  <strong className="text-slate-700">{u.employee?.position || "N/A"}</strong>
                                </div>
                                <div>
                                  <span className="block text-slate-400 font-bold uppercase tracking-wider text-[9px]">Contact</span>
                                  <strong className="text-slate-700">{u.employee?.contactNumber || "N/A"}</strong>
                                </div>
                                {u.employee?.email && (
                                  <div className="col-span-2">
                                    <span className="block text-slate-400 font-bold uppercase tracking-wider text-[9px]">Email</span>
                                    <strong className="text-slate-700">{u.employee.email}</strong>
                                  </div>
                                )}
                                {(u.employee?.govIdType || u.employee?.govIdNumber) && (
                                  <div className="col-span-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-100 flex items-center justify-between">
                                    <div>
                                      <span className="block text-[8px] font-bold text-slate-400 uppercase tracking-wider">Verification ID ({u.employee.govIdType || "Gov ID"})</span>
                                      <strong className="text-[10px] font-mono text-slate-700">{u.employee.govIdNumber || "N/A"}</strong>
                                    </div>
                                    <span className="text-[9px] font-black text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 uppercase">UNVERIFIED</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Actions Buttons */}
                            <div className="flex flex-col gap-2 border-t border-slate-100 mt-4 pt-4">
                              {confirmingAction?.id === u.id ? (
                                <div className="space-y-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                                  <p className="text-[10px] font-black text-center uppercase tracking-wider text-slate-600">
                                    Confirm {confirmingAction.type === "approve" ? "Approval" : "Declination"}?
                                  </p>
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={confirmingAction.type === "approve" ? executeApprove : executeDecline}
                                      disabled={isPending}
                                      className="flex-1 bg-primary text-white rounded-xl py-1.5 px-3 text-[10px] font-black cursor-pointer shadow-sm hover:shadow transition-all uppercase text-center flex items-center justify-center gap-1"
                                    >
                                      {isPending ? "Processing..." : "✓ Yes, Confirm"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={cancelConfirm}
                                      disabled={isPending}
                                      className="flex-1 bg-white border border-slate-200 text-slate-500 rounded-xl py-1.5 px-3 text-[10px] font-bold cursor-pointer hover:bg-slate-100 transition-all uppercase text-center"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex gap-2">
                                  <button
                                    onClick={handleApprove}
                                    disabled={isPending}
                                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-2 px-3 text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <span>✓ Approve</span>
                                  </button>
                                  <button
                                    onClick={handleDecline}
                                    disabled={isPending}
                                    className="flex-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-2xl py-2 px-3 text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <span>✕ Decline</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400 font-bold uppercase tracking-wider">
              <span>
                {activeModal === "outstanding" && `Total items: ${filteredOutstanding.length}`}
                {activeModal === "collections" && `Total items: ${filteredCollections.length}`}
                {activeModal === "profit" && `Total items: ${filteredProfit.length}`}
                {activeModal === "overdue" && `Total items: ${filteredOverdue.length}`}
                {activeModal === "active_loans" && `Total items: ${filteredActiveLoans.length}`}
                {activeModal === "fully_paid" && `Total items: ${filteredFullyPaid.length}`}
                {activeModal === "due_this_month" && `Total items: ${filteredDueThisMonth.length}`}
                {activeModal === "total_borrowers" && `Total items: ${uniqueBorrowers.length}`}
              </span>
              <button
                onClick={() => setActiveModal(null)}
                className="bg-white border border-slate-205 hover:bg-slate-100 text-slate-700 px-4 py-1.5 rounded-xl font-bold uppercase transition-all"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      <AlertModal
        open={Boolean(actionError || actionSuccess)}
        variant={actionError ? "error" : "success"}
        title={actionError ? "Action Required" : "Registration Updated"}
        message={actionError || actionSuccess}
        onClose={() => {
          setActionError(null);
          setActionSuccess(null);
        }}
      />
    </div>
  );
}

// Subcomponent for Outstanding Balance Accordion
function OutstandingAccordionGroup({ group, defaultPenaltyRate = 1 }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const totalBalance = group.loans.reduce((sum, l) => sum + l.remainingBalance, 0);

  // Helper to format currency
  const formatCurrency = (val) => {
    return `₱${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-sm transition-all hover:border-primary">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/50"
      >
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-rose-50 flex items-center justify-center text-rose-500 font-black text-lg border border-rose-100">
            {group.employee.fullName.charAt(0)}
          </div>
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm md:text-base">
              {group.employee.fullName}
            </h3>
            <p className="text-[10px] font-black text-slate-400 mt-0.5 uppercase tracking-wider">
              {group.employee.office.name}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="block text-xs font-bold text-slate-500">
              {group.loans.length} Active Loan(s)
            </span>
            <span className="block text-sm font-mono font-black text-rose-700">
              {formatCurrency(totalBalance)}
            </span>
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-4 border-l pl-4 border-slate-200">
            {isExpanded ? "Hide Details ▲" : "View Loans ▼"}
          </span>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-5 space-y-4">
          {group.loans.map((l) => (
            <OutstandingLoanCard key={l.id} loan={l} defaultPenaltyRate={defaultPenaltyRate} />
          ))}
        </div>
      )}
    </div>
  );
}

// Subcomponent to render the specific loan schedule drill-down
function OutstandingLoanCard({ loan, defaultPenaltyRate = 1 }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const formatCurrency = (val) => {
    return `₱${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const getInstallmentSchedule = (loan) => {
    const today = new Date();
    const dueDate = new Date(loan.dueDate);
    const totalPaid = loan.totalAmountPayable - loan.remainingBalance;
    
    let status = "UNPAID";
    let paidAmount = totalPaid;
    if (loan.remainingBalance <= 0) {
      status = "PAID";
    } else if (totalPaid > 0) {
      status = "PARTIAL";
    }
    
    const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
    const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const penaltyRate = getEffectivePenaltyRate(loan, defaultPenaltyRate);
    const penalty = calculateAccruedPenalty(loan, defaultPenaltyRate, today);
    const isOverdue = status !== "PAID" && (penalty > 0 || dueDay < todayDay);

    return [{
      monthNumber: 1,
      dueDate: dueDate,
      originalAmount: loan.totalAmountPayable,
      amount: loan.totalAmountPayable + penalty,
      paidAmount,
      penalty,
      penaltyRate,
      isOverdue,
      status,
      isNextDue: status !== "PAID" && (isOverdue || dueDate <= today),
    }];
  };

  const schedule = getInstallmentSchedule(loan);
  const totalPaid = loan.totalAmountPayable - loan.remainingBalance;
  const paidPercent = Math.min(100, (totalPaid / loan.totalAmountPayable) * 100);

  return (
    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm transition-all hover:border-slate-300">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-4 flex flex-col md:flex-row justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/50"
      >
        <div className="space-y-1 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800 text-sm">
              {loan.booking.destination}
            </span>
            <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
              loan.status === "OVERDUE"
                ? "bg-rose-50 text-rose-700 border-rose-200 animate-pulse"
                : "bg-teal-50 text-teal-700 border-teal-200"
            }`}>
              {loan.status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-semibold">
            <span>Ref: <strong className="font-mono text-slate-700">{loan.booking.referenceNumber}</strong></span>
            <span>Final Due: <strong className="text-slate-700">{formatDate(loan.dueDate)}</strong></span>
          </div>
          {loan.booking.passengerName && (
            <div className="flex items-center gap-1.5 mt-1">
              <span className="inline-flex items-center gap-1 text-[9px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg leading-none">
                Passenger: {loan.booking.passengerName} ({loan.booking.passengerRelationship})
              </span>
            </div>
          )}
          {/* Booking Agent Badge */}
          <div className="flex items-center gap-1.5 mt-1">
            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg leading-none">
              Agent: <strong className="text-slate-700">{loan.booking.bookedBy ? loan.booking.bookedBy.name : "Admin"}</strong>
            </span>
          </div>
        </div>
        
        <div className="flex flex-col md:items-end gap-1.5 min-w-[200px]">
          <div className="flex justify-between w-full text-xs font-bold text-slate-500">
            <span>Paid: {formatCurrency(totalPaid)}</span>
            <span>Total: {formatCurrency(loan.totalAmountPayable)}</span>
          </div>
          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-primary h-full rounded-full transition-all"
              style={{ width: `${paidPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between w-full mt-1">
            <span className="text-[10px] font-bold text-primary">{formatCurrency(loan.monthlyInstallment)} / month</span>
            <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">
              {isExpanded ? "Hide Details ▲" : "View Schedule ▼"}
            </span>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-4">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-100/50 text-slate-500 font-bold">
                <tr>
                  <th scope="col" className="px-4 py-2">Month</th>
                  <th scope="col" className="px-4 py-2">Due Date</th>
                  <th scope="col" className="px-4 py-2 text-right">Scheduled Amount</th>
                  <th scope="col" className="px-4 py-2 text-right">Amount Paid</th>
                  <th scope="col" className="px-4 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700 font-medium bg-white">
                {schedule.map((inst) => (
                  <tr key={inst.monthNumber} className={`hover:bg-slate-50/50 ${inst.isNextDue ? "bg-amber-50/30" : ""}`}>
                    <td className="px-4 py-2.5">
                      <span className="font-bold text-slate-600">Month {inst.monthNumber}</span>
                      {inst.isNextDue && (
                        <span className="ml-2 px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded text-[9px] font-black uppercase">
                          Due Now
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">
                      {formatDate(inst.dueDate)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">
                      {formatCurrency(inst.amount)}
                      {inst.penalty > 0 && (
                        <span className="block text-[9px] text-rose-500 font-bold">+ {inst.penaltyRate}%/mo Penalty</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700 font-bold">
                      {inst.paidAmount > 0 ? formatCurrency(inst.paidAmount) : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
                        inst.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : inst.status === "PARTIAL"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : inst.isOverdue
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-slate-100 text-slate-500 border-slate-200"
                      }`}>
                        {inst.status === "UNPAID" && inst.isOverdue ? "OVERDUE" : inst.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent for Collections Accordion
function CollectionsAccordionGroup({ group }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const totalPaid = group.payments.reduce((sum, p) => sum + p.amountPaid, 0);

  const formatCurrency = (val) => {
    return `₱${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  
  const formatDate = (dateStr) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-sm transition-all hover:border-emerald-500">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/50"
      >
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 font-black text-lg border border-emerald-100">
            {group.employee.fullName.charAt(0)}
          </div>
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm md:text-base">
              {group.employee.fullName}
            </h3>
            <p className="text-[10px] font-black text-slate-400 mt-0.5 uppercase tracking-wider">
              {group.employee.office.name}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="block text-xs font-bold text-slate-500">
              {group.payments.length} Payments
            </span>
            <span className="block text-sm font-mono font-black text-emerald-600">
              {formatCurrency(totalPaid)}
            </span>
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-4 border-l pl-4 border-slate-200">
            {isExpanded ? "Hide Details ▲" : "View Payments ▼"}
          </span>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-100/50 text-slate-600 font-bold">
                <tr>
                  <th scope="col" className="px-4 py-3">OR Number</th>
                  <th scope="col" className="px-4 py-3">Route / Details</th>
                  <th scope="col" className="px-4 py-3">Date Paid</th>
                  <th scope="col" className="px-4 py-3">Method</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount Paid</th>
                  <th scope="col" className="px-4 py-3">Cashier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700 font-medium bg-white">
                {group.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-800">{p.receiptNumber}</td>
                    <td className="px-4 py-3.5">
                      <span className="block font-semibold">{p.loan.booking.destination}</span>
                      <span className="block text-[10px] text-slate-400 font-mono">Ref: {p.loan.booking.referenceNumber}</span>
                      {p.loan.booking.passengerName && (
                        <span className="inline-flex items-center gap-1 mt-1 text-[8px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded leading-none">
                          {p.loan.booking.passengerName} ({p.loan.booking.passengerRelationship})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-500">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] bg-slate-100 border border-slate-250 font-bold text-slate-600">
                        {p.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-emerald-800">{formatCurrency(p.amountPaid)}</td>
                    <td className="px-4 py-3.5 font-semibold text-slate-700">{p.cashier.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent for Profit Accordion (PADEMCO Earnings & Fee Breakdown)
function ProfitAccordionGroup({ group, defaultPenaltyRate = 1 }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const enrichedLoans = group.loans.map((l) => ({
    loan: l,
    earnings: computeLoanEarnings(l, defaultPenaltyRate),
  }));

  const totalRealized = enrichedLoans.reduce((sum, x) => sum + x.earnings.realizedEarnings, 0);
  const totalDeclaredMarkup = enrichedLoans.reduce((sum, x) => sum + x.earnings.coopMarkup, 0);

  const formatCurrency = (val) => {
    return `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-sm transition-all hover:border-blue-500">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/50"
      >
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 font-black text-lg border border-blue-100">
            {group.employee.fullName.charAt(0)}
          </div>
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm md:text-base">
              {group.employee.fullName}
            </h3>
            <p className="text-[10px] font-black text-slate-400 mt-0.5 uppercase tracking-wider">
              {group.employee.office.name}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="block text-xs font-bold text-slate-500">
              {group.loans.length} Loan(s) • Markup {formatCurrency(totalDeclaredMarkup)}
            </span>
            <span className="block text-sm font-mono font-black text-emerald-700">
              +{formatCurrency(totalRealized)} Collected Earnings
            </span>
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-4 border-l pl-4 border-slate-200">
            {isExpanded ? "Hide Details ▲" : "View Breakdown ▼"}
          </span>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-100/50 text-slate-600 font-bold">
                <tr>
                  <th scope="col" className="px-4 py-3">Route / Flight</th>
                  <th scope="col" className="px-4 py-3 text-right">Net Base Fare</th>
                  <th scope="col" className="px-4 py-3 text-right">Coop Markup</th>
                  <th scope="col" className="px-4 py-3 text-right">Baggage</th>
                  <th scope="col" className="px-4 py-3 text-right">Late Penalty</th>
                  <th scope="col" className="px-4 py-3 text-right">Total Loan</th>
                  <th scope="col" className="px-4 py-3 text-right font-black text-emerald-700">PADEMCO Earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700 font-medium bg-white">
                {enrichedLoans.map(({ loan: l, earnings: e }) => (
                  <tr key={l.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3.5">
                      <span className="block font-bold text-slate-800">{l.booking.destination}</span>
                      <span className="block text-[10px] text-slate-400 font-mono">Ref: {l.booking.referenceNumber}</span>
                      {l.booking.passengerName && (
                        <span className="inline-flex items-center gap-1 mt-1 text-[8px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded leading-none">
                          {l.booking.passengerName} ({l.booking.passengerRelationship})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono">{formatCurrency(e.netBaseFare)}</td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-primary">{formatCurrency(e.coopMarkup)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-600">{formatCurrency(e.baggageCharge)}</td>
                    <td className="px-4 py-3.5 text-right font-mono">
                      {e.paidPenalty > 0 ? (
                        <span className="font-bold text-rose-700">+{formatCurrency(e.paidPenalty)}</span>
                      ) : e.accruedPenalty > 0 ? (
                        <span className="text-amber-700" title="Accrued unpaid overdue penalty">
                          {formatCurrency(e.accruedPenalty)} (due)
                        </span>
                      ) : (
                        <span className="text-slate-400">₱0.00</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">{formatCurrency(e.totalLoan)}</td>
                    <td className="px-4 py-3.5 text-right font-mono">
                      <span className={`font-black block ${e.realizedEarnings > 0 ? "text-emerald-700" : "text-slate-500"}`}>
                        +{formatCurrency(e.realizedEarnings)}
                      </span>
                      <span className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded mt-0.5 ${
                        e.isFullyPaid
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}>
                        {e.isFullyPaid ? "COLLECTED" : "PENDING"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent for Overdue Accordion
function OverdueAccordionGroup({ group, defaultPenaltyRate = 1 }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const formatCurrency = (val) => {
    return `₱${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  // Compute months overdue + penalty using locked loan rate / Admin rate
  const getLoanPenalty = (loan) => {
    const isPaid = loan.remainingBalance <= 0;
    if (isPaid) return { monthsDelayed: 0, rate: defaultPenaltyRate, penaltyPerMonth: 0, totalPenalty: 0, grandTotal: loan.remainingBalance };

    const rate = getEffectivePenaltyRate(loan, defaultPenaltyRate);
    const monthsDelayed = Math.max(1, getMonthsDelayed(loan.dueDate));
    const penaltyPerMonth = Math.round(loan.remainingBalance * (rate / 100) * 100) / 100;
    const totalPenalty = calculateAccruedPenalty(loan, defaultPenaltyRate);
    return { monthsDelayed, rate, penaltyPerMonth, totalPenalty, grandTotal: Math.round((loan.remainingBalance + totalPenalty) * 100) / 100 };
  };

  // Total balance + all accrued penalties for the group header
  const totalWithPenalty = group.loans.reduce((sum, l) => sum + getLoanPenalty(l).grandTotal, 0);
  const totalBalance     = group.loans.reduce((sum, l) => sum + l.remainingBalance, 0);

  return (
    <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white shadow-sm transition-all hover:border-rose-500">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/50"
      >
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-rose-50 flex items-center justify-center text-rose-600 font-black text-lg border border-rose-100">
            {group.employee.fullName.charAt(0)}
          </div>
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm md:text-base">
              {group.employee.fullName}
            </h3>
            <p className="text-[10px] font-black text-slate-400 mt-0.5 uppercase tracking-wider">
              {group.employee.office.name}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="block text-xs font-bold text-slate-500">
              {group.loans.length} Overdue Loan(s)
            </span>
            <span className="block text-sm font-mono font-black text-rose-700 animate-pulse">
              {formatCurrency(totalWithPenalty)}
            </span>
            <span className="block text-[10px] font-semibold text-rose-400">
              incl. penalties
            </span>
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider ml-4 border-l pl-4 border-slate-200">
            {isExpanded ? "Hide Details ▲" : "View Loans ▼"}
          </span>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-100/50 text-slate-600 font-bold">
                <tr>
                  <th scope="col" className="px-4 py-3">Carrier / Route</th>
                  <th scope="col" className="px-4 py-3 text-right">Balance</th>
                  <th scope="col" className="px-4 py-3">Due Date</th>
                  <th scope="col" className="px-4 py-3 text-center">Months Overdue</th>
                  <th scope="col" className="px-4 py-3 text-right text-rose-700">Accrued Penalty</th>
                  <th scope="col" className="px-4 py-3 text-right font-black text-rose-900">Total to Settle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700 font-medium bg-white">
                {group.loans.map((l) => {
                  const { monthsDelayed, rate, penaltyPerMonth, totalPenalty, grandTotal } = getLoanPenalty(l);
                  return (
                    <tr key={l.id} className="hover:bg-rose-50/30 transition-colors">
                      <td className="px-4 py-3.5">
                        <span className="block font-semibold">{l.booking.destination}</span>
                        <span className="block text-[10px] text-slate-400 font-mono">Ref: {l.booking.referenceNumber}</span>
                        {l.booking.passengerName && (
                          <span className="inline-flex items-center gap-1 mt-1 text-[8px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded leading-none">
                            {l.booking.passengerName} ({l.booking.passengerRelationship})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-700">{formatCurrency(l.remainingBalance)}</td>
                      <td className="px-4 py-3.5 font-mono text-rose-800 font-bold">{formatDate(l.dueDate)}</td>
                      <td className="px-4 py-3.5 text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] bg-rose-100 text-rose-700 border border-rose-300 font-black">
                          {monthsDelayed} mo.
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="font-black text-rose-700 font-mono">+{formatCurrency(totalPenalty)}</span>
                        <span className="block text-[9px] text-rose-400 font-semibold">
                          {formatCurrency(penaltyPerMonth)}/mo ({rate}%) × {monthsDelayed}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="font-black text-rose-900 font-mono text-sm">{formatCurrency(grandTotal)}</span>
                      </td>
                    </tr>
                  );
                })}
                {/* Group total row */}
                <tr className="bg-rose-50 border-t-2 border-rose-300">
                  <td colSpan={5} className="px-4 py-3 font-black text-rose-900 uppercase tracking-wider text-right">
                    Total to Collect
                  </td>
                  <td className="px-4 py-3 text-right font-black text-rose-900 font-mono text-sm">
                    {formatCurrency(totalWithPenalty)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
