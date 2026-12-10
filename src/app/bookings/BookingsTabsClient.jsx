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

  const showFormOption = session.role === "AGENT" || session.role === "ADMIN";
  const pendingCount = ticketRequests.filter((r) =>
    session.role === "ADMIN"
      ? r.status === "ASSIGNED" || r.status === "OPEN_POOL"
      : (r.status === "ASSIGNED" && r.assignedAgentId === session.id) || r.status === "OPEN_POOL"
  ).length;

  function handleConvertToBooking(req) {
    setPrefillRequest(req);
    setActiveTab("FORM");
  }

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-wrap border-b border-slate-200 bg-slate-50/50 p-2 gap-2 rounded-2xl shadow-sm border select-none">
        {showFormOption && (
          <button
            onClick={() => setActiveTab("REQUESTS")}
            className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all cursor-pointer border select-none ${
              activeTab === "REQUESTS"
                ? "bg-white text-primary border-slate-250 shadow-sm"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 border-transparent"
            }`}
          >
            <span className="text-base">📥</span>
            <span>Ticket Requests Queue</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono font-black animate-pulse">
                {pendingCount}
              </span>
            )}
          </button>
        )}

        {showFormOption && (
          <button
            onClick={() => setActiveTab("FORM")}
            className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all cursor-pointer border select-none ${
              activeTab === "FORM"
                ? "bg-white text-primary border-slate-250 shadow-sm"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 border-transparent"
            }`}
          >
            <span className="text-base">✈️</span>
            <span>Book Airline Ticket</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab("LEDGER")}
          className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black transition-all cursor-pointer border select-none ${
            activeTab === "LEDGER"
              ? "bg-white text-primary border-slate-250 shadow-sm"
              : "text-slate-500 hover:text-slate-800 hover:bg-slate-100/50 border-transparent"
          }`}
        >
          <span className="text-base">📊</span>
          <span>Loan &amp; Booking Ledgers Console</span>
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
                onSuccess={() => {
                  setPrefillRequest(null);
                  setActiveTab("LEDGER");
                }}
              />
            </div>
          )
        )}
      </div>
    </div>
  );
}
