"use client";

import React, { useState } from "react";
import {
  calculateAccruedPenalty,
  computeLoanEarnings,
  getEffectivePenaltyRate,
  getMonthsDelayed,
} from "@/lib/penalty";

export default function ReportsTableClient({
  reportData = [],
  reportType,
  ledgerEmployee = null,
  ledgerSummary = {},
  defaultPenaltyRate = 1,
}) {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50); // Blazing-fast page rendering limit!

  // Aggregate PADEMCO Earnings & Fee Breakdown Totals for BOTH `profit` and `fee_breakdown`
  const breakdownTotals = {
    totalLoan: 0,
    totalNetBaseFare: 0,
    totalMarkup: 0,
    realizedMarkup: 0,
    pendingMarkup: 0,
    totalBaggage: 0,
    totalPaidPenalty: 0,
    totalAccruedPenalty: 0,
    totalRealizedEarnings: 0,
    totalPaid: 0,
    totalBalance: 0,
  };

  if (reportType === "fee_breakdown" || reportType === "profit") {
    reportData.forEach((l) => {
      const e = computeLoanEarnings(l, defaultPenaltyRate);
      breakdownTotals.totalLoan += e.totalLoan;
      breakdownTotals.totalNetBaseFare += e.netBaseFare;
      breakdownTotals.totalMarkup += e.coopMarkup;
      breakdownTotals.realizedMarkup += e.realizedMarkup;
      breakdownTotals.pendingMarkup += e.pendingMarkup;
      breakdownTotals.totalBaggage += e.baggageCharge;
      breakdownTotals.totalPaidPenalty += e.paidPenalty;
      breakdownTotals.totalAccruedPenalty += e.accruedPenalty;
      breakdownTotals.totalRealizedEarnings += e.realizedEarnings;
      breakdownTotals.totalPaid +=
        e.totalCashPaid > 0 ? e.totalCashPaid : Math.max(0, e.totalLoan - e.remainingBalance);
      breakdownTotals.totalBalance += e.remainingBalance;
    });
  }

  const fmt = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const renderTableFooter = () => {
    if (reportType === "fee_breakdown") {
      return (
        <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-800 font-mono text-xs">
          <tr>
            <td colSpan={3} className="px-5 py-4 text-left font-black uppercase">Grand Totals</td>
            <td className="px-5 py-4 text-right">{fmt(breakdownTotals.totalNetBaseFare)}</td>
            <td className="px-5 py-4 text-right text-primary font-black">{fmt(breakdownTotals.totalMarkup)}</td>
            <td className="px-5 py-4 text-right text-slate-700">{fmt(breakdownTotals.totalBaggage)}</td>
            <td className="px-5 py-4 text-right text-rose-700">{fmt(breakdownTotals.totalPaidPenalty)}</td>
            <td className="px-5 py-4 text-right text-emerald-700">{fmt(breakdownTotals.totalPaid)}</td>
            <td className="px-5 py-4 text-right font-black">{fmt(breakdownTotals.totalBalance)}</td>
          </tr>
        </tfoot>
      );
    }
    if (reportType === "profit") {
      return (
        <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-800 font-mono text-xs">
          <tr>
            <td colSpan={3} className="px-5 py-4 text-left font-black uppercase">Grand Totals</td>
            <td className="px-5 py-4 text-right">{fmt(breakdownTotals.totalNetBaseFare)}</td>
            <td className="px-5 py-4 text-right text-primary font-black">{fmt(breakdownTotals.totalMarkup)}</td>
            <td className="px-5 py-4 text-right text-slate-700">{fmt(breakdownTotals.totalBaggage)}</td>
            <td className="px-5 py-4 text-right text-rose-700">{fmt(breakdownTotals.totalPaidPenalty)}</td>
            <td className="px-5 py-4 text-right text-emerald-700 font-black">{fmt(breakdownTotals.totalRealizedEarnings)}</td>
            <td className="px-5 py-4 text-right font-black">{fmt(breakdownTotals.totalLoan)}</td>
            <td className="px-5 py-4" />
          </tr>
        </tfoot>
      );
    }
    return null;
  };

  const totalRecords = reportData.length;
  const totalPages = Math.ceil(totalRecords / pageSize);
  const paginatedData = reportData.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  // Helper to render table contents (can be called for paginated screen data or full print data)
  const renderTableRows = (dataToRender) => {
    if (dataToRender.length === 0) {
      const colSpan =
        reportType === "unpaid_schedule"
          ? 13
          : reportType === "profit"
          ? 10
          : reportType === "fee_breakdown"
          ? 9
          : reportType === "aging" || reportType === "overdue"
          ? 8
          : reportType === "inactive" || reportType === "ledger"
          ? 6
          : 7;
      return (
        <tr>
          <td colSpan={colSpan} className="px-6 py-10 text-center text-slate-400">
            No records found matching filters.
          </td>
        </tr>
      );
    }

    if (reportType === "unpaid_schedule") {
      return dataToRender.map((l) => {
        const isOld = l.source === "OLD_LOAN";
        return (
          <tr key={l.id} className={`hover:bg-slate-50 transition-colors font-mono text-[11px] divide-x divide-slate-100 ${isOld ? "bg-amber-50/20" : ""}`}>
            <td className="px-2 py-2 text-center text-slate-500 whitespace-nowrap">{l.dateStr}</td>
            <td className="px-2.5 py-2 font-sans font-bold text-slate-800">
              <div className="truncate max-w-[130px]" title={l.payee}>{l.payee}</div>
              <span className={`block text-[8px] font-bold mt-0.5 whitespace-nowrap ${isOld ? "text-amber-700" : "text-emerald-700"}`}>
                {l.sourceLabel}
              </span>
            </td>
            <td className="px-2 py-2 text-right whitespace-nowrap">{l.dr.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
            <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">{l.markup > 0 ? l.markup.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "—"}</td>
            <td className="px-2 py-2 text-right font-bold text-blue-900 bg-blue-50/30 whitespace-nowrap">{l.totalTicket.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
            <td className="px-2 py-2 text-center text-slate-500 whitespace-nowrap">{l.paymentDateStr}</td>
            <td className="px-2 py-2 text-center font-semibold text-slate-700 whitespace-nowrap">{l.orNumber}</td>
            <td className="px-2 py-2 text-right text-rose-600 font-medium whitespace-nowrap">{l.penalty > 0 ? l.penalty.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "—"}</td>
            <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">{l.markupPayment > 0 ? l.markupPayment.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "—"}</td>
            <td className="px-2 py-2 text-right text-slate-500 whitespace-nowrap">{l.baggage > 0 ? l.baggage.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "—"}</td>
            <td className="px-2 py-2 text-right text-slate-700 whitespace-nowrap">{l.ticketPurchased > 0 ? l.ticketPurchased.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "—"}</td>
            <td className="px-2 py-2 text-right font-bold text-emerald-800 bg-emerald-50/30 whitespace-nowrap">{l.totalPaid.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
            <td className={`px-2.5 py-2 text-right font-black whitespace-nowrap min-w-[110px] ${l.unpaidBalance > 0 ? "text-rose-700 bg-rose-50/40" : "text-slate-500"}`}>
              {l.unpaidBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </td>
          </tr>
        );
      });
    }

    if (reportType === "outstanding") {
      return dataToRender.map((l) => (
        <tr key={l.id} className="hover:bg-slate-50 transition-colors">
          <td className="px-6 py-4">
            <span className="font-bold text-slate-800 font-mono block text-xs">{l.booking.referenceNumber}</span>
            <span className="text-[10px] text-slate-400 block mt-0.5">{l.booking.airline.name}</span>
          </td>
          <td className="px-6 py-4 font-bold text-slate-700">
            {l.booking.employee.fullName}
            {l.booking.passengerName && (
              <span className="inline-block mt-1 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded w-max">
                Passenger: {l.booking.passengerName} ({l.booking.passengerRelationship})
              </span>
            )}
          </td>
          <td className="px-6 py-4 text-slate-600 font-medium">{l.booking.employee.office.name}</td>
          <td className="px-6 py-4 font-mono text-xs text-slate-500">{new Date(l.dueDate).toLocaleDateString()}</td>
          <td className="px-6 py-4 font-mono text-slate-600">₱{l.principalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-slate-600">₱{l.interestAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono font-black text-slate-800">₱{l.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
        </tr>
      ));
    }

    if (reportType === "fullypaid") {
      return dataToRender.map((l) => {
        const e = computeLoanEarnings(l, defaultPenaltyRate);
        const cashPaid = e.totalCashPaid > 0 ? e.totalCashPaid : e.totalLoan;
        return (
          <tr key={l.id} className="hover:bg-slate-50 transition-colors">
            <td className="px-6 py-4 font-bold font-mono text-slate-700 text-xs">{l.booking.referenceNumber}</td>
            <td className="px-6 py-4 font-bold text-slate-700">
              {l.booking.employee.fullName}
              {l.booking.passengerName && (
                <span className="inline-block mt-1 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded w-max">
                  Passenger: {l.booking.passengerName} ({l.booking.passengerRelationship})
                </span>
              )}
            </td>
            <td className="px-6 py-4 text-slate-600 font-medium">{l.booking.employee.office.name}</td>
            <td className="px-6 py-4 font-mono">{fmt(e.totalLoan)}</td>
            <td className="px-6 py-4 font-mono font-bold text-primary">
              {fmt(e.realizedEarnings)}
              {e.paidPenalty > 0 && (
                <span className="block text-[10px] text-rose-600 font-normal">
                  incl. {fmt(e.paidPenalty)} penalty
                </span>
              )}
            </td>
            <td className="px-6 py-4 font-mono font-bold text-success">{fmt(cashPaid)}</td>
            <td className="px-6 py-4 font-mono text-xs text-slate-500">{new Date(l.updatedAt).toLocaleDateString()}</td>
          </tr>
        );
      });
    }

    if (reportType === "overdue") {
      return dataToRender.map((l) => {
        const daysOverdue = Math.max(0, Math.floor((Date.now() - new Date(l.dueDate).getTime()) / (1000 * 60 * 60 * 24)));
        const monthsDelayed = Math.max(1, getMonthsDelayed(l.dueDate));
        const penaltyRate = getEffectivePenaltyRate(l, defaultPenaltyRate);
        const penalty = calculateAccruedPenalty(l, defaultPenaltyRate);
        const requiredSettlement = Math.round(((l.remainingBalance || 0) + penalty) * 100) / 100;

        return (
          <tr key={l.id} className="hover:bg-rose-50/50 transition-colors">
            <td className="px-6 py-4 font-bold font-mono text-slate-700 text-xs">{l.booking.referenceNumber}</td>
            <td className="px-6 py-4 font-bold text-slate-700">
              {l.booking.employee.fullName}
              {l.booking.passengerName && (
                <span className="inline-block mt-1 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded w-max">
                  Passenger: {l.booking.passengerName} ({l.booking.passengerRelationship})
                </span>
              )}
            </td>
            <td className="px-6 py-4 text-slate-600 font-medium">{l.booking.employee.office.name}</td>
            <td className="px-6 py-4 font-mono text-xs text-slate-500">{new Date(l.dueDate).toLocaleDateString()}</td>
            <td className="px-6 py-4 font-bold text-danger text-xs font-mono">
              {monthsDelayed} Month(s) Late
              <span className="block text-[10px] text-slate-400 font-normal">({daysOverdue} days • {penaltyRate}%/mo)</span>
            </td>
            <td className="px-6 py-4 font-mono">{fmt(l.remainingBalance)}</td>
            <td className="px-6 py-4 font-mono text-rose-700 font-bold">{fmt(penalty)}</td>
            <td className="px-6 py-4 font-mono font-black text-rose-900">{fmt(requiredSettlement)}</td>
          </tr>
        );
      });
    }

    if (reportType === "collections") {
      return dataToRender.map((p) => (
        <tr key={p.id} className="hover:bg-slate-50 transition-colors">
          <td className="px-6 py-4 font-bold font-mono text-slate-800 text-xs">{p.receiptNumber}</td>
          <td className="px-6 py-4 font-bold text-slate-700">
            {p.loan.booking.employee.fullName}
            {p.loan.booking.passengerName && (
              <span className="inline-block mt-1 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded w-max">
                Passenger: {p.loan.booking.passengerName} ({p.loan.booking.passengerRelationship})
              </span>
            )}
          </td>
          <td className="px-6 py-4 text-slate-600 font-medium">{p.loan.booking.employee.office.name}</td>
          <td className="px-6 py-4 font-mono text-xs text-slate-500">{new Date(p.paymentDate).toLocaleDateString()}</td>
          <td className="px-6 py-4 uppercase font-mono text-xs font-bold text-slate-600">{p.paymentMethod}</td>
          <td className="px-6 py-4 font-mono font-bold text-success">₱{p.amountPaid.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 text-xs font-medium text-slate-500">{p.cashier.name}</td>
        </tr>
      ));
    }

    if (reportType === "profit") {
      return dataToRender.map((l) => {
        const e = computeLoanEarnings(l, defaultPenaltyRate);
        return (
          <tr key={l.id} className="hover:bg-slate-50 transition-colors text-xs">
            <td className="px-5 py-3.5 font-bold font-mono text-slate-700">{l.booking.referenceNumber}</td>
            <td className="px-5 py-3.5 font-bold text-slate-800">{l.booking.employee.fullName}</td>
            <td className="px-5 py-3.5 text-slate-600 font-medium">{l.booking.employee.office.name}</td>
            <td className="px-5 py-3.5 text-right font-mono text-slate-600">{fmt(e.netBaseFare)}</td>
            <td className="px-5 py-3.5 text-right font-mono font-bold text-primary">{fmt(e.coopMarkup)}</td>
            <td className="px-5 py-3.5 text-right font-mono text-slate-600">{fmt(e.baggageCharge)}</td>
            <td className="px-5 py-3.5 text-right font-mono">
              {e.paidPenalty > 0 ? (
                <span className="font-bold text-rose-700">{fmt(e.paidPenalty)}</span>
              ) : e.accruedPenalty > 0 ? (
                <span className="text-amber-700">{fmt(e.accruedPenalty)} (due)</span>
              ) : (
                <span className="text-slate-400">₱0.00</span>
              )}
            </td>
            <td className="px-5 py-3.5 text-right font-mono font-black text-emerald-700">
              {fmt(e.realizedEarnings)}
            </td>
            <td className="px-5 py-3.5 text-right font-mono font-bold text-slate-800">{fmt(e.totalLoan)}</td>
            <td className="px-5 py-3.5 text-center">
              <span
                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  e.isFullyPaid
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : l.status === "OVERDUE"
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
              >
                {e.isFullyPaid ? "COLLECTED" : l.status}
              </span>
            </td>
          </tr>
        );
      });
    }

    if (reportType === "aging") {
      return dataToRender.map((a, i) => (
        <tr key={i} className="hover:bg-slate-50 transition-colors">
          <td className="px-6 py-4 font-bold text-slate-800">{a.name}</td>
          <td className="px-6 py-4 font-medium text-slate-600">{a.office}</td>
          <td className="px-6 py-4 font-mono font-bold text-slate-900">₱{a.total.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-slate-500">₱{a.current.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-amber-600 font-medium">₱{a.days1to30.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-amber-700 font-medium">₱{a.days31to60.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-rose-600 font-medium">₱{a.days61to90.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
          <td className="px-6 py-4 font-mono text-danger font-bold">₱{a.daysOver90.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
        </tr>
      ));
    }

    if (reportType === "inactive") {
      return dataToRender.map((e, idx) => (
        <tr key={idx} className="hover:bg-slate-50 transition-colors">
          <td className="px-6 py-4 font-mono font-bold text-slate-700 text-xs">{e.employeeId}</td>
          <td className="px-6 py-4 font-bold text-slate-800">{e.fullName}</td>
          <td className="px-6 py-4 text-slate-600 font-medium">{e.office.name}</td>
          <td className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">{e.position}</td>
          <td className="px-6 py-4 font-mono font-bold text-slate-600">{e.activeFlights} / 4 flights</td>
          <td className="px-6 py-4">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black border whitespace-nowrap shadow-sm ${
              e.status === "INACTIVE"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}>
              {e.reason}
            </span>
          </td>
        </tr>
      ));
    }

    if (reportType === "fee_breakdown") {
      return dataToRender.map((l) => {
        const e = computeLoanEarnings(l, defaultPenaltyRate);
        const totalPaid =
          e.totalCashPaid > 0 ? e.totalCashPaid : Math.max(0, e.totalLoan - e.remainingBalance);

        return (
          <tr key={l.id} className="hover:bg-slate-50 transition-colors text-xs">
            <td className="px-5 py-3.5 font-bold font-mono text-slate-700">{l.booking.referenceNumber}</td>
            <td className="px-5 py-3.5 font-bold text-slate-800">{l.booking.employee.fullName}</td>
            <td className="px-5 py-3.5 text-slate-600 font-medium">{l.booking.employee.office.name}</td>
            <td className="px-5 py-3.5 font-mono text-right text-slate-600">{fmt(e.netBaseFare)}</td>
            <td className="px-5 py-3.5 font-mono text-right text-primary font-bold">{fmt(e.coopMarkup)}</td>
            <td className="px-5 py-3.5 font-mono text-right text-slate-700">{fmt(e.baggageCharge)}</td>
            <td className="px-5 py-3.5 font-mono text-right text-rose-700 font-bold">{fmt(e.paidPenalty)}</td>
            <td className="px-5 py-3.5 font-mono text-right text-emerald-700 font-semibold">{fmt(totalPaid)}</td>
            <td className="px-5 py-3.5 font-mono text-right font-black text-slate-900">{fmt(e.remainingBalance)}</td>
          </tr>
        );
      });
    }

    return null;
  };

  const renderTableHeader = () => {
    if (reportType === "unpaid_schedule") {
      return (
        <tr className="bg-slate-100 text-slate-800 font-extrabold text-[10px] uppercase tracking-wider divide-x divide-slate-200">
          <th scope="col" className="px-2 py-2.5 text-center min-w-[70px]">DATE</th>
          <th scope="col" className="px-2.5 py-2.5 text-left min-w-[120px]">PAYEE</th>
          <th scope="col" className="px-2 py-2.5 text-right min-w-[75px]">DR</th>
          <th scope="col" className="px-2 py-2.5 text-right min-w-[60px]">MARK UP</th>
          <th scope="col" className="px-2 py-2.5 text-right bg-blue-50/70 text-blue-900 min-w-[95px]">TOTAL TICKET</th>
          <th scope="col" className="px-2 py-2.5 text-center min-w-[75px]">DATE PAID</th>
          <th scope="col" className="px-2 py-2.5 text-center min-w-[65px]">OR NO.</th>
          <th scope="col" className="px-2 py-2.5 text-right text-rose-700 min-w-[60px]">PENALTY</th>
          <th scope="col" className="px-2 py-2.5 text-right min-w-[60px]">MARK UP</th>
          <th scope="col" className="px-2 py-2.5 text-right min-w-[60px]">BAGGAGE</th>
          <th scope="col" className="px-2 py-2.5 text-right min-w-[75px]">PURCHASED</th>
          <th scope="col" className="px-2 py-2.5 text-right bg-emerald-50/70 text-emerald-900 min-w-[90px]">TOTAL PAID</th>
          <th scope="col" className="px-2.5 py-2.5 text-right bg-rose-50/70 text-rose-900 font-black min-w-[110px] whitespace-nowrap">UNPAID BALANCE</th>
        </tr>
      );
    }
    if (reportType === "outstanding") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">PNR / Carrier</th>
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office</th>
          <th scope="col" className="px-6 py-3.5">Due Date</th>
          <th scope="col" className="px-6 py-3.5">Principal</th>
          <th scope="col" className="px-6 py-3.5">Interest</th>
          <th scope="col" className="px-6 py-3.5">Balance</th>
        </tr>
      );
    }
    if (reportType === "fullypaid") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">PNR Reference</th>
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office</th>
          <th scope="col" className="px-6 py-3.5">Advanced Principal</th>
          <th scope="col" className="px-6 py-3.5">Profit Earned</th>
          <th scope="col" className="px-6 py-3.5">Total Paid</th>
          <th scope="col" className="px-6 py-3.5">Settled Date</th>
        </tr>
      );
    }
    if (reportType === "overdue") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">PNR Reference</th>
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office</th>
          <th scope="col" className="px-6 py-3.5">Original Due Date</th>
          <th scope="col" className="px-6 py-3.5">Duration Delayed</th>
          <th scope="col" className="px-6 py-3.5">Principal Balance</th>
          <th scope="col" className="px-6 py-3.5 text-rose-700">Accrued Penalty</th>
          <th scope="col" className="px-6 py-3.5 text-rose-900 font-black">Full Settlement Required</th>
        </tr>
      );
    }
    if (reportType === "collections") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">OR Number</th>
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office</th>
          <th scope="col" className="px-6 py-3.5">Payment Date</th>
          <th scope="col" className="px-6 py-3.5">Method</th>
          <th scope="col" className="px-6 py-3.5">Amount Paid</th>
          <th scope="col" className="px-6 py-3.5">Cashier</th>
        </tr>
      );
    }
    if (reportType === "profit") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold text-xs">
          <th scope="col" className="px-5 py-3.5">PNR Ref</th>
          <th scope="col" className="px-5 py-3.5">Employee Name</th>
          <th scope="col" className="px-5 py-3.5">Office</th>
          <th scope="col" className="px-5 py-3.5 text-right">Net Base Fare</th>
          <th scope="col" className="px-5 py-3.5 text-right">Coop Markup</th>
          <th scope="col" className="px-5 py-3.5 text-right">Baggage</th>
          <th scope="col" className="px-5 py-3.5 text-right">Late Penalty</th>
          <th scope="col" className="px-5 py-3.5 text-right text-emerald-700">PADEMCO Earned</th>
          <th scope="col" className="px-5 py-3.5 text-right">Total Loan</th>
          <th scope="col" className="px-5 py-3.5 text-center">Status</th>
        </tr>
      );
    }
    if (reportType === "aging") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office/Division</th>
          <th scope="col" className="px-6 py-3.5">Outstanding Total</th>
          <th scope="col" className="px-6 py-3.5">Current (Not Due)</th>
          <th scope="col" className="px-6 py-3.5">1-30 Days</th>
          <th scope="col" className="px-6 py-3.5">31-60 Days</th>
          <th scope="col" className="px-6 py-3.5">61-90 Days</th>
          <th scope="col" className="px-6 py-3.5">Over 90 Days</th>
        </tr>
      );
    }
    if (reportType === "inactive") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold">
          <th scope="col" className="px-6 py-3.5">Employee ID</th>
          <th scope="col" className="px-6 py-3.5">Employee Name</th>
          <th scope="col" className="px-6 py-3.5">Office</th>
          <th scope="col" className="px-6 py-3.5">Position</th>
          <th scope="col" className="px-6 py-3.5">Active Loans</th>
          <th scope="col" className="px-6 py-3.5">Deactivation Reason</th>
        </tr>
      );
    }
    if (reportType === "fee_breakdown") {
      return (
        <tr className="bg-slate-50 text-slate-600 font-bold text-xs">
          <th scope="col" className="px-5 py-3.5">PNR Ref</th>
          <th scope="col" className="px-5 py-3.5">Employee Name</th>
          <th scope="col" className="px-5 py-3.5">Office</th>
          <th scope="col" className="px-5 py-3.5 text-right">Net Base Fare</th>
          <th scope="col" className="px-5 py-3.5 text-right">Coop Markup</th>
          <th scope="col" className="px-5 py-3.5 text-right">Baggage</th>
          <th scope="col" className="px-5 py-3.5 text-right">Late Penalty</th>
          <th scope="col" className="px-5 py-3.5 text-right">Total Paid</th>
          <th scope="col" className="px-5 py-3.5 text-right">Balance</th>
        </tr>
      );
    }
    return null;
  };

  // Special renderer for LEDGER report to avoid duplicating too much layout
  if (reportType === "ledger") {
    return (
      <div className="p-6 space-y-6">
        {!ledgerEmployee ? (
          <div className="text-center py-10 text-slate-400 font-medium border border-dashed border-slate-200 rounded-2xl">
            Select an employee from the dropdown filters above to load their complete advanced loan ledger statement.
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Borrower Profile:</span>
                <h3 className="text-lg font-black text-primary mt-1">{ledgerEmployee.fullName}</h3>
                <span className="text-xs text-slate-500 font-semibold">{ledgerEmployee.office.name}</span>
              </div>
              <div className="text-slate-600 text-xs space-y-1 md:border-l md:border-slate-200 md:pl-6">
                <p><span className="font-bold">Employee ID:</span> <span className="font-mono">{ledgerEmployee.employeeId}</span></p>
                <p><span className="font-bold">Position:</span> {ledgerEmployee.position}</p>
                <p><span className="font-bold">Contact No:</span> <span className="font-mono">{ledgerEmployee.contactNumber}</span></p>
              </div>
              <div className="text-slate-600 text-xs space-y-1 md:border-l md:border-slate-200 md:pl-6">
                <p><span className="font-bold">Total Advanced:</span> <span className="font-mono font-bold">₱{ledgerSummary.totalAdvanced?.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span></p>
                <p><span className="font-bold">Total Paid:</span> <span className="font-mono font-bold text-success">₱{ledgerSummary.totalPaid?.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span></p>
                <p><span className="font-bold">Outstanding Balance:</span> <span className="font-mono font-black text-danger">₱{ledgerSummary.balance?.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span></p>
              </div>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 font-bold text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">Date</th>
                    <th scope="col" className="px-4 py-3">Transaction Type</th>
                    <th scope="col" className="px-4 py-3">Details / Flight Info</th>
                    <th scope="col" className="px-4 py-3">OR Number</th>
                    <th scope="col" className="px-4 py-3 text-right">Debit (Loan)</th>
                    <th scope="col" className="px-4 py-3 text-right">Credit (Paid)</th>
                    <th scope="col" className="px-4 py-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {reportData.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No transactions recorded for this employee yet.
                      </td>
                    </tr>
                  ) : (
                    reportData.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">{new Date(row.date).toLocaleDateString()}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black border uppercase ${
                            row.type === "DEBIT"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-success-light text-success border-success-light"
                          }`}>
                            {row.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs leading-relaxed max-w-xs truncate" title={row.details}>
                          {row.details}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500 text-xs">{row.orNumber || "—"}</td>
                        <td className="px-4 py-3 text-right font-mono font-medium">
                          {row.type === "DEBIT" ? `₱${row.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-success font-medium">
                          {row.type === "CREDIT" ? `₱${row.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-800">
                          ₱{row.runningBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* PADEMCO Profit & Fee Breakdown Summary Cards (no-print) */}
      {(reportType === "fee_breakdown" || reportType === "profit") && (
        <div className="no-print p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-2xs">
            <span className="block text-[9px] font-black text-emerald-800 uppercase tracking-widest">
              PADEMCO Earned (Collected)
            </span>
            <span className="block text-base font-black text-emerald-800 mt-1 font-mono">
              {fmt(breakdownTotals.totalRealizedEarnings)}
            </span>
            <span className="block text-[10px] text-emerald-700 mt-0.5">
              Markup + Penalties collected
            </span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <span className="block text-[9px] font-black text-primary uppercase tracking-widest">
              Cooperative Markup (Total)
            </span>
            <span className="block text-base font-black text-primary mt-1 font-mono">
              {fmt(breakdownTotals.totalMarkup)}
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              Pending: {fmt(breakdownTotals.pendingMarkup)}
            </span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <span className="block text-[9px] font-black text-slate-500 uppercase tracking-widest">
              Baggage Declared
            </span>
            <span className="block text-base font-black text-slate-800 mt-1 font-mono">
              {fmt(breakdownTotals.totalBaggage)}
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              Net Base Fares: {fmt(breakdownTotals.totalNetBaseFare)}
            </span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <span className="block text-[9px] font-black text-rose-700 uppercase tracking-widest">
              Late Penalties Collected
            </span>
            <span className="block text-base font-black text-rose-700 mt-1 font-mono">
              {fmt(breakdownTotals.totalPaidPenalty)}
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              Unpaid Overdue: {fmt(breakdownTotals.totalAccruedPenalty)}
            </span>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <span className="block text-[9px] font-black text-slate-500 uppercase tracking-widest">
              Total Ticket Loans
            </span>
            <span className="block text-base font-black text-slate-900 mt-1 font-mono">
              {fmt(breakdownTotals.totalLoan)}
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              Balance: {fmt(breakdownTotals.totalBalance)}
            </span>
          </div>
        </div>
      )}

      {/* 1. SCREEN-ONLY VIEW (Paginated and gorgeous!) */}
      <div className="print:hidden">
        {/* Dynamic page entries settings */}
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-4 items-center justify-between text-xs font-bold text-slate-500 bg-slate-50/30">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-bold text-slate-700 cursor-pointer shadow-sm focus:outline-none"
            >
              <option value={10}>10 entries</option>
              <option value={25}>25 entries</option>
              <option value={50}>50 entries</option>
              <option value={100}>100 entries</option>
            </select>
            <span>of <span className="text-slate-800 font-extrabold">{totalRecords}</span> matching records</span>
          </div>
          {totalPages > 1 && (
            <div className="text-slate-400">
              Page <span className="text-slate-850 font-black">{currentPage}</span> of <span className="text-slate-800">{totalPages}</span>
            </div>
          )}
        </div>

        <div className="w-full overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 font-bold">
              {renderTableHeader()}
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {renderTableRows(paginatedData)}
            </tbody>
            {renderTableFooter()}
          </table>
        </div>

        {/* Stateful Client-Side Pagination controls */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-bold text-slate-500">
            <div>
              Showing <span className="text-slate-800 font-black">{(currentPage - 1) * pageSize + 1}</span> to{" "}
              <span className="text-slate-800 font-black">{Math.min(currentPage * pageSize, totalRecords)}</span> of{" "}
              <span className="text-slate-800 font-black">{totalRecords}</span> entries
            </div>

            <div className="flex items-center gap-1.5 self-center">
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer font-bold shadow-sm"
              >
                &larr; Prev
              </button>

              <div className="hidden md:flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((page) => page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1)
                  .map((page, index, arr) => {
                    const showEllipsis = index > 0 && page - arr[index - 1] > 1;
                    return (
                      <React.Fragment key={page}>
                        {showEllipsis && <span className="px-1 text-slate-400">...</span>}
                        <button
                          onClick={() => handlePageChange(page)}
                          className={`px-3 py-1.5 rounded-lg font-black transition-all cursor-pointer shadow-sm text-xs ${
                            currentPage === page
                              ? "bg-primary text-white border border-primary"
                              : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
                          }`}
                        >
                          {page}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>

              <button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer font-bold shadow-sm"
              >
                Next &rarr;
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. PRINT-ONLY FULL VIEW (Renders 100% of all data on paperheets!) */}
      <div className="hidden print:block">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-300">
            {renderTableHeader()}
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {renderTableRows(reportData)}
          </tbody>
          {renderTableFooter()}
        </table>
      </div>
    </div>
  );
}
