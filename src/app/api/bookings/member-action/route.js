import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";
import { getRebookQuoteKey, parseRebookQuoteRecord } from "@/lib/rebookQuote";
import { revalidatePath, revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const session = await getSession();
  if (!session || session.role !== "VIEWER" || !session.employeeId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Only the loaner account owner can submit this request." },
      { status: 403 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request payload." }, { status: 400 });
  }

  const bookingId = String(body?.bookingId || "").trim();
  const action = String(body?.action || "").trim().toUpperCase();
  // Allowed actions:
  // "REQUEST_REBOOK"       (CANCELLED -> REBOOK_REQUESTED)
  // "ACCEPT_REBOOK_QUOTE"  (REBOOK_QUOTED -> REBOOK_ACCEPTED)
  // "DECLINE_REBOOK_QUOTE" (REBOOK_QUOTED -> REBOOK_REQUESTED)
  // "REQUEST_CLEARANCE"    (CANCELLED -> CANCEL_CLEAR_REQUESTED)

  const preferredDate = String(body?.preferredDate || "").trim();
  const preferredReturnDate = String(body?.preferredReturnDate || "").trim();
  const preferredTime = String(body?.preferredTime || "Any Time").trim();
  const selectedOptionId = String(body?.selectedOptionId || "").trim();
  const notes = String(body?.notes || "").trim();

  const validActions = [
    "REQUEST_REBOOK",
    "ACCEPT_REBOOK_QUOTE",
    "DECLINE_REBOOK_QUOTE",
    "REQUEST_CLEARANCE",
  ];
  if (!bookingId || !validActions.includes(action)) {
    return NextResponse.json({ success: false, error: "Invalid booking action requested." }, { status: 400 });
  }

  try {
    const booking = await db.booking.findUnique({
      where: { id: bookingId },
      include: {
        loan: true,
        employee: { select: { id: true, fullName: true } },
        airline: { select: { name: true } },
      },
    });

    if (!booking || booking.isArchived || booking.employeeId !== session.employeeId) {
      return NextResponse.json({ success: false, error: "Booking record not found." }, { status: 404 });
    }

    const memberLabel = booking.employee?.fullName || session.name || session.username;
    const quoteKey = getRebookQuoteKey(bookingId);

    // 1. REQUEST REBOOK (from CANCELLED flight)
    if (action === "REQUEST_REBOOK") {
      if (booking.bookingStatus !== "CANCELLED") {
        return NextResponse.json(
          { success: false, error: "Rebook requests are only available for cancelled flights." },
          { status: 400 }
        );
      }
      if (!preferredDate) {
        return NextResponse.json(
          { success: false, error: "Please select your preferred new travel date." },
          { status: 400 }
        );
      }

      const formattedDate = new Date(`${preferredDate}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const formattedReturn = preferredReturnDate
        ? new Date(`${preferredReturnDate}T00:00:00`).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "";

      const summaryParts = [
        `Preferred New Date: ${formattedDate}`,
        formattedReturn ? `Return/Leg 2: ${formattedReturn}` : null,
        `Time: ${preferredTime}`,
        notes ? `Member Note: ${notes}` : null,
      ].filter(Boolean);

      const changeLog = `[Rebook Requested] Member requested replacement flight — ${summaryParts.join(" | ")}. Agent notified to call member and send replacement flight options.`;

      const updated = await db.$transaction(async (tx) => {
        const b = await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "REBOOK_REQUESTED",
            remarks: `[REBOOK REQUEST] ${summaryParts.join(" | ")}`,
          },
          include: {
            airline: true,
            loan: true,
            bookedBy: true,
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: `${memberLabel} (Loaner)`,
          },
        });

        const histories = await tx.bookingHistory.findMany({
          where: { bookingId },
          orderBy: { createdAt: "desc" },
        });

        return { ...b, histories };
      });

      await logAction(
        session.id,
        "REBOOK_REQUEST",
        "BOOKING",
        `${memberLabel} requested rebooking for cancelled flight PNR "${booking.referenceNumber}" (${booking.destination}) — ${summaryParts.join(" | ")}`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans", "settings"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/bookings");

      return NextResponse.json({
        success: true,
        booking: updated,
        rebookQuote: null,
        message:
          "Your rebook request has been sent. Your Booking Agent will call you for the new flight details and send replacement flight options for your confirmation.",
      });
    }

    // 2. ACCEPT REPLACEMENT FLIGHT OFFER (from REBOOK_QUOTED -> REBOOK_ACCEPTED)
    if (action === "ACCEPT_REBOOK_QUOTE") {
      if (booking.bookingStatus !== "REBOOK_QUOTED") {
        return NextResponse.json(
          { success: false, error: "There is no active replacement flight offer to confirm right now." },
          { status: 400 }
        );
      }

      const settingRow = await db.systemSetting.findUnique({ where: { key: quoteKey } });
      const quoteRecord = parseRebookQuoteRecord(settingRow?.value);
      if (!quoteRecord || quoteRecord.options.length === 0) {
        return NextResponse.json(
          { success: false, error: "Replacement flight offer details could not be found." },
          { status: 404 }
        );
      }

      const chosen =
        quoteRecord.options.find((o) => o.id === selectedOptionId) || quoteRecord.options[0];
      const updatedQuoteRecord = {
        ...quoteRecord,
        acceptedOption: chosen,
        acceptedAt: new Date().toISOString(),
      };

      const formattedNewDate = new Date(`${chosen.travelDate}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const totalWithFee = chosen.price + (chosen.rebookType === "INVOLUNTARY" ? 0 : chosen.rebookingFee || 0);

      const changeLog = `[Replacement Flight Accepted] Member confirmed replacement flight: ${chosen.airline}${chosen.departFlight ? ` (${chosen.departFlight})` : ""} on ${formattedNewDate}${chosen.outboundTime ? ` @${chosen.outboundTime}` : ""} — Final Loan Total: ₱${totalWithFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Ready for Agent rebooking issuance.`;

      const updated = await db.$transaction(async (tx) => {
        await tx.systemSetting.upsert({
          where: { key: quoteKey },
          update: { value: JSON.stringify(updatedQuoteRecord) },
          create: { key: quoteKey, value: JSON.stringify(updatedQuoteRecord) },
        });

        const b = await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "REBOOK_ACCEPTED",
            remarks: `[REBOOK ACCEPTED] ${chosen.airline} • ${formattedNewDate}${chosen.departFlight ? ` • ${chosen.departFlight}` : ""} • ₱${totalWithFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
          },
          include: {
            airline: true,
            loan: true,
            bookedBy: true,
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: `${memberLabel} (Loaner)`,
          },
        });

        const histories = await tx.bookingHistory.findMany({
          where: { bookingId },
          orderBy: { createdAt: "desc" },
        });

        return { ...b, histories };
      });

      await logAction(
        session.id,
        "REBOOK_ACCEPT",
        "BOOKING",
        `${memberLabel} accepted replacement flight offer for PNR "${booking.referenceNumber}": ${chosen.airline} (${formattedNewDate}) — ₱${totalWithFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans", "settings"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/bookings");

      return NextResponse.json({
        success: true,
        booking: updated,
        rebookQuote: updatedQuoteRecord,
        message:
          "Replacement flight confirmed. Your Booking Agent has been notified to finalize your rebooking.",
      });
    }

    // 3. DECLINE REPLACEMENT FLIGHT OFFER (from REBOOK_QUOTED -> back to REBOOK_REQUESTED for another option)
    if (action === "DECLINE_REBOOK_QUOTE") {
      if (booking.bookingStatus !== "REBOOK_QUOTED") {
        return NextResponse.json(
          { success: false, error: "There is no replacement flight offer to decline right now." },
          { status: 400 }
        );
      }

      const changeLog = `[Replacement Offer Declined] Member requested different replacement flight options.${notes ? ` Note: ${notes}` : ""}`;

      const updated = await db.$transaction(async (tx) => {
        await tx.systemSetting.deleteMany({ where: { key: quoteKey } });

        const b = await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "REBOOK_REQUESTED",
            remarks: `[REBOOK REQUEST] Member declined previous offer and requested new flight options.${notes ? ` Note: ${notes}` : ""}`,
          },
          include: {
            airline: true,
            loan: true,
            bookedBy: true,
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: `${memberLabel} (Loaner)`,
          },
        });

        const histories = await tx.bookingHistory.findMany({
          where: { bookingId },
          orderBy: { createdAt: "desc" },
        });

        return { ...b, histories };
      });

      await logAction(
        session.id,
        "REBOOK_DECLINE",
        "BOOKING",
        `${memberLabel} declined replacement flight offer for PNR "${booking.referenceNumber}" and asked Agent for alternative options.`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans", "settings"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/bookings");

      return NextResponse.json({
        success: true,
        booking: updated,
        rebookQuote: null,
        message:
          "Offer declined. Your Booking Agent has been notified to call you and offer alternative replacement flights.",
      });
    }

    // 4. REQUEST LOAN CANCELLATION & BALANCE CLEARANCE (from CANCELLED -> CANCEL_CLEAR_REQUESTED -> Cashier)
    if (booking.bookingStatus !== "CANCELLED") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Loan cancellation clearance is only available for flights that have been marked Cancelled by your Booking Agent.",
        },
        { status: 400 }
      );
    }

    const remainingBal = booking.loan?.remainingBalance ?? 0;
    const balanceLabel =
      remainingBal > 0
        ? `Clear unpaid loan balance (₱${remainingBal.toLocaleString("en-US", { minimumFractionDigits: 2 })})`
        : "Final cancellation clearance (already paid loan)";

    const changeLog = `[Loan Cancellation Requested] Member chose not to rebook and requested Booking Agent approval to cancel loan & clear balance — ${balanceLabel}.${notes ? ` Member Note: ${notes}` : ""}`;

    const updated = await db.$transaction(async (tx) => {
      const b = await tx.booking.update({
        where: { id: bookingId },
        data: {
          bookingStatus: "CANCEL_CLEAR_REQUESTED",
          refundMethod: remainingBal > 0 ? "LOAN_DEDUCTION" : "CASH_PAYOUT",
          remarks: `[CLEARANCE REQUEST] ${balanceLabel}${notes ? ` | Note: ${notes}` : ""}`,
        },
        include: {
          airline: true,
          loan: true,
          bookedBy: true,
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId,
          changeLog,
          updatedBy: `${memberLabel} (Loaner)`,
        },
      });

      const histories = await tx.bookingHistory.findMany({
        where: { bookingId },
        orderBy: { createdAt: "desc" },
      });

      return { ...b, histories };
    });

    await logAction(
      session.id,
      "CLEARANCE_REQUEST",
      "BOOKING",
      `${memberLabel} requested loan cancellation & unpaid balance clearance for cancelled flight PNR "${booking.referenceNumber}" (${balanceLabel}). Pending Booking Agent approval.`
    );

    invalidateCacheTags(["bookings", "dashboard", "loans", "payments"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");

    return NextResponse.json({
      success: true,
      booking: updated,
      rebookQuote: null,
      message:
        remainingBal > 0
          ? "Your request to cancel this flight loan and clear your unpaid balance has been sent to your Booking Agent for approval. Once approved, your balance and flight count will update automatically."
          : "Your cancellation clearance request has been sent to your Booking Agent for approval.",
    });
  } catch (err) {
    console.error("POST /api/bookings/member-action error:", err);
    return NextResponse.json(
      { success: false, error: "Unable to process your request right now. Please try again." },
      { status: 500 }
    );
  }
}
