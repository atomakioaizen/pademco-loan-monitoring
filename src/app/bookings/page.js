import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getCachedBookingsPageData, invalidateCacheTags } from "@/lib/cachedData";
import { logAction } from "@/lib/audit";
import { saveDeletedSnapshot } from "@/lib/recoverySnapshot";
import { addCalendarMonths } from "@/lib/dates";
import { isSamePersonName } from "@/lib/nameMatching";
import { buildRebookQuoteMap, getRebookQuoteKey, parseRebookQuoteRecord } from "@/lib/rebookQuote";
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
  if (!["AGENT", "ADMIN", "DEVELOPER"].includes(session.role)) redirect("/");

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

  const actionableStatuses = ["ASSIGNED", "QUOTED", "PRICE_ACCEPTED"];
  const myPendingRequestsCount = ticketRequests.filter((r) =>
    session.role === "ADMIN"
      ? [...actionableStatuses, "OPEN_POOL"].includes(r.status)
      : (actionableStatuses.includes(r.status) && r.assignedAgentId === session.id) || r.status === "OPEN_POOL"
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
  const rebookQuotesMap = buildRebookQuoteMap(settingsList);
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
    const rawAirlineId = formData.get("airlineId")?.trim() || "";
    const customAirlineName = formData.get("customAirlineName")?.trim() || "";
    const referenceNumber = formData.get("referenceNumber")?.trim();
    const tripType = formData.get("tripType") || "ONE_WAY";
    const flightCount = (tripType === "ROUND_TRIP" || tripType === "CONNECTING") ? 2 : 1;

    const rawDestination = formData.get("destination")?.trim() || "";
    const customDestination = formData.get("customDestination")?.trim() || "";
    let destination = rawDestination === "__CUSTOM__" ? customDestination : rawDestination;
    const rawReturnDest = formData.get("returnDestination")?.trim() || "";
    const customReturnDest = formData.get("customReturnDestination")?.trim() || "";
    const returnDestination = rawReturnDest === "__CUSTOM__" ? customReturnDest : rawReturnDest;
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
    const rawServiceFee = String(formData.get("serviceFee") ?? "").trim();
    const rawBaggageFee = String(formData.get("baggageFee") ?? "").trim();
    if (rawServiceFee === "" || rawBaggageFee === "") {
      return {
        error: "Cooperative Markup and Baggage Charge must be declared before creating a booking (enter 0 if none).",
      };
    }

    const serviceFee = parseFloat(rawServiceFee);
    const baggageFee = parseFloat(rawBaggageFee);
    if (isNaN(serviceFee) || serviceFee < 0 || isNaN(baggageFee) || baggageFee < 0) {
      return {
        error: "Cooperative Markup and Baggage Charge must be valid non-negative amounts (0 or greater).",
      };
    }

    const baseInterestRate = parseFloat(settings.interest_rate || "1.00");
    const maxActiveFlights = parseInt(settings.max_active_flights || "4");

    const passengerName = formData.get("passengerName")?.trim() || null;
    const passengerRelationship = formData.get("passengerRelationship")?.trim() || null;
    const ticketRequestId = formData.get("ticketRequestId")?.trim() || null;

    const interestType = "PERCENT";
    const termMonths = 1;
    // Lock Admin's monthly late penalty rate (e.g. 1%, 2%) on the Loan record;
    // initial interestAmount remains 0 during the 1st month — penalty accrues only after Due Date.
    const lockedPenaltyRate = !isNaN(baseInterestRate) && baseInterestRate >= 0 ? baseInterestRate : 1.0;

    if (!employeeId || (!rawAirlineId || (rawAirlineId === "__CUSTOM__" && !customAirlineName)) || !referenceNumber || !destination || !travelDateStr || ticketCost <= 0) {
      return { error: "Please enter all required booking fields." };
    }

    if (serviceFee + baggageFee > ticketCost) {
      return {
        error: "Declared Cooperative Markup + Baggage Charge cannot exceed Total Fare / Final Loan.",
      };
    }

    try {
      // 1. Enforce Employee Limit Constraint: Max active outstanding flights limit (exclude archived bookings)
      const activeBookings = await db.booking.findMany({
        where: {
          employeeId,
          isArchived: false,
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
      // Cooperative Markup (serviceFee) and Baggage Charge (baggageFee) are mandatory declared breakdowns inside Total Fare, NOT added on top.
      const principalAmount = ticketCost;
      const interestAmount = 0; // 0% upfront interest; Admin late penalty % applies every 1 month past Payment Due Date
      const totalAmountPayable = principalAmount;
      const monthlyInstallment = totalAmountPayable / termMonths;
      const remainingBalance = totalAmountPayable;

      // Automatic Payment Due Date: ALWAYS exactly 1 calendar month after Loan Start Date
      const loanStartDateStr = formData.get("loanStartDate")?.trim();
      const loanStartDate = loanStartDateStr ? new Date(`${loanStartDateStr}T00:00:00`) : new Date();
      const dueDate = addCalendarMonths(loanStartDate, 1);

      const travelDate = new Date(travelDateStr);

      // Perform atomic database transaction
      const createdResult = await db.$transaction(async (tx) => {
        let resolvedAirlineId = rawAirlineId;
        if (rawAirlineId === "__CUSTOM__") {
          const existingAir = await tx.airline.findFirst({
            where: { name: { equals: customAirlineName, mode: "insensitive" } },
          });
          if (existingAir) {
            resolvedAirlineId = existingAir.id;
          } else {
            const newAir = await tx.airline.create({ data: { name: customAirlineName } });
            resolvedAirlineId = newAir.id;
          }
        }

        const empRec = await tx.employee.findUnique({
          where: { id: employeeId },
          select: { fullName: true },
        });

        const booking = await tx.booking.create({
          data: {
            referenceNumber,
            employeeId,
            airlineId: resolvedAirlineId,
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
            bookedById: session.id, // Assign booking to active agent/admin
            passengerName,
            passengerRelationship,
          },
        });

        const loan = await tx.loan.create({
          data: {
            bookingId: booking.id,
            principalAmount,
            interestType,
            interestRate: lockedPenaltyRate,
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
            where: { id: ticketRequestId, status: { in: ["PRICE_ACCEPTED", "QUOTED", "ASSIGNED", "OPEN_POOL"] } },
            data: {
              status: "BOOKED",
              bookingId: booking.id,
              ...(session.role === "AGENT" ? { assignedAgentId: session.id } : {}),
            },
          });
        }

        return { booking, loan, empName: empRec?.fullName || "Member" };
      });

      await logAction(
        session.id,
        "BOOKING",
        "BOOKING",
        `Booked flight PNR "${createdResult.booking.referenceNumber}" (${tripType}) for ${createdResult.empName} — ${destination} | Total Loan: ₱${ticketCost.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Markup: ₱${serviceFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}, Baggage: ₱${baggageFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}, Penalty: ${lockedPenaltyRate}%/mo)${session.role === "ADMIN" ? " [Backup Booking by Admin]" : ""}${ticketRequestId ? " (from Ticket Request)" : " (Walk-in)"}`
      );

    } catch (e) {
      console.error(e);
      return { error: `Failed to save booking and auto-generate loan: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans", "ticket-requests"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
    revalidatePath("/reports");
    revalidatePath("/commissions");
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
        include: { loan: true, employee: true, airline: true },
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

      // Save snapshot to Developer Recovery Vault before archiving
      await saveDeletedSnapshot({
        entityType: "BOOKING",
        entityId: booking.id,
        label: `PNR ${booking.referenceNumber} — ${booking.employee?.fullName || "Borrower"} (${booking.destination})`,
        payload: booking,
        session,
        reason: "Booking archived from Bookings & Loans ledger",
      });

      await db.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id },
          data: { isArchived: true }
        });

        await tx.ticketRequest.updateMany({
          where: { bookingId: id },
          data: { bookingId: null, status: "CANCELLED" },
        });
      });

      await logAction(
        session.id,
        "ARCHIVE",
        "BOOKING",
        `Archived booking PNR "${booking.referenceNumber}" and cancelled linked unpaid loan.`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to archive booking." };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans", "ticket-requests"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
    revalidatePath("/reports");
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
        "RESTORE",
        "BOOKING",
        `Restored archived booking PNR "${booking.referenceNumber}".`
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

      // 0. Date Validation: Allow rebooking if flight is upcoming/today OR currently in CANCELLED / REBOOK lifecycle
      const isCancelledOrRebookFlow = [
        "CANCELLED",
        "REBOOK_REQUESTED",
        "REBOOK_QUOTED",
        "REBOOK_ACCEPTED",
      ].includes(oldBooking.bookingStatus);
      const travelDateObj = new Date(oldBooking.travelDate);
      const returnDateObj = oldBooking.returnDate ? new Date(oldBooking.returnDate) : null;
      const targetDate = returnDateObj && returnDateObj > travelDateObj ? returnDateObj : travelDateObj;
      const targetDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      if (!isCancelledOrRebookFlow && targetDay < todayStart) {
        return { error: "Rebooking blocked. This flight date has already passed (Flight Completed)." };
      }

      // 1. Enforce Employee Limit Constraint: Max active outstanding flights limit (exclude archived bookings)
      const flightCountDiff = flightCount - oldBooking.flightCount;
      if (flightCountDiff > 0) {
        const activeBookings = await db.booking.findMany({
          where: {
            employeeId: oldBooking.employeeId,
            isArchived: false,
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
      // Preserve locked Admin late penalty rate on the loan
      const newPrincipal = ticketCost + rebookingFee;
      const preservedPenaltyRate =
        oldLoan?.interestRate && oldLoan.interestRate > 0 ? oldLoan.interestRate : baseInterestRate;
      const newInterest = 0;
      const newTotalPayable = newPrincipal;
      const newMonthlyInstallment = newTotalPayable;

      // Calculate total payments made already on this loan
      const totalPaymentsMade = oldLoan
        ? oldLoan.payments.reduce((sum, p) => sum + p.amountPaid, 0)
        : 0;

      const newRemainingBalance = Math.max(0, Math.round((newTotalPayable - totalPaymentsMade - (oldBooking.refundAmount || 0)) * 100) / 100);
      const dueDateObj = oldLoan?.dueDate ? new Date(oldLoan.dueDate) : null;
      const dueDay = dueDateObj
        ? new Date(dueDateObj.getFullYear(), dueDateObj.getMonth(), dueDateObj.getDate())
        : null;
      const isPastDue = Boolean(dueDay && dueDay < todayStart);
      const newStatus = newRemainingBalance <= 0 ? "FULLY_PAID" : isPastDue ? "OVERDUE" : "ACTIVE";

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
              interestRate: preservedPenaltyRate,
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
            updatedBy: session.name || session.username || "Administrator"
          }
        });

        await tx.systemSetting.deleteMany({
          where: { key: getRebookQuoteKey(bookingId) },
        });
      });

      await logAction(
        session.id,
        "REBOOK",
        "BOOKING",
        `Rebooked flight PNR "${oldBooking.referenceNumber}": ${changeLogSummary}`
      );

    } catch (e) {
      console.error(e);
      return { error: `Failed to update rebooking details and recalculate loan: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans", "settings"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
    revalidatePath("/reports");
    revalidatePath("/commissions");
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

  // Server Action: Agent / Admin marks an upcoming flight as CANCELLED
  // Once CANCELLED, the Loaner sees options to Request Rebook (→ Agent) or Request Refund (→ Cashier approval)
  async function markFlightCancelled(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      return { error: "Unauthorized. Only Booking Agents or Admins can mark a flight as Cancelled." };
    }

    const bookingId = String(formData.get("bookingId") || "").trim();
    const cancelSource = String(formData.get("cancelSource") || "AIRLINE_CANCELLED").trim();
    const cancelReason = String(formData.get("cancelReason") || "").trim();

    if (!bookingId) return { error: "Missing booking ID." };
    if (!cancelReason) {
      return { error: "Please enter a brief cancellation reason so the member is properly informed." };
    }

    try {
      const booking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { employee: { select: { fullName: true } }, loan: true },
      });

      if (!booking || booking.isArchived) {
        return { error: "Booking record not found." };
      }

      if (!["CONFIRMED", "REBOOKED"].includes(booking.bookingStatus || "CONFIRMED")) {
        return {
          error: `This flight cannot be cancelled because its current status is ${(booking.bookingStatus || "").replace("_", " ")}.`,
        };
      }

      // Block cancelling flights whose travel date has already strictly passed
      const travelDateObj = new Date(booking.travelDate);
      const returnDateObj = booking.returnDate ? new Date(booking.returnDate) : null;
      const targetDate = returnDateObj && returnDateObj > travelDateObj ? returnDateObj : travelDateObj;
      const targetDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      if (targetDay < todayStart) {
        return { error: "Cannot cancel this flight — its travel date has already passed (Flight Completed)." };
      }

      const sourceLabel =
        cancelSource === "PASSENGER_REQUESTED"
          ? "Passenger Requested Cancellation (Voluntary)"
          : "Airline Cancelled Flight (Involuntary)";

      const changeLog = `[Flight Cancelled] ${sourceLabel} — ${cancelReason}. Member notified to choose Request Rebook or Cancel Loan & Clear Balance.`;

      const rawStaffName = session.name || session.username || "Staff";
      const roleTag = session.role === "ADMIN" ? "(Admin)" : "(Agent)";
      const staffLabel = rawStaffName.toLowerCase().includes(roleTag.toLowerCase())
        ? rawStaffName
        : `${rawStaffName} ${roleTag}`;

      await db.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "CANCELLED",
            remarks: `[CANCELLED] ${sourceLabel}: ${cancelReason}`,
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: staffLabel,
          },
        });
      });

      await logAction(
        session.id,
        "CANCEL_FLIGHT",
        "BOOKING",
        `Marked flight PNR "${booking.referenceNumber}" (${booking.employee?.fullName || "Member"} — ${booking.destination}) as CANCELLED. ${sourceLabel}: ${cancelReason}`
      );
    } catch (e) {
      console.error("markFlightCancelled error:", e);
      return { error: `Failed to cancel flight: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "loans", "payments", "settings"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
    revalidatePath("/reports");
    return { success: true };
  }

  // Server Action: Agent / Admin offers 1–3 replacement flights for a cancelled / rebook-requested flight
  // (Supports initial offer AND Update Price re-confirmation, preserving full BookingHistory!)
  async function sendRebookOfferAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      return { error: "Unauthorized. Only Booking Agents or Admins can send replacement flight offers." };
    }

    const bookingId = String(formData.get("bookingId") || "").trim();
    const optionsJson = String(formData.get("optionsJson") || "").trim();
    if (!bookingId || !optionsJson) {
      return { error: "Please provide at least one replacement flight option." };
    }

    let parsedOptions;
    try {
      const rawArr = JSON.parse(optionsJson);
      const parsed = parseRebookQuoteRecord({ options: rawArr });
      parsedOptions = parsed?.options || [];
    } catch {
      return { error: "Invalid replacement flight options format." };
    }

    if (parsedOptions.length === 0) {
      return { error: "Please enter Airline, New Travel Date, and Final Price for at least one replacement flight option." };
    }

    try {
      const booking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { employee: { select: { fullName: true } } },
      });
      if (!booking || booking.isArchived) {
        return { error: "Booking record not found." };
      }

      const allowedStatuses = ["CANCELLED", "REBOOK_REQUESTED", "REBOOK_QUOTED", "REBOOK_ACCEPTED"];
      if (!allowedStatuses.includes(booking.bookingStatus || "CONFIRMED")) {
        return { error: "Replacement flight offers can only be sent for cancelled or rebook-requested flights." };
      }

      const isPriceUpdate =
        booking.bookingStatus === "REBOOK_QUOTED" || booking.bookingStatus === "REBOOK_ACCEPTED";
      const rawStaffName = session.name || session.username || "Staff";
      const roleTag = session.role === "ADMIN" ? "(Admin)" : "(Agent)";
      const staffLabel = rawStaffName.toLowerCase().includes(roleTag.toLowerCase())
        ? rawStaffName
        : `${rawStaffName} ${roleTag}`;
      const lowestPrice = Math.min(
        ...parsedOptions.map((o) => o.price + (o.rebookType === "INVOLUNTARY" ? 0 : o.rebookingFee || 0))
      );

      const quotePayload = {
        options: parsedOptions,
        acceptedOption: null,
        quotedBy: staffLabel,
        quotedAt: new Date().toISOString(),
        acceptedAt: null,
      };

      const summaryList = parsedOptions
        .map((o, i) => {
          const total = o.price + (o.rebookType === "INVOLUNTARY" ? 0 : o.rebookingFee || 0);
          return `Opt ${i + 1}: ${o.airline} (${o.travelDate}${o.departFlight ? ` • ${o.departFlight}` : ""}) — ₱${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
        })
        .join("; ");

      const changeLog = isPriceUpdate
        ? `[Replacement Offer Updated] Updated replacement flight fare/options sent back to member for re-confirmation: ${summaryList}`
        : `[Replacement Flight Offered] Sent ${parsedOptions.length} replacement flight option(s) starting at ₱${lowestPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })} for member confirmation: ${summaryList}`;

      await db.$transaction(async (tx) => {
        await tx.systemSetting.upsert({
          where: { key: getRebookQuoteKey(bookingId) },
          update: { value: JSON.stringify(quotePayload) },
          create: { key: getRebookQuoteKey(bookingId), value: JSON.stringify(quotePayload) },
        });

        await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "REBOOK_QUOTED",
            remarks: `[REBOOK OFFER] ${summaryList}`,
          },
        });

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: staffLabel,
          },
        });
      });

      await logAction(
        session.id,
        "REBOOK_OFFER",
        "BOOKING",
        `Sent ${parsedOptions.length} replacement flight offer(s) for cancelled PNR "${booking.referenceNumber}" (${booking.employee?.fullName || "Member"}): ${summaryList}`
      );
    } catch (e) {
      console.error("sendRebookOfferAction error:", e);
      return { error: `Failed to send replacement flight offer: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "loans", "settings"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    return { success: true };
  }

  // Server Action: Booking Agent / Admin reviews Member's "Cancel Loan & Clear Balance" request
  // - APPROVE: Immediately clears unpaid balance (Full ₱0.00 default, or Partial if airline fee applies),
  //            restores member's Max Flight Count when balance hits ₱0.00, and routes to Cashier Cancelled Loans (View-Only).
  // - DECLINE: Returns flight to CANCELLED so Agent can call member and offer replacement flights (Rebook).
  async function reviewLoanCancellationAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "AGENT" && session.role !== "ADMIN")) {
      return { error: "Unauthorized. Only Booking Agents or Admins can approve or decline loan cancellation requests." };
    }

    const bookingId = String(formData.get("bookingId") || "").trim();
    const decision = String(formData.get("decision") || "").trim().toUpperCase(); // "APPROVE" | "DECLINE"
    const clearanceMode = String(formData.get("clearanceMode") || "FULL").trim().toUpperCase(); // "FULL" | "PARTIAL"
    const partialClearAmount = Math.max(0, parseFloat(formData.get("clearAmount") || "0"));
    const referenceNo = String(formData.get("referenceNo") || "").trim() || null;
    const notes = String(formData.get("notes") || "").trim();

    if (!bookingId || !["APPROVE", "DECLINE"].includes(decision)) {
      return { error: "Missing booking ID or decision." };
    }

    try {
      const booking = await db.booking.findUnique({
        where: { id: bookingId },
        include: { loan: true, employee: { select: { fullName: true } } },
      });
      if (!booking || booking.isArchived) {
        return { error: "Booking record not found." };
      }

      const validPendingStatuses = [
        "CANCEL_CLEAR_REQUESTED",
        "CANCEL_CLEAR_APPROVED",
        "REFUND_REQUESTED",
        "REFUND_PENDING",
        "REFUND_APPROVED",
      ];
      if (!validPendingStatuses.includes(booking.bookingStatus)) {
        return { error: "This booking does not have a pending loan cancellation request." };
      }

      const rawStaffName = session.name || session.username || "Staff";
      const roleTag = session.role === "ADMIN" ? "(Admin)" : "(Agent)";
      const staffLabel = rawStaffName.toLowerCase().includes(roleTag.toLowerCase())
        ? rawStaffName
        : `${rawStaffName} ${roleTag}`;
      const memberName = booking.employee?.fullName || "Member";

      if (decision === "DECLINE") {
        if (!notes) {
          return { error: "Please provide a reason for declining so the member knows you will call for rebooking." };
        }

        const changeLog = `[Cancellation Declined] ${staffLabel} declined loan cancellation: ${notes}. Flight kept Cancelled for rebooking coordination.`;

        await db.$transaction(async (tx) => {
          await tx.booking.update({
            where: { id: bookingId },
            data: {
              bookingStatus: "CANCELLED",
              remarks: `[CANCEL DECLINED] ${notes}`,
            },
          });

          await tx.bookingHistory.create({
            data: {
              bookingId,
              changeLog,
              updatedBy: staffLabel,
            },
          });
        });

        await logAction(
          session.id,
          "CLEARANCE_DECLINED",
          "BOOKING",
          `Declined loan cancellation request for PNR "${booking.referenceNumber}" (${memberName}): ${notes}. Returned to Cancelled for manual call & rebooking.`
        );

        invalidateCacheTags(["bookings", "dashboard", "loans", "payments", "settings"]);
        revalidateTag("bookings", { expire: 0 });
        revalidateTag("dashboard", { expire: 0 });
        revalidatePath("/");
        revalidatePath("/bookings");
        revalidatePath("/payments");
        return {
          success: true,
          message: `Loan cancellation request declined. Call ${memberName} to arrange a replacement flight.`,
        };
      }

      // decision === "APPROVE"
      const currentRemaining = Number(booking.loan?.remainingBalance ?? 0);
      let amountToClear = currentRemaining;

      if (clearanceMode === "PARTIAL") {
        if (isNaN(partialClearAmount) || partialClearAmount <= 0) {
          return { error: "Please enter the net amount waived/cleared by the airline." };
        }
        if (currentRemaining > 0 && partialClearAmount > currentRemaining) {
          return {
            error: `Cleared amount cannot exceed current unpaid balance (₱${currentRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
          };
        }
        amountToClear = partialClearAmount;
      } else if (currentRemaining <= 0) {
        amountToClear = Number(booking.loan?.principalAmount ?? booking.ticketCost ?? 0);
      }

      const newRemaining =
        currentRemaining > 0
          ? Math.max(0, Math.round((currentRemaining - amountToClear) * 100) / 100)
          : 0;
      const isFullClear = newRemaining <= 0;

      const changeLog = isFullClear
        ? `[Loan Cancelled & Cleared] Approved by ${staffLabel} — ₱${amountToClear.toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared from unpaid balance (Remaining: ₱0.00). Flight slot restored & logged in Cashier Cancelled Loans (View-Only).${referenceNo ? ` Ref: ${referenceNo}.` : ""}${notes ? ` Remarks: ${notes}` : ""}`
        : `[Partial Cancellation Cleared] Approved by ${staffLabel} — ₱${amountToClear.toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared from unpaid balance (Remaining airline fee: ₱${newRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}). Logged in Cashier Cancelled Loans.${referenceNo ? ` Ref: ${referenceNo}.` : ""}${notes ? ` Remarks: ${notes}` : ""}`;

      await db.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            bookingStatus: "CANCELLED_CLEARED",
            refundAmount: amountToClear,
            refundMethod: currentRemaining > 0 ? "LOAN_DEDUCTION" : "CASH_PAYOUT",
            refundReference: referenceNo || booking.refundReference,
            refundedAt: new Date(),
            remarks: notes
              ? `[CANCELLED & CLEARED] ${notes}`
              : `[CANCELLED & CLEARED] Approved by ${staffLabel}`,
          },
        });

        if (booking.loan && currentRemaining > 0) {
          await tx.loan.update({
            where: { id: booking.loan.id },
            data: {
              remainingBalance: newRemaining,
              status: isFullClear ? "FULLY_PAID" : booking.loan.status,
            },
          });
        }

        await tx.bookingHistory.create({
          data: {
            bookingId,
            changeLog,
            updatedBy: staffLabel,
          },
        });

        await tx.systemSetting.deleteMany({
          where: { key: getRebookQuoteKey(bookingId) },
        });
      });

      await logAction(
        session.id,
        "CLEARANCE_APPROVED",
        "BOOKING",
        `Approved loan cancellation for PNR "${booking.referenceNumber}" (${memberName}) — Cleared ₱${amountToClear.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Remaining: ₱${newRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}). Logged for Cashier viewing.`
      );

      invalidateCacheTags(["bookings", "dashboard", "loans", "payments", "settings"]);
      revalidateTag("bookings", { expire: 0 });
      revalidateTag("dashboard", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/bookings");
      revalidatePath("/payments");
      revalidatePath("/reports");
      revalidatePath("/commissions");

      return {
        success: true,
        message: isFullClear
          ? `Loan cancellation approved. ₱${amountToClear.toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared to ₱0.00, flight slot restored for ${memberName}, and logged in Cashier's Cancelled Loans (View-Only).`
          : `Partial cancellation approved. ₱${amountToClear.toLocaleString("en-US", { minimumFractionDigits: 2 })} cleared (₱${newRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })} airline fee remains payable).`,
      };
    } catch (e) {
      console.error("reviewLoanCancellationAction error:", e);
      return { error: `Failed to review loan cancellation: ${e.message || e}` };
    }
  }

  // Server Action for Real-Life Cancellation & Refund Lifecycle (Legacy / Admin fallback)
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
        if (booking.bookingStatus === "REFUNDED") {
          return { error: "This booking has already been marked as Refunded." };
        }
        if (refundAmount <= 0) {
          return { error: "Please enter the actual refund amount released by the airline." };
        }
        if (booking.loan && refundAmount > booking.loan.totalAmountPayable) {
          return {
            error: `Refund amount cannot exceed the total loan payable (₱${booking.loan.totalAmountPayable.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
          };
        }
        newStatus = "REFUNDED";
        finalRefundAmount = refundAmount;
        refundedAt = new Date();
        const isUnpaidLoan = booking.loan && booking.loan.remainingBalance > 0;
        refundMethod = isUnpaidLoan ? "LOAN_DEDUCTION" : "CASH_PAYOUT";

        changeLog = isUnpaidLoan
          ? `Airline Refund Completed: ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} deducted from unpaid loan balance.${refundReference ? ` Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`
          : `Airline Refund Completed: ₱${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} Cash Refund Payout released to borrower.${refundReference ? ` Voucher/Ref: ${refundReference}.` : ""}${refundNotes ? ` Notes: ${refundNotes}` : ""}`;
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
      });

      await logAction(
        session.id,
        "REFUND",
        "BOOKING",
        `[${newStatus}] Booking PNR "${booking.referenceNumber}" (${booking.employee?.fullName || "Member"}): ${changeLog}`
      );
    } catch (e) {
      console.error("Refund processing error:", e);
      return { error: `Failed to process refund update: ${e.message || e}` };
    }

    invalidateCacheTags(["bookings", "dashboard", "bookkeeper", "loans"]);
    revalidateTag("bookings", { expire: 0 });
    revalidateTag("dashboard", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
    revalidatePath("/reports");
    revalidatePath("/commissions");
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
          rebookQuotesMap={rebookQuotesMap}
          airlines={airlines}
          session={session}
          maxActiveFlights={dynamicMaxFlights}
          cancelBookingAction={cancelBooking}
          cancelFlightAction={markFlightCancelled}
          sendRebookOfferAction={sendRebookOfferAction}
          reviewLoanCancellationAction={reviewLoanCancellationAction}
          updateBookingAction={updateBookingAndLoan}
          processRefundAction={processBookingRefund}
          employees={employees.map((emp) => ({
            ...emp,
            outstandingFlights: flightCountMap[emp.id] || 0,
            hasOldLoan: false,
            oldLoanDetails: null,
            oldLoanRequestStatus: "NONE",
            oldLoanRequestRemarks: null,
          }))}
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
