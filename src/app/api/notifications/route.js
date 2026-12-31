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
      const [dueSoon, overdue, recentSubs, recentTicketReqs, flightStatusUpdates] = await Promise.all([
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
        db.booking.findMany({
          where: {
            employeeId: session.employeeId,
            isArchived: false,
            bookingStatus: {
              in: [
                "CANCELLED",
                "REBOOK_QUOTED",
                "REBOOKED",
                "CANCEL_CLEAR_APPROVED",
                "CANCELLED_CLEARED",
                "REFUND_APPROVED",
                "REFUNDED",
              ],
            },
          },
          select: {
            id: true,
            referenceNumber: true,
            destination: true,
            travelDate: true,
            bookingStatus: true,
            refundAmount: true,
          },
          orderBy: { updatedAt: "desc" },
          take: 5,
        }),
      ]);

      flightStatusUpdates.forEach((b) => {
        if (b.bookingStatus === "CANCELLED") {
          notifications.push({
            id: `flight-cancel-${b.id}`,
            type: "DANGER",
            title: `Flight Cancelled (${b.referenceNumber})`,
            message: `${b.destination} was marked Cancelled. Choose Request Rebook or Cancel Loan & Clear Balance.`,
            href: "/",
          });
        } else if (b.bookingStatus === "REBOOK_QUOTED") {
          notifications.push({
            id: `flight-rebook-offer-${b.id}`,
            type: "WARNING",
            title: `Replacement Flight Offer Ready (${b.referenceNumber})`,
            message: `Your Booking Agent sent replacement flight option(s) for ${b.destination}. Review and confirm.`,
            href: "/",
          });
        } else if (b.bookingStatus === "REBOOKED") {
          notifications.push({
            id: `flight-rebook-${b.id}`,
            type: "SUCCESS",
            title: `Flight Rebooked (${b.referenceNumber})`,
            message: `${b.destination} updated to ${new Date(b.travelDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}. Check Details for full history.`,
            href: "/",
          });
        } else if (b.bookingStatus === "CANCEL_CLEAR_APPROVED" || b.bookingStatus === "REFUND_APPROVED") {
          notifications.push({
            id: `flight-clearapp-${b.id}`,
            type: "INFO",
            title: `Cancellation Approved (${b.referenceNumber})`,
            message: `Cashier approved your cancellation clearance request for ${b.destination}.`,
            href: "/",
          });
        } else if (b.bookingStatus === "CANCELLED_CLEARED" || b.bookingStatus === "REFUNDED") {
          notifications.push({
            id: `flight-cleared-${b.id}`,
            type: "SUCCESS",
            title: `Loan Cancelled & Cleared (${b.referenceNumber})`,
            message: `₱${Number(b.refundAmount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared from your unpaid balance and flight limit restored for ${b.destination}.`,
            href: "/",
          });
        }
      });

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
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const [
        pendingProofs,
        overdueCount,
        pendingAgentCancellations,
        recentlyClearedForCashier,
        memberRebookRequests,
        acceptedRebookOffers,
        acceptedTickets,
        myAssignedTickets,
        openPoolTickets,
        openSupportTickets,
      ] = await Promise.all([
        ["CASHIER", "ADMIN", "DEVELOPER"].includes(session.role)
          ? db.paymentSubmission.count({ where: { status: "PENDING" } })
          : Promise.resolve(0),
        db.loan.count({ where: { remainingBalance: { gt: 0 }, dueDate: { lt: now } } }),
        ["AGENT", "ADMIN"].includes(session.role)
          ? db.booking.count({
              where: {
                isArchived: false,
                bookingStatus: {
                  in: [
                    "CANCEL_CLEAR_REQUESTED",
                    "CANCEL_CLEAR_APPROVED",
                    "REFUND_REQUESTED",
                    "REFUND_PENDING",
                    "REFUND_APPROVED",
                  ],
                },
              },
            })
          : Promise.resolve(0),
        session.role === "CASHIER"
          ? db.booking.count({
              where: {
                isArchived: false,
                bookingStatus: { in: ["CANCELLED_CLEARED", "REFUNDED"] },
                refundedAt: { gte: sevenDaysAgo },
              },
            })
          : Promise.resolve(0),
        ["AGENT", "ADMIN"].includes(session.role)
          ? db.booking.count({
              where: { isArchived: false, bookingStatus: "REBOOK_REQUESTED" },
            })
          : Promise.resolve(0),
        ["AGENT", "ADMIN"].includes(session.role)
          ? db.booking.count({
              where: { isArchived: false, bookingStatus: "REBOOK_ACCEPTED" },
            })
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
        session.role === "DEVELOPER"
          ? db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } })
          : Promise.resolve(0),
      ]);

      if (openSupportTickets > 0) {
        notifications.push({
          id: "dev-open-support-tickets",
          type: "DANGER",
          title: `${openSupportTickets} Open User Concern(s)`,
          message: "Staff or members submitted support/error reports awaiting Developer review.",
          href: "/developer",
        });
      }

      if (acceptedRebookOffers > 0) {
        notifications.push({
          id: "accepted-rebook-offers",
          type: "SUCCESS",
          title: `${acceptedRebookOffers} Replacement Flight(s) Confirmed`,
          message: "Member accepted the replacement flight offer. Ready to Confirm & Rebook.",
          href: "/bookings?tab=ledger",
        });
      }
      if (memberRebookRequests > 0) {
        notifications.push({
          id: "member-rebook-requests",
          type: "WARNING",
          title: `${memberRebookRequests} Member Rebook Request(s)`,
          message: "Call member and send replacement flight options from Bookings Ledger.",
          href: "/bookings?tab=ledger",
        });
      }
      if (pendingAgentCancellations > 0) {
        notifications.push({
          id: "pending-agent-cancellations",
          type: "WARNING",
          title: `${pendingAgentCancellations} Loan Cancellation Request(s)`,
          message: "Member requested to cancel flight loan & clear unpaid balance. Approve or decline in Bookings Ledger.",
          href: "/bookings?tab=ledger",
        });
      }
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
      if (recentlyClearedForCashier > 0) {
        notifications.push({
          id: "recently-cleared-loans-cashier",
          type: "INFO",
          title: `${recentlyClearedForCashier} Cancelled Loan(s) Cleared by Agent`,
          message: "Logged in Cancelled Loans (View-Only) for Cashier reconciliation.",
          href: "/payments?tab=cancellations",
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
