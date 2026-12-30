"use server";

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import {
  findConflictingPersonAccount,
  findUnclaimedMatchingEmployee,
  formatUsernameConflictError,
  isSamePersonName,
} from "@/lib/nameMatching";
import { invalidateCacheTags } from "@/lib/cachedData";
import { logAction } from "@/lib/audit";

// Hardcoded Palawan office stations
const PALAWAN_OFFICES = [
  "PENRO Palawan",
  "CENRO Coron",
  "CENRO Brookes Point",
  "CENRO Puerto Princesa",
  "CENRO Quezon",
  "CENRO Roxas",
  "CENRO Taytay",
];

export async function registerAction(prevState, formData) {
  const username = formData.get("username")?.trim().toLowerCase();
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");
  const name = formData.get("name")?.trim();

  const employeeId = formData.get("employeeId")?.trim() || null; // Now optional
  const officeName = formData.get("officeName"); // Use office name, not ID
  const position = formData.get("position")?.trim();
  const contactNumber = formData.get("contactNumber")?.trim();
  const birthDate = formData.get("birthDate");
  const gender = formData.get("gender");
  const email = formData.get("email")?.trim();
  const govIdType = formData.get("govIdType")?.trim();
  const govIdNumber = formData.get("govIdNumber")?.trim();

  // Validate required fields (employeeId is now optional)
  if (!username || !password || !confirmPassword || !name || !officeName || !position || !contactNumber) {
    return { error: "Please fill in all required fields." };
  }

  // Validate office name is one of the Palawan offices
  if (!PALAWAN_OFFICES.includes(officeName)) {
    return { error: "Please select a valid office station." };
  }

  if (String(password).length < 4) {
    return { error: "Password must be at least 4 characters." };
  }

  if (password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  try {
    // 1. Check if username already exists (case-insensitive)
    const [allUsers, allEmployees] = await Promise.all([
      db.user.findMany({
        select: { id: true, username: true, name: true, role: true, status: true },
      }),
      db.employee.findMany({
        select: {
          id: true,
          employeeId: true,
          fullName: true,
          user: { select: { id: true, role: true, status: true } },
        },
      }),
    ]);

    const existingUserByUsername = allUsers.find(
      (u) => u.username.toLowerCase() === username.toLowerCase()
    );
    if (existingUserByUsername) {
      return {
        error: formatUsernameConflictError(username, existingUserByUsername, "VIEWER", name),
      };
    }

    // 2. Role-scoped person name check: Staff members (Admin, Agent, Cashier, Bookkeeper, Manager)
    // ARE allowed to register 1 Loaner (VIEWER) account with the same name; only duplicate Loaners are blocked.
    const nameConflict = findConflictingPersonAccount(name, "VIEWER", allUsers, allEmployees, {
      ignoreUnclaimedEmployees: true,
    });
    if (nameConflict) {
      return { error: nameConflict.message };
    }

    // Check if there is an unclaimed legacy Employee profile (e.g. NONMEM placeholder with Old Loans)
    const unclaimedEmp = findUnclaimedMatchingEmployee(name, allEmployees);

    // 3. If employeeId provided, check if it already exists on another record (case-insensitive)
    if (employeeId) {
      const existingEmployee = allEmployees.find(
        (e) =>
          e.employeeId.toLowerCase() === employeeId.toLowerCase() &&
          (!unclaimedEmp || e.id !== unclaimedEmp.id)
      );
      if (existingEmployee) {
        return { error: "Employee ID is already registered." };
      }
    }

    // 4. Get or create the office record
    let office = await db.office.findFirst({ where: { name: officeName } });
    if (!office) {
      office = await db.office.create({ data: { name: officeName } });
    }

    // 5. Claim matching unclaimed legacy Employee (inheriting Old Loans) OR create new Employee + PENDING User
    const passwordHash = hashPassword(password);

    await db.$transaction(async (tx) => {
      let emp;
      if (unclaimedEmp) {
        emp = await tx.employee.update({
          where: { id: unclaimedEmp.id },
          data: {
            ...(employeeId ? { employeeId } : {}),
            fullName: name,
            officeId: office.id,
            position,
            contactNumber,
            birthDate: birthDate || null,
            gender: gender || null,
            email: email || null,
            govIdType: govIdType || null,
            govIdNumber: govIdNumber || null,
            status: "ACTIVE",
          },
        });
      } else {
        emp = await tx.employee.create({
          data: {
            employeeId: employeeId || `EMP-${Date.now()}`, // Auto-generate if not provided
            fullName: name,
            officeId: office.id,
            position,
            contactNumber,
            birthDate: birthDate || null,
            gender: gender || null,
            email: email || null,
            govIdType: govIdType || null,
            govIdNumber: govIdNumber || null,
            status: "ACTIVE",
          },
        });
      }

      // Also auto-link any other unowned OldLoan records whose payeeName matches this borrower
      const unownedOldLoans = await tx.oldLoan.findMany({
        where: {
          employeeId: { not: emp.id },
          employee: { user: null },
        },
        select: { id: true, payeeName: true },
      });
      const matchingOldLoanIds = unownedOldLoans
        .filter((ol) => isSamePersonName(name, ol.payeeName))
        .map((ol) => ol.id);
      if (matchingOldLoanIds.length > 0) {
        await tx.oldLoan.updateMany({
          where: { id: { in: matchingOldLoanIds } },
          data: { employeeId: emp.id },
        });
      }

      const createdUser = await tx.user.create({
        data: {
          username,
          name,
          passwordHash,
          role: "VIEWER",
          status: "PENDING",
          employeeId: emp.id,
          createdByRole: "LOANER",
        },
      });
      await logAction(
        createdUser.id,
        "CREATE",
        "USER",
        `[Account: ${name} (${username})] Self-registered loaner profile submission by Loaner${unclaimedEmp ? " (auto-linked existing legacy profile)" : ""}.`
      );
    });

    invalidateCacheTags(["users", "employees", "old-loans", "bookkeeper", "bookings", "dashboard"]);
    return { success: true };
  } catch (error) {
    console.error("Register Server Action error:", error);
    return { error: "An unexpected error occurred. Please try again." };
  }
}
