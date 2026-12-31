import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import AppLayout from "@/components/AppLayout";
import CommissionsDashboardClient from "./CommissionsDashboardClient";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Agent Commissions Hub - PADEMCO",
};

export default async function CommissionsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!["ADMIN", "CASHIER", "AGENT", "MANAGER", "DEVELOPER"].includes(session.role)) redirect("/");

  // Handle Async SearchParams in Next.js
  const resolvedSearchParams = await searchParams;
  
  // Format current month (e.g. "2026-05")
  const today = new Date();
  const currentMonthYear = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const selectedMonth = resolvedSearchParams.month || currentMonthYear;

  const [yearStr, monthStr] = selectedMonth.split("-");
  const year = parseInt(yearStr) || today.getFullYear();
  const month = (parseInt(monthStr) || (today.getMonth() + 1)) - 1;

  const startOfMonth = new Date(year, month, 1);
  const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999);

  // 1. Fetch Booking Agents (+ Administrator as Backup Booking Agent, never auto-assigned priority, eligible for commission when their booked loans are paid)
  // If logged in as AGENT, they can ONLY view themselves for confidentiality.
  const agentQueryFilter = session.role === "AGENT"
    ? { role: "AGENT", id: session.id }
    : { role: { in: ["AGENT", "ADMIN"] }, status: "APPROVED" };

  // 1. Fetch agents and settings in parallel
  const [agentsRaw, settingsList] = await Promise.all([
    db.user.findMany({
      where: agentQueryFilter,
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        commissionRate: true,
      },
      orderBy: { name: "asc" },
    }),
    db.systemSetting.findMany()
  ]);

  // Keep primary Booking Agents first, followed by Administrator (Backup Booking)
  const agents = [...agentsRaw].sort((a, b) => {
    if (a.role !== b.role) return a.role === "AGENT" ? -1 : 1;
    return (a.name || "").localeCompare(b.name || "");
  });

  // Fetch all system settings to get the general commission rate
  const settings = settingsList.reduce((acc, curr) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});

  const generalRateStr = settings.agent_commission_rate;
  const generalRate = generalRateStr ? parseFloat(generalRateStr) : 75.0;

  const agentIds = agents.map((a) => a.id);

  // 2. Fetch all bookings and commission payments in parallel for all relevant agents (bulk fetch)
  const [allBookings, allPayments] = await Promise.all([
    db.booking.findMany({
      where: {
        bookedById: { in: agentIds },
        createdAt: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
        isArchived: false,
      },
      include: {
        employee: {
          include: { office: true },
        },
        airline: true,
        loan: true,
        histories: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    db.agentCommissionPayment.findMany({
      where: {
        agentId: { in: agentIds },
        monthYear: selectedMonth,
      },
    })
  ]);

  // 3. Map agents details in memory (no nested database round-trips)
  const agentsData = agents.map((agent) => {
    const bookings = allBookings.filter((b) => b.bookedById === agent.id);
    const payment = allPayments.find(
      (p) => p.agentId === agent.id && p.monthYear === selectedMonth
    );

    const totalBookings = bookings.length;
    const fullyPaidBookingsCount = bookings.filter(
      (b) =>
        b.loan &&
        b.loan.status === "FULLY_PAID" &&
        !["CANCELLED_CLEARED", "REFUNDED"].includes(b.bookingStatus)
    ).length;
    const totalRebookings = bookings.reduce((sum, b) => sum + b.histories.length, 0);
    
    // Calculate commission: use the locked amount if paid, otherwise calculate in real-time based on fully paid bookings
    const activeRate = payment ? payment.paidRate : generalRate;
    const commissionAmount = payment ? payment.amount : (fullyPaidBookingsCount * activeRate);

    return {
      ...agent,
      bookings,
      totalBookings,
      fullyPaidBookingsCount,
      totalRebookings,
      commissionAmount,
      commissionRate: activeRate,
      paymentStatus: payment ? "PAID" : "UNPAID",
      paymentDetails: payment ? {
        paidAt: payment.paidAt,
        paidById: payment.paidById,
        paidRate: payment.paidRate,
        amount: payment.amount,
        remarks: payment.remarks,
      } : null,
    };
  });

  // Server Action to mark commission as Paid
  async function markAsPaidAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "CASHIER") {
      throw new Error("Unauthorized. Only Cashier can record commission payouts.");
    }

    const agentId = formData.get("agentId");
    const monthYear = formData.get("monthYear");
    const rate = parseFloat(formData.get("rate") || "0");
    const amount = parseFloat(formData.get("amount") || "0");
    const bookingCount = parseInt(formData.get("bookingCount") || "0");
    const remarks = formData.get("remarks")?.trim() || "";

    if (!agentId || !monthYear || isNaN(rate) || isNaN(amount)) {
      return { error: "Missing required payment fields." };
    }

    try {
      const agent = await db.user.findUnique({ where: { id: agentId } });
      if (!agent) return { error: "Agent not found." };

      await db.agentCommissionPayment.upsert({
        where: {
          agentId_monthYear: {
            agentId,
            monthYear,
          },
        },
        update: {
          status: "PAID",
          paidAt: new Date(),
          paidById: session.id,
          paidRate: rate,
          amount,
          bookingCount,
          remarks,
        },
        create: {
          agentId,
          monthYear,
          status: "PAID",
          paidAt: new Date(),
          paidById: session.id,
          paidRate: rate,
          amount,
          bookingCount,
          remarks,
        },
      });

      await logAction(
        session.id,
        "COMMISSION_PAID",
        "COMMISSION",
        `Cashier marked commission for ${agent.role === "ADMIN" ? "Admin (Backup Booking)" : "Booking Agent"} "${agent.name}" (${monthYear}) as PAID — Amount: ₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (${bookingCount} paid booking(s) × ₱${rate}).`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to process commission payment." };
    }

    revalidatePath("/commissions");
  }

  // Server Action to revert payment back to Unpaid
  async function revertToUnpaidAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "CASHIER") {
      throw new Error("Unauthorized. Only Cashier can modify payout status.");
    }

    const agentId = formData.get("agentId");
    const monthYear = formData.get("monthYear");

    if (!agentId || !monthYear) {
      return { error: "Missing required reference fields." };
    }

    try {
      const agent = await db.user.findUnique({ where: { id: agentId } });
      if (!agent) return { error: "Agent not found." };

      await db.agentCommissionPayment.delete({
        where: {
          agentId_monthYear: {
            agentId,
            monthYear,
          },
        },
      });

      await logAction(
        session.id,
        "COMMISSION_REVERT",
        "COMMISSION",
        `Cashier reverted commission payout for ${agent.role === "ADMIN" ? "Admin (Backup Booking)" : "Booking Agent"} "${agent.name}" (${monthYear}) back to UNPAID.`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to revert commission status." };
    }

    revalidatePath("/commissions");
  }

  return (
    <AppLayout user={session}>
      <CommissionsDashboardClient
        agentsData={agentsData}
        session={session}
        selectedMonth={selectedMonth}
        markAsPaidAction={markAsPaidAction}
        revertToUnpaidAction={revertToUnpaidAction}
      />
    </AppLayout>
  );
}
