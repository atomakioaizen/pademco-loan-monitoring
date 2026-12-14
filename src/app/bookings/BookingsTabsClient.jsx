"use client";

import React, { useState } from "react";
import BookingTableClient from "./BookingTableClient";
import BookingFormClient from "./BookingFormClient";
import TicketRequestsQueueClient from "./TicketRequestsQueueClient";

export default function BookingsTabsClient({
  bookings,
  airlines,
  session,
  maxActiveFlights,
  cancelBookingAction,
  updateBookingAction,
  processRefundAction,
  employees,
  settings,
  createBookingAction,
  requestOldLoanApprovalAction,
  ticketRequests = [],
  agents = [],
  initialTab = "FORM",
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // "REQUESTS" | "FORM" | "LEDGER"
  const [prefillRequest, setPrefillRequest] = useState(null);
  const [bookingSuccessModal, setBookingSuccessModal] = useState(null);
  const [bookingBanner, setBookingBanner] = useState(null);

  const showFormOption = session.role === "AGENT" || session.role === "ADMIN";
  const pendingCount = ticketRequests.filter((r) =>
    session.role === "ADMIN"
      ? ["ASSIGNED", "PRICE_ACCEPTED", "OPEN_POOL"].includes(r.status)
      : (["ASSIGNED", "PRICE_ACCEPTED"].includes(r.status) && r.assignedAgentId === session.id) || r.status === "OPEN_POOL"
  ).length;

  function handleConvertToBooking(req) {
    setPrefillRequest(req);
    setActiveTab("FORM");
  }

  return (
    <div className="space-y-6">
      {bookingBanner && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-5 py-3.5 flex items-center justify-between gap-4 text-xs text-emerald-900">
          <div>
            <p className="font-bold text-emerald-900">
              Booking Successful — Reference {bookingBanner.referenceNumber}
            </p>
            <p className="text-emerald-800 mt-0.5">
              {bookingBanner.employeeName} &bull; {bookingBanner.destination} &bull; Final Loan:{" "}
              <span className="font-mono font-bold">
                ₱{Number(bookingBanner.ticketCost || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBookingBanner(null)}
            className="px-3 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tab Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1.5 gap-1.5 rounded-xl border select-none">
        {showFormOption && (
          <button
            onClick={() => setActiveTab("REQUESTS")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer border select-none ${
              activeTab === "REQUESTS"
                ? "bg-white text-primary border-slate-200 shadow-2xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/60 border-transparent"
            }`}
          >
            <span>Ticket Requests</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold">
                {pendingCount}
              </span>
            )}
          </button>
        )}

        {showFormOption && (
          <button
            onClick={() => setActiveTab("FORM")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer border select-none ${
              activeTab === "FORM"
                ? "bg-white text-primary border-slate-200 shadow-2xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/60 border-transparent"
            }`}
          >
            <span>New Booking</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab("LEDGER")}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer border select-none ${
            activeTab === "LEDGER"
              ? "bg-white text-primary border-slate-200 shadow-2xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/60 border-transparent"
          }`}
        >
          <span>Bookings &amp; Loans Ledger</span>
        </button>
      </div>

      {/* Tab Contents */}
      <div className="w-full">
        {activeTab === "REQUESTS" && showFormOption ? (
          <TicketRequestsQueueClient
            requests={ticketRequests}
            agents={agents}
            session={session}
            onConvertToBooking={handleConvertToBooking}
          />
        ) : activeTab === "LEDGER" ? (
          <div className="w-full">
            <BookingTableClient
              bookings={bookings}
              airlines={airlines}
              session={session}
              maxActiveFlights={maxActiveFlights}
              cancelBookingAction={cancelBookingAction}
              updateBookingAction={updateBookingAction}
              processRefundAction={processRefundAction}
              settings={settings}
            />
          </div>
        ) : (
          showFormOption && (
            <div className="w-full">
              <BookingFormClient
                key={prefillRequest?.id || "manual-booking-form"}
                employees={employees}
                airlines={airlines}
                settings={settings}
                createBookingAction={createBookingAction}
                requestOldLoanApprovalAction={requestOldLoanApprovalAction}
                prefillRequest={prefillRequest}
                onClearPrefill={() => setPrefillRequest(null)}
                onSuccess={(summary) => {
                  setPrefillRequest(null);
                  setActiveTab("LEDGER");
                  if (summary) {
                    setBookingSuccessModal(summary);
                    setBookingBanner(summary);
                  }
                  window.dispatchEvent(new Event("pademco:refresh-notifications"));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          )
        )}
      </div>

      {/* Booking Successful Confirmation Modal */}
      {bookingSuccessModal && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-success-title"
        >
          <div className="fixed inset-0" onClick={() => setBookingSuccessModal(null)} />
          <div className="relative z-10 bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                    Ticket Issued &amp; Loan Activated
                  </span>
                  <h3 id="booking-success-title" className="text-base font-bold text-slate-900">
                    Booking Successful
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBookingSuccessModal(null)}
                aria-label="Close"
                className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-6 py-5 space-y-4 text-sm text-slate-600">
              <p className="leading-relaxed">
                The flight ticket has been booked and the loan account is now active in the member&apos;s portal.
              </p>

              <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200/70 overflow-hidden text-xs">
                <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-500 font-medium">Reference / PNR</span>
                  <span className="font-mono font-bold text-primary">{bookingSuccessModal.referenceNumber}</span>
                </div>
                {bookingSuccessModal.requestCode && (
                  <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                    <span className="text-slate-500 font-medium">Request Code</span>
                    <span className="font-mono font-semibold text-slate-800">{bookingSuccessModal.requestCode}</span>
                  </div>
                )}
                <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-500 font-medium">Member</span>
                  <span className="font-semibold text-slate-900 text-right">{bookingSuccessModal.employeeName}</span>
                </div>
                <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-500 font-medium">Airline</span>
                  <span className="font-semibold text-slate-800 text-right">{bookingSuccessModal.airlineName}</span>
                </div>
                <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-500 font-medium">Route</span>
                  <span className="font-semibold text-slate-800 text-right">{bookingSuccessModal.destination}</span>
                </div>
                <div className="px-4 py-2.5 flex items-baseline justify-between gap-4">
                  <span className="text-slate-500 font-medium">Total Loan Amount</span>
                  <span className="font-mono text-sm font-bold text-slate-900">
                    ₱{Number(bookingSuccessModal.ticketCost || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setBookingSuccessModal(null)}
                className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
