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

    return NextResponse.json({ success: true, submissions }, { status: 200 });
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
    const amount = parseFloat(body.amount || "0");
    const paymentMethod = body.paymentMethod === "BANK_TRANSFER" ? "BANK_TRANSFER" : "GCASH";
    const referenceNumber = String(body.referenceNumber || "").trim();
    const loanId = body.loanId ? String(body.loanId).trim() : null;
    const oldLoanId = body.oldLoanId ? String(body.oldLoanId).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const proofImage = body.proofImage ? String(body.proofImage) : null;

    if (!amount || amount <= 0 || !referenceNumber) {
      return NextResponse.json({ error: "Please enter a valid Amount and GCash / Bank Reference Number." }, { status: 400 });
    }

    if (proofImage && proofImage.length > 600_000) {
      return NextResponse.json({ error: "Proof image is too large. Please upload a smaller screenshot." }, { status: 400 });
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
      `Borrower submitted ${paymentMethod} payment proof of ₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Ref: ${referenceNumber}).`
    );

    return NextResponse.json({ success: true, submission: created }, { status: 201 });
  } catch (err) {
    console.error("POST payment-submissions error:", err);
    return NextResponse.json({ error: "Failed to submit payment proof." }, { status: 500 });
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
      if (decision === "APPROVED") {
        // Post actual payment to regular Loan or OldLoan if linked
        if (submission.loanId) {
          const loan = await tx.loan.findUnique({ where: { id: submission.loanId } });
          if (loan) {
            const existingOR = await tx.payment.findUnique({ where: { receiptNumber } });
            if (existingOR) throw new Error(`OR# ${receiptNumber} has already been used.`);

            await tx.payment.create({
              data: {
                loanId: loan.id,
                receiptNumber,
                amountPaid: submission.amount,
                penaltyAmount: 0,
                paymentDate: new Date(),
                paymentMethod: submission.paymentMethod,
                remarks: `${submission.paymentMethod} Ref: ${submission.referenceNumber}${reviewRemarks ? ` | ${reviewRemarks}` : ""}`,
                cashierId: session.id,
              },
            });

            const newRemaining = Math.max(0, Math.round((loan.remainingBalance - submission.amount) * 100) / 100);
            await tx.loan.update({
              where: { id: loan.id },
              data: {
                remainingBalance: newRemaining,
                status: newRemaining <= 0 ? "FULLY_PAID" : loan.status,
              },
            });
          }
        } else if (submission.oldLoanId) {
          const oldLoan = await tx.oldLoan.findUnique({ where: { id: submission.oldLoanId } });
          if (oldLoan) {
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
                remarks: `${submission.paymentMethod} Ref: ${submission.referenceNumber}${reviewRemarks ? ` | ${reviewRemarks}` : ""}`,
                paidById: session.id,
              },
            });

            await tx.oldLoan.update({
              where: { id: oldLoan.id },
              data: {
                paidTotal: newPaidTotal,
                unpaidBalance: newUnpaidBalance,
                orNumber: receiptNumber,
                paymentDateStr: new Date().toISOString().split("T")[0],
              },
            });
          }
        }
      }

      await tx.paymentSubmission.update({
        where: { id },
        data: {
          status: decision,
          reviewedById: session.id,
          reviewedAt: new Date(),
          reviewRemarks: decision === "APPROVED"
            ? `OR# ${receiptNumber}${reviewRemarks ? ` | ${reviewRemarks}` : ""}`
            : reviewRemarks || "Rejected by Cashier",
        },
      });
    });

    await logAction(
      session.id,
      "PAYMENT",
      "PAYMENT",
      `${decision} borrower ${submission.paymentMethod} submission of ₱${submission.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${submission.employee?.fullName || "Borrower"}${receiptNumber ? ` (OR# ${receiptNumber})` : ""}.`
    );

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "old-loans", "loans"]);
    revalidatePath("/payments");
    revalidatePath("/");

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("PATCH payment-submissions error:", err);
    return NextResponse.json({ error: err.message || "Failed to update payment submission." }, { status: 400 });
  }
}
