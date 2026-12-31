import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  getCachedOffices,
  getCachedEmployeesDropdown,
  getCachedSystemSettings,
  getCachedUnpaidScheduleOldLoans,
} from "@/lib/cachedData";
import AppLayout from "@/components/AppLayout";
import ExportButton from "./ExportButton";
import PrintButton from "@/components/PrintButton";
import ReportsTableClient from "./ReportsTableClient";
import { redirect } from "next/navigation";
import Link from "next/link";
import { calculateAccruedPenalty, computeLoanEarnings } from "@/lib/penalty";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Reports Hub - PADEMCO",
};

const getCurrentTimeMs = () => new Date().getTime();

export default async function ReportsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!["ADMIN", "BOOKKEEPER", "CASHIER", "AGENT", "MANAGER", "DEVELOPER"].includes(session.role)) redirect("/");

  // Role access rule:
  // - AGENT, ADMIN, MANAGER: 2027+ active ticket loans ONLY in Financial Reports
  // - BOOKKEEPER: Prior loans (2026 & below) + active ticket reports
  // - CASHIER: Both 2027+ active ticket loans and Prior loans (2026 & below) for settlement
  const canViewPriorLoans = ["BOOKKEEPER", "CASHIER", "DEVELOPER"].includes(session.role);
  const resolvedSearchParams = await searchParams;
  const defaultType = session.role === "BOOKKEEPER" ? "old_loans_schedule" : "unpaid_schedule";
  const rawType = resolvedSearchParams.type || defaultType;
  const reportType =
    !canViewPriorLoans && rawType === "old_loans_schedule" ? "unpaid_schedule" : rawType;
  const officeFilter = resolvedSearchParams.office || "";
  const employeeFilter = resolvedSearchParams.employee || "";
  const fromDateStr = resolvedSearchParams.from || "";
  const toDateStr = resolvedSearchParams.to || "";

  const isLegacySection = canViewPriorLoans && reportType === "old_loans_schedule";
  const sourceFilter = isLegacySection ? "OLD_LOAN" : "NEW_TICKET";
  const yearFilter = resolvedSearchParams.year || "";
  const monthFilter = resolvedSearchParams.month || "";
  const sortOrder = resolvedSearchParams.sort || "desc"; // "desc" (Newest first), "asc" (Oldest first)

  // Formulate date range where applicable
  const dateFilter = {};
  if (fromDateStr) dateFilter.gte = new Date(fromDateStr);
  if (toDateStr) {
    const end = new Date(toDateStr);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  // Common relational queries helper
  const commonWhereLoan = {
    booking: { isArchived: false },
    AND: [
      officeFilter ? { booking: { employee: { officeId: officeFilter } } } : {},
      employeeFilter ? { booking: { employeeId: employeeFilter } } : {},
      fromDateStr || toDateStr ? { createdAt: dateFilter } : {},
    ],
  };

  // Define promises dynamically to fire in parallel
  let unpaidSchedulePromise = Promise.resolve([]);
  let oldLoansSchedulePromise = Promise.resolve([]);
  let outstandingPromise = Promise.resolve([]);
  let fullyPaidPromise = Promise.resolve([]);
  let overduePromise = Promise.resolve([]);
  let collectionsPromise = Promise.resolve([]);
  let profitPromise = Promise.resolve([]);
  let agingPromise = Promise.resolve([]);
  let inactiveBookingsPromise = Promise.resolve([]);
  let inactiveEmployeesPromise = Promise.resolve([]);
  let ledgerEmployeePromise = Promise.resolve(null);
  let ledgerBookingsPromise = Promise.resolve([]);
  let feeBreakdownPromise = Promise.resolve([]);

  if (reportType === "unpaid_schedule") {
    // 2027+ System-Booked Loans ONLY (exclude cancelled & fully cleared zero-balance loans)
    unpaidSchedulePromise = db.loan.findMany({
      where: {
        ...commonWhereLoan,
        NOT: {
          AND: [
            { remainingBalance: { lte: 0 } },
            { booking: { bookingStatus: { in: ["CANCELLED_CLEARED", "REFUNDED"] } } },
          ],
        },
      },
      include: {
        booking: { include: { employee: { include: { office: true } }, airline: true } },
        payments: { orderBy: { paymentDate: "desc" } },
      },
      orderBy: { createdAt: sortOrder === "asc" ? "asc" : "desc" },
    });
  } else if (reportType === "old_loans_schedule") {
    // Imported Legacy Old Loans ONLY (completely separated from 2026+ System Loans)
    oldLoansSchedulePromise = getCachedUnpaidScheduleOldLoans(
      officeFilter,
      employeeFilter,
      fromDateStr,
      toDateStr,
      sortOrder
    );
  } else if (reportType === "outstanding") {
    outstandingPromise = db.loan.findMany({
      where: {
        remainingBalance: { gt: 0 },
        ...commonWhereLoan,
      },
      include: {
        booking: { include: { employee: { include: { office: true } }, airline: true } },
      },
      orderBy: { dueDate: "asc" },
    });
  } else if (reportType === "fullypaid") {
    fullyPaidPromise = db.loan.findMany({
      where: {
        status: "FULLY_PAID",
        booking: {
          isArchived: false,
          bookingStatus: { notIn: ["CANCELLED_CLEARED", "REFUNDED"] },
        },
        AND: [
          officeFilter ? { booking: { employee: { officeId: officeFilter } } } : {},
          employeeFilter ? { booking: { employeeId: employeeFilter } } : {},
          fromDateStr || toDateStr ? { createdAt: dateFilter } : {},
        ],
      },
      include: {
        booking: { include: { employee: { include: { office: true } }, airline: true } },
        payments: true,
      },
      orderBy: { updatedAt: "desc" },
    });
  } else if (reportType === "overdue") {
    overduePromise = db.loan.findMany({
      where: {
        status: "OVERDUE",
        ...commonWhereLoan,
      },
      include: {
        booking: { include: { employee: { include: { office: true } }, airline: true } },
      },
      orderBy: { dueDate: "asc" },
    });
  } else if (reportType === "collections") {
    collectionsPromise = db.payment.findMany({
      where: {
        loan: { booking: { isArchived: false } },
        AND: [
          officeFilter ? { loan: { booking: { employee: { officeId: officeFilter } } } } : {},
          employeeFilter ? { loan: { booking: { employeeId: employeeFilter } } } : {},
          fromDateStr || toDateStr ? { paymentDate: dateFilter } : {},
        ],
      },
      include: {
        loan: {
          include: {
            booking: { include: { employee: { include: { office: true } } } },
          },
        },
        cashier: true,
      },
      orderBy: { paymentDate: "desc" },
    });
  } else if (reportType === "profit") {
    profitPromise = db.loan.findMany({
      where: commonWhereLoan,
      include: {
        booking: { include: { employee: { include: { office: true } } } },
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    });
  } else if (reportType === "aging") {
    agingPromise = db.loan.findMany({
      where: {
        remainingBalance: { gt: 0 },
        booking: { isArchived: false },
        AND: [
          officeFilter ? { booking: { employee: { officeId: officeFilter } } } : {},
          employeeFilter ? { booking: { employeeId: employeeFilter } } : {},
        ],
      },
      include: {
        booking: { include: { employee: { include: { office: true } } } },
      },
    });
  } else if (reportType === "inactive") {
    inactiveBookingsPromise = db.booking.findMany({
      where: {
        isArchived: false,
        loan: {
          status: { not: "FULLY_PAID" }
        }
      },
      select: { employeeId: true, flightCount: true }
    });
    inactiveEmployeesPromise = db.employee.findMany({
      where: {
        status: "ACTIVE",
        user: { role: "VIEWER", status: "APPROVED" },
        AND: [
          officeFilter ? { officeId: officeFilter } : {},
          employeeFilter ? { id: employeeFilter } : {},
        ],
      },
      include: {
        office: true,
      },
      orderBy: { fullName: "asc" },
    });
  } else if (reportType === "ledger" && employeeFilter) {
    ledgerEmployeePromise = db.employee.findUnique({
      where: { id: employeeFilter },
      include: { office: true },
    });
    ledgerBookingsPromise = db.booking.findMany({
      where: { employeeId: employeeFilter },
      include: {
        airline: true,
        loan: {
          include: {
            payments: {
              include: { cashier: true },
              orderBy: { paymentDate: "asc" },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  } else if (reportType === "fee_breakdown") {
    feeBreakdownPromise = db.loan.findMany({
      where: {
        booking: { isArchived: false },
        AND: [
          officeFilter ? { booking: { employee: { officeId: officeFilter } } } : {},
          employeeFilter ? { booking: { employeeId: employeeFilter } } : {},
          fromDateStr || toDateStr ? { createdAt: dateFilter } : {},
        ],
      },
      include: {
        booking: {
          include: {
            employee: { include: { office: true } },
            airline: true,
          },
        },
        payments: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  // Load all required data in parallel
  const [
    offices,
    allEmployees,
    unpaidScheduleLoans,
    oldLoansSchedule,
    outstandingLoans,
    fullyPaidLoans,
    overdueLoans,
    collectionsPayments,
    profitLoans,
    agingLoans,
    inactiveBookings,
    inactiveEmployees,
    ledgerEmployeeRaw,
    ledgerBookings,
    feeBreakdownLoans,
    sysSettingsList,
  ] = await Promise.all([
    getCachedOffices(),
    getCachedEmployeesDropdown(),
    unpaidSchedulePromise,
    oldLoansSchedulePromise,
    outstandingPromise,
    fullyPaidPromise,
    overduePromise,
    collectionsPromise,
    profitPromise,
    agingPromise,
    inactiveBookingsPromise,
    inactiveEmployeesPromise,
    ledgerEmployeePromise,
    ledgerBookingsPromise,
    feeBreakdownPromise,
    getCachedSystemSettings(),
  ]);

  const settingsMap = sysSettingsList.reduce((acc, curr) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});
  const interestRatePercent = parseFloat(settingsMap.interest_rate || "1");

  // --- Fetch Report Data based on Active Tab ---
  let reportData = [];
  let exportData = [];
  let headersMap = {};
  let ledgerEmployee = null;
  let ledgerSummary = {};

  if (reportType === "unpaid_schedule" || reportType === "old_loans_schedule") {
    // 1. Map New Ticket Loans (Created by Agent)
    const newTicketItems = unpaidScheduleLoans.map((l) => {
      const latestPayment = l.payments && l.payments.length > 0 ? l.payments[0] : null;
      const accruedPenalty = calculateAccruedPenalty(l, interestRatePercent);
      const paidPenalty = l.payments ? l.payments.reduce((sum, p) => sum + (p.penaltyAmount || 0), 0) : 0;
      const totalPenalty = paidPenalty + accruedPenalty;
      const totalPaid = l.payments ? l.payments.reduce((sum, p) => sum + (p.amountPaid || 0), 0) : 0;
      const totalTicket = l.totalAmountPayable || l.booking?.ticketCost || 0;
      const markup = l.booking?.serviceFee || 0;
      const baggage = l.booking?.baggageFee || 0;
      const dr = Math.max(0, Math.round((totalTicket - markup - baggage) * 100) / 100);
      const dateObj = l.booking?.travelDate ? new Date(l.booking.travelDate) : new Date(l.createdAt);

      return {
        id: l.id,
        source: "NEW_TICKET",
        sourceLabel: "Ticket Loan",
        date: dateObj,
        dateStr: dateObj.toLocaleDateString("en-US"),
        month: dateObj.getMonth() + 1,
        year: dateObj.getFullYear(),
        payee: (l.booking?.employee?.fullName || "—") + (l.booking?.passengerName ? ` (${l.booking.passengerName})` : ""),
        dr,
        markup,
        totalTicket,
        paymentDateStr: latestPayment?.paymentDate ? new Date(latestPayment.paymentDate).toLocaleDateString("en-US") : "—",
        orNumber: latestPayment?.receiptNumber || "—",
        penalty: totalPenalty,
        markupPayment: markup,
        baggage,
        ticketPurchased: latestPayment?.ticketPurchased || (totalPaid > 0 ? dr : 0),
        totalPaid,
        unpaidBalance: (l.remainingBalance || 0) + accruedPenalty,
      };
    });

    // 2. Map Prior Loans (paidTotal & unpaidBalance in DB already include all recorded system payments)
    const oldLoanItems = oldLoansSchedule.map((ol) => {
      const latestPayment = ol.payments && ol.payments.length > 0 ? ol.payments[0] : null;
      const totalPaid = ol.paidTotal || 0;
      const dr = ol.drAmount || ol.totalTicketAmount || ol.estimatedAmount || 0;
      const markup = ol.markupAmount || 0;
      const totalTicket = ol.totalTicketAmount || ol.estimatedAmount || dr;
      const dateObj = ol.ticketDate
        ? new Date(ol.ticketDate)
        : ol.dateSince
        ? new Date(ol.dateSince)
        : new Date(ol.createdAt);
      const remaining = Math.max(0, ol.unpaidBalance || 0);

      return {
        id: ol.id,
        source: "OLD_LOAN",
        sourceLabel: "Prior Loan",
        date: dateObj,
        dateStr: dateObj.toLocaleDateString("en-US"),
        month: dateObj.getMonth() + 1,
        year: dateObj.getFullYear(),
        payee: ol.employee?.fullName || "—",
        dr,
        markup,
        totalTicket,
        paymentDateStr: latestPayment?.createdAt
          ? new Date(latestPayment.createdAt).toLocaleDateString("en-US")
          : ol.paymentDateStr || "—",
        orNumber: latestPayment?.receiptNumber || ol.orNumber || "—",
        penalty: ol.penaltyAmount || 0,
        markupPayment: markup,
        baggage: ol.baggageFee || 0,
        ticketPurchased: totalPaid,
        totalPaid,
        unpaidBalance: remaining,
      };
    });

    // 3. Combine New Ticket & Old Loans
    let combined = [...newTicketItems, ...oldLoanItems];

    // Filter by Source (ALL, NEW_TICKET, OLD_LOAN)
    if (sourceFilter === "NEW_TICKET") {
      combined = combined.filter((i) => i.source === "NEW_TICKET");
    } else if (sourceFilter === "OLD_LOAN") {
      combined = combined.filter((i) => i.source === "OLD_LOAN");
    }

    // Filter by Year
    if (yearFilter) {
      combined = combined.filter((i) => i.year === parseInt(yearFilter));
    }

    // Filter by Month
    if (monthFilter) {
      combined = combined.filter((i) => i.month === parseInt(monthFilter));
    }

    // Sort by Date
    combined.sort((a, b) => {
      if (sortOrder === "asc") return a.date.getTime() - b.date.getTime();
      return b.date.getTime() - a.date.getTime();
    });

    reportData = combined;
    exportData = combined.map((item) => ({
      "DATE": item.dateStr,
      "PAYEE": item.payee,
      "DR": item.dr,
      "MARK UP": item.markup,
      "TOTAL AMOUNT OF TICKET": item.totalTicket,
      "DATE PAYMENT": item.paymentDateStr,
      "OR NO.": item.orNumber,
      "PENALTY": item.penalty,
      "MARK UP (Payment)": item.markupPayment,
      "Baggage": item.baggage,
      "Ticket Purchased": item.ticketPurchased,
      "TOTAL AMOUNT": item.totalPaid,
      "UNPAID BALANCE": item.unpaidBalance,
    }));
  } else if (reportType === "outstanding") {
    const loans = outstandingLoans;

    reportData = loans;
    exportData = loans.map((l) => ({
      "PNR Reference": l.booking.referenceNumber,
      "Employee ID": l.booking.employee.employeeId,
      "Employee Name": l.booking.employee.fullName,
      "Office/Division": l.booking.employee.office.name,
      "Travel Date": l.booking.travelDate.toLocaleDateString(),
      Destination: l.booking.destination,
      "Ticket Cost": l.booking.ticketCost,
      "Coop Fee": l.booking.serviceFee,
      "Total Advanced": l.principalAmount,
      "Coop Interest/Profit": l.interestAmount,
      "Total Payable": l.totalAmountPayable,
      "Outstanding Balance": l.remainingBalance,
      "Due Date": l.dueDate.toLocaleDateString(),
      Status: l.status,
    }));
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Travel Date": "Travel Date",
      "Total Advanced": "Principal",
      "Coop Interest/Profit": "Interest",
      "Total Payable": "Total Payable",
      "Outstanding Balance": "Balance",
      "Due Date": "Due Date",
      Status: "Status",
    };
  } else if (reportType === "fullypaid") {
    const loans = fullyPaidLoans;

    reportData = loans;
    exportData = loans.map((l) => {
      const e = computeLoanEarnings(l, interestRatePercent);
      return {
        "PNR Reference": l.booking.referenceNumber,
        "Employee ID": l.booking.employee.employeeId,
        "Employee Name": l.booking.employee.fullName,
        "Office/Division": l.booking.employee.office.name,
        Destination: l.booking.destination,
        "Net Base Fare": e.netBaseFare,
        "Cooperative Markup": e.coopMarkup,
        "Baggage Charge": e.baggageCharge,
        "Late Penalty Collected": e.paidPenalty,
        "PADEMCO Earned": e.realizedEarnings,
        "Total Paid": e.totalCashPaid > 0 ? e.totalCashPaid : e.totalLoan,
        "Completion Date": l.updatedAt.toLocaleDateString(),
      };
    });
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Net Base Fare": "Net Base Fare",
      "Cooperative Markup": "Markup",
      "Baggage Charge": "Baggage",
      "Late Penalty Collected": "Penalty",
      "PADEMCO Earned": "PADEMCO Earned",
      "Total Paid": "Total Paid",
      "Completion Date": "Completed Date",
    };
  } else if (reportType === "overdue") {
    const loans = overdueLoans;

    reportData = loans;
    exportData = loans.map((l) => {
      const daysOverdue = Math.max(
        0,
        Math.floor((getCurrentTimeMs() - l.dueDate.getTime()) / (1000 * 60 * 60 * 24))
      );
      return {
        "PNR Reference": l.booking.referenceNumber,
        "Employee ID": l.booking.employee.employeeId,
        "Employee Name": l.booking.employee.fullName,
        "Office/Division": l.booking.employee.office.name,
        "Total Payable": l.totalAmountPayable,
        "Outstanding Balance": l.remainingBalance,
        "Original Due Date": l.dueDate.toLocaleDateString(),
        "Days Overdue": daysOverdue,
      };
    });
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Total Payable": "Total Payable",
      "Outstanding Balance": "Balance",
      "Original Due Date": "Due Date",
      "Days Overdue": "Days Overdue",
    };
  } else if (reportType === "collections") {
    const payments = collectionsPayments;

    reportData = payments;
    exportData = payments.map((p) => ({
      "OR Number": p.receiptNumber,
      "Employee Name": p.loan.booking.employee.fullName,
      "Office/Division": p.loan.booking.employee.office.name,
      "Flight Destination": p.loan.booking.destination,
      "Booking Reference": p.loan.booking.referenceNumber,
      "Payment Date": p.paymentDate.toLocaleDateString(),
      "Amount Paid": p.amountPaid,
      "Payment Method": p.paymentMethod,
      Cashier: p.cashier.name,
      Remarks: p.remarks || "",
    }));
    headersMap = {
      "OR Number": "OR Number",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Payment Date": "Date Paid",
      "Amount Paid": "Amount Paid",
      "Payment Method": "Method",
      Cashier: "Cashier",
    };
  } else if (reportType === "profit") {
    const loans = profitLoans;

    reportData = loans;
    exportData = loans.map((l) => {
      const e = computeLoanEarnings(l, interestRatePercent);
      return {
        "PNR Reference": l.booking.referenceNumber,
        "Employee Name": l.booking.employee.fullName,
        "Office/Division": l.booking.employee.office.name,
        "Net Base Fare": e.netBaseFare,
        "Cooperative Markup": e.coopMarkup,
        "Baggage Charge": e.baggageCharge,
        "Late Penalty Collected": e.paidPenalty,
        "Accrued Unpaid Penalty": e.accruedPenalty,
        "PADEMCO Earned (Collected)": e.realizedEarnings,
        "Pending Markup": e.pendingMarkup,
        "Total Loan Payable": e.totalLoan,
        Status: l.status,
      };
    });
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Net Base Fare": "Net Base Fare",
      "Cooperative Markup": "Coop Markup",
      "Baggage Charge": "Baggage",
      "Late Penalty Collected": "Penalty Paid",
      "PADEMCO Earned (Collected)": "PADEMCO Earned",
      "Total Loan Payable": "Total Loan",
      Status: "Status",
    };
  } else if (reportType === "aging") {
    const loans = agingLoans;

    // Bucket outstanding amounts by overdue age
    const now = getCurrentTimeMs();
    const agingData = {};

    loans.forEach((l) => {
      const empId = l.booking.employee.id;
      if (!agingData[empId]) {
        agingData[empId] = {
          name: l.booking.employee.fullName,
          office: l.booking.employee.office.name,
          total: 0,
          current: 0,
          days1to30: 0,
          days31to60: 0,
          days61to90: 0,
          daysOver90: 0,
        };
      }

      const overdueTimeMs = now - l.dueDate.getTime();
      const overdueDays = Math.floor(overdueTimeMs / (1000 * 60 * 60 * 24));
      const amount = l.remainingBalance;

      agingData[empId].total += amount;

      if (overdueDays <= 0) {
        agingData[empId].current += amount;
      } else if (overdueDays <= 30) {
        agingData[empId].days1to30 += amount;
      } else if (overdueDays <= 60) {
        agingData[empId].days31to60 += amount;
      } else if (overdueDays <= 90) {
        agingData[empId].days61to90 += amount;
      } else {
        agingData[empId].daysOver90 += amount;
      }
    });

    reportData = Object.values(agingData);
    exportData = reportData.map((a) => ({
      "Employee Name": a.name,
      "Office/Division": a.office,
      "Total Outstanding": a.total,
      Current: a.current,
      "1-30 Days Overdue": a.days1to30,
      "31-60 Days Overdue": a.days31to60,
      "61-90 Days Overdue": a.days61to90,
      "Over 90 Days Overdue": a.daysOver90,
    }));
    headersMap = {
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Total Outstanding": "Total Outstanding",
      Current: "Current",
      "1-30 Days Overdue": "1-30 Days",
      "31-60 Days Overdue": "31-60 Days",
      "61-90 Days Overdue": "61-90 Days",
      "Over 90 Days Overdue": "Over 90 Days",
    };
  } else if (reportType === "inactive") {
    const flightCountMap = inactiveBookings.reduce((acc, curr) => {
      acc[curr.employeeId] = (acc[curr.employeeId] || 0) + curr.flightCount;
      return acc;
    }, {});

    const employees = inactiveEmployees;

    // Filter employees who are either set as INACTIVE by admin or reached limit (>= 4 active flights)
    const filteredEmps = employees.filter((emp) => {
      const outstandingFlights = flightCountMap[emp.id] || 0;
      const isLimitReached = outstandingFlights >= 4;
      return emp.status === "INACTIVE" || isLimitReached;
    });

    reportData = filteredEmps.map((emp) => {
      const outstandingFlights = flightCountMap[emp.id] || 0;
      const isLimitReached = outstandingFlights >= 4;
      let reason = "";
      if (emp.status === "INACTIVE") {
        reason = "Resigned / Non-Member (Admin)";
      } else if (isLimitReached) {
        reason = `Max Flights Reached (${outstandingFlights}/4 loans)`;
      }
      return {
        ...emp,
        reason,
        activeFlights: outstandingFlights,
      };
    });

    exportData = reportData.map((e) => ({
      "Employee ID": e.employeeId,
      "Employee Name": e.fullName,
      "Office/Division": e.office.name,
      Position: e.position,
      "Contact Number": e.contactNumber,
      "Outstanding Flights": e.activeFlights,
      "Deactivation Reason": e.reason,
    }));

    headersMap = {
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      Position: "Position",
      "Outstanding Flights": "Active Loans",
      "Deactivation Reason": "Deactivation Reason",
    };
  } else if (reportType === "ledger" && employeeFilter) {
    ledgerEmployee = ledgerEmployeeRaw;

    if (ledgerEmployee) {
      const bookings = ledgerBookings;

      // Assemble Ledger Details
      let totalAdvanced = 0;
      let totalPaid = 0;
      const ledgerEntries = [];

      bookings.forEach((book) => {
        if (book.loan) {
          totalAdvanced += book.loan.totalAmountPayable;
          
          // Bookings Entry
          ledgerEntries.push({
            date: book.createdAt,
            type: "FLIGHT BOOKING",
            details: `Advanced ticket to ${book.destination} via ${book.airline.name} (Ref: ${book.referenceNumber})`,
            debit: book.loan.totalAmountPayable,
            credit: 0,
            orNumber: "-",
          });

          // Payments Entry
          book.loan.payments.forEach((pay) => {
            totalPaid += pay.amountPaid;
            ledgerEntries.push({
              date: pay.paymentDate,
              type: "INSTALLMENT PAYMENT",
              details: `Official Receipt posted (Remarks: ${pay.remarks || "N/A"})`,
              debit: 0,
              credit: pay.amountPaid,
              orNumber: pay.receiptNumber,
            });
          });
        }
      });

      // Sort entries chronologically
      ledgerEntries.sort((a, b) => a.date.getTime() - b.date.getTime());

      // Running balance calculation
      let runningBalance = 0;
      reportData = ledgerEntries.map((e) => {
        runningBalance += e.debit - e.credit;
        return {
          ...e,
          balance: runningBalance,
        };
      });

      ledgerSummary = {
        totalAdvanced,
        totalPaid,
        balance: totalAdvanced - totalPaid,
      };

      exportData = reportData.map((r) => ({
        Date: r.date.toLocaleDateString(),
        Type: r.type,
        Details: r.details,
        "OR Number": r.orNumber,
        Debit: r.debit > 0 ? r.debit : 0,
        Credit: r.credit > 0 ? r.credit : 0,
        "Running Balance": r.balance,
      }));
      headersMap = {
        Date: "Date",
        Type: "Type",
        Details: "Details",
        "OR Number": "OR Number",
        Debit: "Debit (Loan)",
        Credit: "Credit (Payment)",
        "Running Balance": "Balance",
      };
    }
  } else if (reportType === "fee_breakdown") {
    reportData = feeBreakdownLoans;
    exportData = feeBreakdownLoans.map((l) => {
      const e = computeLoanEarnings(l, interestRatePercent);
      const totalPaid = e.totalCashPaid > 0 ? e.totalCashPaid : Math.max(0, e.totalLoan - e.remainingBalance);

      return {
        "PNR Reference": l.booking.referenceNumber,
        "Employee ID": l.booking.employee.employeeId,
        "Employee Name": l.booking.employee.fullName,
        "Office/Division": l.booking.employee.office.name,
        Destination: l.booking.destination,
        "Net Base Fare": e.netBaseFare,
        "Cooperative Markup (PADEMCO)": e.coopMarkup,
        "Baggage Charge": e.baggageCharge,
        "Late Penalty Collected": e.paidPenalty,
        "Total PADEMCO Earnings": e.realizedEarnings,
        "Total Loan": e.totalLoan,
        "Total Paid": totalPaid,
        "Remaining Balance": e.remainingBalance,
      };
    });
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      Destination: "Destination",
      "Net Base Fare": "Net Base Fare",
      "Cooperative Markup (PADEMCO)": "Coop Markup",
      "Baggage Charge": "Baggage",
      "Late Penalty Collected": "Late Penalty",
      "Total PADEMCO Earnings": "PADEMCO Earned",
      "Total Paid": "Total Paid",
      "Remaining Balance": "Balance",
    };
  }

  // Active 2027+ report tabs
  const reportTabs = [
    { key: "unpaid_schedule", label: "Unpaid Schedule" },
    { key: "outstanding", label: "Outstanding" },
    { key: "fullypaid", label: "Fully Paid" },
    { key: "overdue", label: "Overdue" },
    { key: "collections", label: "Collections" },
    { key: "profit", label: "Profit Summary" },
    { key: "aging", label: "Aging Buckets" },
    { key: "inactive", label: "Inactive Borrowers" },
    { key: "ledger", label: "Member Ledger" },
    { key: "fee_breakdown", label: "Fee Breakdown" },
  ];

  const employeeFilterOptions = isLegacySection
    ? allEmployees
    : allEmployees.filter((e) => e.status === "ACTIVE" && e.user?.role === "VIEWER" && e.user?.status === "APPROVED");

  const activeReportTitle = isLegacySection
    ? "Prior Loans Schedule (2026 & Below)"
    : reportTabs.find((t) => t.key === reportType)?.label || "Financial Report";

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Financial Reports</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {isLegacySection
                ? "Prior loan balances (2026 and below) maintained for settlement and reconciliation."
                : "Active ticket loan schedules, collections, and account statements."}
            </p>
          </div>

          {/* Export, Backup & Print actions (no-print) */}
          <div className="no-print flex flex-wrap items-center gap-2 self-start">
            {(session.role === "ADMIN" || session.role === "MANAGER") && (
              <a
                href="/api/backup/export?format=xlsx"
                className="inline-flex items-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-2xs transition-colors"
                title="Download complete Excel financial backup"
              >
                Full Backup (.xlsx)
              </a>
            )}
            <ExportButton
              data={exportData}
              filename={`${reportType}_report_${new Date().toISOString().slice(0, 10)}.csv`}
              headersMap={headersMap}
              reportTitle={activeReportTitle}
            />

            <PrintButton />
          </div>
        </div>

        {/* Clean Ledger Scope Tabs — Shown ONLY to Bookkeeper & Cashier */}
        {canViewPriorLoans && (
          <div className="no-print inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <Link
              href="/reports?type=unpaid_schedule"
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                !isLegacySection
                  ? "bg-white text-primary shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Ticket Loans (2027+)
            </Link>
            <Link
              href="/reports?type=old_loans_schedule"
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                isLegacySection
                  ? "bg-white text-amber-800 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Prior Loans (2026 &amp; Below)
            </Link>
          </div>
        )}

        {/* 1. Responsive Filtering Bar (no-print) */}
        <div className="no-print bg-white px-4 py-3.5 rounded-2xl border border-slate-200 shadow-sm">
          <form className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-3 text-xs">
            <input type="hidden" name="type" value={reportType} />

            {/* Office Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:min-w-[150px] lg:flex-1">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">Office:</label>
              <select
                name="office"
                defaultValue={officeFilter}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
              >
                <option value="">All Offices</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Employee Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:min-w-[160px] lg:flex-1">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">Employee:</label>
              <select
                name="employee"
                defaultValue={employeeFilter}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
              >
                <option value="">All Employees</option>
                {employeeFilterOptions.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.employeeId})
                  </option>
                ))}
              </select>
            </div>

            {/* Month / From Date */}
            {(reportType === "unpaid_schedule" || reportType === "old_loans_schedule") ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:w-[135px]">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">Month:</label>
                <select
                  name="month"
                  defaultValue={monthFilter}
                  className="w-full rounded-xl border border-slate-300 px-2 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
                >
                  <option value="">All Months</option>
                  <option value="1">Jan</option>
                  <option value="2">Feb</option>
                  <option value="3">Mar</option>
                  <option value="4">Apr</option>
                  <option value="5">May</option>
                  <option value="6">Jun</option>
                  <option value="7">Jul</option>
                  <option value="8">Aug</option>
                  <option value="9">Sep</option>
                  <option value="10">Oct</option>
                  <option value="11">Nov</option>
                  <option value="12">Dec</option>
                </select>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:w-[140px]">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">From:</label>
                <input
                  type="date"
                  name="from"
                  defaultValue={fromDateStr}
                  className="w-full rounded-xl border border-slate-300 px-2 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs transition-all bg-white font-mono"
                />
              </div>
            )}

            {/* Year / To Date */}
            {(reportType === "unpaid_schedule" || reportType === "old_loans_schedule") ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:w-[120px]">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">Year:</label>
                <select
                  name="year"
                  defaultValue={yearFilter}
                  className="w-full rounded-xl border border-slate-300 px-2 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
                >
                  <option value="">All Years</option>
                  {isLegacySection ? (
                    <>
                      <option value="2026">2026</option>
                      <option value="2025">2025</option>
                      <option value="2024">2024</option>
                      <option value="2023">2023</option>
                      <option value="2022">2022</option>
                    </>
                  ) : (
                    <>
                      <option value="2028">2028</option>
                      <option value="2027">2027</option>
                      <option value="2026">2026</option>
                    </>
                  )}
                </select>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:w-[140px]">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">To:</label>
                <input
                  type="date"
                  name="to"
                  defaultValue={toDateStr}
                  className="w-full rounded-xl border border-slate-300 px-2 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs transition-all bg-white font-mono"
                />
              </div>
            )}

            {/* Sort Order */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 lg:w-[125px]">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-tight whitespace-nowrap">Sort:</label>
              <select
                name="sort"
                defaultValue={sortOrder}
                className="w-full rounded-xl border border-slate-300 px-2 py-2 lg:py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
              >
                <option value="desc">Newest</option>
                <option value="asc">Oldest</option>
              </select>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1 lg:ml-auto pt-1 lg:pt-0">
              <button
                type="submit"
                className="flex-1 lg:flex-none bg-primary hover:bg-primary-hover text-white py-2 lg:py-1.5 px-4 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Apply
              </button>
              <a
                href={`/reports?type=${reportType}`}
                className="flex-1 lg:flex-none py-2 lg:py-1.5 px-3.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors text-center cursor-pointer whitespace-nowrap"
              >
                Reset
              </a>
            </div>
          </form>
        </div>

        {/* 2. Sleek Segmented Report Tab Controls (Shown for 2026+ System Ticket Loans) */}
        {!isLegacySection && (
          <div className="no-print bg-slate-100/80 p-1.5 rounded-2xl border border-slate-200/80 flex items-center gap-1.5 overflow-x-auto shadow-inner select-none scrollbar-thin">
            {reportTabs.map((tab) => {
              const isActive = reportType === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={`/reports?type=${tab.key}`}
                  className={`px-4 py-2.5 rounded-xl text-xs transition-all whitespace-nowrap cursor-pointer text-center ${
                    isActive
                      ? "bg-primary text-white font-black shadow-md shadow-primary/20 scale-[1.01]"
                      : "bg-white text-slate-600 hover:text-slate-900 hover:bg-white/80 font-bold border border-slate-200/60 shadow-2xs"
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        )}

        {/* 3. REPORT CONTENTS DISPLAY */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col print-card">
          {/* Header layout ONLY for Print stylesheet */}
          <div className="print-only print-header">
            <h1 className="text-lg font-black">{session.name.toUpperCase() || "PADEMCO"}</h1>
            <p className="text-xs uppercase font-bold text-slate-500">DENR Airline Ticket Loan System Reports</p>
            <div className="border-t border-slate-800 my-2 w-full max-w-lg"></div>
            <p className="text-[10px] uppercase font-bold tracking-widest text-slate-400">
              Report: {reportType.toUpperCase()} | Generated: {new Date().toLocaleDateString()}
            </p>
          </div>

          {/* Clean Table Header Banner */}
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between no-print">
            <h2 className="text-sm font-bold text-slate-900">
              {isLegacySection
                ? "Prior Loans Schedule (2026 & Below)"
                : reportTabs.find((t) => t.key === reportType)?.label || "Financial Report"}
            </h2>
            <span className="text-xs font-bold text-slate-600 bg-white border border-slate-200 px-3 py-1 rounded-lg shadow-2xs">
              {reportData.length} records found
            </span>
          </div>

          {/* DYNAMIC REPORT TABLES — paginated client component */}
          <ReportsTableClient
            key={reportType}
            reportData={reportData}
            reportType={isLegacySection ? "unpaid_schedule" : reportType}
            ledgerEmployee={ledgerEmployee}
            ledgerSummary={ledgerSummary}
            defaultPenaltyRate={interestRatePercent}
          />

        </div>
      </div>
    </AppLayout>
  );
}
