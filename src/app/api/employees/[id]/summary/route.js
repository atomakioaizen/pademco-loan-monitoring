import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const session = await getSession();
  if (!session || session.role === "VIEWER") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const resolvedParams = await context.params;
    const id = resolvedParams?.id;
    if (!id) {
      return NextResponse.json({ error: "Missing employee ID" }, { status: 400 });
    }

    const canViewPriorLoans = ["BOOKKEEPER", "CASHIER"].includes(session.role);

    const [employee, bookings, oldLoans] = await Promise.all([
      db.employee.findUnique({
        where: { id },
        select: {
          id: true,
          employeeId: true,
          fullName: true,
          position: true,
          contactNumber: true,
          email: true,
          status: true,
          office: { select: { id: true, name: true } },
        },
      }),
      db.booking.findMany({
        where: { employeeId: id, isArchived: false },
        select: {
          id: true,
          referenceNumber: true,
          destination: true,
          travelDate: true,
          tripType: true,
          ticketCost: true,
          bookingStatus: true,
          refundAmount: true,
          airline: { select: { name: true } },
          loan: {
            select: {
              id: true,
              principalAmount: true,
              remainingBalance: true,
              dueDate: true,
              status: true,
              payments: {
                select: { id: true, receiptNumber: true, amountPaid: true, paymentDate: true, paymentMethod: true },
                orderBy: { paymentDate: "desc" },
                take: 5,
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      canViewPriorLoans
        ? db.oldLoan.findMany({
            where: { employeeId: id, unpaidBalance: { gt: 0 } },
            select: {
              id: true,
              ticketDate: true,
              totalTicketAmount: true,
              paidTotal: true,
              unpaidBalance: true,
              remarks: true,
            },
            orderBy: { unpaidBalance: "desc" },
            take: 25,
          })
        : Promise.resolve([]),
    ]);

    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const totalActiveLoanBalance = bookings.reduce(
      (sum, b) => sum + (b.loan?.remainingBalance || 0),
      0
    );
    const totalUnpaidOldLoans = oldLoans.reduce(
      (sum, ol) => sum + (ol.unpaidBalance || 0),
      0
    );

    return NextResponse.json(
      {
        success: true,
        employee,
        bookings,
        oldLoans,
        summary: {
          activeBookingsCount: bookings.filter((b) => b.loan && b.loan.status !== "FULLY_PAID").length,
          totalActiveLoanBalance,
          unpaidOldLoansCount: oldLoans.length,
          totalUnpaidOldLoans,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET employee summary error:", err);
    return NextResponse.json({ error: "Failed to load borrower summary." }, { status: 500 });
  }
}
