import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { invalidateCacheTags } from "@/lib/cachedData";
import { logAction } from "@/lib/audit";
import { calculateAccruedPenalty } from "@/lib/penalty";
import AppLayout from "@/components/AppLayout";
import PaymentsConsoleClient from "./PaymentsConsoleClient";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Payments & Collections - PADEMCO",
};

export default async function PaymentsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CASHIER") redirect("/");

  const resolvedSearchParams = await searchParams;
  const rawTab = String(resolvedSearchParams?.tab || "").toLowerCase();
  const normalizedTab = rawTab === "refunds" ? "cancellations" : rawTab;
  const initialTab = ["process", "oldloan", "proofs", "cancellations", "accounts", "ledger"].includes(normalizedTab)
    ? normalizedTab
    : "process";

  // Fetch all required data for payments in parallel
  const [
    payments,
    activeLoansRaw,
    settingsList,
    activeBookings,
    oldLoansRaw,
    pendingProofsCount,
    refundBookingsRaw,
  ] = await Promise.all([
    db.payment.findMany({
      include: {
        loan: {
          include: {
            booking: {
              include: { employee: { include: { office: true } } },
            },
          },
        },
        cashier: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    db.loan.findMany({
      where: {
        remainingBalance: { gt: 0 },
        booking: { isArchived: false },
      },
      include: {
        booking: {
          include: { employee: true, airline: { select: { name: true } } },
        },
      },
      orderBy: {
        booking: {
          employee: {
            fullName: "asc",
          },
        },
      },
    }),
    db.systemSetting.findMany(),
    db.booking.findMany({
      where: {
        isArchived: false,
        loan: {
          status: { not: "FULLY_PAID" }
        }
      },
      select: { employeeId: true, flightCount: true }
    }),
    // Only fetch UNPAID old loans with lean fields (~239 rows instead of 1,001!)
    db.oldLoan.findMany({
      where: { unpaidBalance: { gt: 0 } },
      select: {
        id: true,
        employeeId: true,
        ticketDate: true,
        checkNumber: true,
        orNumber: true,
        totalTicketAmount: true,
        estimatedAmount: true,
        paidTotal: true,
        unpaidBalance: true,
        totalOldLoans: true,
        dateSince: true,
        remarks: true,
        employee: {
          select: {
            id: true,
            fullName: true,
            office: { select: { name: true } },
          },
        },
        payments: {
          select: {
            id: true,
            amount: true,
            paymentType: true,
            remarks: true,
            receiptNumber: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: [
        { employee: { fullName: "asc" } },
        { ticketDate: "asc" },
      ],
    }),
    db.paymentSubmission.count({ where: { status: "PENDING" } }),
    db.booking.findMany({
      where: {
        isArchived: false,
        bookingStatus: {
          in: [
            "CANCEL_CLEAR_REQUESTED",
            "CANCEL_CLEAR_APPROVED",
            "CANCELLED_CLEARED",
            "REFUND_REQUESTED",
            "REFUND_APPROVED",
            "REFUND_PENDING",
            "REFUNDED",
            "TRAVEL_FUND",
            "NON_REFUNDABLE",
          ],
        },
      },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            office: { select: { name: true } },
          },
        },
        airline: { select: { name: true } },
        loan: true,
        histories: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const settings = settingsList.reduce((acc, curr) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});
  const maxActiveFlights = parseInt(settings.max_active_flights || "4");
  const defaultPenaltyRate = parseFloat(settings.interest_rate || "1.00");
  const cashierPaymentAccounts = {
    gcashName: settings.cashier_gcash_name || "",
    gcashNumber: settings.cashier_gcash_number || "",
    gcashQr: settings.cashier_gcash_qr || "",
    bankName: settings.cashier_bank_name || "",
    bankAccountName: settings.cashier_bank_account_name || "",
    bankAccountNumber: settings.cashier_bank_account_number || "",
    bankQr: settings.cashier_bank_qr || "",
    updatedBy: settings.cashier_payment_updated_by || "",
    updatedAt: settings.cashier_payment_updated_at || "",
  };

  const flightCountMap = activeBookings.reduce((acc, curr) => {
    acc[curr.employeeId] = (acc[curr.employeeId] || 0) + curr.flightCount;
    return acc;
  }, {});

  const activeLoans = activeLoansRaw.map((loan) => ({
    ...loan,
    booking: {
      ...loan.booking,
      employee: {
        ...loan.booking.employee,
        outstandingFlights: flightCountMap[loan.booking.employeeId] || 0,
      },
    },
  }));

  // Serialize unpaid old loans for client with accurate Excel + system balances
  const oldLoans = oldLoansRaw.map((ol) => {
    const totalTicket = ol.totalTicketAmount || ol.estimatedAmount || 0;
    const paidSoFar = ol.paidTotal || 0;
    const remaining = Math.max(0, ol.unpaidBalance || 0);
    return {
      id: ol.id,
      employeeId: ol.employeeId,
      employeeName: ol.employee.fullName,
      employeeOffice: ol.employee.office.name,
      ticketDate: (ol.ticketDate || ol.dateSince) ? new Date(ol.ticketDate || ol.dateSince).toISOString() : null,
      checkNumber: ol.checkNumber || null,
      orNumber: ol.orNumber || null,
      totalOldLoans: ol.totalOldLoans,
      estimatedAmount: totalTicket,
      dateSince: ol.dateSince ? new Date(ol.dateSince).toISOString() : null,
      remarks: ol.remarks,
      totalPaid: paidSoFar,
      remainingBalance: remaining,
      payments: ol.payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        paymentType: p.paymentType,
        remarks: p.remarks,
        receiptNumber: p.receiptNumber,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  });

  // Server Action to record regular loan payment
  async function recordPayment(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "CASHIER") {
      throw new Error("Unauthorized");
    }

    const loanId = formData.get("loanId");
    const receiptNumber = formData.get("receiptNumber")?.trim();
    const amountPaid = parseFloat(formData.get("amountPaid") || "0");
    const paymentDateStr = formData.get("paymentDate");
    const paymentMethod = formData.get("paymentMethod") || "CASH";
    const remarks = formData.get("remarks")?.trim();

    const penaltyAmount = parseFloat(formData.get("penaltyAmount") || "0");
    const ticketPurchased = parseFloat(formData.get("ticketPurchased") || "0") || null;

    if (!loanId || !receiptNumber || amountPaid <= 0 || !paymentDateStr) {
      return { error: "Please fill in all required fields." };
    }

    try {
      const existingOR = await db.payment.findUnique({ where: { receiptNumber } });
      if (existingOR) {
        return { error: "This Official Receipt (OR) Number has already been used." };
      }

      const paymentDate = new Date(paymentDateStr);

      const paidLoanInfo = await db.$transaction(async (tx) => {
        const loan = await tx.loan.findUnique({
          where: { id: loanId },
          include: { booking: { select: { referenceNumber: true, destination: true, employee: { select: { fullName: true } } } } },
        });
        if (!loan) throw new Error("Loan account not found.");
        if (loan.status === "FULLY_PAID" || loan.remainingBalance <= 0) {
          throw new Error("This loan account is already fully paid.");
        }

        const settingsList = await tx.systemSetting.findMany();
        const settings = settingsList.reduce((acc, curr) => {
          acc[curr.key] = curr.value;
          return acc;
        }, {});

        const defaultRate = parseFloat(settings.interest_rate || "1");
        const penalty = calculateAccruedPenalty(loan, defaultRate, paymentDate);
        const expectedAmount = Math.round((loan.remainingBalance + penalty) * 100) / 100;

        if (Math.round(amountPaid * 100) < Math.round(expectedAmount * 100)) {
          throw new Error(
            `Payment of ₱${amountPaid.toLocaleString("en-US", { minimumFractionDigits: 2 })} is less than the required full settlement of ₱${expectedAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}.`
          );
        }

        await tx.payment.create({
          data: {
            loanId,
            receiptNumber,
            amountPaid,
            penaltyAmount,
            ticketPurchased,
            paymentDate,
            paymentMethod,
            remarks,
            cashierId: session.id,
          },
        });

        await tx.loan.update({
          where: { id: loanId },
          data: { remainingBalance: 0, status: "FULLY_PAID" },
        });

        return {
          memberName: loan.booking?.employee?.fullName || "Member",
          pnr: loan.booking?.referenceNumber || "",
          destination: loan.booking?.destination || "",
        };
      });

      await logAction(
        session.id,
        "PAYMENT",
        "LOAN",
        `Recorded ${paymentMethod} loan payment of ₱${amountPaid.toLocaleString("en-US", { minimumFractionDigits: 2 })} (OR# ${receiptNumber}) for ${paidLoanInfo.memberName}${paidLoanInfo.pnr ? ` — PNR ${paidLoanInfo.pnr}` : ""}${paidLoanInfo.destination ? ` (${paidLoanInfo.destination})` : ""}.`
      );

    } catch (e) {
      console.error(e);
      return { error: e.message || "Failed to process payment." };
    }

    invalidateCacheTags(["dashboard", "loans", "payments", "bookings", "bookkeeper"]);
    revalidatePath("/");
    revalidatePath("/payments");
    revalidatePath("/bookings");
    revalidatePath("/reports");
    revalidatePath("/commissions");
  }

  // Server Action to record Old Loan payment (FULL or PARTIAL — cashier decides)
  async function recordOldLoanPayment(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "CASHIER") {
      throw new Error("Unauthorized");
    }

    const oldLoanId = formData.get("oldLoanId");
    const receiptNumber = formData.get("receiptNumber")?.trim();
    const amount = parseFloat(formData.get("amount") || "0");
    const paymentType = formData.get("paymentType") || "FULL"; // "FULL" | "PARTIAL"
    const remarks = formData.get("remarks")?.trim();

    if (!oldLoanId || !receiptNumber || amount <= 0) {
      return { error: "Please fill in all required fields." };
    }

    try {
      const existingOR = await db.oldLoanPayment.findFirst({
        where: { receiptNumber },
      });
      if (existingOR) {
        return { error: `OR# ${receiptNumber} has already been used.` };
      }

      const oldLoan = await db.oldLoan.findUnique({ where: { id: oldLoanId } });
      if (!oldLoan) {
        return { error: "Prior loan record not found." };
      }
      if ((oldLoan.unpaidBalance || 0) <= 0) {
        return { error: "This prior loan record is already fully paid." };
      }
      if (Math.round(amount * 100) > Math.round((oldLoan.unpaidBalance || 0) * 100)) {
        return {
          error: `Amount paid (₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}) cannot exceed the remaining balance (₱${oldLoan.unpaidBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
        };
      }

      const newPaidTotal = Math.round(((oldLoan.paidTotal || 0) + amount) * 100) / 100;
      const newUnpaidBalance = Math.max(0, Math.round(((oldLoan.unpaidBalance || 0) - amount) * 100) / 100);

      await db.$transaction(async (tx) => {
        await tx.oldLoanPayment.create({
          data: {
            oldLoanId,
            amount,
            paymentType,
            remarks,
            receiptNumber,
            paidById: session.id,
          },
        });

        await tx.oldLoan.update({
          where: { id: oldLoanId },
          data: {
            paidTotal: newPaidTotal,
            unpaidBalance: newUnpaidBalance,
            orNumber: receiptNumber,
            paymentDateStr: new Date().toISOString().split("T")[0],
          },
        });
      });

      await logAction(
        session.id,
        "PAYMENT",
        "OLD_LOAN",
        `Cashier recorded ${paymentType} old loan payment of ₱${amount} (OR# ${receiptNumber}) for Old Loan ID: ${oldLoanId}`
      );
    } catch (e) {
      console.error(e);
      return { error: e.message || "Failed to record old loan payment." };
    }

    invalidateCacheTags(["old-loans", "bookkeeper", "dashboard", "bookings"]);
    revalidatePath("/");
    revalidatePath("/payments");
    revalidatePath("/bookkeeper");
    revalidatePath("/reports");
  }

  // Server Action: ONLY CASHIER can edit/upload official GCash & Bank receiving details
  async function saveCashierPaymentAccounts(formData) {
    "use server";
    const activeSession = await getSession();
    if (!activeSession || activeSession.role !== "CASHIER") {
      return {
        error: "Unauthorized. Only the PADEMCO Cashier can update online payment receiving accounts.",
      };
    }

    const gcashName = String(formData.get("gcashName") || "").trim();
    const gcashNumber = String(formData.get("gcashNumber") || "").trim();
    const gcashQr = String(formData.get("gcashQr") || "").trim();
    const bankName = String(formData.get("bankName") || "").trim();
    const bankAccountName = String(formData.get("bankAccountName") || "").trim();
    const bankAccountNumber = String(formData.get("bankAccountNumber") || "").trim();
    const bankQr = String(formData.get("bankQr") || "").trim();

    if (gcashNumber && !gcashName) {
      return { error: "Please enter the GCash Account Name alongside the GCash Number." };
    }
    if ((bankAccountNumber || bankName) && (!bankName || !bankAccountName || !bankAccountNumber)) {
      return { error: "Please complete Bank Name, Account Name, and Account Number." };
    }
    if (gcashQr.length > 450_000 || bankQr.length > 450_000) {
      return { error: "QR code image is too large. Please upload a smaller JPG or PNG image." };
    }

    const updatedBy = activeSession.name || activeSession.username;
    const updatedAt = new Date().toISOString();

    try {
      const updates = {
        cashier_gcash_name: gcashName,
        cashier_gcash_number: gcashNumber,
        cashier_gcash_qr: gcashQr,
        cashier_bank_name: bankName,
        cashier_bank_account_name: bankAccountName,
        cashier_bank_account_number: bankAccountNumber,
        cashier_bank_qr: bankQr,
        cashier_payment_updated_by: updatedBy,
        cashier_payment_updated_at: updatedAt,
      };

      await db.$transaction(
        Object.entries(updates).map(([key, value]) =>
          db.systemSetting.upsert({
            where: { key },
            update: { value },
            create: { key, value },
          })
        )
      );

      await logAction(
        activeSession.id,
        "UPDATE",
        "SETTINGS",
        `Cashier updated online payment receiving accounts — GCash: ${gcashNumber || "Not set"}${gcashQr ? " (+QR)" : ""} | Bank: ${bankName ? `${bankName} (${bankAccountNumber})` : "Not set"}${bankQr ? " (+QR)" : ""}.`
      );
    } catch (e) {
      console.error("saveCashierPaymentAccounts error:", e);
      return { error: "Failed to save online payment receiving details. Please try again." };
    }

    invalidateCacheTags(["settings", "dashboard"]);
    revalidatePath("/");
    revalidatePath("/payments");
    return {
      success: true,
      accounts: {
        gcashName,
        gcashNumber,
        gcashQr,
        bankName,
        bankAccountName,
        bankAccountNumber,
        bankQr,
        updatedBy,
        updatedAt,
      },
    };
  }

  // Server Action: ONLY CASHIER can approve, decline, or complete member refund requests
  async function handleCashierRefundAction(formData) {
    "use server";
    const activeSession = await getSession();
    if (!activeSession || activeSession.role !== "CASHIER") {
      return { error: "Unauthorized. Only the PADEMCO Cashier can approve or settle refund requests." };
    }

    const bookingId = String(formData.get("bookingId") || "").trim();
    const actionType = String(formData.get("actionType") || "").trim();
    const refundAmount = Math.max(0, parseFloat(formData.get("refundAmount") || "0"));
    const refundReference = String(formData.get("refundReference") || "").trim() || null;
    const notes = String(formData.get("notes") || "").trim();

    if (!bookingId || !actionType) {
      return { error: "Missing booking ID or refund action." };
    }

    try {
      const booking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { loan: true, employee: { select: { fullName: true } } },
      });
      if (!booking || booking.isArchived) {
        return { error: "Booking record not found." };
      }

      const cashierLabel = `${activeSession.name || activeSession.username} (Cashier)`;
      const memberName = booking.employee?.fullName || "Member";
      let newStatus = booking.bookingStatus;
      let refundMethod = booking.refundMethod;
      let finalRefundAmount = booking.refundAmount || 0;
      let refundedAt = booking.refundedAt;
      let changeLog = "";
      let successMessage = "";

      if (actionType === "APPROVE_CLEARANCE" || actionType === "APPROVE_REFUND") {
        if (
          !["CANCEL_CLEAR_REQUESTED", "REFUND_REQUESTED", "REFUND_PENDING"].includes(
            booking.bookingStatus
          )
        ) {
          return { error: "Only pending member cancellation clearance requests can be approved." };
        }
        newStatus = "CANCEL_CLEAR_APPROVED";
        changeLog = `[Clearance Approved] Cashier approved loan cancellation request — ready for airline confirmation & balance clearance.${notes ? ` Remarks: ${notes}` : ""}`;
        successMessage = `Cancellation request for ${memberName} (${booking.referenceNumber}) approved.`;
      } else if (actionType === "DECLINE_CLEARANCE" || actionType === "DECLINE_REFUND") {
        if (!notes) {
          return { error: "Please provide a reason for declining this cancellation request." };
        }
        newStatus = "CANCELLED";
        changeLog = `[Clearance Declined] Cashier declined loan cancellation request: ${notes}. Flight returned to Cancelled so member may request a replacement flight (Rebook).`;
        successMessage = `Request declined. Flight ${booking.referenceNumber} returned to Cancelled.`;
      } else if (actionType === "TRAVEL_FUND") {
        newStatus = "TRAVEL_FUND";
        refundMethod = "TRAVEL_FUND";
        changeLog = `[Travel Fund] Airline issued Travel Fund / Credit Shell (Unpaid loan balance remains payable).${refundReference ? ` Ref: ${refundReference}.` : ""}${notes ? ` Remarks: ${notes}` : ""}`;
        successMessage = `Booking ${booking.referenceNumber} updated to Travel Fund.`;
      } else if (actionType === "NON_REFUNDABLE") {
        newStatus = "NON_REFUNDABLE";
        changeLog = `[Non-Cancellable] Airline confirmed ticket cannot be cleared (Unpaid loan balance remains payable).${notes ? ` Remarks: ${notes}` : ""}`;
        successMessage = `Booking ${booking.referenceNumber} marked Non-Cancellable (Loan Active).`;
      } else if (actionType === "COMPLETE_CLEARANCE" || actionType === "COMPLETE_REFUND") {
        if (["CANCELLED_CLEARED", "REFUNDED"].includes(booking.bookingStatus)) {
          return { error: "This cancelled loan balance has already been cleared." };
        }
        if (isNaN(refundAmount) || refundAmount <= 0) {
          return { error: "Please enter the loan balance amount to clear." };
        }
        if (booking.loan && refundAmount > booking.loan.totalAmountPayable) {
          return {
            error: `Cleared amount cannot exceed total ticket loan (₱${booking.loan.totalAmountPayable.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
          };
        }
        newStatus = "CANCELLED_CLEARED";
        finalRefundAmount = refundAmount;
        refundedAt = new Date();
        const isUnpaidLoan = booking.loan && booking.loan.remainingBalance > 0;
        refundMethod = isUnpaidLoan ? "LOAN_DEDUCTION" : "CASH_PAYOUT";

        changeLog = isUnpaidLoan
          ? `[Balance Cleared] Cashier cleared ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} from unpaid loan balance due to cancelled flight.${refundReference ? ` Ref: ${refundReference}.` : ""}${notes ? ` Remarks: ${notes}` : ""}`
          : `[Cancellation Settled] Cashier finalized cancellation clearance of ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} for already-paid loan.${refundReference ? ` Ref: ${refundReference}.` : ""}${notes ? ` Remarks: ${notes}` : ""}`;
        successMessage = isUnpaidLoan
          ? `₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared from ${memberName}'s unpaid loan balance.`
          : `Cancellation settlement of ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} recorded for ${memberName}.`;
      } else {
        return { error: "Invalid cancellation action." };
      }

      await db.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: newStatus,
            refundAmount: finalRefundAmount,
            refundMethod,
            refundReference: refundReference || booking.refundReference,
            refundedAt,
            remarks: notes ? `[${newStatus}] ${notes}` : booking.remarks,
          },
        });

        if (
          (actionType === "COMPLETE_CLEARANCE" || actionType === "COMPLETE_REFUND") &&
          booking.loan &&
          booking.loan.remainingBalance > 0
        ) {
          const newRemaining = Math.max(
            0,
            Math.round((booking.loan.remainingBalance - refundAmount) * 100) / 100
          );
          await tx.loan.update({
            where: { id: booking.loan.id },
            data: {
              remainingBalance: newRemaining,
              status: newRemaining <= 0 ? "FULLY_PAID" : booking.loan.status,
            },
          });
        }

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: cashierLabel,
          },
        });
      });

      await logAction(
        activeSession.id,
        "CLEARANCE",
        "BOOKING",
        `[${newStatus}] PNR "${booking.referenceNumber}" (${memberName}): ${changeLog}`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans", "payments"]);
      revalidatePath("/");
      revalidatePath("/bookings");
      revalidatePath("/payments");
      revalidatePath("/reports");

      return { success: true, message: successMessage };
    } catch (e) {
      console.error("handleCashierRefundAction error:", e);
      return { error: `Failed to process refund update: ${e.message || e}` };
    }
  }

  const strictInstallments = "no";

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-primary">Payments & OR Registry</h1>
          <p className="text-sm text-slate-500">
            Log official receipts for employee installment payments. Balances and loan statuses are updated in real-time.
          </p>
        </div>

        <PaymentsConsoleClient
          payments={payments}
          initialTab={initialTab}
          activeLoans={activeLoans}
          maxActiveFlights={maxActiveFlights}
          defaultPenaltyRate={defaultPenaltyRate}
          strictInstallments={strictInstallments}
          action={recordPayment}
          oldLoans={oldLoans}
          oldLoanAction={recordOldLoanPayment}
          pendingProofsCount={pendingProofsCount}
          refundBookings={refundBookingsRaw}
          refundAction={handleCashierRefundAction}
          cashierPaymentAccounts={cashierPaymentAccounts}
          savePaymentAccountsAction={saveCashierPaymentAccounts}
        />
      </div>
    </AppLayout>
  );
}
