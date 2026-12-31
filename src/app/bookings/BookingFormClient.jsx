"use client";

import React, { useState, useRef, useEffect } from "react";
import EmployeeCombobox from "@/components/EmployeeCombobox";
import AlertModal from "@/components/AlertModal";
import { isSamePersonName } from "@/lib/nameMatching";
import { addOneMonthDateStr } from "@/lib/dates";

const BOOKING_DRAFT_KEY = "pademco_booking_draft_v1";

const PRESET_ROUTES = new Set([
  "Manila (MNL) to Palawan (PPS)", "Manila (MNL) to Cebu (CEB)", "Manila (MNL) to Davao (DVO)",
  "Manila (MNL) to Iloilo (ILO)", "Manila (MNL) to Bacolod (BCD)", "Manila (MNL) to Cagayan de Oro (CGY)",
  "Manila (MNL) to Butuan (BXU)", "Manila (MNL) to Zamboanga (ZAM)", "Manila (MNL) to General Santos (GES)",
  "Manila (MNL) to Tacloban (TAC)", "Manila (MNL) to Kalibo (KLO)", "Manila (MNL) to Legazpi (LGP)",
  "Manila (MNL) to Tuguegarao (TUG)", "Manila (MNL) to Cauayan / Isabela (CYZ)", "Manila (MNL) to Naga (WNP)",
  "Manila (MNL) to Ozamiz (OZC)", "Manila (MNL) to Pagadian (PAG)",
  "Palawan (PPS) to Manila (MNL)", "Cebu (CEB) to Manila (MNL)", "Davao (DVO) to Manila (MNL)",
  "Iloilo (ILO) to Manila (MNL)", "Bacolod (BCD) to Manila (MNL)", "Cagayan de Oro (CGY) to Manila (MNL)",
  "Butuan (BXU) to Manila (MNL)", "Zamboanga (ZAM) to Manila (MNL)", "General Santos (GES) to Manila (MNL)",
  "Tacloban (TAC) to Manila (MNL)", "Kalibo (KLO) to Manila (MNL)", "Legazpi (LGP) to Manila (MNL)",
  "Tuguegarao (TUG) to Manila (MNL)", "Cauayan / Isabela (CYZ) to Manila (MNL)", "Naga (WNP) to Manila (MNL)",
  "Ozamiz (OZC) to Manila (MNL)", "Pagadian (PAG) to Manila (MNL)",
  "Cebu (CEB) to Davao (DVO)", "Davao (DVO) to Cebu (CEB)", "Cebu (CEB) to Palawan (PPS)",
  "Palawan (PPS) to Cebu (CEB)", "Cebu (CEB) to Iloilo (ILO)", "Iloilo (ILO) to Cebu (CEB)",
  "Cebu (CEB) to Tacloban (TAC)", "Tacloban (TAC) to Cebu (CEB)", "Cebu (CEB) to Zamboanga (ZAM)",
  "Zamboanga (ZAM) to Cebu (CEB)",
]);

function getTodayDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function matchesEmployeeName(empFullName, paxName) {
  if (isSamePersonName(empFullName, paxName)) return true;
  const toCore = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/['"`,.-]/g, " ")
      .replace(/\bma\b/g, "maria")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .filter((w) => w.length > 1);
  const a = toCore(empFullName);
  const b = toCore(paxName);
  if (a.length < 2 || b.length < 2) return false;
  return a.every((t) => b.includes(t)) || b.every((t) => a.includes(t));
}

function extractTime24(str) {
  if (!str) return "";
  const m = String(str).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return "";
  let h = parseInt(m[1], 10);
  const min = m[2];
  const mer = m[3].toUpperCase();
  if (mer === "PM" && h < 12) h += 12;
  if (mer === "AM" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${min}`;
}

export default function BookingFormClient({
  employees,
  airlines,
  settings,
  createBookingAction,
  prefillRequest = null,
  onClearPrefill,
  onSuccess,
}) {
  const prefillAirlineName =
    prefillRequest?.departAirlinePref && prefillRequest.departAirlinePref !== "Any / Cheapest"
      ? prefillRequest.departAirlinePref.trim()
      : "";
  const matchedPrefillAirline = prefillAirlineName
    ? airlines.find((a) =>
      a.name.toLowerCase().includes(prefillAirlineName.toLowerCase()) ||
      prefillAirlineName.toLowerCase().includes(a.name.toLowerCase())
    )?.id || "__CUSTOM__"
    : "";

  const [tripType, setTripType] = useState(prefillRequest?.tripType || "ONE_WAY");
  const [airlineId, setAirlineId] = useState(matchedPrefillAirline);
  const [customAirlineName, setCustomAirlineName] = useState(
    matchedPrefillAirline === "__CUSTOM__" ? prefillAirlineName : ""
  );
  const [referenceNumber, setReferenceNumber] = useState("");
  const [destination, setDestination] = useState(prefillRequest?.departRoute || "");
  const [customDestination, setCustomDestination] = useState("");
  const [returnDestination, setReturnDestination] = useState(prefillRequest?.returnRoute || "");
  const [customReturnDestination, setCustomReturnDestination] = useState("");
  const [travelDate, setTravelDate] = useState(
    prefillRequest?.departDate ? new Date(prefillRequest.departDate).toISOString().slice(0, 10) : ""
  );
  const [outboundTime, setOutboundTime] = useState(() => extractTime24(prefillRequest?.departTimePref));
  const [returnDate, setReturnDate] = useState(
    prefillRequest?.returnDate ? new Date(prefillRequest.returnDate).toISOString().slice(0, 10) : ""
  );
  const [returnTime, setReturnTime] = useState(() => extractTime24(prefillRequest?.returnTimePref));
  const [passengerName, setPassengerName] = useState(prefillRequest?.isForRelative ? (prefillRequest.passengerName || "") : "");
  const [passengerRelationship, setPassengerRelationship] = useState(
    prefillRequest?.isForRelative ? (prefillRequest.passengerRelationship || "") : ""
  );
  const [remarks, setRemarks] = useState(
    prefillRequest
      ? `[${prefillRequest.requestCode}] Flight: ${prefillRequest.departTimePref} | Baggage: ${prefillRequest.departBaggage}${prefillRequest.quoteNotes ? ` | Quote: ${prefillRequest.quoteNotes}` : ""}${prefillRequest.remarks ? ` | ${prefillRequest.remarks}` : ""}`
      : ""
  );
  const [ticketCost, setTicketCost] = useState(
    prefillRequest?.quotedAmount ? String(prefillRequest.quotedAmount) : ""
  );
  const [baggageFee, setBaggageFee] = useState("");
  const [customServiceFee, setCustomServiceFee] = useState("");
  const [loanStartDate, setLoanStartDate] = useState(() => getTodayDateStr());
  const autoDueDate = addOneMonthDateStr(loanStartDate);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState(prefillRequest?.employeeId || "");
  const [isRelativeBooking, setIsRelativeBooking] = useState(Boolean(prefillRequest?.isForRelative));
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState(null); // { fileName, matchedEmployee, passengerName, warnings, totalFare }
  const [pdfError, setPdfError] = useState("");
  const [savedDraft, setSavedDraft] = useState(null);
  const formRef = useRef(null);
  const pdfInputRef = useRef(null);

  // Auto-save booking draft in localStorage to prevent data loss on power/network drop (skipped when prefilling a Ticket Request)
  useEffect(() => {
    if (prefillRequest) return;
    const timer = setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(BOOKING_DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.referenceNumber || parsed.destination || parsed.ticketCost || parsed.selectedEmpId)) {
            setSavedDraft(parsed);
          }
        }
      } catch {
        // Ignore storage read errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [prefillRequest]);

  useEffect(() => {
    const hasContent = Boolean(
      selectedEmpId || airlineId || referenceNumber || destination || travelDate || ticketCost || passengerName || remarks
    );
    if (!hasContent) return;
    try {
      window.localStorage.setItem(
        BOOKING_DRAFT_KEY,
        JSON.stringify({
          selectedEmpId,
          tripType,
          airlineId,
          referenceNumber,
          destination,
          returnDestination,
          travelDate,
          outboundTime,
          returnDate,
          returnTime,
          isRelativeBooking,
          passengerName,
          passengerRelationship,
          remarks,
          ticketCost,
          baggageFee,
          customServiceFee,
          loanStartDate,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    selectedEmpId, tripType, airlineId, referenceNumber, destination, returnDestination,
    travelDate, outboundTime, returnDate, returnTime, isRelativeBooking, passengerName,
    passengerRelationship, remarks, ticketCost, baggageFee, customServiceFee, loanStartDate,
  ]);

  function restoreDraft() {
    if (!savedDraft) return;
    if (savedDraft.selectedEmpId) setSelectedEmpId(savedDraft.selectedEmpId);
    if (savedDraft.tripType) setTripType(savedDraft.tripType);
    if (savedDraft.airlineId) setAirlineId(savedDraft.airlineId);
    if (savedDraft.referenceNumber) setReferenceNumber(savedDraft.referenceNumber);
    if (savedDraft.destination) setDestination(savedDraft.destination);
    if (savedDraft.returnDestination) setReturnDestination(savedDraft.returnDestination);
    if (savedDraft.travelDate) setTravelDate(savedDraft.travelDate);
    if (savedDraft.outboundTime) setOutboundTime(savedDraft.outboundTime);
    if (savedDraft.returnDate) setReturnDate(savedDraft.returnDate);
    if (savedDraft.returnTime) setReturnTime(savedDraft.returnTime);
    setIsRelativeBooking(Boolean(savedDraft.isRelativeBooking));
    if (savedDraft.passengerName) setPassengerName(savedDraft.passengerName);
    if (savedDraft.passengerRelationship) setPassengerRelationship(savedDraft.passengerRelationship);
    if (savedDraft.remarks) setRemarks(savedDraft.remarks);
    if (savedDraft.ticketCost) setTicketCost(savedDraft.ticketCost);
    if (savedDraft.baggageFee !== undefined && savedDraft.baggageFee !== "") setBaggageFee(savedDraft.baggageFee);
    if (savedDraft.customServiceFee !== undefined && savedDraft.customServiceFee !== "") setCustomServiceFee(savedDraft.customServiceFee);
    if (savedDraft.loanStartDate) setLoanStartDate(savedDraft.loanStartDate);
    setSavedDraft(null);
  }

  function discardDraft() {
    setSavedDraft(null);
    try {
      window.localStorage.removeItem(BOOKING_DRAFT_KEY);
    } catch {
      // Ignore
    }
  }

  const baseInterestRate = Number(settings?.interest_rate ?? 1.0);
  const maxActiveFlights = settings?.max_active_flights ?? 4;

  // Dynamic values for loan preview:
  // Total Fare (ticketCost) IS the final loan principal; Markup and Baggage are mandatory declared breakdowns inside Total Fare (not added on top).
  const parsedCost = parseFloat(ticketCost) || 0;
  const parsedBaggage = baggageFee.trim() === "" ? 0 : (parseFloat(baggageFee) || 0);
  const parsedServiceFee = customServiceFee.trim() === "" ? 0 : (parseFloat(customServiceFee) || 0);
  const netBaseFare = Math.max(0, Math.round((parsedCost - parsedServiceFee - parsedBaggage) * 100) / 100);
  const principal = parsedCost > 0 ? parsedCost : 0;
  const totalPayable = principal;
  const monthlyPenaltyPreview = Math.round(principal * (baseInterestRate / 100) * 100) / 100;

  async function handleViaPdfUpload(file) {
    if (!file) return;
    setPdfError("");
    setPdfNotice(null);
    setError("");
    setIsParsingPdf(true);

    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/bookings/parse-via-pdf", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setPdfError(json.error || "Could not read VIA E-Ticket PDF.");
        return;
      }

      const d = json.data;

      // 1. Match Airline dropdown
      if (d.airlineName) {
        const target = d.airlineName.toLowerCase();
        const matchedAir = airlines.find((a) => {
          const n = a.name.toLowerCase();
          return n === target || n.includes(target) || target.includes(n) ||
            (target.includes("airasia") && n.includes("airasia")) ||
            (target.includes("philippine airlines") && (n.includes("philippine airlines") || n.includes("pal"))) ||
            (target.includes("cebu pacific") && n.includes("cebu"));
        });
        if (matchedAir) setAirlineId(matchedAir.id);
      }

      // 2. Reference / PNR, Trip Type, Route, Dates & Times, Fare & Remarks
      if (d.referenceNumber) setReferenceNumber(d.referenceNumber);
      if (d.tripType) setTripType(d.tripType);
      if (d.destination) setDestination(d.destination);
      if (d.travelDate) setTravelDate(d.travelDate);
      if (d.outboundTime) setOutboundTime(d.outboundTime);
      setReturnDestination(d.returnDestination || "");
      setReturnDate(d.returnDate || "");
      setReturnTime(d.returnTime || "");
      setTicketCost(d.ticketCost || "");
      setBaggageFee(d.baggageFee && parseFloat(d.baggageFee) > 0 ? String(d.baggageFee) : "");
      if (d.remarks) setRemarks(d.remarks);

      // 3. Smart Employee vs Relative Matching
      let matchedEmp = null;
      if (d.passengerName) {
        matchedEmp = employees.find((emp) => matchesEmployeeName(emp.fullName, d.passengerName));
        if (matchedEmp) {
          setSelectedEmpId(matchedEmp.id);
          setIsRelativeBooking(false);
          setPassengerName("");
          setPassengerRelationship("");
        } else {
          setSelectedEmpId("");
          setIsRelativeBooking(true);
          setPassengerName(d.passengerName);
        }
      }

      setPdfNotice({
        fileName: file.name,
        matchedEmployee: matchedEmp ? matchedEmp.fullName : null,
        passengerName: d.passengerName || null,
        totalFare: d.totalFare || 0,
        warnings: d.warnings || [],
      });
    } catch (err) {
      console.error(err);
      setPdfError("Failed to upload and parse VIA PDF. Please try again or encode manually.");
    } finally {
      setIsParsingPdf(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    // Clear, non-IT-friendly validation shown via centered mini modal right in front of the user
    if (!selectedEmpId) {
      setError("Please select an Employee Applicant / Borrower before proceeding.");
      return;
    }
    if (!airlineId || (airlineId === "__CUSTOM__" && !customAirlineName.trim())) {
      setError("Please select or enter the Partner Airline.");
      return;
    }
    if (!referenceNumber.trim()) {
      setError("Please enter the Booking Reference Number (PNR).");
      return;
    }
    if (isRelativeBooking && (!passengerName.trim() || !passengerRelationship.trim())) {
      setError("Please enter the Relative Passenger's Full Name and Relationship.");
      return;
    }
    if (!destination || (destination === "__CUSTOM__" && !customDestination.trim())) {
      setError("Please select or enter the Departure Route.");
      return;
    }
    if (!travelDate || !outboundTime) {
      setError("Please enter both the Departure Date and Departure Time.");
      return;
    }
    if (
      (tripType === "ROUND_TRIP" || tripType === "CONNECTING") &&
      (!returnDestination ||
        (returnDestination === "__CUSTOM__" && !customReturnDestination.trim()) ||
        !returnDate ||
        !returnTime)
    ) {
      setError("Please complete the Return / Connecting Flight Route, Date, and Time.");
      return;
    }
    if (parsedCost <= 0) {
      setError("Please enter a valid Total Fare / Final Loan amount.");
      return;
    }

    // Strictly enforce mandatory declaration of Cooperative Markup and Baggage Charge
    const rawMarkup = customServiceFee.trim();
    const rawBaggage = baggageFee.trim();
    if (rawMarkup === "" || rawBaggage === "") {
      setError(
        "Cooperative Markup and Baggage Charge must be declared before creating a booking (enter 0 if none)."
      );
      return;
    }

    const numMarkup = Number(rawMarkup);
    const numBaggage = Number(rawBaggage);
    if (isNaN(numMarkup) || numMarkup < 0 || isNaN(numBaggage) || numBaggage < 0) {
      setError("Cooperative Markup and Baggage Charge must be valid non-negative amounts (0 or greater).");
      return;
    }

    if (numMarkup + numBaggage > parsedCost) {
      setError(
        `Declared Cooperative Markup (₱${numMarkup.toLocaleString("en-US", { minimumFractionDigits: 2 })}) + Baggage Charge (₱${numBaggage.toLocaleString("en-US", { minimumFractionDigits: 2 })}) cannot exceed Total Fare / Final Loan (₱${parsedCost.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`
      );
      return;
    }

    if (!loanStartDate) {
      setError("Please select the Loan Start Date.");
      return;
    }

    setIsSubmitting(true);

    const formData = new FormData(e.currentTarget);
    formData.set("serviceFee", rawMarkup);
    formData.set("baggageFee", rawBaggage);
    formData.set("interestRate", String(baseInterestRate));
    formData.set("interestType", "PERCENT");
    formData.set("termMonths", "1");

    try {
      const resolvedDest = destination === "__CUSTOM__" ? customDestination.trim() : destination;
      const resolvedRet = returnDestination === "__CUSTOM__" ? customReturnDestination.trim() : returnDestination;
      const bookedSummary = {
        referenceNumber: referenceNumber.trim(),
        employeeName: employees.find((emp) => emp.id === selectedEmpId)?.fullName || "Member",
        airlineName:
          airlineId === "__CUSTOM__"
            ? customAirlineName.trim() || "International Airline"
            : airlines.find((air) => air.id === airlineId)?.name || "Airline",
        destination:
          tripType === "ROUND_TRIP" && resolvedRet
            ? `${resolvedDest} (RT: ${resolvedRet})`
            : tripType === "CONNECTING" && resolvedRet
              ? `${resolvedDest} (via ${resolvedRet})`
              : resolvedDest,
        tripType,
        ticketCost: parsedCost,
        requestCode: prefillRequest?.requestCode || null,
      };

      const res = await createBookingAction(formData);
      if (res && res.error) {
        setError(res.error);
      } else {
        if (!onSuccess) {
          setSuccess("Booking registered and loan account created successfully.");
        }
        if (formRef.current) {
          formRef.current.reset();
        }
        setAirlineId("");
        setCustomAirlineName("");
        setReferenceNumber("");
        setDestination("");
        setCustomDestination("");
        setReturnDestination("");
        setCustomReturnDestination("");
        setTravelDate("");
        setOutboundTime("");
        setReturnDate("");
        setReturnTime("");
        setPassengerName("");
        setPassengerRelationship("");
        setRemarks("");
        setTicketCost("");
        setBaggageFee("");
        setCustomServiceFee("");
        const todayStr = getTodayDateStr();
        setLoanStartDate(todayStr);
        setTripType("ONE_WAY");
        setSelectedEmpId("");
        setIsRelativeBooking(false);
        setPdfNotice(null);
        setPdfError("");
        setSavedDraft(null);
        try {
          window.localStorage.removeItem(BOOKING_DRAFT_KEY);
        } catch {
          // Ignore
        }
        window.dispatchEvent(new Event("pademco:refresh-notifications"));
        if (onSuccess) {
          onSuccess(bookedSummary);
        }
      }
    } catch (err) {
      console.error(err);
      setError("An unexpected error occurred while creating booking. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-6">
      <div>
        <h3 className="text-lg font-black text-slate-800">Book Airline Ticket Form</h3>
        <p className="text-xs text-slate-400 mt-1">
          Advances the ticket cost and automatically generates a loan account. Upload a VIA.com E-Ticket PDF to auto-fill, or enter information manually below.
        </p>
      </div>

      {/* VIA.com E-Ticket PDF Auto-Fill Box (Optional — manual encoding remains 100% available) */}
      <div className="bg-gradient-to-r from-blue-50/80 to-indigo-50/60 border-2 border-dashed border-blue-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 uppercase tracking-wider">
              Auto-Fill from E-Ticket PDF
            </span>
            <p className="text-[11px] text-blue-700/80 font-medium">
              Upload the downloaded VIA E-Ticket PDF (One-Way or Round-Trip) to auto-fill airline, PNR, route, dates, fare & baggage. You can still edit any field manually.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => handleViaPdfUpload(e.target.files?.[0])}
              className="hidden"
              id="viaPdfUploadInput"
            />
            <label
              htmlFor="viaPdfUploadInput"
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer ${isParsingPdf
                ? "bg-slate-200 text-slate-500 pointer-events-none"
                : "bg-primary text-white hover:bg-primary/90"
                }`}
            >
              {isParsingPdf ? "Reading PDF..." : "Upload VIA E-Ticket PDF"}
            </label>
          </div>
        </div>

        {pdfNotice && (
          <div className="p-3 bg-white/90 border border-emerald-200 rounded-xl space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-emerald-800">
                Auto-filled from <span className="font-mono">{pdfNotice.fileName}</span>
                {pdfNotice.totalFare > 0 && ` (Total Fare: ₱${pdfNotice.totalFare.toLocaleString("en-US", { minimumFractionDigits: 2 })})`}
              </span>
              <button
                type="button"
                onClick={() => setPdfNotice(null)}
                className="text-[10px] font-bold text-slate-400 hover:text-slate-600"
              >
                Dismiss
              </button>
            </div>
            {pdfNotice.passengerName && (
              <p className="text-[11px] text-slate-600">
                {pdfNotice.matchedEmployee ? (
                  <>
                    Passenger <strong>{pdfNotice.passengerName}</strong> matched official member{" "}
                    <strong className="text-emerald-700">{pdfNotice.matchedEmployee}</strong>.
                  </>
                ) : (
                  <>
                    Passenger <strong>{pdfNotice.passengerName}</strong> is not in the member list — switched to{" "}
                    <strong className="text-blue-700">Relative / Family Booking</strong>. Please select the sponsoring Employee Applicant & Relationship below.
                  </>
                )}
              </p>
            )}
            {pdfNotice.warnings?.length > 0 && (
              <ul className="space-y-1 pt-1 border-t border-amber-100">
                {pdfNotice.warnings.map((w, idx) => (
                  <li key={idx} className="text-[11px] text-amber-800 font-semibold">
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {prefillRequest && (
        <div className="p-4 bg-blue-50 border-2 border-blue-300 rounded-2xl text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-blue-900">
              Processing Ticket Request {prefillRequest.requestCode}
            </span>
            {onClearPrefill && (
              <button
                type="button"
                onClick={onClearPrefill}
                className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
              >
                Clear Prefill
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-blue-900 bg-white/80 p-3 rounded-xl border border-blue-200">
            <div>
              <span className="text-[10px] font-semibold text-slate-500 uppercase block">Passenger &amp; Date of Birth</span>
              <span className="font-bold block">
                {prefillRequest.isForRelative ? prefillRequest.passengerName : prefillRequest.employee?.fullName}
              </span>
              <span className="text-slate-600">
                DOB: <strong>{prefillRequest.isForRelative ? prefillRequest.passengerBirthDate : (prefillRequest.birthDate || prefillRequest.employee?.birthDate || "—")}</strong>
              </span>
            </div>
            <div>
              <span className="text-[10px] font-semibold text-slate-500 uppercase block">Accepted Flight Quote</span>
              <span className="font-semibold text-slate-900 block">{prefillRequest.departAirlinePref || "Any"} • {prefillRequest.departTimePref}</span>
              {prefillRequest.tripType !== "ONE_WAY" && prefillRequest.returnTimePref && (
                <span className="text-slate-700 font-medium block">
                  {prefillRequest.tripType === "CONNECTING" ? "Flight 2: " : "Return: "}{prefillRequest.returnTimePref}
                </span>
              )}
              <span className="text-slate-600">
                Baggage: {prefillRequest.departBaggage}
                {prefillRequest.quotedAmount != null ? ` • Accepted Fare: ₱${Number(prefillRequest.quotedAmount).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : ""}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-semibold text-slate-500 uppercase block">Contact &amp; Notes</span>
              <span className="font-mono font-bold block">{prefillRequest.isForRelative ? (prefillRequest.passengerContact || prefillRequest.contactNumber || "—") : (prefillRequest.contactNumber || "—")}</span>
              {prefillRequest.remarks && <span className="text-slate-600 italic">{prefillRequest.remarks}</span>}
            </div>
          </div>
          <p className="text-xs text-slate-600">
            Complete ticket issuance using the details above, then upload the E-Ticket PDF or enter the PNR and final fare to mark this request as booked.
          </p>
        </div>
      )}

      {savedDraft && (
        <div className="p-3.5 bg-slate-50 border border-slate-200 text-slate-800 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <span className="font-bold block">Unsaved Booking Draft Found</span>
            <span className="text-[11px] text-slate-500">
              {savedDraft.referenceNumber ? `PNR: ${savedDraft.referenceNumber} • ` : ""}
              {savedDraft.destination || "Draft in progress"}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={restoreDraft}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-bold cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">


        {/* SECTION 1: Applicant Selection */}
        <div className="bg-slate-50/50 border border-slate-200 p-5 rounded-2xl space-y-4">
          <span className="block text-[10px] font-black text-primary uppercase tracking-widest">
            1. Applicant Selection
          </span>
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              Employee Applicant / Borrower
            </label>
            <EmployeeCombobox
              employees={employees}
              value={selectedEmpId}
              onChange={setSelectedEmpId}
              maxActiveFlights={maxActiveFlights}
              placeholder="Search or select borrower name/ID..."
            />
            <input type="hidden" name="employeeId" value={selectedEmpId} />
            {prefillRequest?.id && <input type="hidden" name="ticketRequestId" value={prefillRequest.id} />}
          </div>
        </div>

        {/* Form fields remain open under clean-slate policy (max active flights limit still enforced) */}
        <fieldset className="space-y-6">

          {/* SECTION 2: Airline Booking Info */}
          <div className="bg-slate-50/50 border border-slate-200 p-5 rounded-2xl space-y-4">
            <span className="block text-[10px] font-black text-primary uppercase tracking-widest">
              2. Airline Booking Info
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Partner Airline */}
              <div>
                <label htmlFor="airlineId" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Partner Airline
                </label>
                <select
                  name="airlineId"
                  id="airlineId"
                  required
                  value={airlineId}
                  onChange={(e) => setAirlineId(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white"
                >
                  <option value="">Select Airline</option>
                  {airlines.map((air) => (
                    <option key={air.id} value={air.id}>
                      {air.name}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Other / International Airline...</option>
                </select>
                {airlineId === "__CUSTOM__" && (
                  <input
                    type="text"
                    name="customAirlineName"
                    required
                    value={customAirlineName}
                    onChange={(e) => setCustomAirlineName(e.target.value)}
                    placeholder="Enter airline name (e.g., Singapore Airlines)"
                    className="mt-2 block w-full rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                )}
              </div>

              {/* Booking Ref Number */}
              <div>
                <label htmlFor="referenceNumber" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Booking Reference Number
                </label>
                <input
                  type="text"
                  name="referenceNumber"
                  id="referenceNumber"
                  required
                  autoComplete="off"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g., PNR123456"
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono"
                />
              </div>

            </div>

            {/* Toggle option for Relative / Co-maker booking style */}
            <div className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between flex-wrap gap-4 select-none">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="isRelativeBooking"
                  checked={isRelativeBooking}
                  onChange={(e) => setIsRelativeBooking(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-350 text-primary focus:ring-primary/20 cursor-pointer"
                />
                <label htmlFor="isRelativeBooking" className="text-sm font-bold text-slate-800 cursor-pointer">
                  Booking for a family member or relative?
                </label>
              </div>
              <p className="text-[10px] text-slate-400 max-w-sm font-medium leading-tight">
                Check this box if the ticket traveler is NOT the employee. The loan obligation remains legally bound under the Employee Applicant&apos;s profile.
              </p>
            </div>

            {isRelativeBooking && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-5 bg-blue-50/20 border border-blue-100 rounded-xl animate-fadeIn">
                <div>
                  <label htmlFor="passengerName" className="block text-xs font-bold text-blue-800 uppercase tracking-wider">
                    Passenger&apos;s Full Name
                  </label>
                  <input
                    type="text"
                    name="passengerName"
                    id="passengerName"
                    required
                    autoComplete="off"
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder="e.g., Maria Dela Cruz"
                    className="mt-1.5 block w-full rounded-xl border border-slate-350 px-4 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-900 text-sm transition-all"
                  />
                </div>
                <div>
                  <label htmlFor="passengerRelationship" className="block text-xs font-bold text-blue-800 uppercase tracking-wider">
                    Relationship to Employee Borrower
                  </label>
                  <input
                    type="text"
                    list="relationshipOptions"
                    name="passengerRelationship"
                    id="passengerRelationship"
                    required
                    autoComplete="off"
                    value={passengerRelationship}
                    onChange={(e) => setPassengerRelationship(e.target.value)}
                    placeholder="Select or type relationship..."
                    className="mt-1.5 block w-full rounded-xl border border-slate-350 px-4 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-900 text-sm transition-all bg-white"
                  />
                  <datalist id="relationshipOptions">
                    <option value="Spouse" />
                    <option value="Child" />
                    <option value="Parent" />
                    <option value="Sibling" />
                    <option value="Relative" />
                    <option value="Friend" />
                    <option value="Colleague" />
                    <option value="Other" />
                  </datalist>
                </div>
              </div>
            )}

            {(() => {
              const selectedEmployee = employees.find((emp) => emp.id === selectedEmpId);
              if (!selectedEmployee) return null;

              return (
                <div className="bg-gradient-to-br from-blue-50/70 to-slate-50/50 p-4 rounded-xl border border-blue-100/50 space-y-3 animate-fadeIn">
                  <div className="flex items-center justify-between border-b border-blue-100/50 pb-2">
                    <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wider flex items-center gap-1">
                      Registered Passenger Profile {isRelativeBooking && "— (Representative Ticket)"}
                    </span>
                    <div className="flex items-center gap-2">
                      {isRelativeBooking && (
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[9px] font-bold uppercase tracking-wider">
                          Relative Passenger
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[9px] font-bold uppercase tracking-wider font-mono">
                        {selectedEmployee.employeeId}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Borrower Employee</span>
                      <span className="font-bold text-slate-800">{selectedEmployee.fullName}</span>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Office Division</span>
                      <span className="font-semibold text-slate-700">{selectedEmployee.office?.name || "DENR"}</span>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Birth Date</span>
                      <span className="font-semibold text-slate-700">
                        {selectedEmployee.birthDate ? (
                          <>
                            {new Date(selectedEmployee.birthDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </>
                        ) : (
                          <span className="text-slate-400 italic">Not registered</span>
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Gender</span>
                      <span className="font-semibold text-slate-700">{selectedEmployee.gender || <span className="text-slate-400 italic">Not registered</span>}</span>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Contact Number</span>
                      <span className="font-semibold text-slate-700 font-mono text-[11px]">{selectedEmployee.contactNumber}</span>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">Email Address</span>
                      <span className="font-semibold text-slate-700 truncate block">{selectedEmployee.email || <span className="text-slate-400 italic">Not registered</span>}</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* SECTION 2: Flight Route & Schedule details */}
          <div className="bg-slate-50/50 border border-slate-200 p-5 rounded-2xl space-y-4">
            <span className="block text-[10px] font-black text-primary uppercase tracking-widest">
              2. Flight Route & Schedule details
            </span>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Trip Type Dropdown */}
              <div>
                <label htmlFor="tripType" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Trip Type / Flights
                </label>
                <select
                  name="tripType"
                  id="tripType"
                  value={tripType}
                  onChange={(e) => {
                    setTripType(e.target.value);
                  }}
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white font-bold text-slate-700 cursor-pointer"
                >
                  <option value="ONE_WAY">One-Way (1 Flight)</option>
                  <option value="ROUND_TRIP">Round-Trip (2 Flights)</option>
                  <option value="CONNECTING">Connecting Flight (2 Flights)</option>
                </select>
              </div>

              {/* Departure Destination Route */}
              <div>
                <label htmlFor="destination" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Departure Route
                </label>
                <select
                  name="destination"
                  id="destination"
                  required
                  value={destination}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDestination(val);
                    // Handle Round-Trip Auto-Reversal
                    if (tripType === "ROUND_TRIP") {
                      const reverseRoutes = {
                        // Manila hub
                        "Manila (MNL) to Palawan (PPS)": "Palawan (PPS) to Manila (MNL)",
                        "Palawan (PPS) to Manila (MNL)": "Manila (MNL) to Palawan (PPS)",
                        "Manila (MNL) to Cebu (CEB)": "Cebu (CEB) to Manila (MNL)",
                        "Cebu (CEB) to Manila (MNL)": "Manila (MNL) to Cebu (CEB)",
                        "Manila (MNL) to Davao (DVO)": "Davao (DVO) to Manila (MNL)",
                        "Davao (DVO) to Manila (MNL)": "Manila (MNL) to Davao (DVO)",
                        "Manila (MNL) to Iloilo (ILO)": "Iloilo (ILO) to Manila (MNL)",
                        "Iloilo (ILO) to Manila (MNL)": "Manila (MNL) to Iloilo (ILO)",
                        "Manila (MNL) to Bacolod (BCD)": "Bacolod (BCD) to Manila (MNL)",
                        "Bacolod (BCD) to Manila (MNL)": "Manila (MNL) to Bacolod (BCD)",
                        "Manila (MNL) to Zamboanga (ZAM)": "Zamboanga (ZAM) to Manila (MNL)",
                        "Zamboanga (ZAM) to Manila (MNL)": "Manila (MNL) to Zamboanga (ZAM)",
                        "Manila (MNL) to General Santos (GES)": "General Santos (GES) to Manila (MNL)",
                        "General Santos (GES) to Manila (MNL)": "Manila (MNL) to General Santos (GES)",
                        "Manila (MNL) to Cagayan de Oro (CGY)": "Cagayan de Oro (CGY) to Manila (MNL)",
                        "Cagayan de Oro (CGY) to Manila (MNL)": "Manila (MNL) to Cagayan de Oro (CGY)",
                        "Manila (MNL) to Butuan (BXU)": "Butuan (BXU) to Manila (MNL)",
                        "Butuan (BXU) to Manila (MNL)": "Manila (MNL) to Butuan (BXU)",
                        "Manila (MNL) to Tacloban (TAC)": "Tacloban (TAC) to Manila (MNL)",
                        "Tacloban (TAC) to Manila (MNL)": "Manila (MNL) to Tacloban (TAC)",
                        "Manila (MNL) to Kalibo (KLO)": "Kalibo (KLO) to Manila (MNL)",
                        "Kalibo (KLO) to Manila (MNL)": "Manila (MNL) to Kalibo (KLO)",
                        "Manila (MNL) to Legazpi (LGP)": "Legazpi (LGP) to Manila (MNL)",
                        "Legazpi (LGP) to Manila (MNL)": "Manila (MNL) to Legazpi (LGP)",
                        "Manila (MNL) to Tuguegarao (TUG)": "Tuguegarao (TUG) to Manila (MNL)",
                        "Tuguegarao (TUG) to Manila (MNL)": "Manila (MNL) to Tuguegarao (TUG)",
                        "Manila (MNL) to Cauayan / Isabela (CYZ)": "Cauayan / Isabela (CYZ) to Manila (MNL)",
                        "Cauayan / Isabela (CYZ) to Manila (MNL)": "Manila (MNL) to Cauayan / Isabela (CYZ)",
                        "Manila (MNL) to Naga (WNP)": "Naga (WNP) to Manila (MNL)",
                        "Naga (WNP) to Manila (MNL)": "Manila (MNL) to Naga (WNP)",
                        "Manila (MNL) to Ozamiz (OZC)": "Ozamiz (OZC) to Manila (MNL)",
                        "Ozamiz (OZC) to Manila (MNL)": "Manila (MNL) to Ozamiz (OZC)",
                        "Manila (MNL) to Pagadian (PAG)": "Pagadian (PAG) to Manila (MNL)",
                        "Pagadian (PAG) to Manila (MNL)": "Manila (MNL) to Pagadian (PAG)",
                        // Cebu hub
                        "Cebu (CEB) to Davao (DVO)": "Davao (DVO) to Cebu (CEB)",
                        "Davao (DVO) to Cebu (CEB)": "Cebu (CEB) to Davao (DVO)",
                        "Cebu (CEB) to Palawan (PPS)": "Palawan (PPS) to Cebu (CEB)",
                        "Palawan (PPS) to Cebu (CEB)": "Cebu (CEB) to Palawan (PPS)",
                        "Cebu (CEB) to Iloilo (ILO)": "Iloilo (ILO) to Cebu (CEB)",
                        "Iloilo (ILO) to Cebu (CEB)": "Cebu (CEB) to Iloilo (ILO)",
                        "Cebu (CEB) to Tacloban (TAC)": "Tacloban (TAC) to Cebu (CEB)",
                        "Tacloban (TAC) to Cebu (CEB)": "Cebu (CEB) to Tacloban (TAC)",
                        "Cebu (CEB) to Zamboanga (ZAM)": "Zamboanga (ZAM) to Cebu (CEB)",
                        "Zamboanga (ZAM) to Cebu (CEB)": "Cebu (CEB) to Zamboanga (ZAM)",
                      };
                      const rev = reverseRoutes[val] || "";
                      setReturnDestination(rev);
                    }
                  }}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white font-bold cursor-pointer"
                >
                  <option value="">Select Departure Sector</option>
                  {destination && destination !== "__CUSTOM__" && !PRESET_ROUTES.has(destination) && (
                    <option value={destination}>{destination}</option>
                  )}
                  <option value="__CUSTOM__">Other / International Route (Type manually)...</option>
                  <optgroup label="━━ From Manila (MNL) ━━">
                    <option value="Manila (MNL) to Palawan (PPS)">Manila (MNL) to Palawan (PPS)</option>
                    <option value="Manila (MNL) to Cebu (CEB)">Manila (MNL) to Cebu (CEB)</option>
                    <option value="Manila (MNL) to Davao (DVO)">Manila (MNL) to Davao (DVO)</option>
                    <option value="Manila (MNL) to Iloilo (ILO)">Manila (MNL) to Iloilo (ILO)</option>
                    <option value="Manila (MNL) to Bacolod (BCD)">Manila (MNL) to Bacolod (BCD)</option>
                    <option value="Manila (MNL) to Cagayan de Oro (CGY)">Manila (MNL) to Cagayan de Oro (CGY)</option>
                    <option value="Manila (MNL) to Butuan (BXU)">Manila (MNL) to Butuan (BXU)</option>
                    <option value="Manila (MNL) to Zamboanga (ZAM)">Manila (MNL) to Zamboanga (ZAM)</option>
                    <option value="Manila (MNL) to General Santos (GES)">Manila (MNL) to General Santos (GES)</option>
                    <option value="Manila (MNL) to Tacloban (TAC)">Manila (MNL) to Tacloban (TAC)</option>
                    <option value="Manila (MNL) to Kalibo (KLO)">Manila (MNL) to Kalibo (KLO)</option>
                    <option value="Manila (MNL) to Legazpi (LGP)">Manila (MNL) to Legazpi (LGP)</option>
                    <option value="Manila (MNL) to Tuguegarao (TUG)">Manila (MNL) to Tuguegarao (TUG)</option>
                    <option value="Manila (MNL) to Cauayan / Isabela (CYZ)">Manila (MNL) to Cauayan / Isabela (CYZ)</option>
                    <option value="Manila (MNL) to Naga (WNP)">Manila (MNL) to Naga (WNP)</option>
                    <option value="Manila (MNL) to Ozamiz (OZC)">Manila (MNL) to Ozamiz (OZC)</option>
                    <option value="Manila (MNL) to Pagadian (PAG)">Manila (MNL) to Pagadian (PAG)</option>
                  </optgroup>
                  <optgroup label="━━ To Manila (MNL) ━━">
                    <option value="Palawan (PPS) to Manila (MNL)">Palawan (PPS) to Manila (MNL)</option>
                    <option value="Cebu (CEB) to Manila (MNL)">Cebu (CEB) to Manila (MNL)</option>
                    <option value="Davao (DVO) to Manila (MNL)">Davao (DVO) to Manila (MNL)</option>
                    <option value="Iloilo (ILO) to Manila (MNL)">Iloilo (ILO) to Manila (MNL)</option>
                    <option value="Bacolod (BCD) to Manila (MNL)">Bacolod (BCD) to Manila (MNL)</option>
                    <option value="Cagayan de Oro (CGY) to Manila (MNL)">Cagayan de Oro (CGY) to Manila (MNL)</option>
                    <option value="Butuan (BXU) to Manila (MNL)">Butuan (BXU) to Manila (MNL)</option>
                    <option value="Zamboanga (ZAM) to Manila (MNL)">Zamboanga (ZAM) to Manila (MNL)</option>
                    <option value="General Santos (GES) to Manila (MNL)">General Santos (GES) to Manila (MNL)</option>
                    <option value="Tacloban (TAC) to Manila (MNL)">Tacloban (TAC) to Manila (MNL)</option>
                    <option value="Kalibo (KLO) to Manila (MNL)">Kalibo (KLO) to Manila (MNL)</option>
                    <option value="Legazpi (LGP) to Manila (MNL)">Legazpi (LGP) to Manila (MNL)</option>
                    <option value="Tuguegarao (TUG) to Manila (MNL)">Tuguegarao (TUG) to Manila (MNL)</option>
                    <option value="Cauayan / Isabela (CYZ) to Manila (MNL)">Cauayan / Isabela (CYZ) to Manila (MNL)</option>
                    <option value="Naga (WNP) to Manila (MNL)">Naga (WNP) to Manila (MNL)</option>
                    <option value="Ozamiz (OZC) to Manila (MNL)">Ozamiz (OZC) to Manila (MNL)</option>
                    <option value="Pagadian (PAG) to Manila (MNL)">Pagadian (PAG) to Manila (MNL)</option>
                  </optgroup>
                  <optgroup label="━━ Cebu (CEB) Hub ━━">
                    <option value="Cebu (CEB) to Davao (DVO)">Cebu (CEB) to Davao (DVO)</option>
                    <option value="Davao (DVO) to Cebu (CEB)">Davao (DVO) to Cebu (CEB)</option>
                    <option value="Cebu (CEB) to Palawan (PPS)">Cebu (CEB) to Palawan (PPS)</option>
                    <option value="Palawan (PPS) to Cebu (CEB)">Palawan (PPS) to Cebu (CEB)</option>
                    <option value="Cebu (CEB) to Iloilo (ILO)">Cebu (CEB) to Iloilo (ILO)</option>
                    <option value="Iloilo (ILO) to Cebu (CEB)">Iloilo (ILO) to Cebu (CEB)</option>
                    <option value="Cebu (CEB) to Tacloban (TAC)">Cebu (CEB) to Tacloban (TAC)</option>
                    <option value="Tacloban (TAC) to Cebu (CEB)">Tacloban (TAC) to Cebu (CEB)</option>
                    <option value="Cebu (CEB) to Zamboanga (ZAM)">Cebu (CEB) to Zamboanga (ZAM)</option>
                    <option value="Zamboanga (ZAM) to Cebu (CEB)">Zamboanga (ZAM) to Cebu (CEB)</option>
                  </optgroup>
                </select>
                {destination === "__CUSTOM__" && (
                  <input
                    type="text"
                    name="customDestination"
                    required
                    value={customDestination}
                    onChange={(e) => setCustomDestination(e.target.value)}
                    placeholder="e.g., Manila (MNL) to Singapore (SIN)"
                    className="mt-2 block w-full rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                )}
              </div>

              {/* Departure Dates & Times */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="travelDate" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Departure Date
                  </label>
                  <input
                    type="date"
                    name="travelDate"
                    id="travelDate"
                    required
                    value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="outboundTime" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Departure Time
                  </label>
                  <input
                    type="time"
                    name="outboundTime"
                    id="outboundTime"
                    required
                    value={outboundTime}
                    onChange={(e) => setOutboundTime(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Conditional Second Leg Details (Round-Trip or Connecting) */}
            {(tripType === "ROUND_TRIP" || tripType === "CONNECTING") && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 p-4 bg-blue-50/30 border border-blue-100 rounded-xl animate-fadeIn">
                {/* Return or Connecting Destination Selection */}
                <div>
                  <label htmlFor="returnDestination" className="block text-xs font-bold text-blue-800 uppercase tracking-wider">
                    {tripType === "ROUND_TRIP" ? "Return Route" : "Connecting Leg Route"}
                  </label>
                  <select
                    name="returnDestination"
                    id="returnDestination"
                    required
                    value={returnDestination}
                    onChange={(e) => setReturnDestination(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-blue-200 bg-white px-4 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-900 text-sm transition-all font-bold cursor-pointer"
                  >
                    <option value="">Select Route Sector</option>
                    {returnDestination && returnDestination !== "__CUSTOM__" && !PRESET_ROUTES.has(returnDestination) && (
                      <option value={returnDestination}>{returnDestination}</option>
                    )}
                    <option value="__CUSTOM__">Other / International Route (Type manually)...</option>
                    <optgroup label="━━ From Manila (MNL) ━━">
                      <option value="Manila (MNL) to Palawan (PPS)">Manila (MNL) to Palawan (PPS)</option>
                      <option value="Manila (MNL) to Cebu (CEB)">Manila (MNL) to Cebu (CEB)</option>
                      <option value="Manila (MNL) to Davao (DVO)">Manila (MNL) to Davao (DVO)</option>
                      <option value="Manila (MNL) to Iloilo (ILO)">Manila (MNL) to Iloilo (ILO)</option>
                      <option value="Manila (MNL) to Bacolod (BCD)">Manila (MNL) to Bacolod (BCD)</option>
                      <option value="Manila (MNL) to Cagayan de Oro (CGY)">Manila (MNL) to Cagayan de Oro (CGY)</option>
                      <option value="Manila (MNL) to Butuan (BXU)">Manila (MNL) to Butuan (BXU)</option>
                      <option value="Manila (MNL) to Zamboanga (ZAM)">Manila (MNL) to Zamboanga (ZAM)</option>
                      <option value="Manila (MNL) to General Santos (GES)">Manila (MNL) to General Santos (GES)</option>
                      <option value="Manila (MNL) to Tacloban (TAC)">Manila (MNL) to Tacloban (TAC)</option>
                      <option value="Manila (MNL) to Kalibo (KLO)">Manila (MNL) to Kalibo (KLO)</option>
                      <option value="Manila (MNL) to Legazpi (LGP)">Manila (MNL) to Legazpi (LGP)</option>
                      <option value="Manila (MNL) to Tuguegarao (TUG)">Manila (MNL) to Tuguegarao (TUG)</option>
                      <option value="Manila (MNL) to Cauayan / Isabela (CYZ)">Manila (MNL) to Cauayan / Isabela (CYZ)</option>
                      <option value="Manila (MNL) to Naga (WNP)">Manila (MNL) to Naga (WNP)</option>
                      <option value="Manila (MNL) to Ozamiz (OZC)">Manila (MNL) to Ozamiz (OZC)</option>
                      <option value="Manila (MNL) to Pagadian (PAG)">Manila (MNL) to Pagadian (PAG)</option>
                    </optgroup>
                    <optgroup label="━━ To Manila (MNL) ━━">
                      <option value="Palawan (PPS) to Manila (MNL)">Palawan (PPS) to Manila (MNL)</option>
                      <option value="Cebu (CEB) to Manila (MNL)">Cebu (CEB) to Manila (MNL)</option>
                      <option value="Davao (DVO) to Manila (MNL)">Davao (DVO) to Manila (MNL)</option>
                      <option value="Iloilo (ILO) to Manila (MNL)">Iloilo (ILO) to Manila (MNL)</option>
                      <option value="Bacolod (BCD) to Manila (MNL)">Bacolod (BCD) to Manila (MNL)</option>
                      <option value="Cagayan de Oro (CGY) to Manila (MNL)">Cagayan de Oro (CGY) to Manila (MNL)</option>
                      <option value="Butuan (BXU) to Manila (MNL)">Butuan (BXU) to Manila (MNL)</option>
                      <option value="Zamboanga (ZAM) to Manila (MNL)">Zamboanga (ZAM) to Manila (MNL)</option>
                      <option value="General Santos (GES) to Manila (MNL)">General Santos (GES) to Manila (MNL)</option>
                      <option value="Tacloban (TAC) to Manila (MNL)">Tacloban (TAC) to Manila (MNL)</option>
                      <option value="Kalibo (KLO) to Manila (MNL)">Kalibo (KLO) to Manila (MNL)</option>
                      <option value="Legazpi (LGP) to Manila (MNL)">Legazpi (LGP) to Manila (MNL)</option>
                      <option value="Tuguegarao (TUG) to Manila (MNL)">Tuguegarao (TUG) to Manila (MNL)</option>
                      <option value="Cauayan / Isabela (CYZ) to Manila (MNL)">Cauayan / Isabela (CYZ) to Manila (MNL)</option>
                      <option value="Naga (WNP) to Manila (MNL)">Naga (WNP) to Manila (MNL)</option>
                      <option value="Ozamiz (OZC) to Manila (MNL)">Ozamiz (OZC) to Manila (MNL)</option>
                      <option value="Pagadian (PAG) to Manila (MNL)">Pagadian (PAG) to Manila (MNL)</option>
                    </optgroup>
                    <optgroup label="━━ Cebu (CEB) Hub ━━">
                      <option value="Cebu (CEB) to Davao (DVO)">Cebu (CEB) to Davao (DVO)</option>
                      <option value="Davao (DVO) to Cebu (CEB)">Davao (DVO) to Cebu (CEB)</option>
                      <option value="Cebu (CEB) to Palawan (PPS)">Cebu (CEB) to Palawan (PPS)</option>
                      <option value="Palawan (PPS) to Cebu (CEB)">Palawan (PPS) to Cebu (CEB)</option>
                      <option value="Cebu (CEB) to Iloilo (ILO)">Cebu (CEB) to Iloilo (ILO)</option>
                      <option value="Iloilo (ILO) to Cebu (CEB)">Iloilo (ILO) to Cebu (CEB)</option>
                      <option value="Cebu (CEB) to Tacloban (TAC)">Cebu (CEB) to Tacloban (TAC)</option>
                      <option value="Tacloban (TAC) to Cebu (CEB)">Tacloban (TAC) to Cebu (CEB)</option>
                      <option value="Cebu (CEB) to Zamboanga (ZAM)">Cebu (CEB) to Zamboanga (ZAM)</option>
                      <option value="Zamboanga (ZAM) to Cebu (CEB)">Zamboanga (ZAM) to Cebu (CEB)</option>
                    </optgroup>
                  </select>
                  {returnDestination === "__CUSTOM__" && (
                    <input
                      type="text"
                      name="customReturnDestination"
                      required
                      value={customReturnDestination}
                      onChange={(e) => setCustomReturnDestination(e.target.value)}
                      placeholder="e.g., Manila (MNL) to Tokyo Narita (NRT)"
                      className="mt-2 block w-full rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  )}
                </div>

                {/* Second Leg dates and times */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:col-span-2">
                  <div>
                    <label htmlFor="returnDate" className="block text-xs font-bold text-blue-800 uppercase tracking-wider">
                      Date
                    </label>
                    <input
                      type="date"
                      name="returnDate"
                      id="returnDate"
                      required
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="mt-1.5 block w-full rounded-xl border border-blue-200 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-900 text-sm transition-all"
                    />
                  </div>
                  <div>
                    <label htmlFor="returnTime" className="block text-xs font-bold text-blue-800 uppercase tracking-wider">
                      Time
                    </label>
                    <input
                      type="time"
                      name="returnTime"
                      id="returnTime"
                      required
                      value={returnTime}
                      onChange={(e) => setReturnTime(e.target.value)}
                      className="mt-1.5 block w-full rounded-xl border border-blue-200 bg-white px-3 py-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-900 text-sm transition-all"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 3: Ticket Fare & Loan Terms */}
          <div className="bg-slate-50/50 border border-slate-200 p-5 rounded-2xl space-y-4">
            <span className="block text-[10px] font-black text-primary uppercase tracking-widest">
              3. Ticket Fare, Breakdown Declaration & Loan Schedule
            </span>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Total Fare (Final Loan Amount) */}
              <div>
                <label htmlFor="ticketCost" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Total Fare / Final Loan (₱)
                </label>
                <input
                  type="number"
                  name="ticketCost"
                  id="ticketCost"
                  required
                  min="1"
                  step="0.01"
                  autoComplete="off"
                  placeholder="0.00"
                  value={ticketCost}
                  onChange={(e) => setTicketCost(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono font-bold"
                />
                <span className="block text-[10px] text-slate-400 mt-1">
                  Final total loan amount (all expenses included).
                </span>
              </div>

              {/* Cooperative Markup (REQUIRED declaration — already inside Total Fare) */}
              <div>
                <label htmlFor="serviceFeeInput" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Cooperative Markup (₱) — Declared <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  name="serviceFeeInput"
                  id="serviceFeeInput"
                  required
                  min="0"
                  step="0.01"
                  autoComplete="off"
                  placeholder="Required (enter 0 if none)"
                  value={customServiceFee}
                  onChange={(e) => setCustomServiceFee(e.target.value)}
                  className={`mt-1.5 block w-full rounded-xl border px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono ${customServiceFee.trim() === ""
                      ? "border-amber-300 bg-amber-50/30"
                      : "border-slate-300 bg-white"
                    }`}
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  Required for PADEMCO profit tracking (already inside Total Fare).
                </span>
              </div>

              {/* Baggage Fee (REQUIRED declaration — already inside Total Fare) */}
              <div>
                <label htmlFor="baggageFee" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Baggage Charge (₱) — Declared <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  name="baggageFee"
                  id="baggageFee"
                  required
                  min="0"
                  step="0.01"
                  autoComplete="off"
                  placeholder="Required (enter 0 if none)"
                  value={baggageFee}
                  onChange={(e) => setBaggageFee(e.target.value)}
                  className={`mt-1.5 block w-full rounded-xl border px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all font-mono ${baggageFee.trim() === ""
                      ? "border-amber-300 bg-amber-50/30"
                      : "border-slate-300 bg-white"
                    }`}
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  Required declaration — enter 0 for hand-carry only (already inside Total Fare).
                </span>
              </div>
            </div>

            {/* Loan Start Date & Automatic Payment Due Date (+1 Month) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200/70">
              <div>
                <label htmlFor="loanStartDate" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Loan Start Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  name="loanStartDate"
                  id="loanStartDate"
                  required
                  value={loanStartDate}
                  onChange={(e) => setLoanStartDate(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all bg-white"
                />
                <span className="block text-[10px] text-slate-400 mt-1">
                  Base date used to compute the 1-month payment schedule automatically.
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Payment Due Date
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[10px] font-bold text-primary">
                    Auto (+1 Month)
                  </span>
                </div>
                <div
                  aria-readonly="true"
                  className="mt-1.5 flex items-center justify-between w-full rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-2.5 text-slate-800 text-sm font-semibold select-none"
                >
                  <span>
                    {autoDueDate
                      ? new Date(`${autoDueDate}T00:00:00`).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                      : "—"}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    +{baseInterestRate}%/mo if late
                  </span>
                </div>
                <span className="block text-[10px] text-slate-500 mt-1">
                  Automatically set 1 month from Loan Start Date. Admin&apos;s {baseInterestRate}%/mo late penalty applies every month past due.
                </span>
              </div>
            </div>

            {/* Remarks */}
            <div>
              <label htmlFor="remarks" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Booking Notes / Remarks
              </label>
              <input
                type="text"
                name="remarks"
                id="remarks"
                autoComplete="off"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Booking class, contact number..."
                className="mt-1.5 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all"
              />
            </div>
          </div>

          {/* SECTION 4: Dynamic Loan Breakdown & Submission Dashboard (Full Horizontal Screen space) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center bg-slate-50 border border-slate-200 p-6 rounded-2xl">
            {/* Left Column: Horizontal Loan Summary Breakdown */}
            <div className="lg:col-span-2 space-y-2 select-none">
              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Loan Summary Preview
              </span>
              {parsedCost > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="bg-white border border-emerald-200 bg-emerald-50/20 p-2.5 rounded-xl">
                    <span className="block text-[8px] font-bold text-emerald-800 uppercase">Final Total Loan</span>
                    <span className="block font-black text-emerald-700 text-[13px] mt-0.5">
                      ₱{totalPayable.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                    <span className="block text-[9px] text-slate-500 font-sans mt-0.5">
                      Base: ₱{netBaseFare.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 p-2.5 rounded-xl">
                    <span className="block text-[8px] font-bold text-slate-500 uppercase">Declared Breakdown</span>
                    <span className="block font-bold text-primary text-[11px] mt-0.5">
                      Markup: {customServiceFee.trim() === "" ? "Pending" : `₱${parsedServiceFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                    </span>
                    <span className="block text-[10px] text-slate-600 mt-0.5">
                      Baggage: {baggageFee.trim() === "" ? "Pending" : `₱${parsedBaggage.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                    </span>
                  </div>
                  <div className="bg-white border border-blue-200 bg-blue-50/20 p-2.5 rounded-xl">
                    <span className="block text-[8px] font-bold text-blue-800 uppercase">Auto Due Date (+1 Mo)</span>
                    <span className="block font-black text-primary text-[12px] mt-0.5">
                      {autoDueDate
                        ? new Date(`${autoDueDate}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                        : "—"}
                    </span>
                    <span className="block text-[9px] text-slate-500 font-sans mt-0.5">
                      Start: {loanStartDate ? new Date(`${loanStartDate}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 p-2.5 rounded-xl">
                    <span className="block text-[8px] font-bold text-slate-500 uppercase">
                      Late Penalty ({baseInterestRate}%/mo)
                    </span>
                    <span className="block font-bold text-rose-600 text-[13px] mt-0.5">
                      ₱{monthlyPenaltyPreview.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                    <span className="block text-[9px] text-slate-500 font-sans mt-0.5">
                      Every 1 mo past due
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic font-medium pt-1.5">
                  Enter Total Fare above to preview the loan amount and payment schedule.
                </p>
              )}

              <p className="text-[11px] text-slate-600 font-medium bg-white border border-slate-200 px-3 py-2 rounded-lg mt-2">
                The Loan Start Date, Payment Due Date, and Final Total Loan above will appear directly in the member&apos;s account.
              </p>
            </div>

            {/* Right Column: Submission Button */}
            <div className="self-end pt-2 lg:pt-0">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-350 disabled:cursor-not-allowed text-white py-3.5 px-6 rounded-xl text-sm font-black shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <svg className="h-4 w-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Registering Travel Ticket & Loan Account...</span>
                  </>
                ) : (
                  <span>Book Airline Ticket &amp; Create Loan</span>
                )}
              </button>
            </div>
          </div>
        </fieldset>
      </form>

      <AlertModal
        open={Boolean(error || pdfError || success)}
        variant={error || pdfError ? "error" : "success"}
        title={
          pdfError
            ? "PDF Auto-Fill Notice"
            : error
              ? "Action Required"
              : "Booking Successful"
        }
        message={error || pdfError || success}
        onClose={() => {
          setError("");
          setPdfError("");
          setSuccess("");
        }}
      />
    </div>
  );
}
