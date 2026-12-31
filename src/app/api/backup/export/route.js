import { NextResponse } from "next/server";
import crypto from "crypto";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";

export const dynamic = "force-dynamic";

function isValidCronBearer(request) {
  const secret = process.env.BACKUP_CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  if (provided.length !== secret.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
  } catch {
    return false;
  }
}

function formatDateYMD(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export async function GET(request) {
  const isCron = isValidCronBearer(request);
  let session = null;

  if (!isCron) {
    session = await getSession();
    if (!session || !["ADMIN", "MANAGER", "DEVELOPER"].includes(session.role)) {
      return NextResponse.json(
        { error: "Unauthorized. Only Administrators or Managers can export full financial backups." },
        { status: 403 }
      );
    }
  }

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "xlsx").toLowerCase();
  const generatedAt = new Date();
  const dateTag = formatDateYMD(generatedAt);

  try {
    const [
      offices,
      airlines,
      employees,
      users,
      bookings,
      loans,
      payments,
      oldLoans,
      oldLoanPayments,
      paymentSubmissions,
      commissionPayments,
      ticketRequests,
      systemSettings,
      auditLogs,
    ] = await Promise.all([
      db.office.findMany({ orderBy: { name: "asc" } }),
      db.airline.findMany({ orderBy: { name: "asc" } }),
      db.employee.findMany({
        include: { office: { select: { name: true } } },
        orderBy: { fullName: "asc" },
      }),
      db.user.findMany({
        select: {
          id: true,
          username: true,
          name: true,
          role: true,
          status: true,
          employeeId: true,
          commissionRate: true,
          createdByRole: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { username: "asc" },
      }),
      db.booking.findMany({
        include: {
          employee: { select: { employeeId: true, fullName: true, office: { select: { name: true } } } },
          airline: { select: { name: true } },
          bookedBy: { select: { name: true, username: true } },
          loan: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      db.loan.findMany({ orderBy: { createdAt: "desc" } }),
      db.payment.findMany({
        include: {
          loan: {
            select: {
              booking: {
                select: {
                  referenceNumber: true,
                  destination: true,
                  employee: { select: { fullName: true, employeeId: true } },
                },
              },
            },
          },
          cashier: { select: { name: true, username: true } },
        },
        orderBy: { paymentDate: "desc" },
      }),
      db.oldLoan.findMany({
        include: {
          employee: { select: { employeeId: true, fullName: true, office: { select: { name: true } } } },
        },
        orderBy: { createdAt: "asc" },
      }),
      db.oldLoanPayment.findMany({
        include: {
          oldLoan: { select: { payeeName: true, employee: { select: { fullName: true } } } },
          paidBy: { select: { name: true, username: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.paymentSubmission.findMany({
        select: {
          id: true,
          employeeId: true,
          loanId: true,
          oldLoanId: true,
          amount: true,
          paymentMethod: true,
          referenceNumber: true,
          notes: true,
          status: true,
          reviewRemarks: true,
          reviewedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      db.agentCommissionPayment.findMany({
        include: { agent: { select: { name: true, username: true } } },
        orderBy: { createdAt: "desc" },
      }),
      db.ticketRequest.findMany({ orderBy: { createdAt: "desc" } }),
      db.systemSetting.findMany({ orderBy: { key: "asc" } }),
      db.auditLog.findMany({
        include: { user: { select: { username: true, role: true } } },
        orderBy: { createdAt: "desc" },
        take: 2000,
      }),
    ]);

    // Financial Reconciliation Totals
    const activeLoansTotalPrincipal = loans.reduce((s, l) => s + (l.principalAmount || 0), 0);
    const activeLoansTotalRemaining = loans.reduce((s, l) => s + (l.remainingBalance || 0), 0);
    const totalSystemPaymentsCollected = payments.reduce((s, p) => s + (p.amountPaid || 0), 0);
    const legacyTotalTicketValue = oldLoans.reduce((s, ol) => s + (ol.totalTicketAmount || ol.estimatedAmount || 0), 0);
    const legacyTotalPaid = oldLoans.reduce((s, ol) => s + (ol.paidTotal || 0), 0);
    const legacyTotalUnpaid = oldLoans.reduce((s, ol) => s + (ol.unpaidBalance || 0), 0);

    const summary = {
      generatedAt: generatedAt.toISOString(),
      triggeredBy: isCron ? "Automated Daily Off-Site Backup" : `${session.name} (${session.role})`,
      counts: {
        offices: offices.length,
        airlines: airlines.length,
        employees: employees.length,
        users: users.length,
        bookings: bookings.length,
        loans: loans.length,
        payments: payments.length,
        oldLoans: oldLoans.length,
        oldLoanPayments: oldLoanPayments.length,
        paymentSubmissions: paymentSubmissions.length,
        commissionPayments: commissionPayments.length,
        ticketRequests: ticketRequests.length,
        auditLogsExported: auditLogs.length,
      },
      reconciliation: {
        activeLoansTotalPrincipal: Math.round(activeLoansTotalPrincipal * 100) / 100,
        activeLoansTotalRemaining: Math.round(activeLoansTotalRemaining * 100) / 100,
        totalSystemPaymentsCollected: Math.round(totalSystemPaymentsCollected * 100) / 100,
        legacyTotalTicketValue: Math.round(legacyTotalTicketValue * 100) / 100,
        legacyTotalPaid: Math.round(legacyTotalPaid * 100) / 100,
        legacyTotalUnpaid: Math.round(legacyTotalUnpaid * 100) / 100,
      },
    };

    const payload = {
      schemaVersion: "PADEMCO-BACKUP-2027-V1",
      summary,
      data: {
        systemSettings,
        offices,
        airlines,
        employees,
        users,
        bookings,
        loans,
        payments,
        oldLoans,
        oldLoanPayments,
        paymentSubmissions,
        commissionPayments,
        ticketRequests,
        auditLogs,
      },
    };

    const payloadJson = JSON.stringify(payload);
    const checksum = crypto.createHash("sha256").update(payloadJson).digest("hex");

    // Persist last verified backup metadata (non-blocking)
    const summaryText = `${bookings.length} bookings · ${payments.length} ORs · ${oldLoans.length} legacy rows · ${employees.length} members`;
    Promise.all([
      db.systemSetting.upsert({
        where: { key: "last_backup_at" },
        update: { value: generatedAt.toISOString() },
        create: { key: "last_backup_at", value: generatedAt.toISOString() },
      }),
      db.systemSetting.upsert({
        where: { key: "last_backup_by" },
        update: { value: summary.triggeredBy },
        create: { key: "last_backup_by", value: summary.triggeredBy },
      }),
      db.systemSetting.upsert({
        where: { key: "last_backup_checksum" },
        update: { value: checksum.slice(0, 16).toUpperCase() },
        create: { key: "last_backup_checksum", value: checksum.slice(0, 16).toUpperCase() },
      }),
      db.systemSetting.upsert({
        where: { key: "last_backup_summary" },
        update: { value: summaryText },
        create: { key: "last_backup_summary", value: summaryText },
      }),
      session
        ? logAction(
            session.id,
            "BACKUP",
            "SYSTEM",
            `Exported full financial backup (${format.toUpperCase()}). SHA-256: ${checksum.slice(0, 16).toUpperCase()} | ${summaryText}`
          )
        : Promise.resolve(),
    ])
      .then(() => invalidateCacheTags(["settings"]))
      .catch((err) => console.error("Backup metadata log error:", err));

    // JSON Disaster-Recovery Snapshot
    if (format === "json") {
      const jsonOut = JSON.stringify({ ...payload, integritySha256: checksum }, null, 2);
      return new NextResponse(jsonOut, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="PADEMCO-Financial-Backup-${dateTag}.json"`,
          "X-Backup-Checksum": checksum,
          "Cache-Control": "no-store",
        },
      });
    }

    // Excel 7-Sheet Master Financial Backup Workbook (.xlsx)
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "PADEMCO Automated Financial Backup Engine";
    workbook.created = generatedAt;

    const styleHeader = (sheet, argb = "FF1E3A8A") => {
      const row = sheet.getRow(1);
      row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      row.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
      row.alignment = { vertical: "middle", horizontal: "center" };
      row.height = 24;
      sheet.views = [{ state: "frozen", ySplit: 1 }];
    };

    // Sheet 1: Summary & Reconciliation
    const s1 = workbook.addWorksheet("01_Summary_Reconciliation");
    s1.columns = [
      { header: "Metric / Verification Field", key: "metric", width: 42 },
      { header: "Value", key: "value", width: 44 },
    ];
    styleHeader(s1);
    s1.addRows([
      { metric: "Backup Schema Version", value: payload.schemaVersion },
      { metric: "Generated Timestamp (UTC)", value: generatedAt.toISOString() },
      { metric: "Triggered By", value: summary.triggeredBy },
      { metric: "SHA-256 Integrity Checksum", value: checksum },
      { metric: "—", value: "—" },
      { metric: "Active 2027+ System Bookings Count", value: bookings.length },
      { metric: "Active 2027+ System Loans Principal (PHP)", value: summary.reconciliation.activeLoansTotalPrincipal },
      { metric: "Active 2027+ Remaining Receivables (PHP)", value: summary.reconciliation.activeLoansTotalRemaining },
      { metric: "System Official Receipts Collected (PHP)", value: summary.reconciliation.totalSystemPaymentsCollected },
      { metric: "System Official Receipts Count", value: payments.length },
      { metric: "—", value: "—" },
      { metric: "Legacy Schedule-6 Old Loans Count", value: oldLoans.length },
      { metric: "Legacy Total Ticket Value (PHP)", value: summary.reconciliation.legacyTotalTicketValue },
      { metric: "Legacy Total Paid (PHP)", value: summary.reconciliation.legacyTotalPaid },
      { metric: "Legacy Total Unpaid Balance (PHP)", value: summary.reconciliation.legacyTotalUnpaid },
      { metric: "Legacy Cashier Payment Entries", value: oldLoanPayments.length },
      { metric: "—", value: "—" },
      { metric: "Registered Members / Employees", value: employees.length },
      { metric: "Portal Users", value: users.length },
      { metric: "Audit Log Entries Included", value: auditLogs.length },
    ]);

    // Sheet 2: Active 2027+ Bookings & Loans
    const s2 = workbook.addWorksheet("02_Active_Bookings_Loans");
    s2.columns = [
      { header: "PNR Reference", key: "ref", width: 18 },
      { header: "Borrower", key: "borrower", width: 28 },
      { header: "Office", key: "office", width: 20 },
      { header: "Passenger (If Relative)", key: "passenger", width: 24 },
      { header: "Airline", key: "airline", width: 18 },
      { header: "Route / Destination", key: "destination", width: 30 },
      { header: "Travel Date", key: "travelDate", width: 14 },
      { header: "Booking Status", key: "bookingStatus", width: 16 },
      { header: "Total Fare / Principal", key: "principal", width: 18 },
      { header: "Markup (Declared)", key: "markup", width: 16 },
      { header: "Baggage (Declared)", key: "baggage", width: 16 },
      { header: "Remaining Balance", key: "remaining", width: 18 },
      { header: "Loan Status", key: "loanStatus", width: 14 },
      { header: "Loan Start Date", key: "loanStart", width: 14 },
      { header: "Due Date", key: "dueDate", width: 14 },
      { header: "Refund Amount", key: "refundAmount", width: 14 },
      { header: "Booked By", key: "bookedBy", width: 20 },
      { header: "Archived?", key: "archived", width: 10 },
    ];
    styleHeader(s2);
    bookings.forEach((b) => {
      s2.addRow({
        ref: b.referenceNumber,
        borrower: b.employee?.fullName || "",
        office: b.employee?.office?.name || "",
        passenger: b.passengerName ? `${b.passengerName} (${b.passengerRelationship || "Relative"})` : "Self",
        airline: b.airline?.name || "",
        destination: b.destination,
        travelDate: b.travelDate ? formatDateYMD(new Date(b.travelDate)) : "",
        bookingStatus: b.bookingStatus || "CONFIRMED",
        principal: b.loan?.principalAmount ?? b.ticketCost,
        markup: b.serviceFee || 0,
        baggage: b.baggageFee || 0,
        remaining: b.loan?.remainingBalance ?? 0,
        loanStatus: b.loan?.status || "NO_LOAN",
        loanStart: b.loan?.createdAt ? formatDateYMD(new Date(b.loan.createdAt)) : "",
        dueDate: b.loan?.dueDate ? formatDateYMD(new Date(b.loan.dueDate)) : "",
        refundAmount: b.refundAmount || 0,
        bookedBy: b.bookedBy?.name || b.bookedBy?.username || "Admin",
        archived: b.isArchived ? "YES" : "NO",
      });
    });

    // Sheet 3: System Official Receipts (ORs)
    const s3 = workbook.addWorksheet("03_Official_Receipts_ORs");
    s3.columns = [
      { header: "OR Number", key: "or", width: 18 },
      { header: "Payment Date", key: "date", width: 14 },
      { header: "Borrower", key: "borrower", width: 28 },
      { header: "PNR Reference", key: "ref", width: 18 },
      { header: "Destination", key: "dest", width: 28 },
      { header: "Amount Paid", key: "amount", width: 16 },
      { header: "Penalty Amount", key: "penalty", width: 16 },
      { header: "Payment Method", key: "method", width: 16 },
      { header: "Cashier", key: "cashier", width: 20 },
      { header: "Remarks", key: "remarks", width: 32 },
    ];
    styleHeader(s3, "FF065F46");
    payments.forEach((p) => {
      s3.addRow({
        or: p.receiptNumber,
        date: p.paymentDate ? formatDateYMD(new Date(p.paymentDate)) : "",
        borrower: p.loan?.booking?.employee?.fullName || "",
        ref: p.loan?.booking?.referenceNumber || "",
        dest: p.loan?.booking?.destination || "",
        amount: p.amountPaid,
        penalty: p.penaltyAmount || 0,
        method: p.paymentMethod,
        cashier: p.cashier?.name || p.cashier?.username || "",
        remarks: p.remarks || "",
      });
    });

    // Sheet 4: Legacy Old Loans (Schedule-6)
    const s4 = workbook.addWorksheet("04_Legacy_Old_Loans");
    s4.columns = [
      { header: "Ticket Date", key: "date", width: 14 },
      { header: "Member ID", key: "empId", width: 16 },
      { header: "Borrower / Payee", key: "payee", width: 30 },
      { header: "Office", key: "office", width: 20 },
      { header: "Check #", key: "check", width: 16 },
      { header: "DR Amount", key: "dr", width: 14 },
      { header: "Markup", key: "markup", width: 14 },
      { header: "Total Ticket Amount", key: "total", width: 18 },
      { header: "Paid Total", key: "paid", width: 16 },
      { header: "Unpaid Balance", key: "unpaid", width: 16 },
      { header: "OR Number", key: "or", width: 16 },
      { header: "Payment Date", key: "payDate", width: 16 },
      { header: "Remarks", key: "remarks", width: 30 },
    ];
    styleHeader(s4, "FFB45309");
    oldLoans.forEach((ol) => {
      s4.addRow({
        date: ol.ticketDate ? formatDateYMD(new Date(ol.ticketDate)) : "",
        empId: ol.employee?.employeeId || "",
        payee: ol.payeeName || ol.employee?.fullName || "",
        office: ol.employee?.office?.name || "",
        check: ol.checkNumber || "",
        dr: ol.drAmount || 0,
        markup: ol.markupAmount || 0,
        total: ol.totalTicketAmount || ol.estimatedAmount || 0,
        paid: ol.paidTotal || 0,
        unpaid: ol.unpaidBalance || 0,
        or: ol.orNumber || "",
        payDate: ol.paymentDateStr || "",
        remarks: ol.remarks || "",
      });
    });

    // Sheet 5: Legacy Old Loan Cashier Payments
    const s5 = workbook.addWorksheet("05_Legacy_Old_Loan_Payments");
    s5.columns = [
      { header: "Date Recorded", key: "date", width: 20 },
      { header: "Borrower / Payee", key: "payee", width: 30 },
      { header: "OR Number", key: "or", width: 18 },
      { header: "Payment Type", key: "type", width: 14 },
      { header: "Amount Paid", key: "amount", width: 16 },
      { header: "Cashier", key: "cashier", width: 20 },
      { header: "Remarks", key: "remarks", width: 32 },
    ];
    styleHeader(s5, "FFB45309");
    oldLoanPayments.forEach((p) => {
      s5.addRow({
        date: p.createdAt ? new Date(p.createdAt).toISOString() : "",
        payee: p.oldLoan?.payeeName || p.oldLoan?.employee?.fullName || "",
        or: p.receiptNumber || "",
        type: p.paymentType,
        amount: p.amount,
        cashier: p.paidBy?.name || p.paidBy?.username || "",
        remarks: p.remarks || "",
      });
    });

    // Sheet 6: Members Directory
    const s6 = workbook.addWorksheet("06_Members_Directory");
    s6.columns = [
      { header: "Member ID", key: "empId", width: 18 },
      { header: "Full Name", key: "name", width: 30 },
      { header: "Office / CENRO", key: "office", width: 22 },
      { header: "Position", key: "position", width: 26 },
      { header: "Contact Number", key: "contact", width: 18 },
      { header: "Email", key: "email", width: 24 },
      { header: "Status", key: "status", width: 12 },
    ];
    styleHeader(s6, "FF334155");
    employees.forEach((e) => {
      s6.addRow({
        empId: e.employeeId,
        name: e.fullName,
        office: e.office?.name || "",
        position: e.position,
        contact: e.contactNumber,
        email: e.email || "",
        status: e.status,
      });
    });

    // Sheet 7: Audit Trail
    const s7 = workbook.addWorksheet("07_Audit_Trail");
    s7.columns = [
      { header: "Timestamp (UTC)", key: "time", width: 24 },
      { header: "User", key: "user", width: 20 },
      { header: "Role", key: "role", width: 14 },
      { header: "Action", key: "action", width: 14 },
      { header: "Resource", key: "resource", width: 16 },
      { header: "Details", key: "details", width: 64 },
    ];
    styleHeader(s7, "FF0F172A");
    auditLogs.forEach((log) => {
      s7.addRow({
        time: log.createdAt ? new Date(log.createdAt).toISOString() : "",
        user: log.user?.username || "SYSTEM",
        role: log.user?.role || "SYSTEM",
        action: log.action,
        resource: log.resource,
        details: log.details,
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="PADEMCO-Financial-Backup-${dateTag}.xlsx"`,
        "X-Backup-Checksum": checksum,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Financial backup export error:", err);
    return NextResponse.json(
      { error: "Failed to generate financial backup snapshot." },
      { status: 500 }
    );
  }
}
