"use client";

import React, { useState, useRef } from "react";

const DOMESTIC_AIRPORTS = [
  { code: "PPS", label: "Palawan (PPS)" },
  { code: "MNL", label: "Manila (MNL)" },
  { code: "CEB", label: "Cebu (CEB)" },
  { code: "USU", label: "Coron (USU)" },
  { code: "ENI", label: "El Nido (ENI)" },
  { code: "ILO", label: "Iloilo (ILO)" },
  { code: "DVO", label: "Davao (DVO)" },
  { code: "CRK", label: "Clark (CRK)" },
  { code: "BCD", label: "Bacolod (BCD)" },
  { code: "TAG", label: "Bohol / Panglao (TAG)" },
  { code: "CGY", label: "Cagayan de Oro (CGY)" },
  { code: "TAC", label: "Tacloban (TAC)" },
  { code: "DRP", label: "Legazpi / Bicol (DRP)" },
  { code: "KLO", label: "Kalibo (KLO)" },
  { code: "MPH", label: "Caticlan / Boracay (MPH)" },
  { code: "BXU", label: "Butuan (BXU)" },
  { code: "ZAM", label: "Zamboanga (ZAM)" },
  { code: "GES", label: "General Santos (GES)" },
];

// Philippine international gateway airports only (prevents impossible direct international routes)
const PH_INTL_GATEWAYS = [
  { code: "MNL", label: "Manila — NAIA (MNL)" },
  { code: "CEB", label: "Cebu — Mactan (CEB)" },
  { code: "CRK", label: "Clark International (CRK)" },
  { code: "DVO", label: "Davao International (DVO)" },
];

const INTERNATIONAL_ASIA_ME_AIRPORTS = [
  { code: "SIN", label: "Singapore (SIN)" },
  { code: "HKG", label: "Hong Kong (HKG)" },
  { code: "MFM", label: "Macau (MFM)" },
  { code: "TPE", label: "Taipei, Taiwan (TPE)" },
  { code: "NRT", label: "Tokyo Narita, Japan (NRT)" },
  { code: "HND", label: "Tokyo Haneda, Japan (HND)" },
  { code: "KIX", label: "Osaka Kansai, Japan (KIX)" },
  { code: "ICN", label: "Seoul Incheon, South Korea (ICN)" },
  { code: "BKK", label: "Bangkok, Thailand (BKK)" },
  { code: "KUL", label: "Kuala Lumpur, Malaysia (KUL)" },
  { code: "DPS", label: "Bali, Indonesia (DPS)" },
  { code: "CGK", label: "Jakarta, Indonesia (CGK)" },
  { code: "SGN", label: "Ho Chi Minh City, Vietnam (SGN)" },
  { code: "HAN", label: "Hanoi, Vietnam (HAN)" },
  { code: "DXB", label: "Dubai, UAE (DXB)" },
  { code: "AUH", label: "Abu Dhabi, UAE (AUH)" },
  { code: "DOH", label: "Doha, Qatar (DOH)" },
  { code: "RUH", label: "Riyadh, Saudi Arabia (RUH)" },
];

const INTERNATIONAL_GLOBAL_AIRPORTS = [
  { code: "SYD", label: "Sydney, Australia (SYD)" },
  { code: "MEL", label: "Melbourne, Australia (MEL)" },
  { code: "LAX", label: "Los Angeles, USA (LAX)" },
  { code: "SFO", label: "San Francisco, USA (SFO)" },
  { code: "JFK", label: "New York, USA (JFK)" },
  { code: "YVR", label: "Vancouver, Canada (YVR)" },
  { code: "YYZ", label: "Toronto, Canada (YYZ)" },
  { code: "LHR", label: "London Heathrow, UK (LHR)" },
  { code: "CDG", label: "Paris, France (CDG)" },
];

const INTERNATIONAL_AIRPORTS = [
  ...INTERNATIONAL_ASIA_ME_AIRPORTS,
  ...INTERNATIONAL_GLOBAL_AIRPORTS,
];

const ALL_AIRPORTS = [...DOMESTIC_AIRPORTS, ...INTERNATIONAL_AIRPORTS];

const DOMESTIC_AIRLINES = [
  "Any / Cheapest",
  "Cebu Pacific",
  "Philippine Airlines",
  "AirAsia Philippines",
];

const INTERNATIONAL_AIRLINES = [
  "Any / Cheapest",
  "Philippine Airlines",
  "Cebu Pacific",
  "AirAsia",
  "Singapore Airlines",
  "Cathay Pacific",
  "ANA / JAL",
  "Emirates / Qatar",
];

const BAGGAGE_OPTIONS = [
  "Hand-Carry Only (7 kg)",
  "20 kg Check-In Baggage",
  "32 kg Check-In Baggage",
];

const BASE_TIME_WINDOWS = [
  {
    id: "EARLY_MORNING",
    title: "Early Morning",
    range: "5:00 AM – 9:00 AM",
    hint: "First trip / morning departure",
    fullLabel: "Early Morning (5:00 AM – 9:00 AM)",
  },
  {
    id: "LATE_MORNING",
    title: "Late Morning",
    range: "9:00 AM – 12:00 PM",
    hint: "Mid-morning departure",
    fullLabel: "Late Morning (9:00 AM – 12:00 PM)",
  },
  {
    id: "AFTERNOON",
    title: "Afternoon",
    range: "12:00 PM – 5:00 PM",
    hint: "Afternoon departure",
    fullLabel: "Afternoon (12:00 PM – 5:00 PM)",
  },
  {
    id: "EVENING",
    title: "Evening",
    range: "5:00 PM – 10:00 PM",
    hint: "Evening departure",
    fullLabel: "Evening (5:00 PM – 10:00 PM)",
  },
];

function getSafeLeg2Windows(selectedLeg1Id, isSameDay, isIntlSecondLeg) {
  if (!isSameDay) {
    return BASE_TIME_WINDOWS.map((w) => ({ ...w, recommended: false }));
  }

  if (selectedLeg1Id === "EARLY_MORNING") {
    if (isIntlSecondLeg) {
      return [
        {
          id: "SAFE_INTL_AFTERNOON",
          title: "Afternoon",
          range: "1:30 PM – 5:00 PM",
          hint: "Minimum 3-hour international transfer window",
          fullLabel: "Afternoon (1:30 PM – 5:00 PM)",
          recommended: true,
        },
        {
          id: "SAFE_EVENING",
          title: "Evening",
          range: "5:00 PM – 10:00 PM",
          hint: "Extended transfer window",
          fullLabel: "Evening (5:00 PM – 10:00 PM)",
          recommended: false,
        },
      ];
    }
    return [
      {
        id: "SAFE_DOM_AFTERNOON",
        title: "Afternoon",
        range: "12:30 PM – 5:00 PM",
        hint: "Minimum 2-hour domestic transfer window",
        fullLabel: "Afternoon (12:30 PM – 5:00 PM)",
        recommended: true,
      },
      {
        id: "SAFE_EVENING",
        title: "Evening",
        range: "5:00 PM – 10:00 PM",
        hint: "Extended transfer window",
        fullLabel: "Evening (5:00 PM – 10:00 PM)",
        recommended: false,
      },
    ];
  }

  if (selectedLeg1Id === "LATE_MORNING") {
    if (isIntlSecondLeg) {
      return [
        {
          id: "SAFE_INTL_EVENING",
          title: "Evening",
          range: "5:00 PM – 10:00 PM",
          hint: "Minimum 3-hour international transfer window",
          fullLabel: "Evening (5:00 PM – 10:00 PM)",
          recommended: true,
        },
      ];
    }
    return [
      {
        id: "SAFE_DOM_LATE_AFT",
        title: "Late Afternoon",
        range: "3:30 PM – 6:30 PM",
        hint: "Minimum 2-hour domestic transfer window",
        fullLabel: "Late Afternoon (3:30 PM – 6:30 PM)",
        recommended: true,
      },
      {
        id: "SAFE_DOM_EVENING",
        title: "Evening",
        range: "6:30 PM – 10:00 PM",
        hint: "Evening transfer window",
        fullLabel: "Evening (6:30 PM – 10:00 PM)",
        recommended: false,
      },
    ];
  }

  if (selectedLeg1Id === "AFTERNOON") {
    if (isIntlSecondLeg) return [];
    return [
      {
        id: "SAFE_DOM_LATE_NIGHT",
        title: "Late Evening",
        range: "8:30 PM – 11:30 PM",
        hint: "Late evening departure (or select next day below)",
        fullLabel: "Late Evening (8:30 PM – 11:30 PM)",
        recommended: false,
      },
    ];
  }

  return [];
}

function DomesticAirportOptions() {
  return (
    <>
      {DOMESTIC_AIRPORTS.map((a) => (
        <option key={a.code} value={a.code}>{a.label}</option>
      ))}
    </>
  );
}

function IntlGatewayOptions() {
  return (
    <>
      {PH_INTL_GATEWAYS.map((a) => (
        <option key={a.code} value={a.code}>{a.label}</option>
      ))}
    </>
  );
}

function InternationalAirportOptions() {
  return (
    <>
      <optgroup label="Asia & Middle East">
        {INTERNATIONAL_ASIA_ME_AIRPORTS.map((a) => (
          <option key={a.code} value={a.code}>{a.label}</option>
        ))}
      </optgroup>
      <optgroup label="Australia, North America & Europe">
        {INTERNATIONAL_GLOBAL_AIRPORTS.map((a) => (
          <option key={a.code} value={a.code}>{a.label}</option>
        ))}
      </optgroup>
    </>
  );
}

function airportLabel(code) {
  return ALL_AIRPORTS.find((a) => a.code === code)?.label || code;
}

function formatDateNice(iso) {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function addOneDayIso(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function LoanerTicketRequestModal({
  employee,
  activeFlights = 0,
  maxActiveFlights = 4,
  totalOutstanding = 0,
  lastBookingDate = null,
  onClose,
  onSubmitted,
}) {
  const remainingFlights = Math.max(0, maxActiveFlights - activeFlights);
  const [todayLocal] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });

  const bodyScrollRef = useRef(null);
  function scrollModalTop() {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const [stage, setStage] = useState("ROUTE");
  const [flightScope, setFlightScope] = useState("DOMESTIC");
  const [tripType, setTripType] = useState("ONE_WAY");
  const [fromCode, setFromCode] = useState("PPS");
  const [toCode, setToCode] = useState("MNL");
  const [connectToCode, setConnectToCode] = useState("BCD");
  const [departDate, setDepartDate] = useState("");
  const [secondDate, setSecondDate] = useState("");
  const [routeError, setRouteError] = useState("");

  const [leg1Airline, setLeg1Airline] = useState("Any / Cheapest");
  const [leg2Airline, setLeg2Airline] = useState("Any / Cheapest");
  const [selectedLeg1, setSelectedLeg1] = useState(null);
  const [selectedLeg2, setSelectedLeg2] = useState(null);

  const [isForRelative, setIsForRelative] = useState(false);
  const [birthDate, setBirthDate] = useState(employee?.birthDate || "");
  const [contactNumber, setContactNumber] = useState(
    employee?.contactNumber && employee.contactNumber !== "N/A" ? employee.contactNumber : ""
  );
  const [passengerName, setPassengerName] = useState("");
  const [passengerBirthDate, setPassengerBirthDate] = useState("");
  const [passengerContact, setPassengerContact] = useState("");
  const [passengerRelationship, setPassengerRelationship] = useState("");
  const [baggage, setBaggage] = useState("20 kg Check-In Baggage");
  const [remarks, setRemarks] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const hasSecondLeg = tripType === "ROUND_TRIP" || tripType === "CONNECTING";
  const leg2FromCode = toCode;
  const leg2ToCode = tripType === "CONNECTING" ? connectToCode : fromCode;

  const leg1Name = tripType === "CONNECTING" ? "First Flight" : "Departure Flight";
  const leg2Name = tripType === "CONNECTING" ? "Connecting Flight" : "Return Flight";

  const isLeg1Intl = flightScope === "INTERNATIONAL" && tripType !== "CONNECTING";
  const isLeg2Intl = flightScope === "INTERNATIONAL";
  const leg1AirlineOptions = isLeg1Intl ? INTERNATIONAL_AIRLINES : DOMESTIC_AIRLINES;
  const leg2AirlineOptions = isLeg2Intl ? INTERNATIONAL_AIRLINES : DOMESTIC_AIRLINES;

  const isSameDay = hasSecondLeg && Boolean(departDate) && secondDate === departDate;
  const safeLeg2Windows = getSafeLeg2Windows(selectedLeg1?.id, isSameDay, isLeg2Intl);

  function handleScopeChange(nextScope) {
    setFlightScope(nextScope);
    setRouteError("");
    setLeg1Airline("Any / Cheapest");
    setLeg2Airline("Any / Cheapest");
    if (nextScope === "DOMESTIC") {
      setFromCode("PPS");
      setToCode("MNL");
      setConnectToCode("BCD");
    } else {
      if (tripType === "CONNECTING") {
        setFromCode("PPS");
        setToCode("MNL");
        setConnectToCode("SIN");
      } else {
        setFromCode("MNL");
        setToCode("SIN");
        setConnectToCode("SIN");
      }
    }
  }

  function handleTripTypeChange(nextType) {
    setTripType(nextType);
    setRouteError("");
    if (nextType === "CONNECTING") {
      if (!secondDate && departDate) setSecondDate(departDate);
      if (flightScope === "INTERNATIONAL") {
        setFromCode("PPS");
        setToCode("MNL");
        if (!INTERNATIONAL_AIRPORTS.some((a) => a.code === connectToCode)) {
          setConnectToCode("SIN");
        }
      }
    } else if (flightScope === "INTERNATIONAL") {
      if (!PH_INTL_GATEWAYS.some((a) => a.code === fromCode)) {
        setFromCode("MNL");
      }
      if (!INTERNATIONAL_AIRPORTS.some((a) => a.code === toCode)) {
        setToCode("SIN");
      }
    }
  }

  function handleSwapDomestic() {
    if (flightScope !== "DOMESTIC" || tripType === "CONNECTING") return;
    const prevFrom = fromCode;
    setFromCode(toCode);
    setToCode(prevFrom);
  }

  function handleContinueToLeg1() {
    setRouteError("");
    if (fromCode === toCode) {
      setRouteError("Origin and destination airports must be different.");
      return;
    }
    if (tripType === "CONNECTING" && toCode === connectToCode) {
      setRouteError("Stopover airport and final destination must be different.");
      return;
    }
    if (!departDate) {
      setRouteError("Please select a departure date.");
      return;
    }
    if (hasSecondLeg && !secondDate) {
      setRouteError(
        tripType === "CONNECTING"
          ? "Please select a connecting flight date."
          : "Please select a return date."
      );
      return;
    }
    if (hasSecondLeg && secondDate < departDate) {
      setRouteError("Second flight date cannot be earlier than the departure date.");
      return;
    }

    setSelectedLeg1(null);
    setSelectedLeg2(null);
    setStage("LEG_1");
    scrollModalTop();
  }

  function pickLeg1Window(w) {
    setSelectedLeg1({
      id: w.id,
      title: w.title,
      fullLabel: w.fullLabel,
      airline: leg1Airline,
    });
    setSelectedLeg2(null);
    if (tripType === "ROUND_TRIP") {
      setLeg2Airline(leg1Airline);
    }
    setStage(hasSecondLeg ? "LEG_2" : "CONFIRM");
    scrollModalTop();
  }

  function pickLeg2Window(w) {
    setSelectedLeg2({
      id: w.id,
      title: w.title,
      fullLabel: w.fullLabel,
      airline: leg2Airline,
    });
    setStage("CONFIRM");
    scrollModalTop();
  }

  function handleMoveLeg2NextDay() {
    const nextIso = addOneDayIso(secondDate || departDate);
    if (!nextIso) return;
    setSecondDate(nextIso);
    setSelectedLeg2(null);
    scrollModalTop();
  }

  async function handleFinalSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    if (!selectedLeg1 || (hasSecondLeg && !selectedLeg2)) {
      setSubmitError("Please select your preferred flight schedule first.");
      return;
    }
    if (!agreed) {
      setSubmitError("Please confirm the request declaration before submitting.");
      return;
    }

    const departRouteStr = `${airportLabel(fromCode)} to ${airportLabel(toCode)}`;
    const secondRouteStr = `${airportLabel(leg2FromCode)} to ${airportLabel(leg2ToCode)}`;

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
          departRoute: departRouteStr,
          departTimePref: selectedLeg1.fullLabel,
          departAirlinePref: selectedLeg1.airline,
          departBaggage: baggage,
          returnDate: hasSecondLeg ? secondDate : null,
          returnRoute: hasSecondLeg ? secondRouteStr : null,
          returnTimePref: hasSecondLeg ? selectedLeg2.fullLabel : null,
          returnAirlinePref: hasSecondLeg ? selectedLeg2.airline : null,
          returnBaggage: hasSecondLeg ? baggage : null,
          remarks,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setSubmitError(json.error || "Unable to submit ticket request.");
        return;
      }

      onSubmitted(json.request);
    } catch {
      setSubmitError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const headerTitle =
    stage === "ROUTE"
      ? "Flight Ticket Request"
      : stage === "LEG_1"
      ? `Preferred ${leg1Name} Time`
      : stage === "LEG_2"
      ? `Preferred ${leg2Name} Time`
      : "Review & Submit Request";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto no-print">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Clean Institutional White Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">{headerTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0 ml-2"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* STAGE 1: ROUTE & DATES */}
          {stage === "ROUTE" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleScopeChange("DOMESTIC")}
                  className={`h-11 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    flightScope === "DOMESTIC"
                      ? "border-primary bg-blue-50 text-primary"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  Domestic
                </button>
                <button
                  type="button"
                  onClick={() => handleScopeChange("INTERNATIONAL")}
                  className={`h-11 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    flightScope === "INTERNATIONAL"
                      ? "border-primary bg-blue-50 text-primary"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  International
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                {[
                  { id: "ONE_WAY", label: "One-Way", flights: 1 },
                  { id: "ROUND_TRIP", label: "Round-Trip", flights: 2 },
                  { id: "CONNECTING", label: "Connecting", flights: 2 },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.flights > remainingFlights}
                    onClick={() => handleTripTypeChange(opt.id)}
                    className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                      tripType === opt.id
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {flightScope === "INTERNATIONAL" && tripType !== "CONNECTING" && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                  Departing from Palawan for international travel? Select <strong>Connecting</strong> above (Palawan → Manila → International).
                </p>
              )}

              <div className="space-y-4">
                {tripType === "CONNECTING" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Origin</label>
                      <select
                        value={fromCode}
                        onChange={(e) => setFromCode(e.target.value)}
                        className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                      >
                        <DomesticAirportOptions />
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {flightScope === "INTERNATIONAL" ? "PH International Gateway" : "Connecting Airport"}
                      </label>
                      <select
                        value={toCode}
                        onChange={(e) => setToCode(e.target.value)}
                        className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                      >
                        {flightScope === "INTERNATIONAL" ? (
                          <IntlGatewayOptions />
                        ) : (
                          <DomesticAirportOptions />
                        )}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Final Destination
                      </label>
                      <select
                        value={connectToCode}
                        onChange={(e) => setConnectToCode(e.target.value)}
                        className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                      >
                        {flightScope === "INTERNATIONAL" ? (
                          <InternationalAirportOptions />
                        ) : (
                          <DomesticAirportOptions />
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">First Flight Date</label>
                      <input
                        type="date"
                        min={todayLocal}
                        value={departDate}
                        onChange={(e) => {
                          setDepartDate(e.target.value);
                          if (!secondDate || secondDate < e.target.value) {
                            setSecondDate(e.target.value);
                          }
                        }}
                        className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Connecting Flight Date</label>
                      <input
                        type="date"
                        min={departDate || todayLocal}
                        value={secondDate}
                        onChange={(e) => setSecondDate(e.target.value)}
                        className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {flightScope === "INTERNATIONAL" ? "Origin (PH Gateway)" : "Origin"}
                        </label>
                        <select
                          value={fromCode}
                          onChange={(e) => setFromCode(e.target.value)}
                          className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                        >
                          {flightScope === "INTERNATIONAL" ? (
                            <IntlGatewayOptions />
                          ) : (
                            <DomesticAirportOptions />
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Destination
                        </label>
                        <select
                          value={toCode}
                          onChange={(e) => setToCode(e.target.value)}
                          className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                        >
                          {flightScope === "INTERNATIONAL" ? (
                            <InternationalAirportOptions />
                          ) : (
                            <DomesticAirportOptions />
                          )}
                        </select>
                      </div>
                    </div>

                    {flightScope === "DOMESTIC" && (
                      <button
                        type="button"
                        onClick={handleSwapDomestic}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Swap Origin and Destination
                      </button>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className={tripType === "ONE_WAY" ? "sm:col-span-2" : ""}>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Departure Date</label>
                        <input
                          type="date"
                          min={todayLocal}
                          value={departDate}
                          onChange={(e) => {
                            setDepartDate(e.target.value);
                            if (tripType === "ROUND_TRIP" && secondDate && secondDate < e.target.value) {
                              setSecondDate(e.target.value);
                            }
                          }}
                          className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                        />
                      </div>
                      {tripType === "ROUND_TRIP" && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Return Date</label>
                          <input
                            type="date"
                            min={departDate || todayLocal}
                            value={secondDate}
                            onChange={(e) => setSecondDate(e.target.value)}
                            className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white font-medium text-slate-900 text-sm"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {routeError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800">
                    {routeError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleContinueToLeg1}
                  className="w-full h-11 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold shadow-xs cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {/* STAGE 2: FIRST FLIGHT TIME & AIRLINE */}
          {stage === "LEG_1" && (
            <div className="space-y-4 animate-fadeIn">
              <div className="pb-2 border-b border-slate-100">
                <p className="text-sm font-bold text-slate-900">
                  {airportLabel(fromCode)} → {airportLabel(toCode)}
                </p>
                <p className="text-xs text-slate-500">{formatDateNice(departDate)}</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Preferred Airline (Optional)
                </label>
                <select
                  value={leg1Airline}
                  onChange={(e) => setLeg1Airline(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white text-sm font-medium text-slate-900"
                >
                  {leg1AirlineOptions.map((air) => (
                    <option key={air} value={air}>{air}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  Preferred Departure Schedule
                </span>
                {BASE_TIME_WINDOWS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => pickLeg1Window(w)}
                    className="w-full text-left px-4 py-3.5 rounded-xl border border-slate-200 bg-white hover:border-primary hover:bg-blue-50/30 transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{w.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{w.range}</p>
                    </div>
                    <span className="text-xs font-semibold text-primary shrink-0">Select</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STAGE 3: SECOND FLIGHT TIME (WITH SAME-DAY CONFLICT GUARD) */}
          {stage === "LEG_2" && hasSecondLeg && (
            <div className="space-y-4 animate-fadeIn">
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                <strong>{leg1Name}:</strong> {fromCode} → {toCode} • {selectedLeg1?.fullLabel}
              </div>

              <div className="pb-2 border-b border-slate-100">
                <p className="text-sm font-bold text-slate-900">
                  {airportLabel(leg2FromCode)} → {airportLabel(leg2ToCode)}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateNice(secondDate)}
                  {isSameDay && " • Filtered for safe layover"}
                </p>
              </div>

              {safeLeg2Windows.length > 0 ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Preferred Airline (Optional)
                    </label>
                    <select
                      value={leg2Airline}
                      onChange={(e) => setLeg2Airline(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white text-sm font-medium text-slate-900"
                    >
                      {leg2AirlineOptions.map((air) => (
                        <option key={air} value={air}>{air}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-slate-700">
                      Available {leg2Name} Schedule
                    </span>
                    {safeLeg2Windows.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => pickLeg2Window(w)}
                        className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          w.recommended
                            ? "border-emerald-400 bg-emerald-50/25 hover:border-primary"
                            : "border-slate-200 bg-white hover:border-primary hover:bg-blue-50/30"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-slate-900 text-sm">{w.title}</p>
                            {w.recommended && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">{w.range}</p>
                          <p className="text-[11px] text-slate-400">{w.hint}</p>
                        </div>
                        <span className="text-xs font-semibold text-primary shrink-0">Select</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-5 space-y-4">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-rose-900">
                      No safe {leg2Name.toLowerCase()} window on {formatDateNice(secondDate)}
                    </p>
                    <p className="text-xs text-rose-800 leading-relaxed">
                      The selected first flight arrives too late to allow a safe{" "}
                      <strong>{isLeg2Intl ? "3-hour international" : "2-hour domestic"}</strong> transfer on the same day.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleMoveLeg2NextDay}
                      className="w-full h-11 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold cursor-pointer"
                    >
                      Move {leg2Name} to {formatDateNice(addOneDayIso(secondDate))}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStage("LEG_1");
                        scrollModalTop();
                      }}
                      className="w-full h-10 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Select Earlier {leg1Name}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STAGE 4: REVIEW & SUBMIT */}
          {stage === "CONFIRM" && (
            <form id="confirmTicketReqForm" onSubmit={handleFinalSubmit} className="space-y-4 animate-fadeIn">
              {submitError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold text-xs">
                  {submitError}
                </div>
              )}

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 block">
                      {leg1Name} • {formatDateNice(departDate)}
                    </span>
                    <p className="font-bold text-slate-900 text-sm">
                      {airportLabel(fromCode)} → {airportLabel(toCode)}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selectedLeg1?.fullLabel}
                      {selectedLeg1?.airline && selectedLeg1.airline !== "Any / Cheapest"
                        ? ` • ${selectedLeg1.airline}`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStage("LEG_1");
                      scrollModalTop();
                    }}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
                  >
                    Change
                  </button>
                </div>

                {hasSecondLeg && (
                  <div className="pt-3 border-t border-slate-200 flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-400 block">
                        {leg2Name} • {formatDateNice(secondDate)}
                      </span>
                      <p className="font-bold text-slate-900 text-sm">
                        {airportLabel(leg2FromCode)} → {airportLabel(leg2ToCode)}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {selectedLeg2?.fullLabel}
                        {selectedLeg2?.airline && selectedLeg2.airline !== "Any / Cheapest"
                          ? ` • ${selectedLeg2.airline}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStage("LEG_2");
                        scrollModalTop();
                      }}
                      className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                  <span className="text-[11px] text-slate-400 block">Member</span>
                  <span className="font-semibold text-slate-900 text-sm block">{employee.fullName}</span>
                  <span className="text-[11px] text-slate-500">
                    Active Flights: {activeFlights}/{maxActiveFlights}
                  </span>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Contact Number *</label>
                  <input
                    type="text"
                    required
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="09XXXXXXXXX"
                    className="w-full h-11 rounded-xl border border-slate-300 px-3.5 bg-white font-mono text-sm"
                  />
                </div>
                {!employee.birthDate && (
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Date of Birth *</label>
                    <input
                      type="date"
                      required={!isForRelative}
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full h-11 rounded-xl border border-slate-300 px-3.5 bg-white text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">Passenger</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsForRelative(false)}
                    className={`h-10 rounded-xl border font-semibold text-xs cursor-pointer ${
                      !isForRelative
                        ? "border-primary bg-blue-50 text-primary"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    Self (Member)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsForRelative(true)}
                    className={`h-10 rounded-xl border font-semibold text-xs cursor-pointer ${
                      isForRelative
                        ? "border-primary bg-blue-50 text-primary"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    Relative / Dependent
                  </button>
                </div>
              </div>

              {isForRelative && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Passenger Full Name *</label>
                    <input
                      type="text"
                      required
                      value={passengerName}
                      onChange={(e) => setPassengerName(e.target.value)}
                      placeholder="Full name as on valid ID"
                      className="w-full h-10 rounded-xl border border-slate-300 px-3 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Date of Birth *</label>
                    <input
                      type="date"
                      required
                      value={passengerBirthDate}
                      onChange={(e) => setPassengerBirthDate(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-300 px-3 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Contact Number</label>
                    <input
                      type="text"
                      value={passengerContact}
                      onChange={(e) => setPassengerContact(e.target.value)}
                      placeholder="09XXXXXXXXX"
                      className="w-full h-10 rounded-xl border border-slate-300 px-3 bg-white font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Relationship *</label>
                    <input
                      type="text"
                      required
                      value={passengerRelationship}
                      onChange={(e) => setPassengerRelationship(e.target.value)}
                      placeholder="Spouse, Child, Parent"
                      className="w-full h-10 rounded-xl border border-slate-300 px-3 bg-white text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Baggage Allowance</label>
                  <select
                    value={baggage}
                    onChange={(e) => setBaggage(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white text-sm"
                  >
                    {BAGGAGE_OPTIONS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks (Optional)</label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Senior Citizen, PWD, etc."
                    className="w-full h-11 rounded-xl border border-slate-300 px-3 bg-white text-sm"
                  />
                </div>
              </div>

              {lastBookingDate && (
                <p className="text-[11px] text-slate-400">
                  Last booking on record: {new Date(lastBookingDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
              )}

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-400 text-primary cursor-pointer shrink-0"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  I authorize the assigned Booking Agent to prepare flight options and final fare quotes for this request. Ticket booking will proceed only after my confirmation.
                </span>
              </label>
            </form>
          )}
        </div>

        {/* Clean Single Footer Bar */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          {stage === "ROUTE" && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <span className="text-xs text-slate-600">
                Max Flight Loan: <strong className="font-mono text-slate-900">{activeFlights} / {maxActiveFlights}</strong> active
              </span>
            </>
          )}

          {stage === "LEG_1" && (
            <button
              type="button"
              onClick={() => {
                setStage("ROUTE");
                scrollModalTop();
              }}
              className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Back
            </button>
          )}

          {stage === "LEG_2" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setStage("LEG_1");
                  scrollModalTop();
                }}
                className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Back
              </button>
              {isSameDay && safeLeg2Windows.length > 0 && (
                <button
                  type="button"
                  onClick={handleMoveLeg2NextDay}
                  className="h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-primary text-xs font-semibold cursor-pointer"
                >
                  Change to {formatDateNice(addOneDayIso(secondDate))}
                </button>
              )}
            </>
          )}

          {stage === "CONFIRM" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setStage(hasSecondLeg ? "LEG_2" : "LEG_1");
                  scrollModalTop();
                }}
                className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                form="confirmTicketReqForm"
                disabled={submitting}
                className="h-11 px-6 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-sm font-semibold shadow-xs cursor-pointer"
              >
                {submitting ? "Submitting..." : "Submit Request"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
