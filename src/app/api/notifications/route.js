import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ notifications: [] }, { status: 200 });
  }

  try {
    const notifications = [];
    const now = new Date();
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    if (session.role === "VIEWER" && session.employeeId) {
      const [dueSoon, overdue, recentSubs] = await Promise.all([
        db.loan.findMany({
          where: {
            booking: { employeeId: session.employeeId, isArchived: false },
            remainingBalance: { gt: 0 },
            dueDate: { gte: now, lte: inSevenDays },
          },
          select: { id: true, remainingBalance: true, dueDate: true, booking: { select: { referenceNumber: true } } },
          take: 5,
        }),
        db.loan.findMany({
          where: {
            booking: { employeeId: session.employeeId, isArchived: false },
            remainingBalance: { gt: 0 },
            dueDate: { lt: now },
          },
          select: { id: true, remainingBalance: true, dueDate: true, booking: { select: { referenceNumber: true } } },
          take: 5,
        }),
        db.paymentSubmission.findMany({
          where: { employeeId: session.employeeId },
          select: { id: true, amount: true, status: true, paymentMethod: true, referenceNumber: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 5,
        }),
      ]);

      overdue.forEach((l) =>
        notifications.push({
          id: `ov-${l.id}`,
          type: "DANGER",
          title: `Overdue Loan (${l.booking.referenceNumber})`,
          message: `₱${l.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })} past due since ${new Date(l.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.`,
          href: "/",
        })
      );
      dueSoon.forEach((l) =>
        notifications.push({
          id: `due-${l.id}`,
          type: "WARNING",
          title: `Upcoming Due Date (${l.booking.referenceNumber})`,
          message: `₱${l.remainingBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })} due on ${new Date(l.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.`,
          href: "/",
        })
      );
      recentSubs.forEach((s) =>
        notifications.push({
          id: `sub-${s.id}`,
          type: s.status === "APPROVED" ? "SUCCESS" : s.status === "REJECTED" ? "DANGER" : "INFO",
          title: `${s.paymentMethod} Proof ${s.status}`,
          message: `₱${s.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Ref: ${s.referenceNumber})`,
          href: "/",
        })
      );
    } else {
      const [pendingProofs, overdueCount, pendingRefunds] = await Promise.all([
        ["CASHIER", "ADMIN"].includes(session.role)
          ? db.paymentSubmission.count({ where: { status: "PENDING" } })
          : Promise.resolve(0),
        db.loan.count({ where: { remainingBalance: { gt: 0 }, dueDate: { lt: now } } }),
        ["AGENT", "ADMIN"].includes(session.role)
          ? db.booking.count({ where: { isArchived: false, bookingStatus: "REFUND_PENDING" } })
          : Promise.resolve(0),
      ]);

      if (pendingProofs > 0) {
        notifications.push({
          id: "pending-proofs",
          type: "INFO",
          title: `${pendingProofs} GCash / Bank Proof(s) Pending`,
          message: "Borrower payment receipts awaiting Cashier verification.",
          href: "/payments",
        });
      }
      if (pendingRefunds > 0) {
        notifications.push({
          id: "pending-refunds",
          type: "WARNING",
          title: `${pendingRefunds} VIA Refund(s) Pending`,
          message: "Cancelled flights waiting for VIA.com refund completion.",
          href: "/bookings",
        });
      }
      if (overdueCount > 0) {
        notifications.push({
          id: "overdue-loans",
          type: "DANGER",
          title: `${overdueCount} Overdue Loan(s)`,
          message: "Active flight loans past their due date.",
          href: "/reports?type=overdue",
        });
      }
    }

    return NextResponse.json({ notifications }, { status: 200 });
  } catch (err) {
    console.error("GET notifications error:", err);
    return NextResponse.json({ notifications: [] }, { status: 200 });
  }
}
