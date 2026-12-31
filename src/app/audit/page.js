import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import AppLayout from "@/components/AppLayout";
import AuditTableClient from "./AuditTableClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Audit Trail - PADEMCO",
};

export default async function AuditTrailPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN" && session.role !== "DEVELOPER") redirect("/");

  // Load up to 1,000 recent audit logs across all roles (bookings, quotes, payments, rebooks, refunds, logins)
  const rawLogs = await db.auditLog.findMany({
    include: {
      user: { select: { id: true, name: true, username: true, role: true } },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 1000,
  });

  const auditLogs = rawLogs.map((log) => ({
    id: log.id,
    createdAt: log.createdAt.toISOString(),
    action: log.action,
    resource: log.resource,
    details: log.details,
    user: log.user
      ? {
          id: log.user.id,
          name: log.user.name,
          username: log.user.username,
          role: log.user.role,
        }
      : null,
  }));

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">System Audit Trail</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track every action across all roles — bookings, quotes, rebookings, refunds, payments, commissions, account changes, and sign-ins.
          </p>
        </div>

        <AuditTableClient auditLogs={auditLogs} />
      </div>
    </AppLayout>
  );
}
