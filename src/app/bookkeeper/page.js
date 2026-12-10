import { getSession } from "@/lib/auth";
import { getCachedBookkeeperConsoleData } from "@/lib/cachedData";
import AppLayout from "@/components/AppLayout";
import BookkeeperConsoleClient from "./BookkeeperConsoleClient";
import { redirect } from "next/navigation";
import {
  encodeOldLoanAction,
  deleteOldLoanAction,
  reviewRequestAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Bookkeeper Console - PADEMCO",
};

export default async function BookkeeperPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "BOOKKEEPER" && session.role !== "ADMIN" && session.role !== "MANAGER") redirect("/");

  const resolvedSearchParams = await searchParams;
  const rawTab = (resolvedSearchParams?.tab || "").toUpperCase();
  const showAll = resolvedSearchParams?.showAll === "1";

  let initialTab = "ENCODE";
  if (rawTab.includes("REQUEST")) initialTab = "REQUESTS";
  else if (rawTab.includes("OLD") || rawTab.includes("ENCODE")) initialTab = "ENCODE";
  else if (rawTab.includes("LOAN") || rawTab.includes("EXISTING")) initialTab = "EXISTING_LOANS";
  else if (rawTab.includes("LOG") || rawTab.includes("DECISION")) initialTab = "DECISIONS_LOG";

  // Fetch cached bookkeeper console data (defaults to unpaid old loans only for fast load; ?showAll=1 loads paid history too)
  const { employees, oldLoans, requests, activeLoans, approvalAuditLogs } =
    await getCachedBookkeeperConsoleData(showAll);

  return (
    <AppLayout user={session}>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-primary font-sans leading-tight">Bookkeeper Operations</h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Encode borrowers with undocumented pre-existing loans, review override requests, and monitor active borrower debts.
          </p>
        </div>

        <BookkeeperConsoleClient
          user={session}
          employees={employees}
          oldLoans={oldLoans}
          requests={requests}
          activeLoans={activeLoans}
          approvalAuditLogs={approvalAuditLogs}
          encodeOldLoanAction={encodeOldLoanAction}
          deleteOldLoanAction={deleteOldLoanAction}
          reviewRequestAction={reviewRequestAction}
          initialTab={initialTab}
        />
      </div>
    </AppLayout>
  );
}
