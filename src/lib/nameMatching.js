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
