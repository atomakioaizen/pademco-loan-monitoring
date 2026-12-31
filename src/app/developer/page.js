import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import AppLayout from "@/components/AppLayout";
import DeveloperConsoleClient from "./DeveloperConsoleClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Developer Command Center - PADEMCO",
};

const getNowMs = () => new Date().getTime();

async function loadDeveloperDiagnostics() {
  const t0 = getNowMs();
  const now = new Date(t0);
  const cutoff48h = new Date(t0 - 48 * 60 * 60 * 1000);
  const cutoff72h = new Date(t0 - 72 * 60 * 60 * 1000);

  const [
    users,
    employeesCount,
    officesCount,
    airlinesCount,
    activeBookingsCount,
    archivedBookings,
    allLoans,
    recentPayments,
    stuckProofs,
    stuckRequests,
    disruptedOrActiveBookings,
    oldLoansCount,
    snapshots,
    supportTickets,
    recentAudits,
    settingsList,
  ] = await Promise.all([
    db.user.findMany({
      include: { employee: { select: { id: true, fullName: true, employeeId: true, status: true, office: { select: { name: true } } } } },
      orderBy: [{ role: "asc" }, { username: "asc" }],
    }),
    db.employee.count(),
    db.office.count(),
    db.airline.count(),
    db.booking.count({ where: { isArchived: false } }),
    db.booking.findMany({
      where: { isArchived: true },
      include: {
        employee: { select: { fullName: true, employeeId: true } },
        airline: { select: { name: true } },
        loan: { select: { principalAmount: true, remainingBalance: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    db.loan.findMany({
      include: {
        booking: {
          select: {
            id: true,
            referenceNumber: true,
            destination: true,
            isArchived: true,
            bookingStatus: true,
            employee: { select: { fullName: true } },
          },
        },
      },
    }),
    db.payment.findMany({
      include: {
        cashier: { select: { name: true, username: true } },
        loan: {
          select: {
            id: true,
            remainingBalance: true,
            totalAmountPayable: true,
            booking: {
              select: {
                referenceNumber: true,
                destination: true,
                employee: { select: { fullName: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    db.paymentSubmission.findMany({
      where: {
        status: "PENDING",
        createdAt: { lt: cutoff48h },
      },
      include: { employee: { select: { fullName: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.ticketRequest.findMany({
      where: {
        status: { in: ["ASSIGNED", "OPEN_POOL", "PRICE_ACCEPTED"] },
        updatedAt: { lt: cutoff72h },
      },
      include: {
        employee: { select: { fullName: true } },
        assignedAgent: { select: { name: true } },
      },
      orderBy: { updatedAt: "asc" },
    }),
    db.booking.findMany({
      where: { isArchived: false },
      include: {
        employee: { select: { fullName: true } },
        airline: { select: { name: true } },
        loan: { select: { principalAmount: true, remainingBalance: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    db.oldLoan.count(),
    db.deletedRecordSnapshot.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.auditLog.findMany({
      include: { user: { select: { name: true, username: true, role: true } } },
      orderBy: { createdAt: "desc" },
      take: 35,
    }),
    db.systemSetting.findMany(),
  ]);

  return {
    now,
    dbLatencyMs: getNowMs() - t0,
    users,
    employeesCount,
    officesCount,
    airlinesCount,
    activeBookingsCount,
    archivedBookings,
    allLoans,
    recentPayments,
    stuckProofs,
    stuckRequests,
    disruptedOrActiveBookings,
    oldLoansCount,
    snapshots,
    supportTickets,
    recentAudits,
    settingsList,
  };
}

export default async function DeveloperPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "DEVELOPER") redirect("/");

  const {
    now,
    dbLatencyMs,
    users,
    employeesCount,
    officesCount,
    airlinesCount,
    activeBookingsCount,
    archivedBookings,
    allLoans,
    recentPayments,
    stuckProofs,
    stuckRequests,
    disruptedOrActiveBookings,
    oldLoansCount,
    snapshots,
    supportTickets,
    recentAudits,
    settingsList,
  } = await loadDeveloperDiagnostics();

  const settings = settingsList.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {});

  let banner = { enabled: false, tone: "info", title: "", message: "" };
  try {
    if (settings.dev_system_banner) {
      banner = { ...banner, ...JSON.parse(settings.dev_system_banner) };
    }
  } catch {
    // Ignore malformed JSON
  }

  // Run automated data integrity checks
  const anomalies = [];

  for (const l of allLoans) {
    if (l.booking?.isArchived) continue;
    if (l.remainingBalance < 0) {
      anomalies.push({
        severity: "CRITICAL",
        category: "Negative Loan Balance",
        detail: `PNR ${l.booking?.referenceNumber || l.bookingId} (${l.booking?.employee?.fullName || "Unknown"}) has negative remaining balance ₱${l.remainingBalance.toFixed(2)}.`,
        autoFixable: true,
      });
    } else if (l.remainingBalance <= 0 && l.status !== "FULLY_PAID") {
      anomalies.push({
        severity: "WARNING",
        category: "Loan Status Mismatch",
        detail: `PNR ${l.booking?.referenceNumber || l.bookingId} has ₱0.00 balance but status is still "${l.status}" instead of FULLY_PAID.`,
        autoFixable: true,
      });
    } else if (l.remainingBalance > 0 && l.status === "FULLY_PAID") {
      anomalies.push({
        severity: "CRITICAL",
        category: "Paid Status With Unpaid Balance",
        detail: `PNR ${l.booking?.referenceNumber || l.bookingId} is marked FULLY_PAID yet still has ₱${l.remainingBalance.toFixed(2)} remaining.`,
        autoFixable: true,
      });
    } else if (l.remainingBalance > 0 && new Date(l.dueDate) < now && l.status === "ACTIVE") {
      anomalies.push({
        severity: "INFO",
        category: "Past-Due Status Sync",
        detail: `PNR ${l.booking?.referenceNumber || l.bookingId} passed its due date (${new Date(l.dueDate).toLocaleDateString()}) and can be synced to OVERDUE.`,
        autoFixable: true,
      });
    }
  }

  for (const p of stuckProofs) {
    anomalies.push({
      severity: "WARNING",
      category: "Stuck Online Payment Proof (>48h)",
      detail: `${p.employee?.fullName || "Member"} submitted ${p.paymentMethod} proof (${p.referenceNumber}, ₱${Number(p.amount).toFixed(2)}) awaiting Cashier verification since ${new Date(p.createdAt).toLocaleDateString()}.`,
      autoFixable: false,
    });
  }

  for (const r of stuckRequests) {
    anomalies.push({
      severity: "INFO",
      category: "Aging Ticket Request (>72h)",
      detail: `${r.requestCode} (${r.employee?.fullName || "Member"}) has remained in "${r.status}"${r.assignedAgent?.name ? ` under ${r.assignedAgent.name}` : ""} since ${new Date(r.updatedAt).toLocaleDateString()}.`,
      autoFixable: false,
    });
  }

  const viewerWithoutEmployee = users.filter((u) => u.role === "VIEWER" && !u.employeeId);
  for (const u of viewerWithoutEmployee) {
    anomalies.push({
      severity: "CRITICAL",
      category: "Unlinked Loaner Account",
      detail: `Loaner login @${u.username} (${u.name}) is missing an Employee profile link.`,
      autoFixable: false,
    });
  }

  const roleCounts = users.reduce((acc, u) => {
    acc[u.role] = (acc[u.role] || 0) + 1;
    return acc;
  }, {});

  const serializedProps = {
    dbLatencyMs,
    metrics: {
      totalUsers: users.length,
      roleCounts,
      employeesCount,
      officesCount,
      airlinesCount,
      activeBookingsCount,
      archivedBookingsCount: archivedBookings.length,
      totalLoansCount: allLoans.length,
      oldLoansCount,
      openTicketsCount: supportTickets.filter((t) => t.status !== "RESOLVED").length,
      snapshotsCount: snapshots.length,
    },
    anomalies,
    archivedBookings: archivedBookings.map((b) => ({
      id: b.id,
      referenceNumber: b.referenceNumber,
      destination: b.destination,
      travelDate: b.travelDate.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
      employeeName: b.employee?.fullName || "Unknown",
      airlineName: b.airline?.name || "Airline",
      principalAmount: b.loan?.principalAmount ?? b.ticketCost,
      remainingBalance: b.loan?.remainingBalance ?? 0,
    })),
    snapshots: snapshots.map((s) => ({
      id: s.id,
      entityType: s.entityType,
      entityId: s.entityId,
      label: s.label,
      payloadJson: s.payloadJson,
      deletedBy: s.deletedBy,
      deletedRole: s.deletedRole,
      reason: s.reason,
      restoredAt: s.restoredAt ? s.restoredAt.toISOString() : null,
      restoredBy: s.restoredBy,
      createdAt: s.createdAt.toISOString(),
    })),
    recentPayments: recentPayments.map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      amountPaid: p.amountPaid,
      penaltyAmount: p.penaltyAmount,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate.toISOString(),
      cashierName: p.cashier?.name || p.cashier?.username || "Cashier",
      pnr: p.loan?.booking?.referenceNumber || "—",
      destination: p.loan?.booking?.destination || "—",
      borrowerName: p.loan?.booking?.employee?.fullName || "Unknown",
    })),
    repairableBookings: disruptedOrActiveBookings.map((b) => ({
      id: b.id,
      referenceNumber: b.referenceNumber,
      destination: b.destination,
      bookingStatus: b.bookingStatus,
      travelDate: b.travelDate.toISOString(),
      borrowerName: b.employee?.fullName || "Unknown",
      airlineName: b.airline?.name || "Airline",
      remainingBalance: b.loan?.remainingBalance ?? 0,
      loanStatus: b.loan?.status || "—",
    })),
    supportTickets: supportTickets.map((t) => ({
      id: t.id,
      ticketCode: t.ticketCode,
      reporterName: t.reporterName,
      reporterRole: t.reporterRole,
      category: t.category,
      pagePath: t.pagePath,
      subject: t.subject,
      description: t.description,
      priority: t.priority,
      status: t.status,
      developerReply: t.developerReply,
      resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
      resolvedBy: t.resolvedBy,
      createdAt: t.createdAt.toISOString(),
    })),
    users: users.map((u) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      status: u.status,
      employeeName: u.employee?.fullName || null,
      officeName: u.employee?.office?.name || null,
      createdAt: u.createdAt.toISOString(),
    })),
    banner,
    backupMeta: {
      lastBackupAt: settings.last_backup_at || null,
      lastBackupBy: settings.last_backup_by || null,
      lastBackupChecksum: settings.last_backup_checksum || null,
      lastBackupSummary: settings.last_backup_summary || null,
    },
    recentAudits: recentAudits.map((a) => ({
      id: a.id,
      action: a.action,
      resource: a.resource,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
      actorName: a.user?.name || "System",
      actorRole: a.user?.role || "SYSTEM",
    })),
  };

  return (
    <AppLayout user={session}>
      <DeveloperConsoleClient {...serializedProps} />
    </AppLayout>
  );
}
