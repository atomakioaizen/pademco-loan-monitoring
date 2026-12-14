import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const where =
      session.role === "VIEWER"
        ? { employeeId: session.employeeId || "__none__" }
        : {};

    const submissions = await db.paymentSubmission.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            fullName: true,
            office: { select: { name: true } },
          },
        },
        reviewedBy: { select: { id: true, name: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    // Enrich with linked specific Loan + Booking info so Cashier sees the exact flight being paid
    const loanIds = [...new Set(submissions.map((s) => s.loanId).filter(Boolean))];
    const linkedLoans =
      loanIds.length > 0
        ? await db.loan.findMany({
            where: { id: { in: loanIds } },
            select: {
              id: true,
              remainingBalance: true,
              totalAmountPayable: true,
              dueDate: true,
              status: true,
              booking: {
                select: {
                  referenceNumber: true,
                  destination: true,
                  travelDate: true,
                  airline: { select: { name: true } },
                },
              },
            },
          })
        : [];
    const loanMap = new Map(linkedLoans.map((l) => [l.id, l]));

    const enriched = submissions.map((s) => ({
      ...s,
      loanInfo: s.loanId ? loanMap.get(s.loanId) || null : null,
    }));

    return NextResponse.json({ success: true, submissions: enriched }, { status: 200 });
  } catch (err) {
    console.error("GET payment-submissions error:", err);
    return NextResponse.json({ error: "Failed to load payment submissions." }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await getSession();
  if (!session || session.role !== "VIEWER" || !session.employeeId) {
    return NextResponse.json({ error: "Only registered borrowers can submit payment proofs." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const paymentMethod = body.paymentMethod === "BANK_TRANSFER" ? "BANK_TRANSFER" : "GCASH";
    const loanId = body.loanId ? String(body.loanId).trim() : null;
    const oldLoanId = body.oldLoanId ? String(body.oldLoanId).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const proofImage = body.proofImage ? String(body.proofImage) : null;
    let referenceNumber = String(body.referenceNumber || "").trim();
    let amount = parseFloat(body.amount || "0");

    // Require screenshot OR reference number (supports zero-typing screenshot-only upload!)
    if (!proofImage && !referenceNumber) {
      return NextResponse.json(
        { error: "Please attach your GCash / Bank receipt screenshot." },
        { status: 400 }
      );
    }

    if (!referenceNumber) {
      const stamp = new Date().toISOString().slice(2, 16).replace(/[-:T]/g, "");
      referenceNumber = `${paymentMethod === "GCASH" ? "GCASH" : "BANK"}-IMG-${stamp}`;
    }

    if (proofImage && proofImage.length > 900_000) {
      return NextResponse.json(
        { error: "Screenshot image is too large. Please try a smaller photo." },
        { status: 400 }
      );
    }

    // If tied to a specific loan, validate ownership, prevent duplicate pending submission, and auto-fill exact amount if omitted
    if (loanId) {
      const loan = await db.loan.findUnique({
        where: { id: loanId },
        include: { booking: { select: { employeeId: true, referenceNumber: true, destination: true } } },
      });

      if (!loan || loan.booking?.employeeId !== session.employeeId) {
        return NextResponse.json({ error: "Selected loan account not found." }, { status: 404 });
      }
      if (loan.status === "FULLY_PAID" || loan.remainingBalance <= 0) {
        return NextResponse.json({ error: "This loan is already fully paid." }, { status: 400 });
      }

      const existingPending = await db.paymentSubmission.findFirst({
        where: { loanId, employeeId: session.employeeId, status: "PENDING" },
      });
      if (existingPending) {
        return NextResponse.json(
          { error: "You already have a pending payment screenshot awaiting Cashier verification for this flight." },
          { status: 400 }
        );
      }

      if (!amount || amount <= 0) {
        amount = loan.remainingBalance;
      }
    }

    if (!amount || amount <= 0) {
      return NextResponse.json({ error: "Invalid payment amount." }, { status: 400 });
    }

    const created = await db.paymentSubmission.create({
      data: {
        employeeId: session.employeeId,
        loanId,
        oldLoanId,
        amount,
        paymentMethod,
        referenceNumber,
        proofImage,
        notes,
        status: "PENDING",
      },
    });

    await logAction(
      session.id,
      "CREATE",
      "PAYMENT",
      `Borrower submitted ${paymentMethod} payment screenshot of ₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${loanId ? `Loan ${loanId}` : "account"} (${referenceNumber}).`
    );

    invalidateCacheTags(["payments", "dashboard"]);
    revalidatePath("/");
    revalidatePath("/payments");

    return NextResponse.json({ success: true, submission: created }, { status: 201 });
  } catch (err) {
    console.error("POST payment-submissions error:", err);
    return NextResponse.json({ error: "Failed to submit payment screenshot." }, { status: 500 });
  }
}

export async function PATCH(request) {
  const session = await getSession();
  if (!session || !["CASHIER", "ADMIN"].includes(session.role)) {
    return NextResponse.json({ error: "Only Cashiers or Admins can verify payment proofs." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || "").trim();
    const decision = body.decision === "REJECTED" ? "REJECTED" : "APPROVED";
    const receiptNumber = String(body.receiptNumber || "").trim();
    const reviewRemarks = body.reviewRemarks ? String(body.reviewRemarks).trim() : null;

    if (!id) {
      return NextResponse.json({ error: "Missing submission ID." }, { status: 400 });
    }

    const submission = await db.paymentSubmission.findUnique({
      where: { id },
      include: { employee: true },
    });

    if (!submission) {
      return NextResponse.json({ error: "Payment submission not found." }, { status: 404 });
    }

    if (submission.status !== "PENDING") {
      return NextResponse.json({ error: `Submission is already ${submission.status}.` }, { status: 400 });
    }

    if (decision === "APPROVED" && !receiptNumber) {
      return NextResponse.json({ error: "Please enter an Official Receipt (OR) Number to approve." }, { status: 400 });
    }

    await db.$transaction(async (tx) => {
      // Atomic guard: prevent concurrent double-approval of the same submission
      const claimed = await tx.paymentSubmission.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: decision,
          reviewedById: session.id,
          reviewedAt: new Date(),
          reviewRemarks:
            decision === "APPROVED"
              ? `Approved & Paid (OR# ${receiptNumber})${reviewRemarks ? ` — ${reviewRemarks}` : ""}`
              : reviewRemarks || "Receipt screenshot could not be verified.",
        },
      });
      if (claimed.count === 0) {
        throw new Error("This payment submission has already been processed.");
      }

      if (decision === "APPROVED") {
        // Post actual payment to regular Loan or OldLoan if linked
        if (submission.loanId) {
          const loan = await tx.loan.findUnique({
            where: { id: submission.loanId },
            include: { booking: { select: { ticketCost: true, referenceNumber: true } } },
          });
          if (!loan) throw new Error("Linked loan account not found.");
          if (loan.status === "FULLY_PAID" || loan.remainingBalance <= 0) {
            throw new Error("This loan account has already been settled.");
          }
          const existingOR = await tx.payment.findUnique({ where: { receiptNumber } });
          if (existingOR) throw new Error(`OR# ${receiptNumber} has already been used.`);

          const penaltyCollected = Math.max(
            0,
            Math.round((submission.amount - loan.remainingBalance) * 100) / 100
          );
          const newRemaining = Math.max(
            0,
            Math.round((loan.remainingBalance - submission.amount) * 100) / 100
          );

          await tx.payment.create({
            data: {
              loanId: loan.id,
              receiptNumber,
              amountPaid: submission.amount,
              penaltyAmount: penaltyCollected,
              ticketPurchased: loan.booking?.ticketCost || null,
              paymentDate: new Date(),
              paymentMethod: submission.paymentMethod,
              remarks: `Verified ${submission.paymentMethod} Screenshot${reviewRemarks ? ` | ${reviewRemarks}` : ""}`,
              cashierId: session.id,
            },
          });

          await tx.loan.update({
            where: { id: loan.id },
            data: {
              remainingBalance: newRemaining,
              status: newRemaining <= 0 ? "FULLY_PAID" : loan.status,
            },
          });
        } else if (submission.oldLoanId) {
          const oldLoan = await tx.oldLoan.findUnique({ where: { id: submission.oldLoanId } });
          if (oldLoan) {
            if ((oldLoan.unpaidBalance || 0) <= 0) {
              throw new Error("This prior loan record has already been settled.");
            }
            const existingOR = await tx.oldLoanPayment.findFirst({ where: { receiptNumber } });
            if (existingOR) throw new Error(`OR# ${receiptNumber} has already been used.`);

            const newPaidTotal = Math.round(((oldLoan.paidTotal || 0) + submission.amount) * 100) / 100;
            const newUnpaidBalance = Math.max(0, Math.round(((oldLoan.unpaidBalance || 0) - submission.amount) * 100) / 100);

            await tx.oldLoanPayment.create({
              data: {
                oldLoanId: oldLoan.id,
                amount: submission.amount,
                paymentType: newUnpaidBalance <= 0 ? "FULL" : "PARTIAL",
                receiptNumber,
                remarks: `Verified ${submission.paymentMethod} Screenshot${reviewRemarks ? ` | ${reviewRemarks}` : ""}`,
                paidById: session.id,
              },
            });

            await tx.oldLoan.update({
              where: { id: oldLoan.id },
              data: { paidTotal: newPaidTotal, unpaidBalance: newUnpaidBalance },
            });
          }
        }
      }
    });

    await logAction(
      session.id,
      decision === "APPROVED" ? "PAYMENT" : "UPDATE",
      "PAYMENT",
      `${decision === "APPROVED" ? "Approved" : "Rejected"} ${submission.paymentMethod} screenshot from ${submission.employee?.fullName || "Borrower"} (₱${submission.amount})${receiptNumber ? ` under OR# ${receiptNumber}` : ""}.`
    );

    invalidateCacheTags(["dashboard", "loans", "payments", "bookings", "old-loans", "bookkeeper"]);
    revalidatePath("/");
    revalidatePath("/payments");
    revalidatePath("/bookings");
    revalidatePath("/reports");
    revalidatePath("/commissions");

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("PATCH payment-submissions error:", err);
    return NextResponse.json({ error: err.message || "Failed to update payment submission." }, { status: 500 });
  }
}
