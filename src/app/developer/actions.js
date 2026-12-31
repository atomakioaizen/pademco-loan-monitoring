"use server";

import { db } from "@/lib/db";
import { getSession, hashPassword } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { saveDeletedSnapshot } from "@/lib/recoverySnapshot";
import { invalidateCacheTags } from "@/lib/cachedData";
import { revalidatePath, revalidateTag } from "next/cache";

async function requireDeveloper() {
  const session = await getSession();
  if (!session || session.role !== "DEVELOPER") {
    throw new Error("Forbidden: Developer access required.");
  }
  return session;
}

function bustAllCaches() {
  invalidateCacheTags([
    "bookings",
    "dashboard",
    "bookkeeper",
    "loans",
    "old-loans",
    "users",
    "employees",
    "commissions",
    "ticket-requests",
    "settings",
  ]);
  revalidateTag("bookings", { expire: 0 });
  revalidateTag("dashboard", { expire: 0 });
  revalidateTag("old-loans", { expire: 0 });
  revalidateTag("bookkeeper", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/developer");
  revalidatePath("/bookings");
  revalidatePath("/payments");
  revalidatePath("/bookkeeper");
  revalidatePath("/reports");
  revalidatePath("/commissions");
  revalidatePath("/employees");
  revalidatePath("/settings");
  revalidatePath("/audit");
}

// 1. Restore Archived Booking + Linked Loan
export async function restoreArchivedBookingAction(bookingId) {
  try {
    const session = await requireDeveloper();
    const booking = await db.booking.findUnique({
      where: { id: bookingId },
      include: { employee: true, loan: true },
    });
    if (!booking) return { error: "Archived booking not found." };

    await db.booking.update({
      where: { id: bookingId },
      data: { isArchived: false },
    });

    await db.bookingHistory.create({
      data: {
        bookingId,
        changeLog: "Developer restored accidentally archived booking & loan back to Active status.",
        updatedBy: `${session.name} (Developer)`,
      },
    });

    await logAction(
      session.id,
      "RESTORE",
      "BOOKING",
      `Developer restored archived PNR "${booking.referenceNumber}" (${booking.employee?.fullName || "Member"}).`
    );

    bustAllCaches();
    return { success: true, message: `Booking ${booking.referenceNumber} restored to active ledger.` };
  } catch (err) {
    return { error: err.message || "Failed to restore booking." };
  }
}

// 2. Restore Accidentally Deleted Legacy Old Loan from Pre-Delete Snapshot Vault
export async function restoreDeletedOldLoanAction(snapshotId) {
  try {
    const session = await requireDeveloper();
    const snap = await db.deletedRecordSnapshot.findUnique({ where: { id: snapshotId } });
    if (!snap || snap.entityType !== "OLD_LOAN") {
      return { error: "Old Loan snapshot not found." };
    }
    if (snap.restoredAt) {
      return { error: "This snapshot has already been restored." };
    }

    const data = JSON.parse(snap.payloadJson);
    const empExists = data.employeeId
      ? await db.employee.findUnique({ where: { id: data.employeeId } })
      : null;
    if (!empExists) {
      return { error: "Cannot restore: linked Employee profile no longer exists in database." };
    }

    const restored = await db.oldLoan.create({
      data: {
        employeeId: data.employeeId,
        ticketDate: data.ticketDate ? new Date(data.ticketDate) : null,
        checkNumber: data.checkNumber || null,
        payeeName: data.payeeName || empExists.fullName,
        payeeExtra: data.payeeExtra || null,
        drAmount: Number(data.drAmount || 0),
        crAmount: Number(data.crAmount || 0),
        insuranceIncome: Number(data.insuranceIncome || 0),
        markupAmount: Number(data.markupAmount || 0),
        totalTicketAmount: Number(data.totalTicketAmount || 0),
        penaltyAmount: Number(data.penaltyAmount || 0),
        paymentDateStr: data.paymentDateStr || null,
        orNumber: data.orNumber || null,
        paidPenalty: Number(data.paidPenalty || 0),
        insuranceVia: Number(data.insuranceVia || 0),
        paidMarkup: Number(data.paidMarkup || 0),
        baggageFee: Number(data.baggageFee || 0),
        ticketPurchasedPaid: Number(data.ticketPurchasedPaid || 0),
        paidTotal: Number(data.paidTotal || 0),
        unpaidBalance: Number(data.unpaidBalance || 0),
        totalOldLoans: Number(data.totalOldLoans || 1),
        estimatedAmount: data.estimatedAmount != null ? Number(data.estimatedAmount) : null,
        dateSince: data.dateSince ? new Date(data.dateSince) : null,
        remarks: `${data.remarks ? `${data.remarks} | ` : ""}[Restored by Developer ${new Date().toISOString().slice(0, 10)}]`,
        encodedById: data.encodedById || null,
      },
    });

    await db.deletedRecordSnapshot.update({
      where: { id: snapshotId },
      data: {
        restoredAt: new Date(),
        restoredBy: session.name || session.username,
      },
    });

    await logAction(
      session.id,
      "RESTORE",
      "LOAN",
      `Developer restored deleted Old Loan (${snap.label}) -> new ID ${restored.id}.`
    );

    bustAllCaches();
    return { success: true, message: `Restored "${snap.label}" back into Bookkeeper Old Loans.` };
  } catch (err) {
    return { error: err.message || "Failed to restore Old Loan snapshot." };
  }
}

// 3. Emergency Developer-Only Official Receipt (OR) Payment Reversal (Undo Cashier Human Error)
export async function reverseErroneousPaymentAction(paymentId, reason) {
  try {
    const session = await requireDeveloper();
    const cleanReason = String(reason || "").trim();
    if (!paymentId || cleanReason.length < 5) {
      return { error: "Please provide a clear reason (min. 5 characters) for reversing this Official Receipt." };
    }

    const payment = await db.payment.findUnique({
      where: { id: paymentId },
      include: {
        cashier: { select: { name: true, username: true } },
        loan: {
          include: {
            booking: { include: { employee: true } },
            payments: true,
          },
        },
      },
    });

    if (!payment || !payment.loan) {
      return { error: "Official Receipt payment record not found." };
    }

    // Snapshot before reversal for permanent auditability
    await saveDeletedSnapshot({
      entityType: "PAYMENT_REVERSAL",
      entityId: payment.id,
      label: `OR #${payment.receiptNumber} — ${payment.loan.booking?.employee?.fullName || "Borrower"} (₱${Number(payment.amountPaid).toLocaleString("en-US", { minimumFractionDigits: 2 })})`,
      payload: payment,
      session,
      reason: cleanReason,
    });

    const otherPrincipalPaid = payment.loan.payments
      .filter((p) => p.id !== payment.id)
      .reduce((sum, p) => sum + Math.max(0, Number(p.amountPaid || 0) - Number(p.penaltyAmount || 0)), 0);

    const restoredBalance = Math.max(
      0,
      Math.round((Number(payment.loan.totalAmountPayable || 0) - otherPrincipalPaid) * 100) / 100
    );
    const isPastDue = new Date(payment.loan.dueDate) < new Date();
    const nextStatus = restoredBalance <= 0 ? "FULLY_PAID" : isPastDue ? "OVERDUE" : "ACTIVE";

    await db.$transaction(async (tx) => {
      await tx.payment.delete({ where: { id: payment.id } });
      await tx.loan.update({
        where: { id: payment.loan.id },
        data: {
          remainingBalance: restoredBalance,
          status: nextStatus,
        },
      });
      if (payment.loan.bookingId) {
        await tx.bookingHistory.create({
          data: {
            bookingId: payment.loan.bookingId,
            changeLog: `Developer reversed erroneous OR #${payment.receiptNumber} (₱${Number(payment.amountPaid).toLocaleString("en-US", { minimumFractionDigits: 2 })}). Balance restored to ₱${restoredBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Reason: ${cleanReason}`,
            updatedBy: `${session.name} (Developer)`,
          },
        });
      }
    });

    await logAction(
      session.id,
      "REVERSAL",
      "PAYMENT",
      `Developer reversed OR #${payment.receiptNumber} (PNR ${payment.loan.booking?.referenceNumber}, ₱${Number(payment.amountPaid).toFixed(2)}). Reason: ${cleanReason}`
    );

    bustAllCaches();
    return {
      success: true,
      message: `Reversed OR #${payment.receiptNumber}. Loan balance restored to ₱${restoredBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })} (${nextStatus}).`,
    };
  } catch (err) {
    return { error: err.message || "Failed to reverse payment." };
  }
}

// 4. Repair Stuck / Accidentally Cancelled Booking Status (Human Error Undo)
export async function repairBookingStatusAction(bookingId, targetStatus, reason) {
  try {
    const session = await requireDeveloper();
    const allowed = ["CONFIRMED", "REBOOKED", "CANCELLED"];
    if (!bookingId || !allowed.includes(targetStatus)) {
      return { error: "Invalid booking ID or target status." };
    }
    const cleanReason = String(reason || "").trim() || "Developer status repair";

    const booking = await db.booking.findUnique({
      where: { id: bookingId },
      include: { loan: { include: { payments: true } }, employee: true },
    });
    if (!booking) return { error: "Booking not found." };

    const paidTotal = (booking.loan?.payments || []).reduce(
      (s, p) => s + Math.max(0, Number(p.amountPaid || 0) - Number(p.penaltyAmount || 0)),
      0
    );
    const recalcBal = booking.loan
      ? Math.max(0, Math.round((Number(booking.loan.totalAmountPayable || 0) - paidTotal) * 100) / 100)
      : 0;

    await db.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          bookingStatus: targetStatus,
          ...(targetStatus === "CONFIRMED"
            ? { refundAmount: 0, refundMethod: null, refundedAt: null }
            : {}),
        },
      });

      if (booking.loan && (targetStatus === "CONFIRMED" || targetStatus === "REBOOKED")) {
        const isPastDue = new Date(booking.loan.dueDate) < new Date();
        await tx.loan.update({
          where: { id: booking.loan.id },
          data: {
            remainingBalance: recalcBal,
            status: recalcBal <= 0 ? "FULLY_PAID" : isPastDue ? "OVERDUE" : "ACTIVE",
          },
        });
      }

      await tx.bookingHistory.create({
        data: {
          bookingId,
          changeLog: `Developer repaired booking status (${booking.bookingStatus} -> ${targetStatus}). Reason: ${cleanReason}`,
          updatedBy: `${session.name} (Developer)`,
        },
      });
    });

    await logAction(
      session.id,
      "REPAIR",
      "BOOKING",
      `Developer repaired PNR "${booking.referenceNumber}" status from ${booking.bookingStatus} to ${targetStatus}. Reason: ${cleanReason}`
    );

    bustAllCaches();
    return {
      success: true,
      message: `PNR ${booking.referenceNumber} status updated to ${targetStatus} and balance synced.`,
    };
  } catch (err) {
    return { error: err.message || "Failed to repair booking status." };
  }
}

// 5. Auto-Repair Safe Financial Integrity Mismatches
export async function autoRepairAnomaliesAction() {
  try {
    const session = await requireDeveloper();
    const loans = await db.loan.findMany({
      include: { booking: { select: { isArchived: true, bookingStatus: true } } },
    });

    let repairedCount = 0;
    const now = new Date();

    for (const loan of loans) {
      if (loan.booking?.isArchived) continue;
      let expectedStatus = loan.status;
      let expectedBal = loan.remainingBalance;

      if (expectedBal < 0) {
        expectedBal = 0;
      }
      if (expectedBal <= 0) {
        expectedStatus = "FULLY_PAID";
      } else {
        expectedStatus = new Date(loan.dueDate) < now ? "OVERDUE" : "ACTIVE";
      }

      if (expectedStatus !== loan.status || expectedBal !== loan.remainingBalance) {
        await db.loan.update({
          where: { id: loan.id },
          data: { remainingBalance: expectedBal, status: expectedStatus },
        });
        repairedCount++;
      }
    }

    await logAction(
      session.id,
      "REPAIR",
      "LOAN",
      `Developer executed Integrity Auto-Repair: synchronized ${repairedCount} loan status/balance record(s).`
    );

    bustAllCaches();
    return {
      success: true,
      message:
        repairedCount > 0
          ? `Successfully repaired ${repairedCount} loan status/balance mismatch(es).`
          : "All loan statuses and balances are already 100% synchronized.",
    };
  } catch (err) {
    return { error: err.message || "Integrity repair failed." };
  }
}

// 6. Emergency Account Rescue (Instant Password Reset & Status Fix for ANY Role)
export async function rescueResetPasswordAction(userId, newPassword, newStatus = null) {
  try {
    const session = await requireDeveloper();
    const cleanPass = String(newPassword || "").trim();
    if (!userId) return { error: "User ID is required." };
    if (cleanPass && cleanPass.length < 4) {
      return { error: "New password must be at least 4 characters." };
    }

    const target = await db.user.findUnique({ where: { id: userId } });
    if (!target) return { error: "User account not found." };

    const updateData = {};
    if (cleanPass) updateData.passwordHash = hashPassword(cleanPass);
    if (newStatus && ["APPROVED", "PENDING", "DECLINED"].includes(newStatus)) {
      updateData.status = newStatus;
    }

    if (Object.keys(updateData).length === 0) {
      return { error: "No changes specified." };
    }

    await db.user.update({ where: { id: userId }, data: updateData });

    await logAction(
      session.id,
      "RESCUE",
      "USER",
      `Developer rescued account @${target.username} (${target.role}):${cleanPass ? " password reset" : ""}${newStatus ? ` status -> ${newStatus}` : ""}.`
    );

    bustAllCaches();
    return {
      success: true,
      message: `Account @${target.username} updated successfully.${cleanPass ? ` Temporary password set.` : ""}`,
    };
  } catch (err) {
    return { error: err.message || "Failed to rescue account." };
  }
}

// 7. Save Global System Broadcast / Maintenance Banner
export async function saveSystemBannerAction({ enabled, tone, title, message }) {
  try {
    const session = await requireDeveloper();
    const payload = {
      enabled: Boolean(enabled),
      tone: ["info", "warning", "maintenance"].includes(tone) ? tone : "info",
      title: String(title || "System Notice").trim().slice(0, 100),
      message: String(message || "").trim().slice(0, 400),
      updatedAt: new Date().toISOString(),
      updatedBy: session.name || session.username,
    };

    await db.systemSetting.upsert({
      where: { key: "dev_system_banner" },
      update: { value: JSON.stringify(payload) },
      create: { key: "dev_system_banner", value: JSON.stringify(payload) },
    });

    await logAction(
      session.id,
      "UPDATE",
      "SETTINGS",
      `Developer ${payload.enabled ? `enabled (${payload.tone})` : "disabled"} global system announcement banner.`
    );

    bustAllCaches();
    return {
      success: true,
      message: payload.enabled
        ? "Global announcement banner is now LIVE across all user portals."
        : "Global announcement banner has been turned off.",
    };
  } catch (err) {
    return { error: err.message || "Failed to save system announcement." };
  }
}
