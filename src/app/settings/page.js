import { db } from "@/lib/db";
import { getSession, hashPassword, setSessionCookie } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { saveDeletedSnapshot } from "@/lib/recoverySnapshot";
import {
  findConflictingPersonAccount,
  formatUsernameConflictError,
} from "@/lib/nameMatching";
import { invalidateCacheTags } from "@/lib/cachedData";
import AppLayout from "@/components/AppLayout";
import CreateUserForm from "./CreateUserForm";
import CooperativeSettingsForm from "./CooperativeSettingsForm";
import AgentCommissionSettingsForm from "./AgentCommissionSettingsForm";
import EditStaffUserModal from "./EditStaffUserModal";
import DataBackupPanel from "@/components/DataBackupPanel";
import DeleteButton from "@/components/DeleteButton";
import QueryAlertModal from "@/components/QueryAlertModal";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import fs from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "System Settings & User Console - PADEMCO",
};

export default async function SettingsPage({ searchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN" && session.role !== "BOOKKEEPER" && session.role !== "DEVELOPER") redirect("/");

  const resolvedParams = await searchParams;
  const editUserId = resolvedParams?.editUserId || null;
  const successMsg = resolvedParams?.success || null;
  const errorMsg = resolvedParams?.error || null;

  // Fetch all required settings data in parallel
  const [
    settingsList,
    users,
    employeesWithoutAccount,
    editUser,
    archivedBookings
  ] = await Promise.all([
    db.systemSetting.findMany(),
    db.user.findMany({
      where: session.role === "DEVELOPER" ? {} : { role: { not: "DEVELOPER" } },
      include: { employee: true, creator: true },
      orderBy: { username: "asc" },
    }),
    db.employee.findMany({
      where: {
        user: null,
        status: "ACTIVE",
      },
      orderBy: { fullName: "asc" },
    }),
    editUserId
      ? db.user.findFirst({
          where: {
            id: editUserId,
            role: { in: ["ADMIN", "MANAGER", "AGENT", "CASHIER", "BOOKKEEPER"] },
          },
          select: { id: true, name: true, username: true, role: true },
        })
      : Promise.resolve(null),
    db.booking.findMany({
      where: { isArchived: true },
      include: {
        employee: true,
        airline: true
      },
      orderBy: { updatedAt: "desc" }
    })
  ]);

  const settings = settingsList.reduce((acc, curr) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});

  // Server Action to update settings
  async function saveSettings(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "ADMIN") {
      throw new Error("Unauthorized");
    }

    const org_name = formData.get("org_name")?.trim();
    const org_address = formData.get("org_address")?.trim();
    const service_fee = formData.get("service_fee")?.trim();
    const interest_rate = formData.get("interest_rate")?.trim();
    const rebooking_fee = formData.get("rebooking_fee")?.trim() || "200.00";
    const max_active_flights = formData.get("max_active_flights")?.trim();
    const brand_color = formData.get("brand_color")?.trim();
    let system_logo = formData.get("system_logo")?.trim() || "";

    const logoFile = formData.get("logo_file");
    if (logoFile && logoFile.size > 0 && logoFile.name) {
      try {
        const bytes = await logoFile.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const fileExtension = logoFile.name.split('.').pop() || 'png';
        const filename = `logo-${Date.now()}.${fileExtension}`;
        const filePath = path.join(process.cwd(), 'public', filename);
        await fs.writeFile(filePath, buffer);
        system_logo = `/${filename}`;
      } catch (err) {
        console.error("Failed to save uploaded logo:", err);
      }
    }

    if (!org_name || !org_address || !interest_rate || !max_active_flights) {
      return { error: "All configuration settings fields are required." };
    }

    const interestRateVal = parseFloat(interest_rate);
    const rebookingFeeVal = parseFloat(rebooking_fee);
    const maxActiveFlightsVal = parseInt(max_active_flights);

    if (isNaN(interestRateVal) || interestRateVal < 0 || isNaN(rebookingFeeVal) || rebookingFeeVal < 0) {
      return { error: "Interest rate and rebooking fee must be valid non-negative numbers." };
    }

    if (isNaN(maxActiveFlightsVal) || maxActiveFlightsVal < 1) {
      return { error: "Maximum active flights limit must be a valid positive integer." };
    }

    try {
      const keys = {
        org_name,
        org_address,
        interest_rate: interestRateVal.toString(),
        rebooking_fee: rebookingFeeVal.toString(),
        max_active_flights: maxActiveFlightsVal.toString(),
        ...(brand_color && { brand_color }),
        system_logo,
      };

      // Perform transaction atomic upserting for each setting
      await db.$transaction(
        Object.entries(keys).map(([key, value]) =>
          db.systemSetting.upsert({
            where: { key },
            update: { value },
            create: { key, value },
          })
        )
      );

      await logAction(
        session.id,
        "UPDATE",
        "SETTINGS",
        `Updated cooperative settings to: Org Name: "${org_name}", Org Address: "${org_address}", Rebooking Fee: ₱${rebookingFeeVal}, Interest Rate: ${interestRateVal}%, Max Active Flights Limit: ${maxActiveFlightsVal}`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to update configuration settings." };
    }

    invalidateCacheTags(["settings", "bookings", "dashboard"]);
    revalidatePath("/settings");
    revalidatePath("/");
    revalidatePath("/bookings");
    revalidatePath("/payments");
  }

  // Server Action to provision a new User Account
  async function createUserAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "ADMIN" && session.role !== "BOOKKEEPER")) {
      throw new Error("Unauthorized");
    }

    const name = formData.get("name")?.trim();
    const username = formData.get("username")?.trim().toLowerCase();
    const password = formData.get("password");
    const role = formData.get("role");
    const employeeId = formData.get("employeeId") || null;
    const commissionRate = 75;

    if (!name || !username || !password || !role) {
      return { error: "Please fill in all user profile fields." };
    }
    if (String(password).length < 4) {
      return { error: "Initial password must be at least 4 characters." };
    }

    if (session.role !== "ADMIN") {
      return { error: "Security rule: Only Administrators can provision staff accounts." };
    }

    if (role === "ADMIN" || role === "VIEWER") {
      return { error: "Security rule: Loaner/Member accounts must self-register via /register on the main login page." };
    }

    try {
      // Enforce role limits
      if (role === "ADMIN") {
        const adminCount = await db.user.count({ where: { role: "ADMIN" } });
        if (adminCount >= 1) {
          return { error: "System limit reached: Maximum of 1 Administrator account is allowed." };
        }
      } else if (role === "AGENT") {
        const agentCount = await db.user.count({ where: { role: "AGENT" } });
        if (agentCount >= 5) {
          return { error: "System limit reached: Maximum of 5 Booking Agent accounts is allowed." };
        }
      } else if (role === "CASHIER") {
        const cashierCount = await db.user.count({ where: { role: "CASHIER" } });
        if (cashierCount >= 3) {
          return { error: "System limit reached: Maximum of 3 Cashier accounts is allowed." };
        }
      } else if (role === "BOOKKEEPER") {
        const bookkeeperCount = await db.user.count({ where: { role: "BOOKKEEPER" } });
        if (bookkeeperCount >= 3) {
          return { error: "System limit reached: Maximum of 3 Bookkeeper accounts is allowed." };
        }
      } else if (role === "VIEWER") {
        const viewerCount = await db.user.count({ where: { role: "VIEWER" } });
        if (viewerCount >= 500) {
          return { error: "System limit reached: Maximum of 500 Loaner accounts is allowed." };
        }
        const targetEmployee = await db.employee.findUnique({
          where: { id: employeeId },
          include: { user: true },
        });
        if (!targetEmployee) {
          return { error: "Linked employee profile not found." };
        }
        if (targetEmployee.user) {
          return { error: `Employee "${targetEmployee.fullName}" already has a portal user account.` };
        }
      }

      // Check duplicate username (case-insensitive across all accounts)
      const allUsers = await db.user.findMany({
        select: { id: true, username: true, name: true, role: true, status: true },
      });
      const existingUserByUsername = allUsers.find(
        (u) => u.username.toLowerCase() === username.toLowerCase()
      );

      if (existingUserByUsername) {
        return {
          error: formatUsernameConflictError(username, existingUserByUsername, role, name),
        };
      }

      // Role-scoped person name rule: a Loaner (VIEWER) CAN also hold 1 Staff role with the same name,
      // but a person CANNOT hold multiple Staff roles (e.g. Admin + Agent, or 2 Agents with the same name).
      const nameConflict = findConflictingPersonAccount(name, role, allUsers, [], {});
      if (nameConflict) {
        return { error: nameConflict.message };
      }

      const passwordHash = hashPassword(password);

      await db.user.create({
        data: {
          name,
          username,
          passwordHash,
          role,
          employeeId: role === "VIEWER" ? employeeId : null,
          status: "APPROVED",
          commissionRate,
          createdById: session.id,
          createdByRole: session.role,
        },
      });

      await logAction(
        session.id,
        "CREATE",
        "USER",
        `[Account: ${name} (${username})] Provisioned new user account credentials for ${username} (${role}) by ${session.role}.`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to create user account." };
    }

    revalidatePath("/settings");
  }

  // Server Action to update general system-wide commission rate
  async function saveCommissionRateAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "ADMIN") {
      throw new Error("Unauthorized");
    }

    const rate = formData.get("agent_commission_rate")?.trim();
    if (!rate || isNaN(parseFloat(rate)) || parseFloat(rate) < 0) {
      return { error: "Please enter a valid general commission rate." };
    }

    try {
      await db.systemSetting.upsert({
        where: { key: "agent_commission_rate" },
        update: { value: rate },
        create: { key: "agent_commission_rate", value: rate },
      });

      await logAction(
        session.id,
        "UPDATE",
        "SETTINGS",
        `Updated general booking agent commission rate to ₱${rate}`
      );
    } catch (e) {
      console.error(e);
      return { error: "Failed to update commission rate." };
    }

    revalidatePath("/settings");
    revalidatePath("/commissions");
  }

  // Server Action to update ANY staff user account (ADMIN, MANAGER, AGENT, CASHIER, BOOKKEEPER)
  async function updateStaffUserAction(formData) {
    "use server";
    const activeSession = await getSession();
    if (!activeSession || activeSession.role !== "ADMIN") {
      return { error: "Unauthorized. Only Administrators can edit staff accounts." };
    }

    const id = String(formData.get("id") || "").trim();
    const name = String(formData.get("name") || "").trim();
    const username = String(formData.get("username") || "").trim().toLowerCase();
    const newPassword = String(formData.get("newPassword") || "");

    if (!id || name.length < 2 || username.length < 3) {
      return { error: "Display Name (min. 2 chars) and Username (min. 3 chars) are required." };
    }
    if (newPassword && newPassword.length < 4) {
      return { error: "New password must be at least 4 characters." };
    }

    try {
      const target = await db.user.findUnique({ where: { id } });
      if (!target || !["ADMIN", "MANAGER", "AGENT", "CASHIER", "BOOKKEEPER"].includes(target.role)) {
        return { error: "Staff account not found or cannot be edited here." };
      }

      const allUsers = await db.user.findMany({
        select: { id: true, username: true, name: true, role: true, status: true },
      });

      // Case-insensitive username uniqueness check (excluding self)
      const conflict = allUsers.find(
        (u) => u.id !== id && u.username.toLowerCase() === username
      );
      if (conflict) {
        return {
          error: formatUsernameConflictError(username, conflict, target.role, name),
        };
      }

      // Role-scoped person name rule: same name as a Loaner (VIEWER) is allowed,
      // but duplicate Staff accounts (same role or another staff role) are blocked.
      const nameConflict = findConflictingPersonAccount(name, target.role, allUsers, [], {
        excludeUserId: id,
      });
      if (nameConflict) {
        return { error: nameConflict.message };
      }

      const updateData = { name, username };
      if (newPassword) {
        updateData.passwordHash = hashPassword(newPassword);
      }

      const updated = await db.user.update({
        where: { id },
        data: updateData,
        select: { id: true, name: true, username: true, role: true, employeeId: true },
      });

      // If Admin updated their own account, immediately refresh the active session cookie
      if (id === activeSession.id) {
        await setSessionCookie({
          id: updated.id,
          username: updated.username,
          name: updated.name,
          role: updated.role,
          employeeId: updated.employeeId || null,
        });
      }

      await logAction(
        activeSession.id,
        "UPDATE",
        "USER",
        `Admin updated account "${target.username}" -> "${updated.username}" (${target.role}), Name: "${updated.name}".${newPassword ? " Password was reset." : ""}`
      );

      invalidateCacheTags(["users", "employees", "bookings", "dashboard", "bookkeeper", "commissions"]);
      revalidatePath("/");
      revalidatePath("/settings");
      revalidatePath("/bookings");
      revalidatePath("/commissions");
      revalidatePath("/bookkeeper");
      revalidatePath("/reports");
      revalidatePath("/profile");

      return { success: true };
    } catch (e) {
      console.error("updateStaffUserAction error:", e);
      return { error: "Failed to update user account. Please try again." };
    }
  }

  // Server Action to delete a User Account
  async function deleteUserAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || (session.role !== "ADMIN" && session.role !== "DEVELOPER")) {
      throw new Error("Unauthorized");
    }

    const id = formData.get("id");
    if (id === session.id) {
      return { error: "Security rule: You cannot delete your own active account." };
    }

    try {
      const targetUser = await db.user.findUnique({ where: { id } });
      if (!targetUser) return { error: "User account not found." };
      if (targetUser.role === "DEVELOPER") {
        return { error: "Protected system role: Developer accounts cannot be deleted." };
      }

      await saveDeletedSnapshot({
        entityType: "USER",
        entityId: targetUser.id,
        label: `User @${targetUser.username} — ${targetUser.name} (${targetUser.role})`,
        payload: { ...targetUser, passwordHash: "[PROTECTED]" },
        session,
        reason: "Deleted from System Settings user directory",
      });

      await db.user.delete({ where: { id } });

      await logAction(
        session.id,
        "DELETE",
        "USER",
        `Deleted user credentials for "${targetUser.username}".`
      );

    } catch (e) {
      console.error(e);
      return { error: "Failed to delete user account." };
    }

    revalidatePath("/settings");
  }

  // Server Action to restore a soft-deleted/archived Booking from settings panel
  async function restoreBookingAction(formData) {
    "use server";
    const session = await getSession();
    if (!session || session.role !== "ADMIN") {
      throw new Error("Unauthorized");
    }

    const id = formData.get("id");
    if (!id) return;

    try {
      const booking = await db.booking.findUnique({ where: { id } });
      if (!booking) return { error: "Archived booking not found." };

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

    revalidatePath("/settings");
    revalidatePath("/bookings");
    revalidatePath("/reports");
  }

  return (
    <AppLayout user={session}>
      <div className="space-y-8 animate-fadeIn">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-primary">System settings & User Accounts</h1>
          <p className="text-sm text-slate-500">
            Configure system rules, default loan parameters, and provision secure access credentials for employees.
          </p>
        </div>

        {/* Dynamic Multi-Section Grid */}
        <div className={session.role === "ADMIN" ? "grid grid-cols-1 lg:grid-cols-2 gap-8" : "max-w-2xl mx-auto"}>
          
          {/* Section 1: System formulas & default rules */}
          {session.role === "ADMIN" && (
            <CooperativeSettingsForm
              settings={settings}
              action={saveSettings}
            />
          )}

          <div className="space-y-8">
            {/* Section 2: Create user credentials */}
            <CreateUserForm
              employees={employeesWithoutAccount}
              action={createUserAction}
              currentUserRole={session.role}
            />

            {/* Section 2b: Booking Agent Commission settings */}
            {session.role === "ADMIN" && (
              <AgentCommissionSettingsForm
                initialRate={settings.agent_commission_rate || "75"}
                action={saveCommissionRateAction}
              />
            )}
          </div>
        </div>

        {/* Section 2c: Financial Data-Loss Protection & Auto-Backup Vault (Admin Only) */}
        {session.role === "ADMIN" && (
          <DataBackupPanel
            lastBackupAt={settings.last_backup_at || null}
            lastBackupBy={settings.last_backup_by || null}
            lastBackupChecksum={settings.last_backup_checksum || null}
            lastBackupSummary={settings.last_backup_summary || null}
          />
        )}

        {/* Section 3: List all system accounts */}
        {session.role === "ADMIN" && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">
                System Account Directory
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                List of registered administrators, cashiers, and mapped employee viewer accounts.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
              {users.length} registered users
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 font-bold">
                <tr>
                  <th scope="col" className="px-6 py-3.5">Display Name</th>
                  <th scope="col" className="px-6 py-3.5">Username</th>
                  <th scope="col" className="px-6 py-3.5">System Access Role</th>
                  <th scope="col" className="px-6 py-3.5">Linked Employee Profile</th>
                  <th scope="col" className="px-6 py-3.5">Account Created</th>
                  <th scope="col" className="px-6 py-3.5 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4 font-bold text-slate-800">{u.name}</td>
                    <td className="px-6 py-4 font-mono font-bold text-slate-500 text-xs">{u.username}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          u.role === "ADMIN"
                            ? "bg-purple-100 text-purple-800 border-purple-200"
                            : u.role === "CASHIER"
                            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                            : u.role === "AGENT"
                            ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                            : u.role === "BOOKKEEPER"
                            ? "bg-amber-100 text-amber-800 border-amber-200"
                            : u.role === "MANAGER"
                            ? "bg-sky-100 text-sky-800 border-sky-200"
                            : "bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>

                    <td className="px-6 py-4">
                      {u.employee ? (
                        <div className="flex flex-col">
                          <span className="font-bold text-primary">{u.employee.fullName}</span>
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5">{u.employee.employeeId}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400 font-medium text-xs">General Portal Account</span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex flex-col text-xs font-semibold">
                        <span className="text-slate-700 font-mono">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "N/A"}
                        </span>
                        <span className="text-[10px] text-slate-500 mt-0.5 font-medium">
                          By: <strong className="text-slate-700 uppercase">{u.createdByRole || (u.creator ? u.creator.role : "ADMIN")}</strong>
                          {u.creator ? ` (${u.creator.name})` : u.createdByRole === "LOANER" ? " (Self-Registered)" : ""}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right no-print">
                      {u.id === session.id ? (
                        <div className="flex items-center justify-end gap-2">
                          <a
                            href={`/settings?editUserId=${u.id}`}
                            className="text-xs bg-slate-50 text-slate-700 font-semibold border border-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                          >
                            Edit
                          </a>
                          <span className="text-[10px] bg-slate-100 text-slate-500 font-bold border border-slate-200 py-1 px-2 rounded-lg">
                            You
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          {["ADMIN", "MANAGER", "AGENT", "CASHIER", "BOOKKEEPER"].includes(u.role) && (
                            <a
                              href={`/settings?editUserId=${u.id}`}
                              className="text-xs bg-slate-50 text-slate-700 font-semibold border border-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                            >
                              Edit
                            </a>
                          )}
                          <DeleteButton
                            id={u.id}
                            action={deleteUserAction}
                            confirmMessage={`Are you sure you want to permanently delete the user credentials for "${u.username}"?`}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* Edit Staff User Modal (Client Component with Autofill-Safe Password Reset) */}
        {editUser && (
          <EditStaffUserModal
            key={editUser.id}
            editUser={editUser}
            updateStaffUserAction={updateStaffUserAction}
          />
        )}

        {/* Modern Mini Alert Modal for Query Feedback */}
        {!editUser && (successMsg || errorMsg) && (
          <QueryAlertModal
            errorMessage={errorMsg || ""}
            successMessage={successMsg || ""}
            clearHref="/settings"
          />
        )}

        {/* Section 4: Archived Bookings */}
        {session.role === "ADMIN" && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">
                Archived Bookings
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Soft-deleted bookings. Restoring a record reactivates its associated loan.
              </p>
            </div>
            <span className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-100 px-2.5 py-1 rounded-lg">
              {archivedBookings.length} archived records
            </span>
          </div>

          <div className="overflow-x-auto">
            {archivedBookings.length === 0 ? (
              <div className="p-10 text-center text-slate-400 font-medium">
                The trashbin is empty. No archived bookings found.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 font-bold">
                  <tr>
                    <th scope="col" className="px-6 py-3.5">PNR Reference</th>
                    <th scope="col" className="px-6 py-3.5">Employee Name</th>
                    <th scope="col" className="px-6 py-3.5">Destination</th>
                    <th scope="col" className="px-6 py-3.5">Cost</th>
                    <th scope="col" className="px-6 py-3.5">Service Fee</th>
                    <th scope="col" className="px-6 py-3.5">Archived At</th>
                    <th scope="col" className="px-6 py-3.5 text-right no-print">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {archivedBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-slate-800 text-xs">{b.referenceNumber}</td>
                      <td className="px-6 py-4 font-bold text-slate-700">{b.employee.fullName}</td>
                      <td className="px-6 py-4 font-medium text-slate-600">{b.destination}</td>
                      <td className="px-6 py-4 font-mono font-bold text-slate-900">₱{b.ticketCost.toLocaleString()}</td>
                      <td className="px-6 py-4 font-mono text-slate-500">₱{b.serviceFee.toLocaleString()}</td>
                      <td className="px-6 py-4 text-xs text-slate-400 font-medium">
                        {new Date(b.updatedAt).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right no-print">
                        <form action={restoreBookingAction} className="inline">
                          <input type="hidden" name="id" value={b.id} />
                          <button
                            type="submit"
                            className="text-emerald-700 hover:text-emerald-900 font-semibold text-xs py-1 px-3 border border-emerald-200 rounded-lg bg-emerald-50 hover:bg-emerald-100 cursor-pointer transition-colors"
                          >
                            Restore
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        )}
      </div>
    </AppLayout>
  );
}
