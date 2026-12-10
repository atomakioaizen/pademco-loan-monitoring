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
import { calculateAccruedPenalty } from "@/lib/penalty";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Reports Hub - PADEMCO",
};

export default async function ReportsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!["ADMIN", "BOOKKEEPER", "CASHIER", "AGENT", "MANAGER"].includes(session.role)) redirect("/");

  // Get filter parameters from URL
  const resolvedSearchParams = await searchParams;
  const reportType = resolvedSearchParams.type || "unpaid_schedule"; // "unpaid_schedule" (2026+ System), "old_loans_schedule" (Imported Legacy), "outstanding", "fullypaid", "overdue", "collections", "profit", "aging", "ledger", "fee_breakdown"
  const officeFilter = resolvedSearchParams.office || "";
  const employeeFilter = resolvedSearchParams.employee || "";
  const fromDateStr = resolvedSearchParams.from || "";
  const toDateStr = resolvedSearchParams.to || "";

  // Separate 2026+ System Bookings vs Imported Old Loans cleanly
  const isLegacySection = reportType === "old_loans_schedule";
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
    // 2026+ System-Booked Loans ONLY (completely separated from imported legacy Old Loans)
    unpaidSchedulePromise = db.loan.findMany({
      where: {
        ...commonWhereLoan,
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
        ...commonWhereLoan,
      },
      include: {
        booking: { include: { employee: { include: { office: true } }, airline: true } },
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
        loan: {
          status: { not: "FULLY_PAID" }
        }
      },
      select: { employeeId: true, flightCount: true }
    });
    inactiveEmployeesPromise = db.employee.findMany({
      where: {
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
      const dr = l.booking?.ticketCost || 0;
      const markup = l.booking?.serviceFee || 0;
      const baggage = l.booking?.baggageFee || 0;
      const insurance = l.booking?.insuranceFee || 0;
      const totalTicket = dr + markup + baggage;
      const dateObj = l.booking?.travelDate ? new Date(l.booking.travelDate) : new Date(l.createdAt);

      return {
        id: l.id,
        source: "NEW_TICKET",
        sourceLabel: "🎫 Ticket Loan",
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

    // 2. Map Old Loans (Encoded by Bookkeeper — unpaid records with real Excel balances)
    const oldLoanItems = oldLoansSchedule.map((ol) => {
      const latestPayment = ol.payments && ol.payments.length > 0 ? ol.payments[0] : null;
      const sysPaid = ol.payments ? ol.payments.reduce((sum, p) => sum + (p.amount || 0), 0) : 0;
      const totalPaid = (ol.paidTotal || 0) + sysPaid;
      const dr = ol.drAmount || ol.totalTicketAmount || ol.estimatedAmount || 0;
      const markup = ol.markupAmount || 0;
      const totalTicket = ol.totalTicketAmount || ol.estimatedAmount || dr;
      const dateObj = ol.ticketDate
        ? new Date(ol.ticketDate)
        : ol.dateSince
        ? new Date(ol.dateSince)
        : new Date(ol.createdAt);
      const remaining = Math.max(0, (ol.unpaidBalance || 0) - sysPaid);

      return {
        id: ol.id,
        source: "OLD_LOAN",
        sourceLabel: "📚 Old Loan (Legacy)",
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
    exportData = loans.map((l) => ({
      "PNR Reference": l.booking.referenceNumber,
      "Employee ID": l.booking.employee.employeeId,
      "Employee Name": l.booking.employee.fullName,
      "Office/Division": l.booking.employee.office.name,
      Destination: l.booking.destination,
      "Total Advanced": l.principalAmount,
      "Coop Profit": l.interestAmount,
      "Total Paid": l.totalAmountPayable,
      "Completion Date": l.updatedAt.toLocaleDateString(),
    }));
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Total Advanced": "Principal",
      "Coop Profit": "Coop Profit",
      "Total Paid": "Amount Paid",
      "Completion Date": "Completed Date",
    };
  } else if (reportType === "overdue") {
    const loans = overdueLoans;

    reportData = loans;
    exportData = loans.map((l) => {
      const daysOverdue = Math.max(
        0,
        Math.floor((Date.now() - l.dueDate.getTime()) / (1000 * 60 * 60 * 24))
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
    exportData = loans.map((l) => ({
      "PNR Reference": l.booking.referenceNumber,
      "Employee Name": l.booking.employee.fullName,
      "Office/Division": l.booking.employee.office.name,
      "Advanced Principal": l.principalAmount,
      "Interest Rate/Value": l.interestType === "PERCENT" ? `${l.interestRate}%` : `₱${l.interestRate}`,
      "Interest Type": l.interestType,
      "Interest Profit Earned": l.interestAmount,
      "Total Advanced + Profit": l.totalAmountPayable,
    }));
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Advanced Principal": "Principal Cost",
      "Interest Rate/Value": "Rate",
      "Interest Profit Earned": "Coop Interest (Profit)",
      "Total Advanced + Profit": "Total Loan",
    };
  } else if (reportType === "aging") {
    const loans = agingLoans;

    // Bucket outstanding amounts by overdue age
    const now = Date.now();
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
      const serviceFee = l.booking.serviceFee;
      const interestAmount = l.interestAmount;
      const principal = l.principalAmount;
      const totalAmountPayable = l.totalAmountPayable;
      const remainingBalance = l.remainingBalance;
      const totalPaid = totalAmountPayable - remainingBalance;
      
      return {
        "PNR Reference": l.booking.referenceNumber,
        "Employee ID": l.booking.employee.employeeId,
        "Employee Name": l.booking.employee.fullName,
        "Office/Division": l.booking.employee.office.name,
        "Destination": l.booking.destination,
        "Principal": principal,
        "Markup Fee (Service Fee)": serviceFee,
        "Interest Amount": interestAmount,
        "Total Paid": totalPaid,
        "Remaining Balance": remainingBalance,
      };
    });
    headersMap = {
      "PNR Reference": "PNR Reference",
      "Employee ID": "Employee ID",
      "Employee Name": "Employee Name",
      "Office/Division": "Office/Division",
      "Destination": "Destination",
      "Principal": "Principal",
      "Markup Fee (Service Fee)": "Markup Fee",
      "Interest Amount": "Interest Amount",
      "Total Paid": "Total Paid",
      "Remaining Balance": "Balance",
    };
  }

  // Define 2026+ System report tabs (separate from Imported Old Loans section)
  const reportTabs = [
    { key: "unpaid_schedule", label: "2026+ Unpaid Schedule" },
    { key: "outstanding", label: "Outstanding" },
    { key: "fullypaid", label: "Fully Paid" },
    { key: "overdue", label: "Overdue" },
    { key: "collections", label: "Collections" },
    { key: "profit", label: "Coop Profit" },
    { key: "aging", label: "Aging Buckets" },
    { key: "inactive", label: "Inactive Borrowers" },
    { key: "ledger", label: "Employee Ledger" },
    { key: "fee_breakdown", label: "Fee Breakdown" },
  ];

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        {/* Title Hub */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-primary">PADEMCO Financial Reports</h1>
            <p className="text-sm text-slate-500 font-medium mt-0.5">
              {isLegacySection
                ? "Imported Legacy Old Loans (Schedule-6) — completely separated from active 2027 clean-slate system loans."
                : "Active System Ticket Loans (2027 Clean Slate) — separated from imported legacy old loans."}
            </p>
          </div>
          
          {/* Export, Backup & Print actions (no-print) */}
          <div className="no-print flex flex-wrap items-center gap-2.5 self-start">
            {(session.role === "ADMIN" || session.role === "MANAGER") && (
              <a
                href="/api/backup/export?format=xlsx"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs transition-all"
                title="Download full 7-sheet Excel financial backup with SHA-256 verification"
              >
                <span>🛡️</span>
                <span>Full Backup (.xlsx)</span>
              </a>
            )}
            <ExportButton
              data={exportData}
              filename={`${reportType}_report_${new Date().toISOString().slice(0, 10)}.csv`}
              headersMap={headersMap}
            />
            
            <PrintButton />
          </div>
        </div>

        {/* Top-Level Ledger Separation Switcher: 2026+ System Loans vs Imported Old Loans */}
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            href="/reports?type=unpaid_schedule"
            className={`p-4 rounded-2xl border-2 transition-all flex items-center justify-between ${
              !isLegacySection
                ? "bg-primary text-white border-primary shadow-md"
                : "bg-white text-slate-700 border-slate-200 hover:border-blue-300"
            }`}
          >
            <div>
              <span className="text-sm font-black block">✈️ Active System Ticket Loans (2027 Clean Slate)</span>
              <span className={`text-[11px] font-medium block mt-0.5 ${!isLegacySection ? "text-blue-100" : "text-slate-400"}`}>
                All flights booked under the clean-slate 2027 system (Zero legacy old loans mixed)
              </span>
            </div>
            {!isLegacySection && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black uppercase">Active</span>
            )}
          </Link>

          <Link
            href="/reports?type=old_loans_schedule"
            className={`p-4 rounded-2xl border-2 transition-all flex items-center justify-between ${
              isLegacySection
                ? "bg-amber-600 text-white border-amber-600 shadow-md"
                : "bg-white text-slate-700 border-slate-200 hover:border-amber-300"
            }`}
          >
            <div>
              <span className="text-sm font-black block">📚 Imported Old Loans (Legacy)</span>
              <span className={`text-[11px] font-medium block mt-0.5 ${isLegacySection ? "text-amber-100" : "text-slate-400"}`}>
                Separated legacy Schedule-6 old loans for payment tracking &amp; audit
              </span>
            </div>
            {isLegacySection && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black uppercase">Active</span>
            )}
          </Link>
        </div>

        {/* 1. Ultra-Compact Single-Row Filtering Bar (no-print) */}
        <div className="no-print bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-sm">
          <form className="flex flex-wrap items-center gap-3 text-xs">
            <input type="hidden" name="type" value={reportType} />

            {/* Office Filter */}
            <div className="flex items-center gap-1.5 min-w-[150px] flex-1">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">Office:</label>
              <select
                name="office"
                defaultValue={officeFilter}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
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
            <div className="flex items-center gap-1.5 min-w-[160px] flex-1">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">Employee:</label>
              <select
                name="employee"
                defaultValue={employeeFilter}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
              >
                <option value="">All Employees</option>
                {allEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} ({e.employeeId})
                  </option>
                ))}
              </select>
            </div>

            {/* Month / From Date */}
            {(reportType === "unpaid_schedule" || reportType === "old_loans_schedule") ? (
              <div className="flex items-center gap-1.5 w-[130px]">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">Month:</label>
                <select
                  name="month"
                  defaultValue={monthFilter}
                  className="w-full rounded-xl border border-slate-300 px-2 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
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
              <div className="flex items-center gap-1.5 w-[135px]">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">From:</label>
                <input
                  type="date"
                  name="from"
                  defaultValue={fromDateStr}
                  className="w-full rounded-xl border border-slate-300 px-2 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs transition-all bg-white font-mono"
                />
              </div>
            )}

            {/* Year / To Date */}
            {reportType === "unpaid_schedule" ? (
              <div className="flex items-center gap-1.5 w-[115px]">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">Year:</label>
                <select
                  name="year"
                  defaultValue={yearFilter}
                  className="w-full rounded-xl border border-slate-300 px-2 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
                >
                  <option value="">All Years</option>
                  <option value="2028">2028</option>
                  <option value="2027">2027</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                  <option value="2023">2023</option>
                  <option value="2022">2022</option>
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 w-[135px]">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">To:</label>
                <input
                  type="date"
                  name="to"
                  defaultValue={toDateStr}
                  className="w-full rounded-xl border border-slate-300 px-2 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs transition-all bg-white font-mono"
                />
              </div>
            )}

            {/* Sort Order */}
            <div className="flex items-center gap-1.5 w-[125px]">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-tight whitespace-nowrap">Sort:</label>
              <select
                name="sort"
                defaultValue={sortOrder}
                className="w-full rounded-xl border border-slate-300 px-2 py-1.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-xs font-medium bg-white"
              >
                <option value="desc">Newest</option>
                <option value="asc">Oldest</option>
              </select>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="submit"
                className="bg-primary hover:bg-primary-hover text-white py-1.5 px-3.5 rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer whitespace-nowrap"
              >
                Apply
              </button>
              <a
                href={`/reports?type=${reportType}`}
                className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all text-center cursor-pointer whitespace-nowrap"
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

          {/* Clean Human-Readable Table Header Banner */}
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between no-print">
            <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
              {isLegacySection
                ? "📚 Imported Old Loans Schedule (Legacy)"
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
          />

        </div>
      </div>
    </AppLayout>
  );
}
