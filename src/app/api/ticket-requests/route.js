import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";
import { parseQuotedOptions } from "@/lib/quoteOptions";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

function generateRequestCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `REQ-${y}${m}${d}-${rand}`;
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    if (session.role === "VIEWER") {
      if (!session.employeeId) {
        return NextResponse.json({ success: true, requests: [] }, { status: 200 });
      }
      const requests = await db.ticketRequest.findMany({
        where: { employeeId: session.employeeId },
        include: {
          employee: { select: { id: true, employeeId: true, fullName: true, birthDate: true, contactNumber: true, office: { select: { name: true } } } },
          assignedAgent: { select: { id: true, name: true, username: true } },
          booking: {
            select: {
              id: true,
              referenceNumber: true,
              ticketCost: true,
              travelDate: true,
              airline: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      return NextResponse.json({ success: true, requests }, { status: 200 });
    }

    if (!["AGENT", "ADMIN", "MANAGER"].includes(session.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [requests, agents] = await Promise.all([
      db.ticketRequest.findMany({
        include: {
          employee: {
            select: {
              id: true,
              employeeId: true,
              fullName: true,
              birthDate: true,
              contactNumber: true,
              email: true,
              office: { select: { name: true } },
            },
          },
          assignedAgent: { select: { id: true, name: true, username: true } },
          booking: {
            select: {
              id: true,
              referenceNumber: true,
              ticketCost: true,
              travelDate: true,
              airline: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      db.user.findMany({
        where: { role: "AGENT", status: "APPROVED" },
        select: { id: true, name: true, username: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);

    return NextResponse.json({ success: true, requests, agents }, { status: 200 });
  } catch (err) {
    console.error("GET /api/ticket-requests error:", err);
    return NextResponse.json({ error: "Failed to load ticket requests." }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await getSession();
  if (!session || session.role !== "VIEWER" || !session.employeeId) {
    return NextResponse.json({ error: "Only logged-in loaners can submit flight ticket requests." }, { status: 403 });
  }

  try {
    const body = await request.json();

    const employee = await db.employee.findUnique({
      where: { id: session.employeeId },
      include: { office: { select: { name: true } } },
    });

    if (!employee) {
      return NextResponse.json({ error: "Employee profile not found." }, { status: 404 });
    }
    if (employee.status === "INACTIVE") {
      return NextResponse.json(
        { error: "Your profile is INACTIVE / archived. You cannot submit new flight ticket requests." },
        { status: 403 }
      );
    }

    const tripType = ["ONE_WAY", "ROUND_TRIP", "CONNECTING"].includes(body.tripType) ? body.tripType : "ONE_WAY";
    const flightCount = tripType === "ONE_WAY" ? 1 : 2;
    const isForRelative = Boolean(body.isForRelative);

    const departDateStr = String(body.departDate || "").trim();
    const departRoute = String(body.departRoute || "").trim();
    const departTimePref = String(body.departTimePref || "").trim();
    const departAirlinePref = String(body.departAirlinePref || "Any / Cheapest").trim();
    const departBaggage = String(body.departBaggage || "Hand-Carry Only (7kg)").trim();

    const returnDateStr = String(body.returnDate || "").trim();
    const returnRoute = String(body.returnRoute || "").trim();
    const returnTimePref = String(body.returnTimePref || "").trim();
    const returnAirlinePref = String(body.returnAirlinePref || departAirlinePref || "Any / Cheapest").trim();
    const returnBaggage = String(body.returnBaggage || departBaggage || "Hand-Carry Only (7kg)").trim();

    const passengerName = isForRelative ? String(body.passengerName || "").trim() : null;
    const passengerBirthDate = isForRelative ? String(body.passengerBirthDate || "").trim() : null;
    const passengerContact = isForRelative ? String(body.passengerContact || "").trim() : null;
    const passengerRelationship = isForRelative ? String(body.passengerRelationship || "").trim() : null;

    const birthDateInput = String(body.birthDate || employee.birthDate || "").trim() || null;
    const contactInput = String(body.contactNumber || employee.contactNumber || "").trim() || null;
    const remarks = String(body.remarks || "").trim() || null;

    if (!departDateStr || !departRoute || !departTimePref) {
      return NextResponse.json(
        { error: "Please fill in Departure Date, Route, and Preferred Time." },
        { status: 400 }
      );
    }

    if ((tripType === "ROUND_TRIP" || tripType === "CONNECTING") && (!returnDateStr || !returnRoute || !returnTimePref)) {
      return NextResponse.json(
        { error: "Please fill in Return / Connecting Date, Route, and Preferred Time." },
        { status: 400 }
      );
    }

    if (isForRelative && (!passengerName || !passengerBirthDate || !passengerRelationship)) {
      return NextResponse.json(
        { error: "Please fill in Passenger Full Name, Birthdate, and Relationship for relative/non-member tickets." },
        { status: 400 }
      );
    }

    if (!isForRelative && !birthDateInput) {
      return NextResponse.json(
        { error: "Please enter your Birthdate (required by airlines for booking)." },
        { status: 400 }
      );
    }

    const departDate = new Date(`${departDateStr}T00:00:00`);
    const returnDate = returnDateStr && tripType !== "ONE_WAY" ? new Date(`${returnDateStr}T00:00:00`) : null;
    if (isNaN(departDate.getTime())) {
      return NextResponse.json({ error: "Invalid departure date." }, { status: 400 });
    }
    if (returnDate && isNaN(returnDate.getTime())) {
      return NextResponse.json({ error: "Invalid return date." }, { status: 400 });
    }
    if (returnDate && returnDate < departDate) {
      return NextResponse.json({ error: "Return date cannot be earlier than departure date." }, { status: 400 });
    }

    // Load global Max Active Flights + current borrower active booked loans (pending quote requests do NOT consume active flight loan limits)
    const [settingsList, activeBookings, latestBooking] = await Promise.all([
      db.systemSetting.findMany({ where: { key: "max_active_flights" } }),
      db.booking.findMany({
        where: {
          employeeId: employee.id,
          isArchived: false,
          loan: { status: { not: "FULLY_PAID" } },
        },
        select: { flightCount: true, loan: { select: { remainingBalance: true } } },
      }),
      db.booking.findFirst({
        where: { employeeId: employee.id, isArchived: false },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);

    const maxActiveFlights = parseInt(settingsList[0]?.value || "4");
    const activeBookedFlights = activeBookings.reduce((s, b) => s + (b.flightCount || 1), 0);
    const outstandingBalance = activeBookings.reduce((s, b) => s + (b.loan?.remainingBalance || 0), 0);

    if (activeBookedFlights + flightCount > maxActiveFlights) {
      return NextResponse.json(
        {
          error: `Max flight loan limit reached (${activeBookedFlights}/${maxActiveFlights} active flights). This ${tripType.replace("_", "-")} request requires ${flightCount} flight(s). Please settle an active flight loan first.`,
        },
        { status: 400 }
      );
    }

    // Atomic Transaction: update missing profile DOB/contact + Auto Round-Robin Agent Assignment + Create TicketRequest
    const created = await db.$transaction(async (tx) => {
      // Save missing birthDate or placeholder contactNumber back to Employee profile so future requests auto-fill!
      const profilePatch = {};
      if (!employee.birthDate && birthDateInput) profilePatch.birthDate = birthDateInput;
      if ((!employee.contactNumber || employee.contactNumber === "N/A") && contactInput) {
        profilePatch.contactNumber = contactInput;
      }
      if (Object.keys(profilePatch).length > 0) {
        await tx.employee.update({
          where: { id: employee.id },
          data: profilePatch,
        });
      }

      // Auto Round-Robin (Salitan 50/50) across all approved Booking Agents
      const activeAgents = await tx.user.findMany({
        where: { role: "AGENT", status: "APPROVED" },
        select: { id: true, name: true, username: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });

      let assignedAgent = null;
      if (activeAgents.length > 0) {
        const lastSetting = await tx.systemSetting.findUnique({
          where: { key: "round_robin_last_agent_id" },
        });
        const lastIdx = lastSetting
          ? activeAgents.findIndex((a) => a.id === lastSetting.value)
          : -1;
        const nextIdx = (lastIdx + 1) % activeAgents.length;
        assignedAgent = activeAgents[nextIdx];

        await tx.systemSetting.upsert({
          where: { key: "round_robin_last_agent_id" },
          update: { value: assignedAgent.id },
          create: { key: "round_robin_last_agent_id", value: assignedAgent.id },
        });
      }

      const requestCode = generateRequestCode();
      const rec = await tx.ticketRequest.create({
        data: {
          requestCode,
          employeeId: employee.id,
          contactNumber: contactInput,
          birthDate: birthDateInput,
          isForRelative,
          passengerName,
          passengerBirthDate,
          passengerContact,
          passengerRelationship,
          tripType,
          flightCount,
          departDate,
          departRoute,
          departTimePref,
          departAirlinePref,
          departBaggage,
          returnDate,
          returnRoute: tripType === "ONE_WAY" ? null : returnRoute,
          returnTimePref: tripType === "ONE_WAY" ? null : returnTimePref,
          returnAirlinePref: tripType === "ONE_WAY" ? null : returnAirlinePref,
          returnBaggage: tripType === "ONE_WAY" ? null : returnBaggage,
          remarks,
          activeFlightsAtReq: activeBookedFlights,
          outstandingBalAtReq: Math.round(outstandingBalance * 100) / 100,
          lastBookingDateAtReq: latestBooking?.createdAt || null,
          status: assignedAgent ? "ASSIGNED" : "OPEN_POOL",
          assignedAgentId: assignedAgent?.id || null,
          assignedAt: assignedAgent ? new Date() : null,
        },
        include: {
          employee: { select: { id: true, employeeId: true, fullName: true, birthDate: true, contactNumber: true, office: { select: { name: true } } } },
          assignedAgent: { select: { id: true, name: true, username: true } },
        },
      });

      await logAction(
        session.id,
        "CREATE",
        "TICKET_REQUEST",
        `Loaner ${employee.fullName} submitted ${requestCode} (${tripType}, ${departRoute})${assignedAgent ? ` — auto-assigned via Round-Robin to ${assignedAgent.name}` : " — placed in Open Pool"}.`
      );

      return rec;
    });

    invalidateCacheTags(["bookings", "dashboard", "ticket-requests"]);
    revalidatePath("/");
    revalidatePath("/bookings");

    return NextResponse.json({ success: true, request: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/ticket-requests error:", err);
    return NextResponse.json({ error: "Failed to submit flight ticket request." }, { status: 500 });
  }
}

export async function PATCH(request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || "").trim();
    const action = String(body.action || "").toUpperCase(); // SEND_QUOTE | ACCEPT_QUOTE | REJECT_QUOTE | CANCEL | RELEASE | PASS | CLAIM | DECLINE
    const targetAgentId = body.targetAgentId ? String(body.targetAgentId).trim() : null;
    const declineReason = String(body.declineReason || "").trim();
    const quotedAmount = parseFloat(body.quotedAmount || "0");
    const quoteNotes = String(body.quoteNotes || "").trim() || null;
    const confirmedDepartAirline = String(body.departAirlinePref || "").trim();
    const confirmedDepartTime = String(body.departTimePref || "").trim();
    const confirmedReturnAirline = String(body.returnAirlinePref || "").trim();
    const confirmedReturnTime = String(body.returnTimePref || "").trim();
    const rawQuotedOptions = Array.isArray(body.quotedOptions) ? body.quotedOptions : null;
    const selectedOptionId = body.selectedOptionId ? String(body.selectedOptionId).trim() : null;

    if (!id || !action) {
      return NextResponse.json({ error: "Missing request ID or action." }, { status: 400 });
    }

    const existing = await db.ticketRequest.findUnique({
      where: { id },
      include: { employee: { select: { fullName: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: "Ticket request not found." }, { status: 404 });
    }

    if (["BOOKED", "DECLINED", "CANCELLED"].includes(existing.status)) {
      return NextResponse.json(
        { error: `Cannot modify ticket request — it is already ${existing.status}.` },
        { status: 400 }
      );
    }

    if (action === "SEND_QUOTE") {
      const isAssignedAgent = session.role === "AGENT" && existing.assignedAgentId === session.id;
      if (!isAssignedAgent && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Only the assigned Booking Agent or Admin can send flight quotes." }, { status: 403 });
      }
      if (!["ASSIGNED", "QUOTED", "PRICE_ACCEPTED"].includes(existing.status)) {
        return NextResponse.json({ error: `Cannot send quote when status is ${existing.status}.` }, { status: 400 });
      }
      const isPriceUpdate = existing.status === "PRICE_ACCEPTED";

      // Normalize 1 to 3 real VIA.com flight options (backwards-compatible with single-option payload)
      let normalizedOptions = [];
      if (rawQuotedOptions && rawQuotedOptions.length > 0) {
        normalizedOptions = rawQuotedOptions.slice(0, 3).map((opt, idx) => {
          const priceVal = parseFloat(opt?.price || "0");
          const airline = String(opt?.airline || "").trim();
          const departFlight = String(opt?.departFlight || "").trim();
          const returnAirline = String(opt?.returnAirline || "").trim() || airline;
          const returnFlight = String(opt?.returnFlight || "").trim();
          const notes = String(opt?.notes || "").trim();
          return {
            id: String(opt?.id || `opt-${idx + 1}`),
            airline,
            departFlight,
            returnAirline: existing.tripType !== "ONE_WAY" ? returnAirline : "",
            returnFlight: existing.tripType !== "ONE_WAY" ? returnFlight : "",
            price: Number.isFinite(priceVal) ? Math.round(priceVal * 100) / 100 : 0,
            notes,
            selected: false,
          };
        });
      } else if (quotedAmount && !isNaN(quotedAmount) && quotedAmount > 0) {
        normalizedOptions = [
          {
            id: "opt-1",
            airline: confirmedDepartAirline || existing.departAirlinePref || "Confirmed Airline",
            departFlight: confirmedDepartTime || existing.departTimePref || "",
            returnAirline: existing.tripType !== "ONE_WAY" ? (confirmedReturnAirline || confirmedDepartAirline || existing.returnAirlinePref || "") : "",
            returnFlight: existing.tripType !== "ONE_WAY" ? (confirmedReturnTime || existing.returnTimePref || "") : "",
            price: Math.round(quotedAmount * 100) / 100,
            notes: quoteNotes || "",
            selected: false,
          },
        ];
      }

      if (normalizedOptions.length === 0) {
        return NextResponse.json({ error: "Please enter at least 1 flight option with a valid final price." }, { status: 400 });
      }

      for (let i = 0; i < normalizedOptions.length; i++) {
        const o = normalizedOptions[i];
        if (!o.airline) {
          return NextResponse.json({ error: `Option ${i + 1}: Please select or enter the Airline.` }, { status: 400 });
        }
        if (!o.departFlight) {
          return NextResponse.json({ error: `Option ${i + 1}: Please enter the Flight No. & Departure Time.` }, { status: 400 });
        }
        if (!o.price || isNaN(o.price) || o.price <= 0) {
          return NextResponse.json({ error: `Option ${i + 1}: Please enter a valid final payable price greater than ₱0.` }, { status: 400 });
        }
      }

      const lowestPrice = Math.min(...normalizedOptions.map((o) => o.price));
      const firstOpt = normalizedOptions[0];
      const isSingleOption = normalizedOptions.length === 1;

      await db.ticketRequest.update({
        where: { id },
        data: {
          status: "QUOTED",
          quotedAmount: lowestPrice,
          quotedOptionsJson: JSON.stringify(normalizedOptions),
          quoteNotes: isSingleOption ? (firstOpt.notes || null) : (quoteNotes || null),
          quotedAt: new Date(),
          quoteAcceptedAt: null,
          ...(isSingleOption
            ? {
                departAirlinePref: firstOpt.airline,
                departTimePref: firstOpt.departFlight,
                ...(existing.tripType !== "ONE_WAY" && firstOpt.returnAirline ? { returnAirlinePref: firstOpt.returnAirline } : {}),
                ...(existing.tripType !== "ONE_WAY" && firstOpt.returnFlight ? { returnTimePref: firstOpt.returnFlight } : {}),
              }
            : {}),
        },
      });

      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `${session.name} ${isPriceUpdate ? "updated price and re-sent" : "sent"} ${normalizedOptions.length} flight option(s) (starting at ₱${lowestPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}) for ${existing.requestCode} (${existing.employee.fullName}).`
      );
    } else if (action === "ACCEPT_QUOTE") {
      const isOwner = session.role === "VIEWER" && existing.employeeId === session.employeeId;
      if (!isOwner) {
        return NextResponse.json({ error: "Only the requesting loaner can accept a quoted flight option." }, { status: 403 });
      }
      if (existing.status !== "QUOTED") {
        return NextResponse.json({ error: "No pending flight quote to accept on this request." }, { status: 400 });
      }

      const options = parseQuotedOptions(existing);
      if (options.length === 0) {
        return NextResponse.json({ error: "No valid quoted flight options found on this request." }, { status: 400 });
      }

      let chosen = null;
      if (selectedOptionId) {
        chosen = options.find((o) => o.id === selectedOptionId) || null;
      } else if (options.length === 1) {
        chosen = options[0];
      }

      if (!chosen) {
        return NextResponse.json({ error: "Please select one of the quoted flight options to accept." }, { status: 400 });
      }

      const updatedOptions = options.map((o) => ({
        ...o,
        selected: o.id === chosen.id,
      }));

      await db.ticketRequest.update({
        where: { id },
        data: {
          status: "PRICE_ACCEPTED",
          quoteAcceptedAt: new Date(),
          quotedAmount: chosen.price,
          quotedOptionsJson: JSON.stringify(updatedOptions),
          departAirlinePref: chosen.airline,
          departTimePref: chosen.departFlight,
          ...(existing.tripType !== "ONE_WAY" && chosen.returnAirline ? { returnAirlinePref: chosen.returnAirline } : {}),
          ...(existing.tripType !== "ONE_WAY" && chosen.returnFlight ? { returnTimePref: chosen.returnFlight } : {}),
          quoteNotes: chosen.notes || existing.quoteNotes,
        },
      });

      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `Loaner ${existing.employee.fullName} ACCEPTED ${chosen.airline} (${chosen.departFlight}) at ₱${Number(chosen.price).toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${existing.requestCode} — Ready for Booking Agent to issue ticket.`
      );
    } else if (action === "REJECT_QUOTE") {
      const isOwner = session.role === "VIEWER" && existing.employeeId === session.employeeId;
      if (!isOwner) {
        return NextResponse.json({ error: "Only the requesting loaner can decline the quoted price." }, { status: 403 });
      }
      if (existing.status !== "QUOTED") {
        return NextResponse.json({ error: "No pending price quote to decline." }, { status: 400 });
      }
      await db.ticketRequest.update({
        where: { id },
        data: {
          status: "CANCELLED",
          declineReason: declineReason || "Loaner declined the quoted ticket price.",
        },
      });
      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `Loaner ${existing.employee.fullName} declined quoted price of ₱${Number(existing.quotedAmount || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${existing.requestCode}.`
      );
    } else if (action === "CANCEL") {
      const isOwner = session.role === "VIEWER" && existing.employeeId === session.employeeId;
      if (!isOwner && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Only the requesting loaner or Admin can cancel this request." }, { status: 403 });
      }
      await db.ticketRequest.update({
        where: { id },
        data: { status: "CANCELLED" },
      });
      await logAction(session.id, "UPDATE", "TICKET_REQUEST", `Cancelled ticket request ${existing.requestCode}.`);
    } else if (action === "RELEASE") {
      const isAssignedAgent = session.role === "AGENT" && existing.assignedAgentId === session.id;
      if (!isAssignedAgent && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Only the assigned agent or Admin can release this request." }, { status: 403 });
      }
      await db.ticketRequest.update({
        where: { id },
        data: { status: "OPEN_POOL", assignedAgentId: null, assignedAt: null },
      });
      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `${session.name} released ${existing.requestCode} to Open Pool for another Booking Agent.`
      );
    } else if (action === "PASS" || action === "REASSIGN") {
      const isAssignedAgent = session.role === "AGENT" && existing.assignedAgentId === session.id;
      if (!isAssignedAgent && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Only the assigned agent or Admin can reassign this request." }, { status: 403 });
      }
      if (!targetAgentId) {
        return NextResponse.json({ error: "Please select a target Booking Agent." }, { status: 400 });
      }
      const targetAgent = await db.user.findFirst({
        where: { id: targetAgentId, role: "AGENT", status: "APPROVED" },
        select: { id: true, name: true },
      });
      if (!targetAgent) {
        return NextResponse.json({ error: "Selected target agent is invalid or inactive." }, { status: 400 });
      }
      await db.ticketRequest.update({
        where: { id },
        data: {
          status: ["QUOTED", "PRICE_ACCEPTED"].includes(existing.status) ? existing.status : "ASSIGNED",
          assignedAgentId: targetAgent.id,
          assignedAt: new Date(),
        },
      });
      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `${session.name} reassigned ${existing.requestCode} to ${targetAgent.name}.`
      );
    } else if (action === "CLAIM") {
      if (!["AGENT", "ADMIN"].includes(session.role)) {
        return NextResponse.json({ error: "Only Booking Agents or Admin can claim open requests." }, { status: 403 });
      }
      // Atomic conditional update to prevent two agents claiming the same request at the exact same millisecond
      const claimRes = await db.ticketRequest.updateMany({
        where: { id, status: "OPEN_POOL" },
        data: { status: "ASSIGNED", assignedAgentId: session.id, assignedAt: new Date() },
      });
      if (claimRes.count === 0) {
        return NextResponse.json(
          { error: "This ticket request was already claimed by another Booking Agent." },
          { status: 409 }
        );
      }
      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `${session.name} claimed open ticket request ${existing.requestCode}.`
      );
    } else if (action === "DECLINE") {
      const isAssignedAgent = session.role === "AGENT" && existing.assignedAgentId === session.id;
      if (!isAssignedAgent && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Only the assigned agent or Admin can decline this request." }, { status: 403 });
      }
      if (!declineReason) {
        return NextResponse.json({ error: "Please provide a reason for declining this request." }, { status: 400 });
      }
      await db.ticketRequest.update({
        where: { id },
        data: { status: "DECLINED", declineReason },
      });
      await logAction(
        session.id,
        "UPDATE",
        "TICKET_REQUEST",
        `${session.name} declined ${existing.requestCode} (${existing.employee.fullName}). Reason: ${declineReason}`
      );
    } else {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    invalidateCacheTags(["bookings", "dashboard", "ticket-requests"]);
    revalidatePath("/");
    revalidatePath("/bookings");
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error("PATCH /api/ticket-requests error:", err);
    return NextResponse.json({ error: "Failed to update ticket request." }, { status: 500 });
  }
}
