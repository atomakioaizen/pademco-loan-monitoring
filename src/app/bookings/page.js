import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getCachedBookingsPageData, invalidateCacheTags } from "@/lib/cachedData";
import { logAction } from "@/lib/audit";
import { calculateBusinessDaysDueDate } from "@/lib/dates";
import { isSamePersonName } from "@/lib/nameMatching";
import AppLayout from "@/components/AppLayout";
import BookingsTabsClient from "./BookingsTabsClient";
import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Booking & Loan Management - PADEMCO",
};

export default async function BookingsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "AGENT" && session.role !== "ADMIN") redirect("/");

  const resolvedSearchParams = await searchParams;
  const rawTab = String(resolvedSearchParams?.tab || "").toLowerCase();

  // Fetch cached bookings page data (only unpaid oldLoans + lean fields, 30s TTL)
  const {
    settingsList,
    employees,
    activeBookings,
    airlines,
    bookings,
    oldLoans,
    oldLoanRequests,
    ticketRequests,
    agents,
  } = await getCachedBookingsPageData();

  const myPendingRequestsCount = ticketRequests.filter((r) =>
    session.role === "ADMIN"
      ? r.status === "ASSIGNED" || r.status === "OPEN_POOL"
      : (r.status === "ASSIGNED" && r.assignedAgentId === session.id) || r.status === "OPEN_POOL"
  ).length;

  let initialTab = "FORM";
  if (rawTab === "requests" || (!rawTab && myPendingRequestsCount > 0)) {
    initialTab = "REQUESTS";
  } else if (rawTab === "ledger") {
    initialTab = "LEDGER";
  }

  const settings = settingsList.reduce((acc, curr) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});
  const dynamicServiceFee = parseFloat(settings.service_fee || "500.00");
  const dynamicInterestRate = parseFloat(settings.interest_rate || "1.00");
  const dynamicRebookingFee = parseFloat(settings.rebooking_fee || "200.00");
  const dynamicMaxFlights = parseInt(settings.max_active_flights || "4");

  const flightCountMap = activeBookings.reduce((acc, curr) => {
    acc[curr.employeeId] = (acc[curr.employeeId] || 0) + curr.flightCount;
    return acc;
  }, {});

  const oldLoanMap = oldLoans.reduce((acc, curr) => {
    if (curr.unpaidBalance > 0) {
      if (!acc[curr.employeeId]) {
        acc[curr.employeeId] = {
          totalOldLoans: 0,
          totalUnpaidBalance: 0,
          dateSince: curr.ticketDate || curr.dateSince,
        };
      }
      acc[curr.employeeId].totalOldLoans += 1;
      acc[curr.employeeId].totalUnpaidBalance += curr.unpaidBalance;
    }
    return acc;
  }, {});

  const requestMap = oldLoanRequests.reduce((acc, curr) => {
    acc[curr.employeeId] = curr;
    return acc;
  }, {});

  // Server Action to Create Booking & Automated Loan
  async function createBookingAndLoan(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      throw new Error("Unauthorized");
    }

    const employeeId = formData.get("employeeId");
    const airlineId = formData.get("airlineId");
    const referenceNumber = formData.get("referenceNumber")?.trim();
    const tripType = formData.get("tripType") || "ONE_WAY";
    const flightCount = (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? 2 : 1;

    let destination = formData.get("destination")?.trim() || "";
    const returnDestination = formData.get("returnDestination")?.trim();
    if (tripType === "ROUND_TRIP" && returnDestination) {
      destination = `${destination} (RT: ${returnDestination})`;
    } else if (tripType === "CONNECTING" && returnDestination) {
      destination = `${destination} (via ${returnDestination})`;
    }

    const travelDateStr = formData.get("travelDate");
    const ticketCost = parseFloat(formData.get("ticketCost") || "0");
    const remarks = formData.get("remarks")?.trim();

    // Separate departure dates & times for One-Way, Round-Trip & Connecting
    const outboundTime = formData.get("outboundTime") || null;
    const returnDateStr = formData.get("returnDate") || null;
    const returnDate = returnDateStr && (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? new Date(returnDateStr) : null;
    const returnTime = (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? (formData.get("returnTime") || null) : null;

    // Dynamic policies loaded from database
    const settingsList = await db.systemSetting.findMany();
    const settings = settingsList.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
    const serviceFee = parseFloat(formData.get("serviceFee") || "0");
    const baseInterestRate = parseFloat(settings.interest_rate || "1.00");
    const maxActiveFlights = parseInt(settings.max_active_flights || "4");

    const passengerName = formData.get("passengerName")?.trim() || null;
    const passengerRelationship = formData.get("passengerRelationship")?.trim() || null;
    const ticketRequestId = formData.get("ticketRequestId")?.trim() || null;

    const interestType = "PERCENT";
    const termMonths = 1;
    const interestRate = 0; // 0% initial interest during first month

    const checkNumber = null;
    const baggageFee = parseFloat(formData.get("baggageFee") || "0");
    const insuranceFee = 0;

    if (!employeeId || !airlineId || !referenceNumber || !destination || !travelDateStr || ticketCost <= 0) {
      return { error: "Please enter all required booking fields." };
    }

    try {
      // 1. Enforce Employee Limit Constraint: Max active outstanding flights limit (Clean-slate 0-balance/0-credit policy — legacy Old Loans do not lock new bookings)
      const activeBookings = await db.booking.findMany({
        where: {
          employeeId,
          loan: {
            status: { not: "FULLY_PAID" }
          }
        },
        select: { flightCount: true }
      });

      const totalOutstandingFlights = activeBookings.reduce((sum, b) => sum + b.flightCount, 0);

      if (totalOutstandingFlights + flightCount > maxActiveFlights) {
        return {
          error: `Booking blocked. Employee has reached the maximum capacity of ${maxActiveFlights} active outstanding flight loans. (Current active flights: ${totalOutstandingFlights}/${maxActiveFlights}. Attempted booking: +${flightCount} flights). Settle payments first to restore capacity.`
        };
      }

      // Check duplicate Booking Reference
      const duplicateRef = await db.booking.findUnique({
        where: { referenceNumber },
      });

      if (duplicateRef) {
        return { error: "A booking with this Reference Number already exists." };
      }

      // Compute Loan figures: Total Fare (ticketCost) is the final loan principal.
      // Cooperative Markup (serviceFee) and Baggage Charge (baggageFee) are declared breakdowns inside Total Fare, NOT added on top.
      const principalAmount = ticketCost;
      const interestAmount = principalAmount * (interestRate / 100);
      const totalAmountPayable = principalAmount + interestAmount;
      const monthlyInstallment = totalAmountPayable / termMonths;
      const remainingBalance = totalAmountPayable;

      // Loan Start Date & Due Date (agent-configurable; defaults to today and +30 business days)
      const loanStartDateStr = formData.get("loanStartDate")?.trim();
      const dueDateStr = formData.get("dueDate")?.trim();
      const loanStartDate = loanStartDateStr ? new Date(`${loanStartDateStr}T00:00:00`) : new Date();
      const dueDate = dueDateStr
        ? new Date(`${dueDateStr}T00:00:00`)
        : calculateBusinessDaysDueDate(loanStartDate, 30);

      const travelDate = new Date(travelDateStr);

      // Perform atomic database transaction
      await db.$transaction(async (tx) => {
        const booking = await tx.booking.create({
          data: {
            referenceNumber,
            employeeId,
            airlineId,
            destination,
            travelDate,
            outboundTime,
            returnDate,
            returnTime,
            ticketCost,
            serviceFee,
            checkNumber: null,
            baggageFee,
            insuranceFee: 0,
            tripType,
            flightCount,
            remarks,
            bookedById: session.id, // Assign booking to active agent/user
            passengerName,
            passengerRelationship,
          },
        });

        const loan = await tx.loan.create({
          data: {
            bookingId: booking.id,
            principalAmount,
            interestType,
            interestRate,
            interestAmount,
            totalAmountPayable,
            monthlyInstallment,
            remainingBalance,
            status: "ACTIVE",
            dueDate,
            createdAt: loanStartDate,
          },
        });

        if (ticketRequestId) {
          await tx.ticketRequest.updateMany({
            where: { id: ticketRequestId, status: { in: ["ASSIGNED", "OPEN_POOL"] } },
            data: {
              status: "BOOKED",
              bookingId: booking.id,
              ...(session.role === "AGENT" ? { assignedAgentId: session.id } : {}),
            },
          });
        }

        await logAction(
          session.id,
          "CREATE",
          "BOOKING",
          `Created flight booking ref "${booking.referenceNumber}" (${tripType}) and generated linked loan ID "${loan.id}" for employee${ticketRequestId ? ` (fulfilled Ticket Request ID: ${ticketRequestId})` : ""}`
        );
      });

    } catch (e) {
      console.error(e);
      return { error: `Failed to save booking and auto-generate loan: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans", "ticket-requests"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/bookings");
  }

  // Server Action to Cancel/Delete Booking & Loan
  async function cancelBooking(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      throw new Error("Unauthorized");
    }

    const id = formData.get("id");
    if (!id) return;

    try {
      const booking = await db.booking.findUnique({
        where: { id },
        include: { loan: true },
      });

      if (!booking) return { error: "Booking record not found." };
      
      // Prevent deleting booking if payments have been made on the loan
      if (booking.loan) {
        const paymentCount = await db.payment.count({
          where: { loanId: booking.loan.id },
        });

        if (paymentCount > 0) {
          return {
            error: "Cannot cancel booking. Active payments have already been recorded against this loan.",
          };
        }
      }

      await db.booking.update({
        where: { id },
        data: { isArchived: true }
      });

      await logAction(
        session.id,
        "DELETE",
        "BOOKING",
        `Archived booking reference "${booking.referenceNumber}" and soft-deleted automatic loan`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to archive booking." };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/bookings");
  }

  // Server Action to Restore soft-deleted/archived Booking
  async function restoreBooking(id) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      throw new Error("Unauthorized");
    }

    if (!id) return;

    try {
      const booking = await db.booking.findUnique({
        where: { id },
      });

      if (!booking) return { error: "Booking record not found." };

      await db.booking.update({
        where: { id },
        data: { isArchived: false }
      });

      await logAction(
        session.id,
        "UPDATE",
        "BOOKING",
        `Restored archived booking reference "${booking.referenceNumber}"`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to restore booking." };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/bookings");
  }

  // Server Action to Edit/Rebook Booking & Recalculate Loan
  async function updateBookingAndLoan(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      throw new Error("Unauthorized");
    }

    const bookingId = formData.get("bookingId");
    const airlineId = formData.get("airlineId");
    const destination = formData.get("destination")?.trim();
    const travelDateStr = formData.get("travelDate");
    const ticketCost = parseFloat(formData.get("ticketCost") || "0");
    const remarks = formData.get("remarks")?.trim();
    const tripType = formData.get("tripType") || "ONE_WAY";
    const flightCount = (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? 2 : 1;

    // Separate outbound & inbound times and return date
    const outboundTime = formData.get("outboundTime") || null;
    const returnDateStr = formData.get("returnDate") || null;
    const returnDate = returnDateStr && (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? new Date(returnDateStr) : null;
    const returnTime = (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? (formData.get("returnTime") || null) : null;

    // Dynamic policies loaded from database
    const settingsList = await db.systemSetting.findMany();
    const settings = settingsList.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
    const serviceFee = parseFloat(settings.service_fee || "500.00");
    const defaultRebookingFee = parseFloat(settings.rebooking_fee || "200.00");
    const rebookType = formData.get("rebookType") || "VOLUNTARY"; // "VOLUNTARY" | "INVOLUNTARY"
    const rebookingFeeRaw = formData.get("rebookingFee");
    const rebookingFee =
      rebookType === "INVOLUNTARY"
        ? 0
        : rebookingFeeRaw !== null && rebookingFeeRaw !== ""
        ? Math.max(0, parseFloat(rebookingFeeRaw) || 0)
        : defaultRebookingFee;
    const baseInterestRate = parseFloat(settings.interest_rate || "1.00");
    const maxActiveFlights = parseInt(settings.max_active_flights || "4");

    if (!bookingId || !airlineId || !destination || !travelDateStr || ticketCost <= 0) {
      return { error: "Please enter all required flight details." };
    }

    try {
      const oldBooking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { loan: { include: { payments: true } }, airline: true },
      });

      if (!oldBooking) return { error: "Booking record not found." };
      const oldLoan = oldBooking.loan;

      // 0. Date Validation: Prevent rebooking if the flight date is in the past
      const travelDateObj = new Date(oldBooking.travelDate);
      const returnDateObj = oldBooking.returnDate ? new Date(oldBooking.returnDate) : null;
      const targetDate = returnDateObj && returnDateObj > travelDateObj ? returnDateObj : travelDateObj;
      if (targetDate < new Date()) {
        return { error: "Rebooking blocked. This flight is already completed." };
      }

      // 1. Enforce Employee Limit Constraint: Max active outstanding flights limit
      const flightCountDiff = flightCount - oldBooking.flightCount;
      if (flightCountDiff > 0) {
        const activeBookings = await db.booking.findMany({
          where: {
            employeeId: oldBooking.employeeId,
            id: { not: bookingId },
            loan: {
              status: { not: "FULLY_PAID" }
            }
          },
          select: { flightCount: true }
        });
        const totalOutstandingFlights = activeBookings.reduce((sum, b) => sum + b.flightCount, 0);

        if (totalOutstandingFlights + flightCount > maxActiveFlights) {
          return {
            error: `Rebooking blocked. Trip type upgrade to ${tripType} exceeds maximum ${maxActiveFlights} outstanding flights capacity (Current outstanding: ${totalOutstandingFlights + oldBooking.flightCount}/${maxActiveFlights}).`
          };
        }
      }

      // 2. Build the change log history text
      const oldOutboundTime = oldBooking.outboundTime || "";
      const oldReturnDateStr = oldBooking.returnDate ? new Date(oldBooking.returnDate).toISOString().substring(0, 10) : "";
      const newReturnDateStr = returnDateStr && (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? returnDateStr : "";
      const oldReturnTime = oldBooking.returnTime || "";

      const changes = [];
      if (destination !== oldBooking.destination) {
        changes.push(`Destination: "${oldBooking.destination}" -> "${destination}"`);
      }
      if (travelDateStr !== new Date(oldBooking.travelDate).toISOString().substring(0, 10)) {
        changes.push(`Travel Date: ${new Date(oldBooking.travelDate).toISOString().substring(0, 10)} -> ${travelDateStr}`);
      }
      if (outboundTime !== oldOutboundTime) {
        changes.push(`Outbound Time: "${oldOutboundTime || 'None'}" -> "${outboundTime || 'None'}"`);
      }
      if (newReturnDateStr !== oldReturnDateStr) {
        changes.push(`Return Date: "${oldReturnDateStr || 'None'}" -> "${newReturnDateStr || 'None'}"`);
      }
      if (returnTime !== oldReturnTime) {
        changes.push(`Return Time: "${oldReturnTime || 'None'}" -> "${returnTime || 'None'}"`);
      }
      if (ticketCost !== oldBooking.ticketCost) {
        changes.push(`Cost: ₱${oldBooking.ticketCost.toLocaleString()} -> ₱${ticketCost.toLocaleString()}`);
      }
      if (tripType !== oldBooking.tripType) {
        changes.push(`Trip Type: ${oldBooking.tripType} -> ${tripType}`);
      }
      if (airlineId !== oldBooking.airlineId) {
        const newAirline = await db.airline.findUnique({ where: { id: airlineId } });
        changes.push(`Airline: "${oldBooking.airline.name}" -> "${newAirline ? newAirline.name : 'Unknown'}"`);
      }
      
      // Note rebook type and fee applied
      changes.push(
        `Rebook Type: ${rebookType === "INVOLUNTARY" ? "Involuntary / Airline Disruption (Fee Waived)" : "Voluntary"} | Rebooking Fee: ₱${rebookingFee.toFixed(2)}`
      );

      const changeLogSummary = changes.length > 0
        ? `Rebooked flight details modified: ${changes.join("; ")}`
        : "Rebooked flight: details re-confirmed with no changes.";

      // 3. Recalculate loan totals using Total Fare rule (+ Co-op rebooking fee if Voluntary)
      const newPrincipal = ticketCost + rebookingFee;
      const interestRate = 0;
      const newInterest = 0;
      const newTotalPayable = newPrincipal;
      const newMonthlyInstallment = newTotalPayable;

      // Calculate total payments made already on this loan
      const totalPaymentsMade = oldLoan
        ? oldLoan.payments.reduce((sum, p) => sum + p.amountPaid, 0)
        : 0;

      const newRemainingBalance = Math.max(0, newTotalPayable - totalPaymentsMade - (oldBooking.refundAmount || 0));
      const newStatus = newRemainingBalance <= 0 ? "FULLY_PAID" : "ACTIVE";

      // 4. Update in database transaction
      await db.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            airlineId,
            destination,
            travelDate: new Date(travelDateStr),
            outboundTime,
            returnDate,
            returnTime,
            ticketCost,
            tripType,
            flightCount,
            bookingStatus: "REBOOKED",
            remarks: remarks || oldBooking.remarks,
          }
        });

        if (oldLoan) {
          await tx.loan.update({
            where: { id: oldLoan.id },
            data: {
              principalAmount: newPrincipal,
              interestRate,
              interestAmount: newInterest,
              totalAmountPayable: newTotalPayable,
              monthlyInstallment: newMonthlyInstallment,
              remainingBalance: newRemainingBalance,
              status: newStatus,
            }
          });
        }

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog: changeLogSummary,
            updatedBy: session.username || "Administrator"
          }
        });

        await logAction(
          session.id,
          "UPDATE",
          "BOOKING",
          `Rebooked flight ref "${oldBooking.referenceNumber}": ${changeLogSummary}`
        );
      });

    } catch (e) {
      console.error(e);
      return { error: `Failed to update rebooking details and recalculate loan: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/bookings");
  }

  // Server Action to Request Old Loan booking override approval
  async function requestOldLoanApprovalAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      throw new Error("Unauthorized");
    }

    const employeeId = formData.get("employeeId");
    if (!employeeId) return { error: "Employee ID is required." };

    try {
      await db.oldLoanRequest.upsert({
        where: { employeeId },
        update: {
          status: "PENDING",
          requestedById: session.id,
          remarks: null,
          reviewedById: null,
          reviewedAt: null,
        },
        create: {
          employeeId,
          requestedById: session.id,
          status: "PENDING",
        },
      });

      await logAction(
        session.id,
        "CREATE",
        "BOOKING",
        `Requested override approval for borrower old loans lock (Employee ID: ${employeeId}).`
      );

      invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/bookings");
      return { success: true };
    } catch (e) {
      console.error(e);
      return { error: "Failed to submit approval request." };
    }
  }

  // Server Action for Real-Life VIA.com Cancellation & Refund Lifecycle
  async function processBookingRefund(formData) {
    "use server";
    const session = await getSession();
    if (!session || !["AGENT", "ADMIN", "CASHIER"].includes(session.role)) {
      return { error: "Unauthorized. Only Agents, Cashiers, or Admins can process flight refunds." };
    }

    const bookingId = formData.get("bookingId");
    const actionType = formData.get("actionType"); // "REQUEST_REFUND" | "TRAVEL_FUND" | "NON_REFUNDABLE" | "COMPLETE_REFUND"
    const refundAmount = Math.max(0, parseFloat(formData.get("refundAmount") || "0"));
    const refundReference = formData.get("refundReference")?.trim() || null;
    const refundNotes = formData.get("refundNotes")?.trim() || "";

    if (!bookingId || !actionType) {
      return { error: "Missing booking ID or refund action." };
    }

    try {
      const booking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { loan: true, employee: true },
      });

      if (!booking) return { error: "Booking record not found." };

      let newStatus = booking.bookingStatus || "CONFIRMED";
      let refundMethod = booking.refundMethod || null;
      let finalRefundAmount = booking.refundAmount || 0;
      let refundedAt = booking.refundedAt || null;
      let changeLog = "";

      if (actionType === "REQUEST_REFUND") {
        newStatus = "REFUND_PENDING";
        changeLog = `Flight cancelled in VIA.com — Airline Refund Requested (Pending VIA release).${refundReference ? ` Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`;
      } else if (actionType === "TRAVEL_FUND") {
        newStatus = "TRAVEL_FUND";
        refundMethod = "TRAVEL_FUND";
        changeLog = `Flight converted to Airline Travel Fund / Credit Shell (Passenger retains credit; PADEMCO loan remains payable).${refundReference ? ` Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`;
      } else if (actionType === "NON_REFUNDABLE") {
        newStatus = "NON_REFUNDABLE";
        changeLog = `Flight marked Non-Refundable / No-Show (Zero airline refund; PADEMCO loan remains payable).${refundNotes ? ` Notes: ${refundNotes}` : ""}`;
      } else if (actionType === "COMPLETE_REFUND") {
        if (refundAmount <= 0) {
          return { error: "Please enter the actual refund amount released by VIA.com / Airline." };
        }
        newStatus = "REFUNDED";
        finalRefundAmount = refundAmount;
        refundedAt = new Date();
        const isUnpaidLoan = booking.loan && booking.loan.remainingBalance > 0;
        refundMethod = isUnpaidLoan ? "LOAN_DEDUCTION" : "CASH_PAYOUT";

        changeLog = isUnpaidLoan
          ? `VIA Refund Completed: ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} deducted from unpaid loan balance.${refundReference ? ` VIA Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`
          : `VIA Refund Completed: ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} Cash Refund Payout released to borrower.${refundReference ? ` Voucher/Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`;
      } else {
        return { error: "Invalid refund action type." };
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
            remarks: refundNotes
              ? `${booking.remarks ? booking.remarks + " | " : ""}[${newStatus}] ${refundNotes}`
              : booking.remarks,
          },
        });

        // If VIA released an actual refund and the loan is still unpaid, deduct it from remainingBalance!
        if (actionType === "COMPLETE_REFUND" && booking.loan && booking.loan.remainingBalance > 0) {
          const newRemaining = Math.max(0, Math.round((booking.loan.remainingBalance - refundAmount) * 100) / 100);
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
            updatedBy: session.name || session.username || "Staff",
          },
        });

        await logAction(
          session.id,
          "UPDATE",
          "BOOKING",
          `[${newStatus}] Booking ref "${booking.referenceNumber}" (${booking.employee?.fullName || ""}): ${changeLog}`
        );
      });
    } catch (e) {
      console.error("Refund processing error:", e);
      return { error: `Failed to process refund update: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/bookings");
    return { success: true };
  }

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-primary">Booking & Loan Accounts</h1>
          <p className="text-sm text-slate-500">
            Select an employee, enter flight details, and the system will automatically create a loan with calculated interest.
          </p>
        </div>

        <BookingsTabsClient
          bookings={bookings}
          airlines={airlines}
          session={session}
          maxActiveFlights={dynamicMaxFlights}
          cancelBookingAction={cancelBooking}
          updateBookingAction={updateBookingAndLoan}
          processRefundAction={processBookingRefund}
          employees={employees.map((emp) => {
            const oldLoan = oldLoanMap[emp.id];
            const hasOldLoanByName =
              !oldLoan &&
              oldLoans.some(
                (ol) =>
                  ol.unpaidBalance > 0 &&
                  (isSamePersonName(emp.fullName, ol.payeeName) ||
                    isSamePersonName(emp.fullName, ol.employee?.fullName))
              );
            const req = requestMap[emp.id];
            return {
              ...emp,
              outstandingFlights: flightCountMap[emp.id] || 0,
              hasOldLoan: !!oldLoan || hasOldLoanByName,
              oldLoanDetails: oldLoan ? {
                totalOldLoans: oldLoan.totalOldLoans,
                estimatedAmount: oldLoan.totalUnpaidBalance,
                dateSince: oldLoan.dateSince,
              } : null,
              oldLoanRequestStatus: req ? req.status : "NONE",
              oldLoanRequestRemarks: req ? req.remarks : null,
            };
          })}
          settings={{ service_fee: dynamicServiceFee, interest_rate: dynamicInterestRate, max_active_flights: dynamicMaxFlights, rebooking_fee: dynamicRebookingFee }}
          createBookingAction={createBookingAndLoan}
          requestOldLoanApprovalAction={requestOldLoanApprovalAction}
          ticketRequests={ticketRequests}
          agents={agents}
          initialTab={initialTab}
        />
      </div>
    </AppLayout>
  );
}
