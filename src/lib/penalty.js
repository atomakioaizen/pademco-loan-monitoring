/**
 * Dynamic Late Penalty & PADEMCO Cooperative Earnings Helper
 * Business Rules:
 * 1. Payment Due Date is automatically 1 calendar month after Loan Start Date.
 * 2. Monthly Late Penalty uses the Admin-configured rate locked on the Loan record (`loan.interestRate`),
 *    falling back to Admin's current `settings.interest_rate` if `loan.interestRate` was 0/null.
 * 3. Total Penalty = Remaining Principal Balance * (Effective Rate / 100) * Months Delayed.
 * 4. Total Fare (`booking.ticketCost`) ALREADY includes Cooperative Markup (`booking.serviceFee`)
 *    and Baggage Charge (`booking.baggageFee`).
 *    -> Net Airline Base Fare = max(0, ticketCost - serviceFee - baggageFee)
 *    -> PADEMCO Realized Earnings = Realized Cooperative Markup + Collected Late Penalties + Collected Interest.
 */

export function getEffectivePenaltyRate(loan, defaultRatePercent = 1) {
  if (loan && loan.interestRate != null && Number(loan.interestRate) > 0) {
    return parseFloat(loan.interestRate);
  }
  const fallback = parseFloat(defaultRatePercent);
  return !isNaN(fallback) && fallback >= 0 ? fallback : 1;
}

export function getMonthsDelayed(dueDateInput, asOfDateInput = new Date()) {
  if (!dueDateInput) return 0;
  const dueDate = new Date(dueDateInput);
  const today = new Date(asOfDateInput);
  const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (dueDay >= todayDay) return 0;

  let monthsDelayed =
    (todayDay.getFullYear() - dueDay.getFullYear()) * 12 +
    (todayDay.getMonth() - dueDay.getMonth());
  if (todayDay.getDate() > dueDay.getDate()) monthsDelayed += 1;
  return Math.max(1, monthsDelayed);
}

export function calculateAccruedPenalty(loan, defaultRatePercent = 1, asOfDateInput = new Date()) {
  if (!loan || !loan.dueDate || (loan.remainingBalance || 0) <= 0 || loan.status === "FULLY_PAID") {
    return 0;
  }
  const dueDate = new Date(loan.dueDate);
  const today = new Date(asOfDateInput);
  const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (loan.status !== "OVERDUE" && dueDay >= todayDay) {
    return 0;
  }

  const rate = getEffectivePenaltyRate(loan, defaultRatePercent);
  const months = getMonthsDelayed(loan.dueDate, today);
  const effectiveMonths = loan.status === "OVERDUE" ? Math.max(1, months) : months;
  const remaining = Number(loan.remainingBalance) || 0;

  const penalty = remaining * (rate / 100) * effectiveMonths;
  return Math.round(penalty * 100) / 100;
}

/**
 * Computes complete PADEMCO cooperative earnings and fare breakdown for a single Loan
 * (with `booking` and optional `payments`).
 */
export function computeLoanEarnings(loan, defaultRatePercent = 1, asOfDateInput = new Date()) {
  const isCancelledCleared = ["CANCELLED_CLEARED", "REFUNDED"].includes(loan?.booking?.bookingStatus);
  const totalLoan = Number(loan?.totalAmountPayable ?? loan?.booking?.ticketCost ?? loan?.principalAmount ?? 0);
  const ticketCost = Number(loan?.booking?.ticketCost ?? loan?.principalAmount ?? totalLoan);
  const coopMarkup = isCancelledCleared ? 0 : Number(loan?.booking?.serviceFee ?? 0);
  const baggageCharge = isCancelledCleared ? 0 : Number(loan?.booking?.baggageFee ?? 0);
  const netBaseFare = isCancelledCleared
    ? 0
    : Math.max(0, Math.round((ticketCost - coopMarkup - baggageCharge) * 100) / 100);

  const payments = Array.isArray(loan?.payments) ? loan.payments : [];
  const totalCashPaid = payments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
  const paidPenalty = Math.round(
    payments.reduce((sum, p) => sum + (Number(p.penaltyAmount) || 0), 0) * 100
  ) / 100;
  const accruedPenalty = calculateAccruedPenalty(loan, defaultRatePercent, asOfDateInput);

  const remainingBalance = Number(loan?.remainingBalance ?? 0);
  const isFullyPaid = !isCancelledCleared && (loan?.status === "FULLY_PAID" || remainingBalance <= 0);
  const principalPaid = Math.max(0, totalLoan - remainingBalance);
  const paidRatio =
    isCancelledCleared
      ? 0
      : isFullyPaid
      ? 1
      : totalLoan > 0
      ? Math.min(1, Math.max(0, principalPaid / totalLoan))
      : 0;

  const interestTarget = isCancelledCleared ? 0 : Number(loan?.interestAmount ?? 0);
  const realizedInterest = Math.round(interestTarget * paidRatio * 100) / 100;
  const realizedMarkup = isCancelledCleared
    ? 0
    : isFullyPaid
    ? coopMarkup
    : Math.round(coopMarkup * paidRatio * 100) / 100;
  const pendingMarkup = isCancelledCleared
    ? 0
    : Math.max(0, Math.round((coopMarkup - realizedMarkup) * 100) / 100);

  const realizedEarnings = Math.round((realizedMarkup + paidPenalty + realizedInterest) * 100) / 100;
  const projectedTotalEarnings = Math.round(
    (coopMarkup + paidPenalty + accruedPenalty + interestTarget) * 100
  ) / 100;

  const penaltyRate = getEffectivePenaltyRate(loan, defaultRatePercent);

  return {
    totalLoan: isCancelledCleared ? 0 : totalLoan,
    ticketCost,
    netBaseFare,
    coopMarkup,
    baggageCharge,
    totalCashPaid,
    paidPenalty,
    accruedPenalty,
    realizedMarkup,
    pendingMarkup,
    realizedInterest,
    realizedEarnings,
    projectedTotalEarnings,
    remainingBalance,
    isFullyPaid,
    isCancelledCleared,
    penaltyRate,
  };
}
