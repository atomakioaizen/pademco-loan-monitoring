import { db } from "@/lib/db";
import { getSession, hashPassword, verifyPassword, setSessionCookie } from "@/lib/auth";
import { invalidateCacheTags } from "@/lib/cachedData";
import { logAction } from "@/lib/audit";
import {
  findConflictingPersonAccount,
  formatUsernameConflictError,
} from "@/lib/nameMatching";
import AppLayout from "@/components/AppLayout";
import ProfileClient from "./ProfileClient";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Profile - PADEMCO",
};

export default async function ProfilePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      employeeId: true,
    },
  });

  if (!user) redirect("/login");

  async function updateAccountInfoAction(formData) {
    "use server";
    const activeSession = await getSession();
    if (!activeSession) return { error: "Session expired. Please sign in again." };

    const name = String(formData.get("name") || "").trim();
    const username = String(formData.get("username") || "").trim().toLowerCase();

    if (name.length < 2) {
      return { error: "Display Name must be at least 2 characters." };
    }
    if (username.length < 3) {
      return { error: "Username must be at least 3 characters." };
    }

    try {
      const currentUser = await db.user.findUnique({
        where: { id: activeSession.id },
        select: { id: true, name: true, username: true, role: true, employeeId: true },
      });
      if (!currentUser) {
        return { error: "Account not found." };
      }

      const [allUsers, allEmployees] = await Promise.all([
        db.user.findMany({
          select: { id: true, username: true, name: true, role: true, status: true },
        }),
        currentUser.role === "VIEWER"
          ? db.employee.findMany({
              select: {
                id: true,
                fullName: true,
                user: { select: { id: true, role: true, status: true } },
              },
            })
          : Promise.resolve([]),
      ]);

      // Case-insensitive duplicate username check excluding self (every login account needs its own username)
      const duplicate = allUsers.find(
        (u) => u.id !== activeSession.id && u.username.toLowerCase() === username
      );

      if (duplicate) {
        return {
          error: formatUsernameConflictError(username, duplicate, currentUser.role, name),
        };
      }

      // Role-scoped person name rule: 1 Staff role + 1 Loaner account with the same name IS allowed;
      // multiple Staff roles or multiple Loaner accounts with the same name are BLOCKED.
      const nameConflict = findConflictingPersonAccount(
        name,
        currentUser.role,
        allUsers,
        allEmployees,
        {
          excludeUserId: activeSession.id,
          excludeEmployeeId: currentUser.employeeId || null,
          ignoreUnclaimedEmployees: true,
        }
      );

      if (nameConflict) {
        return { error: nameConflict.message };
      }

      const updated = await db.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: activeSession.id },
          data: { name, username },
          select: { id: true, name: true, username: true, role: true, employeeId: true },
        });

        // If Member/Loaner (VIEWER), keep linked Employee.fullName in sync
        if (u.employeeId) {
          await tx.employee.update({
            where: { id: u.employeeId },
            data: { fullName: name },
          });
        }

        return u;
      });

      // Immediately refresh session cookie so sidebar, header, and audit logs reflect new name/username
      await setSessionCookie({
        id: updated.id,
        username: updated.username,
        name: updated.name,
        role: updated.role,
        employeeId: updated.employeeId || null,
      });

      await logAction(
        updated.id,
        "UPDATE",
        "USER",
        `Updated own profile: Name "${currentUser.name}" -> "${updated.name}", Username "${currentUser.username}" -> "${updated.username}".`
      );

      invalidateCacheTags(["users", "employees", "bookings", "dashboard", "bookkeeper", "commissions"]);
      revalidatePath("/profile");
      revalidatePath("/");
      revalidatePath("/settings");
      revalidatePath("/bookings");
      revalidatePath("/commissions");
      revalidatePath("/employees");
      revalidatePath("/reports");

      return { success: true, user: updated };
    } catch (e) {
      console.error("updateAccountInfoAction error:", e);
      return { error: "Failed to update account details. Please try again." };
    }
  }

  async function changePasswordAction(formData) {
    "use server";
    const activeSession = await getSession();
    if (!activeSession) return { error: "Session expired. Please sign in again." };

    const currentPassword = String(formData.get("currentPassword") || "");
    const newPassword = String(formData.get("newPassword") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (!currentPassword) {
      return { error: "Please enter your current password." };
    }
    if (newPassword.length < 4) {
      return { error: "New password must be at least 4 characters." };
    }
    if (newPassword !== confirmPassword) {
      return { error: "New password and confirmation do not match." };
    }

    try {
      const currentUser = await db.user.findUnique({
        where: { id: activeSession.id },
        select: { id: true, username: true, passwordHash: true },
      });

      if (!currentUser) {
        return { error: "Account not found." };
      }

      if (!verifyPassword(currentPassword, currentUser.passwordHash)) {
        return { error: "Current password is incorrect." };
      }

      const passwordHash = hashPassword(newPassword);
      await db.user.update({
        where: { id: activeSession.id },
        data: { passwordHash },
      });

      await logAction(
        activeSession.id,
        "UPDATE",
        "USER",
        `User "${currentUser.username}" changed their account password.`
      );

      return { success: true };
    } catch (e) {
      console.error("changePasswordAction error:", e);
      return { error: "Failed to update password. Please try again." };
    }
  }

  return (
    <AppLayout user={{ ...session, name: user.name, username: user.username }}>
      <ProfileClient
        user={user}
        updateAccountInfoAction={updateAccountInfoAction}
        changePasswordAction={changePasswordAction}
      />
    </AppLayout>
  );
}
