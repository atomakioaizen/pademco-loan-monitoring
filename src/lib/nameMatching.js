/**
 * Smart Filipino-aware person name normalization and matching.
 * Handles variations such as:
 * - "Maria Santos" vs "MARIA SANTOS" vs "maria santos"
 * - "Santos, Maria" vs "Maria Santos" vs "Santos Maria"
 * - "Gregas, Arjay T" vs "ARJAY GREGAS" (middle initial on one side)
 * - "FELIZARDO B. CAYATOC" vs "Felizardo Cayatoc" (middle initial omitted)
 * - "Gregas, Arjay Torres" vs "ARJAY GREGAS" (full middle name in "LN, FN MN" format)
 * - "Cayatoc, Felizardo Barrientos" vs "FELIZARDO B. CAYATOC" (middle name matches middle initial)
 * - "Ma. Teresa Cruz" vs "Maria Teresa Cruz"
 * - Suffixes like Jr., Sr., II, III, IV (ignored if omitted on one side; rejects conflicting suffixes)
 */

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

function cleanNameString(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['"`.-]/g, " ")
    .replace(/\bma\b/g, "maria")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNameParts(raw) {
  const s = String(raw || "").toLowerCase().trim();
  const hasComma = s.includes(",");
  const splitTokens = (str) => cleanNameString(str).split(" ").filter(Boolean);

  let allTokens = splitTokens(s.replace(/,/g, " "));
  const foundSuffixes = allTokens.filter((t) => NAME_SUFFIXES.has(t));
  allTokens = allTokens.filter((t) => !NAME_SUFFIXES.has(t));

  const coreTokens = allTokens.filter((t) => t.length > 1);
  const initials = allTokens.filter((t) => t.length === 1);

  // Detect "LN, FN [MN]" structure where the trailing token after comma may be a middle name/initial
  let commaNoMiddle = null;
  let commaMiddleWord = null;
  if (hasComma) {
    const parts = s.split(",");
    const ln = splitTokens(parts[0]).filter((t) => !NAME_SUFFIXES.has(t));
    const rest = splitTokens(parts.slice(1).join(" ")).filter((t) => !NAME_SUFFIXES.has(t));
    if (ln.length >= 1 && rest.length >= 2) {
      commaMiddleWord = rest[rest.length - 1];
      commaNoMiddle = [...ln, ...rest.slice(0, -1)].filter((t) => t.length > 1);
    }
  }

  return { coreTokens, initials, foundSuffixes, commaNoMiddle, commaMiddleWord };
}

export function isSamePersonName(name1, name2) {
  if (!name1 || !name2) return false;

  const p1 = parseNameParts(name1);
  const p2 = parseNameParts(name2);

  // If both names specify suffixes and they differ (e.g. Jr vs Sr), they are different people
  if (
    p1.foundSuffixes.length > 0 &&
    p2.foundSuffixes.length > 0 &&
    [...p1.foundSuffixes].sort().join(" ") !== [...p2.foundSuffixes].sort().join(" ")
  ) {
    return false;
  }

  // 1. Core token match (handles order differences + optional 1-letter middle initial on either side)
  const s1 = [...p1.coreTokens].sort().join(" ");
  const s2 = [...p2.coreTokens].sort().join(" ");
  if (p1.coreTokens.length >= 1 && s1 === s2) {
    // Reject if both have middle initials and they disagree (e.g. "Juan A. Cruz" vs "Juan B. Cruz")
    if (
      p1.initials.length > 0 &&
      p2.initials.length > 0 &&
      [...p1.initials].sort().join(" ") !== [...p2.initials].sort().join(" ")
    ) {
      return false;
    }
    return true;
  }

  // 2. "LN, FN MiddleName" vs "FN [MI] LN"
  const checkCommaWithMiddle = (withComma, other) => {
    if (!withComma.commaNoMiddle || withComma.commaNoMiddle.length < 2) return false;
    const c1 = [...withComma.commaNoMiddle].sort().join(" ");
    const c2 = [...other.coreTokens].sort().join(" ");
    if (c1 !== c2) return false;
    // If the other side has a middle initial, verify it matches the first letter of the middle name
    if (other.initials.length > 0 && withComma.commaMiddleWord) {
      return other.initials.some((init) => withComma.commaMiddleWord.startsWith(init));
    }
    return true;
  };
  if (checkCommaWithMiddle(p1, p2) || checkCommaWithMiddle(p2, p1)) {
    return true;
  }

  // 3. "FN MiddleName LN" (no comma) vs "FN MI LN" where extra word starts with the middle initial
  const checkExpandedInitial = (longer, shorter) => {
    if (longer.coreTokens.length !== shorter.coreTokens.length + 1) return false;
    if (shorter.coreTokens.length < 2 || shorter.initials.length === 0) return false;
    const extra = longer.coreTokens.filter((t) => !shorter.coreTokens.includes(t));
    const missing = shorter.coreTokens.filter((t) => !longer.coreTokens.includes(t));
    if (extra.length !== 1 || missing.length !== 0) return false;
    return shorter.initials.some((init) => extra[0].startsWith(init));
  };
  if (checkExpandedInitial(p1, p2) || checkExpandedInitial(p2, p1)) {
    return true;
  }

  return false;
}

export const STAFF_ROLES = new Set([
  "ADMIN",
  "MANAGER",
  "AGENT",
  "CASHIER",
  "BOOKKEEPER",
]);

export function isStaffRole(role) {
  return STAFF_ROLES.has(String(role || "").toUpperCase());
}

export function getAccountRoleLabel(role) {
  switch (String(role || "").toUpperCase()) {
    case "ADMIN":
      return "Administrator";
    case "MANAGER":
      return "Manager";
    case "AGENT":
      return "Booking Agent";
    case "CASHIER":
      return "Cashier";
    case "BOOKKEEPER":
      return "Bookkeeper";
    case "VIEWER":
      return "Member (Loaner)";
    default:
      return role || "Account";
  }
}

export function suggestRoleUsername(username, targetRole) {
  const base = String(username || "")
    .trim()
    .toLowerCase()
    .replace(/\.(admin|manager|agent|cashier|bookkeeper|loaner)$/i, "");
  const suffixMap = {
    ADMIN: "admin",
    MANAGER: "manager",
    AGENT: "agent",
    CASHIER: "cashier",
    BOOKKEEPER: "bookkeeper",
    VIEWER: "loaner",
  };
  const suffix = suffixMap[String(targetRole || "").toUpperCase()] || "user";
  return base ? `${base}.${suffix}` : `user.${suffix}`;
}

/**
 * Builds a clear, actionable username conflict message.
 * Login usernames must always be unique so `/login` knows which role portal to open,
 * even when the same person holds both 1 Staff role and 1 Loaner account.
 */
export function formatUsernameConflictError(
  username,
  conflictingUser,
  targetRole,
  targetName = ""
) {
  const cleanUsername = String(username || "").trim().toLowerCase();
  const conflictRole = String(conflictingUser?.role || "").toUpperCase();
  const desiredRole = String(targetRole || "").toUpperCase();
  const conflictRoleLabel = getAccountRoleLabel(conflictRole);
  const desiredRoleLabel = getAccountRoleLabel(desiredRole);

  const crossesStaffLoanerBoundary =
    Boolean(conflictRole) &&
    Boolean(desiredRole) &&
    isStaffRole(conflictRole) !== isStaffRole(desiredRole);

  if (crossesStaffLoanerBoundary) {
    const suggested = suggestRoleUsername(cleanUsername, desiredRole);
    const samePerson =
      Boolean(targetName) &&
      Boolean(conflictingUser?.name) &&
      isSamePersonName(targetName, conflictingUser.name);

    if (samePerson) {
      return `Login username "${cleanUsername}" is already used by your ${conflictRoleLabel} account. You can keep the exact same Full Name, just use a different Login Username for your ${desiredRoleLabel} account (e.g. "${suggested}").`;
    }

    return `Login username "${cleanUsername}" is already used by a ${conflictRoleLabel} account. Staff and Loaner accounts can share the same Full Name, but each account needs its own Login Username (e.g. "${suggested}").`;
  }

  return `Login username "${cleanUsername}" is already taken by another ${conflictRoleLabel} account. Please choose a different username.`;
}

/**
 * Enforces PADEMCO's person-account uniqueness policy:
 * - Each real person may hold AT MOST 1 Staff account (across ALL 5 staff roles:
 *   ADMIN, MANAGER, AGENT, CASHIER, BOOKKEEPER) AND AT MOST 1 Loaner (VIEWER) account.
 * - Holding BOTH 1 Staff account + 1 Loaner account with the exact same name IS ALLOWED.
 * - Holding multiple Loaner accounts with the same name is BLOCKED.
 * - Holding multiple Staff accounts (same role or different staff roles, e.g. Admin + Agent)
 *   with the same name is BLOCKED.
 * - DECLINED accounts do not block re-registration.
 *
 * Returns `{ name, role, reason, message }` if blocked, or `null` if allowed.
 */
export function findConflictingPersonAccount(
  inputName,
  targetRole,
  allUsers = [],
  allEmployees = [],
  options = {}
) {
  if (!inputName) return null;

  const {
    excludeUserId = null,
    excludeEmployeeId = null,
    ignoreUnclaimedEmployees = true,
  } = options;

  const normalizedTargetRole = String(targetRole || "VIEWER").toUpperCase();
  const targetIsStaff = isStaffRole(normalizedTargetRole);

  if (targetIsStaff) {
    // Staff pool: block ONLY if another non-declined STAFF account matches the same person name.
    // Loaner (VIEWER) accounts and Employee profiles are intentionally allowed to share the same name.
    for (const u of allUsers) {
      if (excludeUserId && u.id === excludeUserId) continue;
      if (String(u.status || "").toUpperCase() === "DECLINED") continue;
      if (!isStaffRole(u.role)) continue;

      if (u.name && isSamePersonName(inputName, u.name)) {
        const existingRoleLabel = getAccountRoleLabel(u.role);
        const sameRole = String(u.role || "").toUpperCase() === normalizedTargetRole;
        return {
          name: u.name,
          role: u.role,
          reason: "STAFF_DUPLICATE",
          message: sameRole
            ? `A ${existingRoleLabel} account for "${u.name}" already exists. Duplicate ${existingRoleLabel} accounts with the same name are not allowed.`
            : `"${u.name}" already holds a Staff account (${existingRoleLabel}). Each person can only hold 1 Staff role plus 1 Loaner account.`,
        };
      }
    }
    return null;
  }

  // Loaner (VIEWER) pool: block ONLY if another non-declined VIEWER account (or claimed Employee)
  // matches the same person name. Staff accounts are intentionally allowed to share the same name.
  for (const u of allUsers) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (String(u.status || "").toUpperCase() === "DECLINED") continue;
    if (String(u.role || "").toUpperCase() !== "VIEWER") continue;

    if (u.name && isSamePersonName(inputName, u.name)) {
      return {
        name: u.name,
        role: "VIEWER",
        reason: "LOANER_DUPLICATE",
        message: `A Loaner account for "${u.name}" already exists. Multiple Loaner accounts with the same name are not allowed.`,
      };
    }
  }

  for (const e of allEmployees) {
    if (excludeEmployeeId && e.id === excludeEmployeeId) continue;
    if (!e.user) {
      if (ignoreUnclaimedEmployees) continue;
    } else {
      if (excludeUserId && e.user.id === excludeUserId) continue;
      if (String(e.user.status || "").toUpperCase() === "DECLINED") continue;
      if (e.user.role && String(e.user.role).toUpperCase() !== "VIEWER") continue;
    }

    if (e.fullName && isSamePersonName(inputName, e.fullName)) {
      return {
        name: e.fullName,
        role: "VIEWER",
        reason: "LOANER_DUPLICATE",
        message: `A Loaner profile for "${e.fullName}" already exists. Multiple Loaner accounts with the same name are not allowed.`,
      };
    }
  }

  return null;
}

/**
 * Checks if a name matches any existing User name or Employee fullName in the database.
 * When `options.ignoreUnclaimedEmployees` is true, Employee records without a linked User
 * account (e.g. legacy Old Loan non-member placeholders) are NOT treated as blocking duplicates,
 * allowing new registrations to claim and upgrade those profiles instead.
 * Returns the matching existing name if found, or null if unique.
 */
export function findExistingMatchingName(
  inputName,
  allUsers = [],
  allEmployees = [],
  excludeUserId = null,
  excludeEmployeeId = null,
  options = {}
) {
  if (!inputName) return null;
  const { ignoreUnclaimedEmployees = false } = options;

  for (const u of allUsers) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (u.name && isSamePersonName(inputName, u.name)) {
      return u.name;
    }
  }

  for (const e of allEmployees) {
    if (excludeEmployeeId && e.id === excludeEmployeeId) continue;
    if (ignoreUnclaimedEmployees && !e.user) continue;
    if (e.fullName && isSamePersonName(inputName, e.fullName)) {
      return e.fullName;
    }
  }

  return null;
}

/**
 * Finds an existing Employee record that has NO linked User login (`!e.user`)
 * and matches `inputName` (such as a legacy Schedule-6 Non-Member placeholder).
 * Used during registration/creation so the new account inherits existing Old Loans.
 */
export function findUnclaimedMatchingEmployee(inputName, allEmployees = [], excludeEmployeeId = null) {
  if (!inputName) return null;

  for (const e of allEmployees) {
    if (excludeEmployeeId && e.id === excludeEmployeeId) continue;
    if (e.user) continue;
    if (e.fullName && isSamePersonName(inputName, e.fullName)) {
      return e;
    }
  }

  return null;
}
