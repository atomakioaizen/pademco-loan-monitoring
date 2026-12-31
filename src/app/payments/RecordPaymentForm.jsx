"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import EmployeeCombobox from "@/components/EmployeeCombobox";
import AlertModal from "@/components/AlertModal";
import {
  calculateAccruedPenalty,
  getEffectivePenaltyRate,
  getMonthsDelayed,
} from "@/lib/penalty";

function computeLoanSettlement(loan, defaultPenaltyRate = 1, asOfDateStr = null) {
  if (!loan) {
    return {
      isOverdue: false,
      monthsDelayed: 0,
      penaltyRate: defaultPenaltyRate,
      penaltyPerMonth: 0,
      totalPenalty: 0,
      grandTotal: 0,
      coopMarkup: 0,
      baggageCharge: 0,
      netBaseFare: 0,
      pademcoEarnings: 0,
      schedule: [],
    };
  }

  const asOfDate = asOfDateStr ? new Date(`${asOfDateStr}T00:00:00`) : new Date();
  const dueDate = new Date(loan.dueDate);
  const totalPaid = (loan.totalAmountPayable || 0) - (loan.remainingBalance || 0);
  let status = "UNPAID";
  if (loan.remainingBalance <= 0) status = "PAID";
  else if (totalPaid > 0) status = "PARTIAL";

  const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const asOfDay = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());

  const penaltyRate = getEffectivePenaltyRate(loan, defaultPenaltyRate);
  const totalPenalty = calculateAccruedPenalty(loan, defaultPenaltyRate, asOfDate);
  const isOverdue = status !== "PAID" && (totalPenalty > 0 || dueDay < asOfDay);
  const monthsDelayed = isOverdue ? Math.max(1, getMonthsDelayed(loan.dueDate, asOfDate)) : 0;

  const penaltyPerMonth = Math.round((loan.remainingBalance || 0) * (penaltyRate / 100) * 100) / 100;
  const grandTotal = Math.round(((loan.remainingBalance || 0) + totalPenalty) * 100) / 100;

  const ticketCost = Number(loan.booking?.ticketCost ?? loan.principalAmount ?? 0);
  const coopMarkup = Number(loan.booking?.serviceFee ?? 0);
  const baggageCharge = Number(loan.booking?.baggageFee ?? 0);
  const netBaseFare = Math.max(0, Math.round((ticketCost - coopMarkup - baggageCharge) * 100) / 100);
  const pademcoEarnings = Math.round((coopMarkup + totalPenalty) * 100) / 100;

  const schedule = isOverdue
    ? Array.from({ length: monthsDelayed }, (_, i) => {
        const rowDue = new Date(dueDate);
        rowDue.setMonth(rowDue.getMonth() + i + 1);
        return { monthNumber: i + 1, dueDate: rowDue, penaltyPerMonth };
      })
    : [];

  return {
    isOverdue,
    monthsDelayed,
    penaltyRate,
    penaltyPerMonth,
    totalPenalty,
    grandTotal,
    coopMarkup,
    baggageCharge,
    netBaseFare,
    pademcoEarnings,
    schedule,
  };
}

export default function RecordPaymentForm({
  activeLoans,
  maxActiveFlights,
  defaultPenaltyRate = 1,
  action,
  onSuccess,
}) {
  const router = useRouter();
  const [todayLocal] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });

  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loading, setLoading] = useState(false);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedLoanId, setSelectedLoanId] = useState("");
  const [receiptNumber, setReceiptNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentDate, setPaymentDate] = useState(todayLocal);
  const [amountPaid, setAmountPaid] = useState("");
  const [penaltyAmount, setPenaltyAmount] = useState("0");
  const [ticketPurchased, setTicketPurchased] = useState("");
  const [remarks, setRemarks] = useState("");
  const [showConfirmPaidModal, setShowConfirmPaidModal] = useState(false);

  // Extract unique employees who have active unpaid loans
  const uniqueEmployees = [];
  const empIdsSeen = new Set();
  activeLoans.forEach((loan) => {
    const emp = loan.booking?.employee;
    if (emp && !empIdsSeen.has(emp.id)) {
      empIdsSeen.add(emp.id);
      uniqueEmployees.push(emp);
    }
  });

  const filteredLoans = activeLoans.filter(
    (loan) => loan.booking?.employeeId === selectedEmployeeId
  );

  const selectedLoan = activeLoans.find((l) => l.id === selectedLoanId);
  const selectedBreakdown = computeLoanSettlement(selectedLoan, defaultPenaltyRate, paymentDate);

  const formatPeso = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatDate = (dateVal) => {
    if (!dateVal) return "—";
    return new Date(dateVal).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  function handleSelectLoan(loan, overrideDate = paymentDate) {
    setError(null);
    setSuccess(null);
    if (!loan) {
      setSelectedLoanId("");
      setAmountPaid("");
      setPenaltyAmount("0");
      setTicketPurchased("");
      return;
    }
    const bd = computeLoanSettlement(loan, defaultPenaltyRate, overrideDate);
    setSelectedLoanId(loan.id);
    setPenaltyAmount(bd.totalPenalty.toFixed(2));
    setAmountPaid(bd.grandTotal.toFixed(2));
    setTicketPurchased(loan.booking?.ticketCost ? loan.booking.ticketCost.toFixed(2) : "");
  }

  function handleOpenConfirmModal(e) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!selectedLoanId || !selectedLoan) {
      setError("Step 2: Please click/select the specific flight loan to settle.");
      return;
    }
    if (!receiptNumber.trim()) {
      setError("Please enter the Official Receipt (OR) Number before proceeding to payment.");
      return;
    }
    if (!paymentDate) {
      setError("Please select the Payment Date.");
      return;
    }
    setShowConfirmPaidModal(true);
  }

  async function handleConfirmPaidFinal() {
    setError(null);
    setLoading(true);
    try {
      const formData = new FormData();
      formData.set("loanId", selectedLoanId);
      formData.set("receiptNumber", receiptNumber.trim());
      formData.set("paymentMethod", paymentMethod);
      formData.set("amountPaid", amountPaid);
      formData.set("penaltyAmount", penaltyAmount || "0");
      formData.set("ticketPurchased", ticketPurchased || "0");
      formData.set("paymentDate", paymentDate);
      formData.set("remarks", remarks.trim());

      const res = await action(formData);
      if (res && res.error) {
        setShowConfirmPaidModal(false);
        setError(res.error);
        return;
      }

      setShowConfirmPaidModal(false);
      setSuccess(
        `Payment recorded. ${selectedLoan.booking.employee.fullName} — PNR ${selectedLoan.booking.referenceNumber} (${selectedLoan.booking.destination}) settled on ${formatDate(paymentDate)} under OR #${receiptNumber.trim()}.`
      );
      setSelectedEmployeeId("");
      setSelectedLoanId("");
      setReceiptNumber("");
      setAmountPaid("");
      setPenaltyAmount("0");
      setTicketPurchased("");
      setRemarks("");
      setPaymentMethod("CASH");
      setPaymentDate(todayLocal);
      window.dispatchEvent(new Event("pademco:refresh-notifications"));
      router.refresh();
    } catch {
      setShowConfirmPaidModal(false);
      setError("Failed to confirm payment. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-6 w-full animate-fadeIn">
      <div>
        <h3 className="text-base font-bold text-slate-900">Walk-In Loan Settlement</h3>
        <p className="text-xs text-slate-500 mt-1">
          Select the borrower, choose the specific flight loan to settle, collect payment over the counter, and confirm to issue the Official Receipt.
        </p>
      </div>

      <form onSubmit={handleOpenConfirmModal} noValidate className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
        {/* Left Column: Step 1 Select Name -> Step 2 Click Specific Loan */}
        <div className="space-y-5">
          {/* Step 1: Select Employee */}
          <div>
            <label htmlFor="employeeId" className="block text-sm font-black text-slate-800 mb-1">
              1. Select Borrower Name
            </label>
            <EmployeeCombobox
              employees={uniqueEmployees}
              value={selectedEmployeeId}
              onChange={(val) => {
                setSelectedEmployeeId(val);
                handleSelectLoan(null);
              }}
              maxActiveFlights={maxActiveFlights}
              placeholder="Search or select walk-in borrower name / ID..."
            />
          </div>

          {/* Step 2: Clickable List of Specific Active Loans */}
          {selectedEmployeeId && (
            <div className="space-y-2.5 animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="block text-sm font-black text-slate-800">
                  2. Click Specific Loan to Pay ({filteredLoans.length})
                </span>
                {selectedLoan && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                    ✓ Selected
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {filteredLoans.map((loan) => {
                  const bd = computeLoanSettlement(loan, defaultPenaltyRate, paymentDate);
                  const isPicked = selectedLoanId === loan.id;
                  return (
                    <button
                      key={loan.id}
                      type="button"
                      onClick={() => handleSelectLoan(loan)}
                      className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer ${
                        isPicked
                          ? "border-primary bg-blue-50/70 shadow-sm"
                          : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-black text-primary bg-white border border-blue-200 px-2 py-0.5 rounded-md">
                              PNR: {loan.booking.referenceNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                bd.isOverdue
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-blue-100 text-blue-700"
                              }`}
                            >
                              {bd.isOverdue ? `OVERDUE (${bd.monthsDelayed}m)` : "ACTIVE"}
                            </span>
                          </div>
                          <p className="font-black text-slate-900 text-sm truncate">
                            {loan.booking.destination}
                          </p>
                          <p className="text-[11px] text-slate-500 font-semibold">
                            {loan.booking.airline?.name || "Airline"} • Travel: {formatDate(loan.booking.travelDate)} • Due: {formatDate(loan.dueDate)}
                          </p>
                          {loan.booking.passengerName && (
                            <p className="text-[11px] text-slate-700 font-semibold">
                              Passenger: {loan.booking.passengerName} ({loan.booking.passengerRelationship})
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-base font-black text-slate-900 block">
                            {formatPeso(bd.grandTotal)}
                          </span>
                          {bd.totalPenalty > 0 && (
                            <span className="text-[10px] font-bold text-rose-600 block">
                              incl. +{formatPeso(bd.totalPenalty)} penalty
                            </span>
                          )}
                          <span
                            className={`inline-block mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-black ${
                              isPicked ? "bg-primary text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isPicked ? "✓ Selected" : "Select"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Loan PADEMCO Fee Breakdown + Overdue Penalty Summary */}
          {selectedLoan && (
            <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 text-xs space-y-2 animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                  Ticket &amp; PADEMCO Earnings Breakdown
                </span>
                <span className="text-[10px] font-bold text-primary bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full font-mono">
                  PADEMCO Income: {formatPeso(selectedBreakdown.pademcoEarnings)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] pt-1 border-t border-slate-200/70">
                <div className="flex justify-between text-slate-600">
                  <span>Net Airline Fare:</span>
                  <span className="font-mono font-semibold text-slate-800">{formatPeso(selectedBreakdown.netBaseFare)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Cooperative Markup:</span>
                  <span className="font-mono font-bold text-primary">{formatPeso(selectedBreakdown.coopMarkup)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Baggage Charge:</span>
                  <span className="font-mono font-semibold text-slate-800">{formatPeso(selectedBreakdown.baggageCharge)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Late Penalty ({selectedBreakdown.penaltyRate}%/mo):</span>
                  <span className={`font-mono font-bold ${selectedBreakdown.totalPenalty > 0 ? "text-rose-700" : "text-slate-500"}`}>
                    {formatPeso(selectedBreakdown.totalPenalty)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {selectedLoan && selectedBreakdown.isOverdue && selectedBreakdown.totalPenalty > 0 && (
            <div className="p-3.5 rounded-2xl border border-rose-300 bg-rose-50 text-xs space-y-2 animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="font-bold text-rose-800 uppercase tracking-wider text-[10px]">
                  Overdue Penalty ({selectedBreakdown.monthsDelayed} mo × {selectedBreakdown.penaltyRate}%)
                </span>
                <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full font-mono">
                  +{formatPeso(selectedBreakdown.totalPenalty)}
                </span>
              </div>
              <div className="flex justify-between text-slate-700 font-semibold">
                <span>Remaining Principal:</span>
                <span className="font-mono font-bold">{formatPeso(selectedLoan.remainingBalance)}</span>
              </div>
              <div className="flex justify-between text-rose-900 font-black pt-1.5 border-t border-rose-200">
                <span>Total Cash Settlement Required:</span>
                <span className="font-mono text-sm">{formatPeso(selectedBreakdown.grandTotal)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Step 3 OR Details & Pay Action */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-4">
            <span className="block text-sm font-black text-slate-800">
              3. Official Receipt &amp; Settlement Details
            </span>

            <div>
              <label htmlFor="receiptNumber" className="block text-xs font-bold text-slate-700 mb-1">
                Official Receipt (OR) Number *
              </label>
              <input
                type="text"
                id="receiptNumber"
                required
                autoComplete="off"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                placeholder="e.g., OR-2026-9901"
                className="block w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-base sm:text-sm font-mono font-bold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="paymentMethod" className="block text-xs font-bold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  id="paymentMethod"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 text-base sm:text-sm bg-white font-semibold"
                >
                  <option value="CASH">CASH (Walk-In)</option>
                  <option value="GCASH">GCASH</option>
                  <option value="BANK_TRANSFER">BANK TRANSFER</option>
                </select>
              </div>
              <div>
                <label htmlFor="paymentDate" className="block text-xs font-bold text-slate-700 mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  id="paymentDate"
                  required
                  value={paymentDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setPaymentDate(nextDate);
                    if (selectedLoan) {
                      const bd = computeLoanSettlement(selectedLoan, defaultPenaltyRate, nextDate);
                      setPenaltyAmount(bd.totalPenalty.toFixed(2));
                      setAmountPaid(bd.grandTotal.toFixed(2));
                    }
                  }}
                  className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900 text-base sm:text-sm bg-white font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="amountPaid" className="block text-xs font-bold text-slate-700 mb-1">
                  Full Settlement Amount (₱)
                </label>
                <input
                  type="number"
                  id="amountPaid"
                  readOnly
                  value={amountPaid}
                  placeholder="0.00"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-100 text-emerald-800 cursor-not-allowed px-3.5 py-2.5 text-base sm:text-sm font-mono font-black"
                />
              </div>
              <div>
                <label htmlFor="penaltyAmount" className="block text-xs font-bold text-slate-700 mb-1">
                  Penalty Collected (₱)
                </label>
                <input
                  type="number"
                  id="penaltyAmount"
                  step="0.01"
                  min="0"
                  value={penaltyAmount}
                  onChange={(e) => setPenaltyAmount(e.target.value)}
                  placeholder="0.00"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 text-base sm:text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="remarks" className="block text-xs font-bold text-slate-700 mb-1">
                Remarks (Optional)
              </label>
              <input
                type="text"
                id="remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Walk-in cash payment at PADEMCO office"
                className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-slate-900 text-base sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !selectedLoanId}
              className="w-full h-11 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-45"
            >
              Proceed to Confirmation
            </button>
          </div>
        </div>
      </form>

      {/* Step 4: Final Settlement Confirmation Modal — Horizontal PC Layout */}
      {showConfirmPaidModal && selectedLoan && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="text-base font-bold text-slate-900">Confirm Payment Settlement</h4>
                <p className="text-xs text-slate-500">Verify cash handover before posting Official Receipt</p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmPaidModal(false)}
                className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <p className="text-slate-600 font-medium leading-relaxed">
                Confirm only <strong>after</strong> receiving the payment face-to-face. Clicking <strong>Confirm Payment &amp; Issue OR</strong> will immediately mark this loan settled and update the borrower&apos;s account.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Receipt &amp; Borrower Details
                  </span>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Borrower</span>
                    <span className="font-bold text-slate-900 text-right">{selectedLoan.booking.employee.fullName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Flight Loan</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {selectedLoan.booking.destination} ({selectedLoan.booking.referenceNumber})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Official Receipt</span>
                    <span className="font-mono font-bold text-primary">{receiptNumber.trim()}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Date &amp; Method</span>
                    <span className="font-semibold text-slate-800">{formatDate(paymentDate)} • {paymentMethod}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col justify-between space-y-2">
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Amount Breakdown
                    </span>
                    <div className="flex justify-between text-slate-500">
                      <span>Net Airline Fare</span>
                      <span className="font-mono">{formatPeso(selectedBreakdown.netBaseFare)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Cooperative Markup (PADEMCO)</span>
                      <span className="font-mono font-semibold text-primary">{formatPeso(selectedBreakdown.coopMarkup)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Baggage Charge</span>
                      <span className="font-mono">{formatPeso(selectedBreakdown.baggageCharge)}</span>
                    </div>
                    {Number(penaltyAmount) > 0 && (
                      <div className="flex justify-between text-rose-700">
                        <span>Late Penalty Collected</span>
                        <span className="font-mono font-semibold">+{formatPeso(penaltyAmount)}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-baseline gap-2 pt-2.5 border-t border-slate-200">
                    <span className="font-bold text-slate-800">Amount Received</span>
                    <span className="font-mono font-black text-emerald-700 text-lg">
                      {formatPeso(amountPaid)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setShowConfirmPaidModal(false)}
                  className="h-10 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleConfirmPaidFinal}
                  className="h-10 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold shadow-2xs cursor-pointer"
                >
                  {loading ? "Posting Payment..." : "Confirm Payment & Issue OR"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AlertModal
        open={Boolean(error || success)}
        variant={error ? "error" : "success"}
        title={error ? "Unable to Process Payment" : "Payment Recorded"}
        message={error || success}
        onClose={() => {
          const wasSuccess = Boolean(success);
          setError(null);
          setSuccess(null);
          if (wasSuccess && onSuccess) onSuccess();
        }}
      />
    </div>
  );
}
