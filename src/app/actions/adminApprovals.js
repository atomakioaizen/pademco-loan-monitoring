"use server";

import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import {
  findExistingMatchingName,
  findUnclaimedMatchingEmployee,
  isSamePersonName,
} from "@/lib/nameMatching";
import { invalidateCacheTags } from "@/lib/cachedData";
import { revalidatePath } from "next/cache";

export async function approveUserAction(userId) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return { error: "Unauthorized access." };
  }

  try {
    const pendingUser = await db.user.findUnique({
      where: { id: userId },
    });

    if (!pendingUser) {
      return { error: "User registration request not found." };
    }

    const [allUsers, allEmployees] = await Promise.all([
      db.user.findMany({ select: { id: true, username: true, name: true } }),
      db.employee.findMany({
        select: {
          id: true,
          fullName: true,
          user: { select: { id: true } },
        },
      }),
    ]);

    // Case-insensitive duplicate username check
    const duplicateUserByUsername = allUsers.find(
      (u) => u.username.toLowerCase() === pendingUser.username.toLowerCase() && u.id !== userId
    );

    if (duplicateUserByUsername) {
      return {
        error: `Cannot approve. The username "${pendingUser.username}" has already been taken by another account.`,
      };
    }

    // Smart duplicate full name check (ignores unclaimed legacy Old Loan placeholders)
    const duplicateName = findExistingMatchingName(
      pendingUser.name,
      allUsers,
      allEmployees,
      userId,
      pendingUser.employeeId,
      { ignoreUnclaimedEmployees: true }
    );

    if (duplicateName) {
      return {
        error: `Cannot approve. An account or profile with the name "${duplicateName}" already exists in the system.`,
      };
    }

    const user = await db.$transaction(async (tx) => {
      // If an unclaimed legacy Employee placeholder matches this user's name, transfer its Old Loans
      if (pendingUser.employeeId) {
        const unclaimedEmp = findUnclaimedMatchingEmployee(
          pendingUser.name,
          allEmployees,
          pendingUser.employeeId
        );
        if (unclaimedEmp) {
          await tx.oldLoan.updateMany({
            where: { employeeId: unclaimedEmp.id },
            data: { employeeId: pendingUser.employeeId },
          });
          const bookingCount = await tx.booking.count({ where: { employeeId: unclaimedEmp.id } });
          if (bookingCount === 0) {
            await tx.employee.delete({ where: { id: unclaimedEmp.id } }).catch(() => {});
          }
        }

        // Also link any other unowned OldLoan rows whose payeeName matches
        const unownedOldLoans = await tx.oldLoan.findMany({
          where: {
            employeeId: { not: pendingUser.employeeId },
            employee: { user: null },
          },
          select: { id: true, payeeName: true },
        });
        const matchingIds = unownedOldLoans
          .filter((ol) => isSamePersonName(pendingUser.name, ol.payeeName))
          .map((ol) => ol.id);
        if (matchingIds.length > 0) {
          await tx.oldLoan.updateMany({
            where: { id: { in: matchingIds } },
            data: { employeeId: pendingUser.employeeId },
          });
        }
      }

      return tx.user.update({
        where: { id: userId },
        data: { status: "APPROVED" },
      });
    });

    await logAction(session.id, "UPDATE", "USER", `Admin approved registration request for ${user.username}.`);

    invalidateCacheTags(["users", "employees", "old-loans", "bookkeeper", "bookings", "dashboard"]);
    revalidatePath("/");
    revalidatePath("/employees");
    return { success: true };
  } catch (error) {
    console.error("approveUserAction error:", error);
    return { error: "Failed to approve registration." };
  }
}

export async function declineUserAction(userId) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return { error: "Unauthorized access." };
  }

  try {
    const user = await db.user.update({
      where: { id: userId },
      data: { status: "DECLINED" },
    });

    await logAction(session.id, "UPDATE", "USER", `Admin declined registration request for ${user.username}.`);

    invalidateCacheTags(["users", "dashboard"]);
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("declineUserAction error:", error);
    return { error: "Failed to decline registration." };
  }
}
