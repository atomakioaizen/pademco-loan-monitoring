import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const where = session.role === "DEVELOPER" ? {} : { userId: session.id };
    const tickets = await db.supportTicket.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: session.role === "DEVELOPER" ? 200 : 25,
    });

    return NextResponse.json({ tickets });
  } catch (err) {
    console.error("GET /api/support-tickets error:", err);
    return NextResponse.json({ error: "Failed to load support tickets." }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const category = String(body.category || "OTHER").toUpperCase();
    const subject = String(body.subject || "").trim();
    const description = String(body.description || "").trim();
    const pagePath = String(body.pagePath || "").trim().slice(0, 160) || null;
    const priority = body.priority === "URGENT" ? "URGENT" : "NORMAL";

    if (subject.length < 3 || description.length < 5) {
      return NextResponse.json(
        { error: "Please provide a short title and description of your concern." },
        { status: 400 }
      );
    }

    const validCategories = [
      "HUMAN_ERROR",
      "LOAN_BALANCE",
      "PAYMENT_OR",
      "SYSTEM_BUG",
      "ACCOUNT_ACCESS",
      "OTHER",
    ];
    const safeCategory = validCategories.includes(category) ? category : "OTHER";
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const rand = Math.floor(1000 + Math.random() * 9000);
    const ticketCode = `SUP-${dateStamp}-${rand}`;

    const created = await db.supportTicket.create({
      data: {
        ticketCode,
        userId: session.id,
        reporterName: session.name || session.username,
        reporterRole: session.role,
        category: safeCategory,
        pagePath,
        subject: subject.slice(0, 140),
        description: description.slice(0, 2000),
        priority,
        status: "OPEN",
      },
    });

    await logAction(
      session.id,
      "CREATE",
      "SUPPORT",
      `Submitted Developer Support Ticket ${ticketCode} (${safeCategory}): ${subject.slice(0, 90)}`
    );

    return NextResponse.json({ success: true, ticket: created });
  } catch (err) {
    console.error("POST /api/support-tickets error:", err);
    return NextResponse.json({ error: "Failed to submit support concern." }, { status: 500 });
  }
}

export async function PATCH(request) {
  const session = await getSession();
  if (!session || session.role !== "DEVELOPER") {
    return NextResponse.json(
      { error: "Forbidden. Only the System Developer can update support tickets." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = String(body.id || "").trim();
    const status = String(body.status || "").toUpperCase();
    const developerReply = String(body.developerReply || "").trim();

    if (!id || !["OPEN", "IN_PROGRESS", "RESOLVED"].includes(status)) {
      return NextResponse.json({ error: "Invalid ticket ID or status." }, { status: 400 });
    }

    const updated = await db.supportTicket.update({
      where: { id },
      data: {
        status,
        developerReply: developerReply || null,
        resolvedAt: status === "RESOLVED" ? new Date() : null,
        resolvedBy: status === "RESOLVED" ? session.name || session.username : null,
      },
    });

    await logAction(
      session.id,
      "UPDATE",
      "SUPPORT",
      `Developer updated ticket ${updated.ticketCode} -> ${status}${developerReply ? ` (Reply: ${developerReply.slice(0, 80)})` : ""}`
    );

    return NextResponse.json({ success: true, ticket: updated });
  } catch (err) {
    console.error("PATCH /api/support-tickets error:", err);
    return NextResponse.json({ error: "Failed to update support ticket." }, { status: 500 });
  }
}
