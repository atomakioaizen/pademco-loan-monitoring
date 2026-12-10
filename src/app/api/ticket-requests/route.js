import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { invalidateCacheTags } from "@/lib/cachedData";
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

    // Load global Max Active Flights + current borrower bookings & open requests
    const [settingsList, activeBookings, openRequests, latestBooking] = await Promise.all([
      db.systemSetting.findMany({ where: { key: "max_active_flights" } }),
      db.booking.findMany({
        where: {
          employeeId: employee.id,
          isArchived: false,
          loan: { status: { not: "FULLY_PAID" } },
        },
        select: { flightCount: true, loan: { select: { remainingBalance: true } } },
      }),
      db.ticketRequest.findMany({
        where: {
          employeeId: employee.id,
          status: { in: ["ASSIGNED", "OPEN_POOL"] },
        },
        select: { flightCount: true },
      }),
      db.booking.findFirst({
        where: { employeeId: employee.id, isArchived: false },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);

    const maxActiveFlights = parseInt(settingsList[0]?.value || "4");
    const activeBookedFlights = activeBookings.reduce((s, b) => s + (b.flightCount || 1), 0);
    const pendingRequestedFlights = openRequests.reduce((s, r) => s + (r.flightCount || 1), 0);
    const outstandingBalance = activeBookings.reduce((s, b) => s + (b.loan?.remainingBalance || 0), 0);

    if (activeBookedFlights + pendingRequestedFlights + flightCount > maxActiveFlights) {
      return NextResponse.json(
        {
          error: `Flight limit reached (${maxActiveFlights} max active flights). You currently have ${activeBookedFlights} active flight(s) and ${pendingRequestedFlights} pending request flight(s). This ${tripType.replace("_", "-")} request needs ${flightCount} flight slot(s).`,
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
    const action = String(body.action || "").toUpperCase(); // CANCEL | RELEASE | PASS | CLAIM | DECLINE
    const targetAgentId = body.targetAgentId ? String(body.targetAgentId).trim() : null;
    const declineReason = String(body.declineReason || "").trim();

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

    if (action === "CANCEL") {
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
        data: { status: "ASSIGNED", assignedAgentId: targetAgent.id, assignedAt: new Date() },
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
