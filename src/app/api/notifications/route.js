import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { parseQuotedOptions } from "@/lib/quoteOptions";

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
      const [dueSoon, overdue, recentSubs, recentTicketReqs] = await Promise.all([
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
        db.ticketRequest.findMany({
          where: {
            employeeId: session.employeeId,
            status: { in: ["QUOTED", "BOOKED", "DECLINED"] },
          },
          select: {
            id: true,
            requestCode: true,
            status: true,
            quotedAmount: true,
            quotedOptionsJson: true,
            departAirlinePref: true,
            departTimePref: true,
            declineReason: true,
            booking: { select: { referenceNumber: true, destination: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 6,
        }),
      ]);

      recentTicketReqs.forEach((tr) => {
        if (tr.status === "QUOTED") {
          const opts = parseQuotedOptions(tr);
          const lowestPrice = opts.length > 0 ? Math.min(...opts.map((o) => o.price)) : Number(tr.quotedAmount || 0);
          notifications.push({
            id: `treq-quote-${tr.id}`,
            type: "WARNING",
            title:
              opts.length > 1
                ? `${opts.length} Flight Options Ready (${tr.requestCode})`
                : `Flight Quote Ready (${tr.requestCode})`,
            message:
              opts.length > 1
                ? `Starting at ₱${lowestPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Review and select your preferred flight before booking.`
                : `${opts[0]?.airline || "Confirmed Flight"} — ₱${lowestPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Review and confirm before booking.`,
            href: "/",
          });
        } else if (tr.status === "BOOKED") {
          notifications.push({
            id: `treq-${tr.id}`,
            type: "SUCCESS",
            title: `Flight Booked (${tr.requestCode})`,
            message: `Reference: ${tr.booking?.referenceNumber || "Issued"}${tr.booking?.destination ? ` (${tr.booking.destination})` : ""} — Added to Active Loans.`,
            href: "/",
          });
        } else {
          notifications.push({
            id: `treq-${tr.id}`,
            type: "DANGER",
            title: `Ticket Request Declined (${tr.requestCode})`,
            message: tr.declineReason || "Please contact your Booking Agent.",
            href: "/",
          });
        }
      });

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
      const [pendingProofs, overdueCount, pendingRefunds, acceptedTickets, myAssignedTickets, openPoolTickets] = await Promise.all([
        ["CASHIER", "ADMIN"].includes(session.role)
          ? db.paymentSubmission.count({ where: { status: "PENDING" } })
          : Promise.resolve(0),
        db.loan.count({ where: { remainingBalance: { gt: 0 }, dueDate: { lt: now } } }),
        ["AGENT", "ADMIN"].includes(session.role)
          ? db.booking.count({ where: { isArchived: false, bookingStatus: "REFUND_PENDING" } })
          : Promise.resolve(0),
        session.role === "AGENT"
          ? db.ticketRequest.count({ where: { status: "PRICE_ACCEPTED", assignedAgentId: session.id } })
          : session.role === "ADMIN"
          ? db.ticketRequest.count({ where: { status: "PRICE_ACCEPTED" } })
          : Promise.resolve(0),
        session.role === "AGENT"
          ? db.ticketRequest.count({ where: { status: "ASSIGNED", assignedAgentId: session.id } })
          : session.role === "ADMIN"
          ? db.ticketRequest.count({ where: { status: { in: ["ASSIGNED", "OPEN_POOL"] } } })
          : Promise.resolve(0),
        session.role === "AGENT"
          ? db.ticketRequest.count({ where: { status: "OPEN_POOL" } })
          : Promise.resolve(0),
      ]);

      if (acceptedTickets > 0) {
        notifications.push({
          id: "accepted-ticket-quotes",
          type: "SUCCESS",
          title: `${acceptedTickets} Accepted Flight Quote(s) Ready to Book`,
          message: "Member approved the quoted flight and fare. Proceed to booking.",
          href: "/bookings?tab=requests",
        });
      }
      if (myAssignedTickets > 0) {
        notifications.push({
          id: "assigned-ticket-requests",
          type: "INFO",
          title: `${myAssignedTickets} Pending Flight Request(s)`,
          message: "Review request details and send flight options and fares for approval.",
          href: "/bookings?tab=requests",
        });
      }
      if (openPoolTickets > 0) {
        notifications.push({
          id: "open-pool-ticket-requests",
          type: "WARNING",
          title: `${openPoolTickets} Unassigned Ticket Request(s)`,
          message: "New ticket request(s) ready to accept in the Booking Queue.",
          href: "/bookings?tab=requests",
        });
      }

      if (pendingProofs > 0) {
        notifications.push({
          id: "pending-proofs",
          type: "INFO",
          title: `${pendingProofs} GCash / Bank Proof(s) Pending`,
          message: "Member payment receipts awaiting Cashier verification.",
          href: "/payments?tab=proofs",
        });
      }
      if (pendingRefunds > 0) {
        notifications.push({
          id: "pending-refunds",
          type: "WARNING",
          title: `${pendingRefunds} Airline Refund(s) Pending`,
          message: "Cancelled flights awaiting airline refund completion.",
          href: "/bookings?tab=ledger",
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
