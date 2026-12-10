"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { openPrintableTicketRequestSlip } from "@/components/PrintableTicketRequestSlip";

const ROUTE_OPTIONS = [
  "Palawan (PPS) to Manila (MNL)",
  "Manila (MNL) to Palawan (PPS)",
  "Palawan (PPS) to Cebu (CEB)",
  "Cebu (CEB) to Palawan (PPS)",
  "Manila (MNL) to Cebu (CEB)",
  "Cebu (CEB) to Manila (MNL)",
  "Manila (MNL) to Davao (DVO)",
  "Davao (DVO) to Manila (MNL)",
  "Manila (MNL) to Iloilo (ILO)",
  "Iloilo (ILO) to Manila (MNL)",
  "Manila (MNL) to Bacolod (BCD)",
  "Bacolod (BCD) to Manila (MNL)",
  "Manila (MNL) to Cagayan de Oro (CGY)",
  "Cagayan de Oro (CGY) to Manila (MNL)",
  "Manila (MNL) to Tacloban (TAC)",
  "Tacloban (TAC) to Manila (MNL)",
  "Manila (MNL) to Legazpi (LGP)",
  "Legazpi (LGP) to Manila (MNL)",
];

const REVERSE_ROUTE_MAP = {
  "Palawan (PPS) to Manila (MNL)": "Manila (MNL) to Palawan (PPS)",
  "Manila (MNL) to Palawan (PPS)": "Palawan (PPS) to Manila (MNL)",
  "Palawan (PPS) to Cebu (CEB)": "Cebu (CEB) to Palawan (PPS)",
  "Cebu (CEB) to Palawan (PPS)": "Palawan (PPS) to Cebu (CEB)",
  "Manila (MNL) to Cebu (CEB)": "Cebu (CEB) to Manila (MNL)",
  "Cebu (CEB) to Manila (MNL)": "Manila (MNL) to Cebu (CEB)",
  "Manila (MNL) to Davao (DVO)": "Davao (DVO) to Manila (MNL)",
  "Davao (DVO) to Manila (MNL)": "Manila (MNL) to Davao (DVO)",
  "Manila (MNL) to Iloilo (ILO)": "Iloilo (ILO) to Manila (MNL)",
  "Iloilo (ILO) to Manila (MNL)": "Manila (MNL) to Iloilo (ILO)",
  "Manila (MNL) to Bacolod (BCD)": "Bacolod (BCD) to Manila (MNL)",
  "Bacolod (BCD) to Manila (MNL)": "Manila (MNL) to Bacolod (BCD)",
  "Manila (MNL) to Cagayan de Oro (CGY)": "Cagayan de Oro (CGY) to Manila (MNL)",
  "Cagayan de Oro (CGY) to Manila (MNL)": "Manila (MNL) to Cagayan de Oro (CGY)",
  "Manila (MNL) to Tacloban (TAC)": "Tacloban (TAC) to Manila (MNL)",
  "Tacloban (TAC) to Manila (MNL)": "Manila (MNL) to Tacloban (TAC)",
  "Manila (MNL) to Legazpi (LGP)": "Legazpi (LGP) to Manila (MNL)",
  "Legazpi (LGP) to Manila (MNL)": "Manila (MNL) to Legazpi (LGP)",
};

const TIME_PREF_OPTIONS = [
  "1st Trip / Early Morning (5:00 AM – 9:00 AM)",
  "Mid-Morning (9:00 AM – 12:00 PM)",
  "Afternoon (12:00 PM – 5:00 PM)",
  "Evening / Last Trip (5:00 PM – 10:00 PM)",
  "Any Available Flight",
];

const BAGGAGE_OPTIONS = [
  "Hand-Carry Only (7 kg)",
  "20 kg Check-In Baggage",
  "32 kg Check-In Baggage",
  "40 kg Check-In Baggage",
];

export default function LoanerTicketRequestSection({
  employee,
  airlines = [],
  initialRequests = [],
  activeFlights = 0,
  maxActiveFlights = 4,
  totalOutstanding = 0,
  lastBookingDate = null,
}) {
  const router = useRouter();
  const [requests, setRequests] = useState(initialRequests);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Form states
  const [isForRelative, setIsForRelative] = useState(false);
  const [birthDate, setBirthDate] = useState(employee?.birthDate || "");
  const [contactNumber, setContactNumber] = useState(
    employee?.contactNumber && employee.contactNumber !== "N/A" ? employee.contactNumber : ""
  );
  const [passengerName, setPassengerName] = useState("");
  const [passengerBirthDate, setPassengerBirthDate] = useState("");
  const [passengerContact, setPassengerContact] = useState("");
  const [passengerRelationship, setPassengerRelationship] = useState("");

  const [tripType, setTripType] = useState("ROUND_TRIP");
  const [departDate, setDepartDate] = useState("");
  const [departRoute, setDepartRoute] = useState("Palawan (PPS) to Manila (MNL)");
  const [customDepartRoute, setCustomDepartRoute] = useState("");
  const [departTimePref, setDepartTimePref] = useState(TIME_PREF_OPTIONS[0]);
  const [departAirlinePref, setDepartAirlinePref] = useState("Any / Cheapest");
  const [departBaggage, setDepartBaggage] = useState("20 kg Check-In Baggage");

  const [returnDate, setReturnDate] = useState("");
  const [returnRoute, setReturnRoute] = useState("Manila (MNL) to Palawan (PPS)");
  const [customReturnRoute, setCustomReturnRoute] = useState("");
  const [returnTimePref, setReturnTimePref] = useState(TIME_PREF_OPTIONS[0]);
  const [returnAirlinePref, setReturnAirlinePref] = useState("Any / Cheapest");
  const [returnBaggage, setReturnBaggage] = useState("20 kg Check-In Baggage");

  const [remarks, setRemarks] = useState("");
  const [agreed, setAgreed] = useState(false);

  const pendingFlightCount = requests
    .filter((r) => r.status === "ASSIGNED" || r.status === "OPEN_POOL")
    .reduce((sum, r) => sum + (r.flightCount || 1), 0);

  const usedSlots = activeFlights + pendingFlightCount;
  const remainingSlots = Math.max(0, maxActiveFlights - usedSlots);
  const isInactive = employee?.status === "INACTIVE";

  const todayStr = new Date().toISOString().slice(0, 10);

  function resetForm() {
    setIsForRelative(false);
    setPassengerName("");
    setPassengerBirthDate("");
    setPassengerContact("");
    setPassengerRelationship("");
    setTripType(remainingSlots >= 2 ? "ROUND_TRIP" : "ONE_WAY");
    setDepartDate("");
    setDepartRoute("Palawan (PPS) to Manila (MNL)");
    setCustomDepartRoute("");
    setDepartTimePref(TIME_PREF_OPTIONS[0]);
    setDepartAirlinePref("Any / Cheapest");
    setDepartBaggage("20 kg Check-In Baggage");
    setReturnDate("");
    setReturnRoute("Manila (MNL) to Palawan (PPS)");
    setCustomReturnRoute("");
    setReturnTimePref(TIME_PREF_OPTIONS[0]);
    setReturnAirlinePref("Any / Cheapest");
    setReturnBaggage("20 kg Check-In Baggage");
    setRemarks("");
    setAgreed(false);
    setErrorMsg("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg("");
    if (!agreed) {
      setErrorMsg("Please check the digital agreement box before submitting.");
      return;
    }

    const finalDepartRoute = departRoute === "CUSTOM" ? customDepartRoute.trim() : departRoute;
    const finalReturnRoute = returnRoute === "CUSTOM" ? customReturnRoute.trim() : returnRoute;

    setSubmitting(true);
    try {
      const res = await fetch("/api/ticket-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isForRelative,
          birthDate,
          contactNumber,
          passengerName,
          passengerBirthDate,
          passengerContact,
          passengerRelationship,
          tripType,
          departDate,
          departRoute: finalDepartRoute,
          departTimePref,
          departAirlinePref,
          departBaggage,
          returnDate: tripType === "ONE_WAY" ? null : returnDate,
          returnRoute: tripType === "ONE_WAY" ? null : finalReturnRoute,
          returnTimePref: tripType === "ONE_WAY" ? null : returnTimePref,
          returnAirlinePref: tripType === "ONE_WAY" ? null : returnAirlinePref,
          returnBaggage: tripType === "ONE_WAY" ? null : returnBaggage,
          remarks,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || "Could not submit ticket request.");
        return;
      }

      setRequests((prev) => [json.request, ...prev]);
      setShowModal(false);
      setSuccessMsg(
        `Ticket Request ${json.request.requestCode} submitted! ${
          json.request.assignedAgent?.name
            ? `Auto-assigned to Booking Agent: ${json.request.assignedAgent.name}.`
            : "Added to Booking Agent Queue."
        }`
      );
      resetForm();
      router.refresh();
    } catch {
      setErrorMsg("Network error submitting your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelRequest(id) {
    if (!window.confirm("Cancel this pending flight ticket request?")) return;
    setCancellingId(id);
    try {
      const res = await fetch("/api/ticket-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "CANCEL" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status: "CANCELLED" } : r)));
        router.refresh();
      }
    } finally {
      setCancellingId(null);
    }
  }

  const getStatusBadge = (req) => {
    switch (req.status) {
      case "ASSIGNED":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "OPEN_POOL":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "BOOKED":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "DECLINED":
        return "bg-rose-100 text-rose-800 border-rose-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Strip: Primary "Request Flight Ticket" CTA */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-xl shrink-0">
            ✈️
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-800">
              Need an Airline Ticket Loan?
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Submit your digital PADEMCO Ticketing request online — your profile info is auto-filled.{" "}
              <span className="font-bold text-primary">
                Available Flight Slots: {remainingSlots} / {maxActiveFlights}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isInactive || remainingSlots === 0}
          onClick={() => {
            resetForm();
            setShowModal(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary hover:bg-primary-hover disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black shadow-md hover:shadow-lg transition-all cursor-pointer shrink-0"
        >
          <span>✈️</span>
          <span>{remainingSlots === 0 ? "Flight Limit Reached" : "Request Flight Ticket"}</span>
        </button>
      </div>

      {successMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2 animate-fadeIn">
          <span>✅ {successMsg}</span>
          <button
            type="button"
            onClick={() => setSuccessMsg("")}
            className="text-emerald-600 hover:text-emerald-900 font-black cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Live "My Ticket Requests" Tracker (shown whenever the borrower has requests) */}
      {requests.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <span>📋</span>
              <span>My Flight Ticket Requests ({requests.length})</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">
              Auto-assigned 50/50 to PADEMCO Booking Agents
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {requests.slice(0, 6).map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-primary bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg text-[11px]">
                      {req.requestCode}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${getStatusBadge(req)}`}>
                      {req.status === "ASSIGNED"
                        ? "⏳ Processing by Agent"
                        : req.status === "OPEN_POOL"
                        ? "🌐 Waiting for Agent"
                        : req.status === "BOOKED"
                        ? `✅ Booked${req.booking?.referenceNumber ? ` (${req.booking.referenceNumber})` : ""}`
                        : req.status}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {req.tripType.replace("_", "-")} ({req.flightCount} flight{req.flightCount > 1 ? "s" : ""})
                    </span>
                  </div>
                  <p className="font-bold text-slate-800">
                    🛫 {req.departRoute} ({new Date(req.departDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {req.departTimePref})
                    {req.returnRoute && req.returnDate && (
                      <span className="text-slate-600 font-semibold">
                        {" "}· 🛬 {req.returnRoute} ({new Date(req.returnDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })})
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>🎒 {req.departBaggage}</span>
                    {req.isForRelative && req.passengerName && (
                      <span className="font-bold text-rose-700">
                        🎫 Passenger: {req.passengerName} ({req.passengerRelationship})
                      </span>
                    )}
                    {req.assignedAgent && (
                      <span className="font-semibold text-blue-700">
                        👤 Assigned Agent: {req.assignedAgent.name}
                      </span>
                    )}
                  </div>
                  {req.status === "DECLINED" && req.declineReason && (
                    <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg w-fit mt-1">
                      Decline Reason: {req.declineReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openPrintableTicketRequestSlip(req)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer"
                  >
                    🖨️ Print Slip
                  </button>
                  {(req.status === "ASSIGNED" || req.status === "OPEN_POOL") && (
                    <button
                      type="button"
                      disabled={cancellingId === req.id}
                      onClick={() => handleCancelRequest(req.id)}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                    >
                      {cancellingId === req.id ? "Cancelling..." : "Cancel"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Digital PADEMCO Ticketing Request Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 z-10 bg-primary text-white px-6 py-4 rounded-t-3xl flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-blue-200">
                  Digital PADEMCO Ticketing Form
                </span>
                <h3 className="text-lg font-black">✈️ Request Airline Ticket Loan</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-rose-800 font-bold">
                  ⚠️ {errorMsg}
                </div>
              )}

              {/* Auto-Filled Member Profile + Auto-Computed Verification Strip */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-primary">
                    1. Auto-Filled Member Info &amp; Live Verification
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                    Slots Available: {remainingSlots}/{maxActiveFlights}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Member Name</span>
                    <span className="font-black text-slate-800 text-sm">{employee.fullName}</span>
                    <span className="text-[10px] text-slate-500 block">{employee.office?.name || "DENR"}</span>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block">
                      Birthdate {!employee.birthDate && <span className="text-rose-500">*</span>}
                    </label>
                    {employee.birthDate ? (
                      <span className="font-bold text-slate-800 text-sm block mt-0.5">
                        {new Date(employee.birthDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    ) : (
                      <input
                        type="date"
                        required={!isForRelative}
                        value={birthDate}
                        onChange={(e) => setBirthDate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white font-semibold"
                      />
                    )}
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block">Contact No.</label>
                    <input
                      type="text"
                      required
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      placeholder="09XXXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white font-mono font-semibold"
                    />
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex flex-wrap gap-4 text-[11px] text-slate-600 font-semibold">
                  <span>Active Flights: <strong className="text-slate-900">{activeFlights}</strong></span>
                  <span>Pending Requests: <strong className="text-slate-900">{pendingFlightCount}</strong></span>
                  <span>Outstanding Balance: <strong className="text-slate-900">₱{totalOutstanding.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong></span>
                  <span>Last Booking: <strong className="text-slate-900">{lastBookingDate ? new Date(lastBookingDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "None"}</strong></span>
                </div>
              </div>

              {/* Who is Flying? */}
              <div className="space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-primary block">
                  2. Passenger Selection
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsForRelative(false)}
                    className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      !isForRelative
                        ? "border-primary bg-blue-50/70 text-primary"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span className="font-black block text-xs">👤 Myself (Member)</span>
                    <span className="text-[10px] opacity-80">Uses your auto-filled profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsForRelative(true)}
                    className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      isForRelative
                        ? "border-rose-500 bg-rose-50/60 text-rose-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span className="font-black block text-xs">👨‍👩‍👧 Relative / Non-Member</span>
                    <span className="text-[10px] opacity-80">Your account serves as Digital Co-Maker</span>
                  </button>
                </div>

                {isForRelative && (
                  <div className="p-4 rounded-2xl bg-rose-50/40 border border-rose-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-rose-900 mb-1">Passenger Full Name *</label>
                      <input
                        type="text"
                        required
                        value={passengerName}
                        onChange={(e) => setPassengerName(e.target.value)}
                        placeholder="e.g. Joselito Eyala"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-rose-900 mb-1">Passenger Birthdate *</label>
                      <input
                        type="date"
                        required
                        value={passengerBirthDate}
                        onChange={(e) => setPassengerBirthDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-rose-900 mb-1">Passenger Contact No.</label>
                      <input
                        type="text"
                        value={passengerContact}
                        onChange={(e) => setPassengerContact(e.target.value)}
                        placeholder="09XXXXXXXXX"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-rose-900 mb-1">Relationship *</label>
                      <input
                        type="text"
                        required
                        list="loanerRelList"
                        value={passengerRelationship}
                        onChange={(e) => setPassengerRelationship(e.target.value)}
                        placeholder="Spouse, Child, Parent, Relative..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900"
                      />
                      <datalist id="loanerRelList">
                        <option value="Spouse" />
                        <option value="Child" />
                        <option value="Parent" />
                        <option value="Sibling" />
                        <option value="Relative" />
                        <option value="Non-Member Co-Maker" />
                      </datalist>
                    </div>
                  </div>
                )}
              </div>

              {/* Trip Type */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-primary mb-1.5">
                  3. Trip Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "ONE_WAY", label: "➡️ One-Way (1 Slot)" },
                    { id: "ROUND_TRIP", label: "🔄 Round-Trip (2 Slots)" },
                    { id: "CONNECTING", label: "🔀 Connecting (2 Slots)" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={opt.id !== "ONE_WAY" && remainingSlots < 2}
                      onClick={() => setTripType(opt.id)}
                      className={`py-2.5 px-2 rounded-xl border-2 text-center font-black transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        tripType === opt.id
                          ? "border-primary bg-primary text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Departing Flight */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-primary block">
                  🛫 Departing Flight Details
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Date of Departure *</label>
                    <input
                      type="date"
                      required
                      min={todayStr}
                      value={departDate}
                      onChange={(e) => setDepartDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Route (From → To) *</label>
                    <select
                      value={departRoute}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDepartRoute(val);
                        if (tripType === "ROUND_TRIP" && REVERSE_ROUTE_MAP[val]) {
                          setReturnRoute(REVERSE_ROUTE_MAP[val]);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                    >
                      {ROUTE_OPTIONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                      <option value="CUSTOM">Other / Custom Route...</option>
                    </select>
                  </div>
                  {departRoute === "CUSTOM" && (
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        required
                        value={customDepartRoute}
                        onChange={(e) => setCustomDepartRoute(e.target.value)}
                        placeholder="Enter exact origin and destination (e.g. Coron (USU) to Manila (MNL))"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Preferred Time / Trip *</label>
                    <select
                      value={departTimePref}
                      onChange={(e) => setDepartTimePref(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                    >
                      {TIME_PREF_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Preferred Airline</label>
                    <select
                      value={departAirlinePref}
                      onChange={(e) => {
                        setDepartAirlinePref(e.target.value);
                        setReturnAirlinePref(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                    >
                      <option value="Any / Cheapest">Any / Cheapest Available</option>
                      {airlines.map((a) => (
                        <option key={a.id} value={a.name}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Baggage Allowance *</label>
                    <select
                      value={departBaggage}
                      onChange={(e) => {
                        setDepartBaggage(e.target.value);
                        setReturnBaggage(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                    >
                      {BAGGAGE_OPTIONS.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Return / Connecting Flight */}
              {tripType !== "ONE_WAY" && (
                <div className="rounded-2xl bg-blue-50/50 border border-blue-200 p-4 space-y-3">
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-800 block">
                    🛬 {tripType === "ROUND_TRIP" ? "Return Flight Details" : "Connecting Flight Details"}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">Return Date *</label>
                      <input
                        type="date"
                        required
                        min={departDate || todayStr}
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">Return Route *</label>
                      <select
                        value={returnRoute}
                        onChange={(e) => setReturnRoute(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                      >
                        {ROUTE_OPTIONS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                        <option value="CUSTOM">Other / Custom Route...</option>
                      </select>
                    </div>
                    {returnRoute === "CUSTOM" && (
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          required
                          value={customReturnRoute}
                          onChange={(e) => setCustomReturnRoute(e.target.value)}
                          placeholder="Enter return route..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">Preferred Return Time *</label>
                      <select
                        value={returnTimePref}
                        onChange={(e) => setReturnTimePref(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                      >
                        {TIME_PREF_OPTIONS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">Return Baggage</label>
                      <select
                        value={returnBaggage}
                        onChange={(e) => setReturnBaggage(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white font-semibold"
                      >
                        {BAGGAGE_OPTIONS.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Remarks */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Special Notes / Remarks (Optional)</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Official travel, Senior/PWD discount, preferred seat..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900"
                />
              </div>

              {/* Digital Signature / Consent */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-400 text-primary cursor-pointer"
                />
                <span className="text-[11px] font-semibold text-amber-950 leading-relaxed">
                  I hereby confirm this PADEMCO Airline Ticket Loan Request{isForRelative ? " (and act as Member Co-Maker / Sponsor for the non-member passenger)" : ""}. I understand that the final fare will be confirmed by the assigned Booking Agent via VIA.com and is subject to PADEMCO payment &amp; 1%/month overdue penalty rules.
                </span>
              </label>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-black shadow-md cursor-pointer"
                >
                  {submitting ? "Submitting Request..." : "Submit Ticket Request ✈️"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
