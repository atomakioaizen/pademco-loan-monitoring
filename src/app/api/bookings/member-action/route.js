import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";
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
  const action = String(body?.action || "").trim().toUpperCase(); // "REQUEST_REBOOK" | "REQUEST_REFUND"
  const preferredDate = String(body?.preferredDate || "").trim();
  const preferredReturnDate = String(body?.preferredReturnDate || "").trim();
  const preferredTime = String(body?.preferredTime || "Any Time").trim();
  const notes = String(body?.notes || "").trim();

  if (!bookingId || !["REQUEST_REBOOK", "REQUEST_REFUND"].includes(action)) {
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

    if (booking.bookingStatus !== "CANCELLED") {
      return NextResponse.json(
        {
          success: false,
          error:
            "This action is only available for flights that have been marked Cancelled by your Booking Agent.",
        },
        { status: 400 }
      );
    }

    const memberLabel = booking.employee?.fullName || session.name || session.username;

    if (action === "REQUEST_REBOOK") {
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

      const changeLog = `[Rebook Requested] Member requested flight rebooking — ${summaryParts.join(" | ")}`;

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
            histories: { orderBy: { createdAt: "desc" } },
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: `${memberLabel} (Loaner)`,
          },
        });

        const freshHistories = await tx.bookingHistory.findMany({
          where: { bookingId },
          orderBy: { createdAt: "desc" },
        });

        return { ...b, histories: freshHistories };
      });

      await logAction(
        session.id,
        "REBOOK_REQUEST",
        "BOOKING",
        `${memberLabel} requested rebooking for cancelled flight PNR "${booking.referenceNumber}" (${booking.destination}) — ${summaryParts.join(" | ")}`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/bookings");

      return NextResponse.json({
        success: true,
        booking: updated,
        message:
          "Your rebook request has been sent to the Booking Agent. Your agent will call you to confirm the new flight details.",
      });
    }

    // action === "REQUEST_REFUND"
    const isUnpaid = booking.loan && booking.loan.remainingBalance > 0;
    const refundIntent = isUnpaid ? "LOAN_DEDUCTION" : "CASH_PAYOUT";
    const intentLabel = isUnpaid
      ? "Loan Balance Deduction (unpaid loan)"
      : "Cash Refund Payout (fully paid loan)";

    const changeLog = `[Refund Requested] Member requested refund for cancelled flight — Type: ${intentLabel}.${notes ? ` Member Note: ${notes}` : ""} Forwarded to PADEMCO Cashier for approval.`;

    const updated = await db.$transaction(async (tx) => {
      const b = await tx.booking.update({
        where: { id: bookingId },
        data: {
          bookingStatus: "REFUND_REQUESTED",
          refundMethod: refundIntent,
          remarks: `[REFUND REQUEST] ${intentLabel}${notes ? ` | Note: ${notes}` : ""}`,
        },
        include: {
          airline: true,
          loan: true,
          bookedBy: true,
          histories: { orderBy: { createdAt: "desc" } },
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId,
          changeLog,
          updatedBy: `${memberLabel} (Loaner)`,
        },
      });

      const freshHistories = await tx.bookingHistory.findMany({
        where: { bookingId },
        orderBy: { createdAt: "desc" },
      });

      return { ...b, histories: freshHistories };
    });

    await logAction(
      session.id,
      "REFUND_REQUEST",
      "BOOKING",
      `${memberLabel} submitted Refund Request for cancelled flight PNR "${booking.referenceNumber}" (${intentLabel}). Pending Cashier approval.`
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
      message: isUnpaid
        ? "Your refund request has been submitted to the PADEMCO Cashier for approval. Once released by the airline, the refunded amount will be deducted from your loan balance."
        : "Your cash refund request has been submitted to the PADEMCO Cashier for approval.",
    });
  } catch (err) {
    console.error("POST /api/bookings/member-action error:", err);
    return NextResponse.json(
      { success: false, error: "Unable to process your request right now. Please try again." },
      { status: 500 }
    );
  }
}
