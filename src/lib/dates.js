/**
 * Adds exact calendar months safely without JS month-end rollover overflow
 * (e.g., Jan 31 + 1 month -> Feb 28/29 instead of Mar 3; Dec 30 + 1 month -> Jan 30).
 *
 * @param {Date|string} startDate
 * @param {number} months
 * @returns {Date}
 */
export function addCalendarMonths(startDate = new Date(), months = 1) {
  const base =
    typeof startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())
      ? new Date(`${startDate.trim()}T00:00:00`)
      : new Date(startDate);
  if (isNaN(base.getTime())) {
    return new Date();
  }
  const origDay = base.getDate();
  const target = new Date(base.getFullYear(), base.getMonth() + months, 1);
  const lastDayOfTargetMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(origDay, lastDayOfTargetMonth));
  return target;
}

/**
 * Formats a Date into local YYYY-MM-DD string.
 */
export function formatDateInputStr(dateInput = new Date()) {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns the automatic Payment Due Date string (YYYY-MM-DD) exactly 1 calendar month
 * after `loanStartDateStr`.
 */
export function addOneMonthDateStr(loanStartDateStr) {
  return formatDateInputStr(addCalendarMonths(loanStartDateStr || new Date(), 1));
}

/**
 * Calculates a due date that is exactly `businessDays` (default 30) working days
 * after `startDate`, excluding Saturdays and Sundays.
 * 
 * @param {Date|string} startDate 
 * @param {number} businessDays 
 * @returns {Date}
 */
export function calculateBusinessDaysDueDate(startDate = new Date(), businessDays = 30) {
  const currentDate = new Date(startDate);
  if (isNaN(currentDate.getTime())) {
    return new Date();
  }

  let daysAdded = 0;
  while (daysAdded < businessDays) {
    currentDate.setDate(currentDate.getDate() + 1);
    const dayOfWeek = currentDate.getDay();
    // 0 = Sunday, 6 = Saturday
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      daysAdded++;
    }
  }

  return currentDate;
}

/**
 * Formats a date object or string into a human-readable Philippine format: "MMM DD, YYYY"
 * 
 * @param {Date|string} dateInput 
 * @returns {string}
 */
export function formatDateReadable(dateInput) {
  if (!dateInput) return "N/A";
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "N/A";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
