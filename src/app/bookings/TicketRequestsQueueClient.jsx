"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { openPrintableTicketRequestSlip } from "@/components/PrintableTicketRequestSlip";
import { parseQuotedOptions } from "@/lib/quoteOptions";
import AlertModal from "@/components/AlertModal";

const STATUS_PRIORITY = {
  PRICE_ACCEPTED: 1,
  ASSIGNED: 2,
  OPEN_POOL: 2,
  QUOTED: 3,
};

const AIRLINE_CHOICES = [
  "Cebu Pacific",
  "Philippine Airlines",
  "AirAsia Philippines",
  "Singapore Airlines",
  "Cathay Pacific",
  "ANA",
  "Japan Airlines",
  "Korean Air",
  "Emirates",
  "Qatar Airways",
];

function to12Hour(time24) {
  if (!time24 || !time24.includes(":")) return "";
  const [hStr, mStr] = time24.split(":");
  const h = parseInt(hStr, 10);
  if (isNaN(h)) return "";
  const mer = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${mStr.slice(0, 2)} ${mer}`;
}

function formatFlightSummary(flightNo, depart24, arrive24) {
  const fn = String(flightNo || "").trim().toUpperCase();
  const dep = to12Hour(depart24);
  const arr = to12Hour(arrive24);
  const timePart = dep && arr ? `${dep} – ${arr}` : dep || arr || "";
  if (fn && timePart) return `${fn} (${timePart})`;
  return fn || timePart;
}

function parseFlightSummary(summaryStr) {
  const raw = String(summaryStr || "").trim();
  if (!raw) return { flightNo: "", departTime: "", arriveTime: "" };
  const times = [...raw.matchAll(/(\d{1,2}):(\d{2})\s*(AM|PM)/gi)].map((m) => {
    let h = parseInt(m[1], 10);
    const min = m[2];
    const mer = m[3].toUpperCase();
    if (mer === "PM" && h < 12) h += 12;
    if (mer === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${min}`;
  });
  const beforeParen = raw.split("(")[0].trim();
  const flightNo =
    beforeParen && !/\d{1,2}:\d{2}\s*(AM|PM)/i.test(beforeParen) ? beforeParen : "";
  return {
    flightNo,
    departTime: times[0] || "",
    arriveTime: times[1] || "",
  };
}

const DEFAULT_QUOTE_NOTE =
  "Fares may change anytime. Your agent will call you if the price updates.";

function createEmptyOption(index, defaultAirline = "") {
  const inPreset = AIRLINE_CHOICES.includes(defaultAirline);
  return {
    id: `opt-${index + 1}`,
    airlineSelect: inPreset ? defaultAirline : defaultAirline ? "__OTHER__" : "",
    customAirline: inPreset ? "" : defaultAirline,
    departFlightNo: "",
    departTime: "",
    arriveTime: "",
    returnFlightNo: "",
    returnDepartTime: "",
    returnArriveTime: "",
    price: "",
    notes: DEFAULT_QUOTE_NOTE,
  };
}

function getOptionAirline(opt) {
  if (!opt) return "";
  return opt.airlineSelect === "__OTHER__"
    ? String(opt.customAirline || "").trim()
    : String(opt.airlineSelect || "").trim();
}

function formatShortDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function TicketRequestsQueueClient({
  requests: initialRequests = [],
  agents = [],
  session,
  onConvertToBooking,
}) {
  const router = useRouter();
  const [requests, setRequests] = useState(initialRequests);
  const [viewTab, setViewTab] = useState("PENDING"); // "PENDING" | "HISTORY"
  const [showAllAgents, setShowAllAgents] = useState(session?.role === "ADMIN");
  const [busyId, setBusyId] = useState(null);

  // Clean popups/modals
  const [quotingReq, setQuotingReq] = useState(null);
  const [quoteOptionsDraft, setQuoteOptionsDraft] = useState([]);
  const [activeOptionIdx, setActiveOptionIdx] = useState(0);
  const [decliningReq, setDecliningReq] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  const [transferReq, setTransferReq] = useState(null);
  const [transferTargetId, setTransferTargetId] = useState("");

  const [bannerMsg, setBannerMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isAdmin = session?.role === "ADMIN";
  const hasMultipleAgents = agents.length > 1;
  const formatPeso = (val) =>
    `₱${Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const activeStatuses = ["ASSIGNED", "QUOTED", "PRICE_ACCEPTED", "OPEN_POOL"];

  const pendingList = [...requests]
    .filter((r) => {
      if (!activeStatuses.includes(r.status)) return false;
      if (isAdmin || showAllAgents) return true;
      return r.assignedAgentId === session?.id || r.status === "OPEN_POOL";
    })
    .sort((a, b) => {
      const pa = STATUS_PRIORITY[a.status] || 99;
      const pb = STATUS_PRIORITY[b.status] || 99;
      if (pa !== pb) return pa - pb;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

  const historyList = requests.filter((r) =>
    ["BOOKED", "DECLINED", "CANCELLED"].includes(r.status)
  );

  const displayedRequests = viewTab === "PENDING" ? pendingList : historyList;

  async function runAction(id, action, extra = {}) {
    setBusyId(id);
    setErrorMsg("");
    setBannerMsg("");
    try {
      const res = await fetch("/api/ticket-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, ...extra }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || "Failed to update request.");
        return;
      }

      const listRes = await fetch("/api/ticket-requests", { cache: "no-store" });
      const listJson = await listRes.json();
      if (listRes.ok && listJson.success) {
        setRequests(listJson.requests);
      }

      const wasPriceAccepted = quotingReq?.status === "PRICE_ACCEPTED";
      setDecliningReq(null);
      setDeclineReason("");
      setTransferReq(null);
      setQuotingReq(null);
      setQuoteOptionsDraft([]);
      setActiveOptionIdx(0);
      setBannerMsg(
        action === "SEND_QUOTE"
          ? wasPriceAccepted
            ? "Updated flight price sent back to the member for re-confirmation."
            : `Sent ${extra.quotedOptions?.length || 1} flight option(s) to the member. Booking unlocks once they confirm.`
          : action === "CLAIM"
          ? "Request assigned to you."
          : action === "PASS" || action === "REASSIGN"
          ? "Request transferred to the selected agent."
          : "Ticket request declined."
      );
      window.dispatchEvent(new Event("pademco:refresh-notifications"));
      router.refresh();
    } catch {
      setErrorMsg("Network error updating ticket request.");
    } finally {
      setBusyId(null);
    }
  }

  function openQuoteModal(req) {
    setQuotingReq(req);
    setActiveOptionIdx(0);
    setErrorMsg("");

    const existingOpts = parseQuotedOptions(req);
    if (req.status === "PRICE_ACCEPTED") {
      const acceptedOpt =
        existingOpts.find((o) => o.selected) ||
        existingOpts[0] || {
          id: "opt-1",
          airline: req.departAirlinePref || "",
          departFlight: req.departTimePref || "",
          returnFlight: req.returnTimePref || "",
          price: req.quotedAmount || "",
          notes: req.quoteNotes || DEFAULT_QUOTE_NOTE,
        };
      const dep = parseFlightSummary(acceptedOpt.departFlight || req.departTimePref);
      const ret = parseFlightSummary(acceptedOpt.returnFlight || req.returnTimePref);
      const airline = acceptedOpt.airline || req.departAirlinePref || "";
      const inPreset = AIRLINE_CHOICES.includes(airline);
      setQuoteOptionsDraft([
        {
          id: "opt-1",
          airlineSelect: inPreset ? airline : airline ? "__OTHER__" : "",
          customAirline: inPreset ? "" : airline,
          departFlightNo: dep.flightNo,
          departTime: dep.departTime,
          arriveTime: dep.arriveTime,
          returnFlightNo: ret.flightNo,
          returnDepartTime: ret.departTime,
          returnArriveTime: ret.arriveTime,
          price: acceptedOpt.price ? String(acceptedOpt.price) : "",
          notes: acceptedOpt.notes || req.quoteNotes || DEFAULT_QUOTE_NOTE,
        },
      ]);
    } else if (existingOpts.length > 0 && req.status === "QUOTED") {
      setQuoteOptionsDraft(
        existingOpts.map((o, idx) => {
          const dep = parseFlightSummary(o.departFlight);
          const ret = parseFlightSummary(o.returnFlight);
          const airline = o.airline || "";
          const inPreset = AIRLINE_CHOICES.includes(airline);
          return {
            id: o.id || `opt-${idx + 1}`,
            airlineSelect: inPreset ? airline : airline ? "__OTHER__" : "",
            customAirline: inPreset ? "" : airline,
            departFlightNo: dep.flightNo,
            departTime: dep.departTime,
            arriveTime: dep.arriveTime,
            returnFlightNo: ret.flightNo,
            returnDepartTime: ret.departTime,
            returnArriveTime: ret.arriveTime,
            price: o.price ? String(o.price) : "",
            notes: o.notes || DEFAULT_QUOTE_NOTE,
          };
        })
      );
    } else {
      const defaultAir =
        req.departAirlinePref && req.departAirlinePref !== "Any / Cheapest"
          ? req.departAirlinePref
          : "";
      setQuoteOptionsDraft([createEmptyOption(0, defaultAir)]);
    }
  }

  function openTransferModal(req) {
    const others = agents.filter((a) => a.id !== req.assignedAgentId);
    if (others.length === 0) return;
    setTransferReq(req);
    setTransferTargetId(others[0].id);
    setErrorMsg("");
  }

  function updateOptionField(idx, field, value) {
    setQuoteOptionsDraft((prev) =>
      prev.map((opt, i) => (i === idx ? { ...opt, [field]: value } : opt))
    );
  }

  function addOptionDraft() {
    setQuoteOptionsDraft((prev) => {
      if (prev.length >= 3) return prev;
      const next = [...prev, createEmptyOption(prev.length, "")];
      setActiveOptionIdx(next.length - 1);
      return next;
    });
  }

  function removeOptionDraft(idx) {
    setQuoteOptionsDraft((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev
        .filter((_, i) => i !== idx)
        .map((opt, i) => ({ ...opt, id: `opt-${i + 1}` }));
      setActiveOptionIdx((curr) => Math.min(curr, next.length - 1));
      return next;
    });
  }

  function isOptionComplete(o) {
    if (!o) return false;
    const hasAirline = getOptionAirline(o).length > 0;
    const hasLeg1 = formatFlightSummary(o.departFlightNo, o.departTime, o.arriveTime).length > 0;
    const hasPrice = parseFloat(o.price) > 0;
    return hasAirline && hasLeg1 && hasPrice;
  }

  const isQuoteDraftValid =
    quoteOptionsDraft.length > 0 && quoteOptionsDraft.every(isOptionComplete);

  function handleSendQuotedOptions() {
    if (!quotingReq || !isQuoteDraftValid) return;
    const payload = quoteOptionsDraft.map((o, i) => ({
      id: `opt-${i + 1}`,
      airline: getOptionAirline(o),
      departFlight: formatFlightSummary(o.departFlightNo, o.departTime, o.arriveTime),
      returnFlight:
        quotingReq.tripType !== "ONE_WAY"
          ? formatFlightSummary(o.returnFlightNo, o.returnDepartTime, o.returnArriveTime)
          : "",
      price: parseFloat(o.price),
      notes: o.notes.trim(),
    }));
    runAction(quotingReq.id, "SEND_QUOTE", { quotedOptions: payload });
  }

  const activeOpt = quoteOptionsDraft[activeOptionIdx] || quoteOptionsDraft[0] || null;

  return (
    <div className="space-y-4">
      {/* Clean Single Inbox Container (2 Simple Tabs + Clean List-Down Rows) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Minimal Filter Header */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewTab("PENDING")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                viewTab === "PENDING"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Pending</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${viewTab === "PENDING" ? "bg-primary text-white" : "bg-slate-300 text-slate-700"}`}>
                {pendingList.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab("HISTORY")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                viewTab === "HISTORY"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>History</span>
              <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-mono">
                {historyList.length}
              </span>
            </button>
          </div>

          {!isAdmin && hasMultipleAgents && viewTab === "PENDING" && (
            <button
              type="button"
              onClick={() => setShowAllAgents((v) => !v)}
              className="text-xs font-bold text-slate-600 hover:text-primary cursor-pointer"
            >
              {showAllAgents ? "Showing: All Agents (Switch to Mine)" : "Showing: My Requests (View All)"}
            </button>
          )}
        </div>

        {/* Desktop Column Labels */}
        {displayedRequests.length > 0 && (
          <div className="hidden lg:grid lg:grid-cols-12 gap-4 px-6 py-2.5 bg-slate-50/40 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
            <div className="col-span-4">Member &amp; Status</div>
            <div className="col-span-5">Requested Flight</div>
            <div className="col-span-3 text-right">Action</div>
          </div>
        )}

        {/* Scannable List-Down Rows */}
        {displayedRequests.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-1">
            <p className="text-sm font-black text-slate-700">
              {viewTab === "PENDING" ? "No pending flight requests" : "No completed requests yet"}
            </p>
            <p className="text-xs text-slate-400">
              {viewTab === "PENDING"
                ? "New requests submitted by loaners will appear right here."
                : "Booked, declined, and cancelled requests are logged here."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedRequests.map((req) => {
              const isAssignedToMe = req.assignedAgentId === session?.id;
              const canOperate =
                (activeStatuses.includes(req.status) && (isAssignedToMe || isAdmin)) ||
                req.status === "OPEN_POOL";
              const otherAgents = agents.filter((a) => a.id !== req.assignedAgentId);
              const quotedOptions = parseQuotedOptions(req);
              const isReadyToBook = req.status === "PRICE_ACCEPTED";

              return (
                <div
                  key={req.id}
                  className={`px-5 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center transition-colors ${
                    isReadyToBook
                      ? "bg-emerald-50/40 border-l-4 border-l-emerald-500"
                      : "hover:bg-slate-50/70"
                  }`}
                >
                  {/* COL 1: Member, Eligibility & Single Clean Status Pill */}
                  <div className="lg:col-span-4 space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-slate-900 text-sm truncate">
                        {req.employee?.fullName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          req.status === "PRICE_ACCEPTED"
                            ? "bg-emerald-600 text-white"
                            : req.status === "QUOTED"
                            ? "bg-amber-100 text-amber-800"
                            : req.status === "ASSIGNED" || req.status === "OPEN_POOL"
                            ? "bg-blue-100 text-blue-800"
                            : req.status === "BOOKED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {req.status === "PRICE_ACCEPTED"
                          ? "Ready to Book"
                          : req.status === "QUOTED"
                          ? "Waiting for Loaner"
                          : req.status === "ASSIGNED" || req.status === "OPEN_POOL"
                          ? "Needs Quote"
                          : req.status === "BOOKED"
                          ? `Booked${req.booking?.referenceNumber ? ` • ${req.booking.referenceNumber}` : ""}`
                          : req.status}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 font-medium">
                      {req.employee?.office?.name || "DENR"} • Active Flights:{" "}
                      <strong className="text-slate-900">{req.activeFlightsAtReq}</strong> • Bal:{" "}
                      <strong className="font-mono text-slate-900">{formatPeso(req.outstandingBalAtReq)}</strong>
                    </p>

                    <p className="text-[11px] text-slate-400 font-medium">
                      <span className="font-mono text-slate-500">{req.requestCode}</span>
                      {" • "}Contact: {req.contactNumber || req.employee?.contactNumber || "—"}
                      {" • "}DOB: {req.birthDate || req.employee?.birthDate || "—"}
                    </p>

                    {req.isForRelative && req.passengerName && (
                      <p className="text-[11px] font-semibold text-slate-700">
                        Passenger: {req.passengerName} ({req.passengerRelationship}) • DOB: {req.passengerBirthDate || "—"}
                      </p>
                    )}

                    {(isAdmin || hasMultipleAgents) && req.assignedAgent && (
                      <p className="text-[11px] text-slate-500 font-semibold">
                        Agent: <span className="text-slate-700">{req.assignedAgent.name}</span>
                      </p>
                    )}
                  </div>

                  {/* COL 2: Flat, Clean Flight Itinerary Summary */}
                  <div className="lg:col-span-5 space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-slate-900 text-sm">
                        {req.departRoute.replace(" to ", " → ")}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                        {req.tripType.replace("_", "-")}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 font-semibold">
                      {formatShortDate(req.departDate)} • {req.departTimePref} • {req.departBaggage}
                    </p>

                    {req.tripType !== "ONE_WAY" && req.returnRoute && (
                      <p className="text-xs text-slate-600 font-semibold">
                        ↳ <strong className="text-slate-800">{req.returnRoute.replace(" to ", " → ")}</strong> •{" "}
                        {formatShortDate(req.returnDate)} • {req.returnTimePref || "Any"}
                      </p>
                    )}

                    {req.remarks && (
                      <p className="text-[11px] text-slate-500 italic">
                        Note: {req.remarks}
                      </p>
                    )}

                    {req.status === "QUOTED" && quotedOptions.length > 0 && (
                      <p className="text-xs font-semibold text-amber-800 pt-0.5">
                        Quoted: {quotedOptions.length > 1
                          ? `${quotedOptions.length} options (starting at ${formatPeso(req.quotedAmount)})`
                          : `${quotedOptions[0].airline} (${quotedOptions[0].departFlight}) — ${formatPeso(quotedOptions[0].price)}`}
                      </p>
                    )}

                    {req.status === "PRICE_ACCEPTED" && (
                      <p className="text-xs font-bold text-emerald-700 pt-0.5">
                        Accepted: {req.departAirlinePref} • {req.departTimePref} — {formatPeso(req.quotedAmount)}
                      </p>
                    )}

                    {(req.status === "DECLINED" || req.status === "CANCELLED") && req.declineReason && (
                      <p className="text-[11px] text-rose-600 font-semibold">
                        Reason: {req.declineReason}
                      </p>
                    )}
                  </div>

                  {/* COL 3: ONE Clear Primary Button + Quiet Secondary Actions */}
                  <div className="lg:col-span-3 flex flex-col lg:items-end gap-2">
                    {req.status === "OPEN_POOL" && (
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => runAction(req.id, "CLAIM")}
                        className="w-full lg:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {busyId === req.id ? "Accepting..." : "Take Request"}
                      </button>
                    )}

                    {canOperate && (req.status === "ASSIGNED" || req.status === "QUOTED") && (
                      <button
                        type="button"
                        onClick={() => openQuoteModal(req)}
                        className={`w-full lg:w-auto h-10 px-5 rounded-xl font-semibold text-xs shadow-2xs cursor-pointer ${
                          req.status === "ASSIGNED"
                            ? "bg-primary hover:bg-primary-hover text-white"
                            : "bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300"
                        }`}
                      >
                        {req.status === "ASSIGNED" ? "Send Quote" : "Edit Quote"}
                      </button>
                    )}

                    {canOperate && req.status === "PRICE_ACCEPTED" && (
                      <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2 w-full lg:w-auto">
                        <button
                          type="button"
                          onClick={() => openQuoteModal(req)}
                          className="w-full lg:w-auto h-10 px-4 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs shadow-2xs cursor-pointer whitespace-nowrap"
                        >
                          Update Price
                        </button>
                        <button
                          type="button"
                          onClick={() => onConvertToBooking(req)}
                          className="w-full lg:w-auto h-10 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs shadow-2xs cursor-pointer whitespace-nowrap"
                        >
                          Create Booking
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
                      <button
                        type="button"
                        onClick={() => openPrintableTicketRequestSlip(req)}
                        className="hover:text-slate-900 cursor-pointer"
                      >
                        Print
                      </button>
                      {canOperate && otherAgents.length > 0 && req.status !== "OPEN_POOL" && (
                        <button
                          type="button"
                          onClick={() => openTransferModal(req)}
                          className="hover:text-primary cursor-pointer"
                        >
                          Transfer
                        </button>
                      )}
                      {canOperate && activeStatuses.includes(req.status) && req.status !== "OPEN_POOL" && (
                        <button
                          type="button"
                          onClick={() => {
                            setDecliningReq(req);
                            setDeclineReason("");
                            setErrorMsg("");
                          }}
                          className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          Decline
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =========================================================================
          ULTRA-CLEAN, CALM QUOTE MODAL (1 Option at a Time, Zero Clutter!)
         ========================================================================= */}
      {quotingReq && activeOpt && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-fadeIn">
            {/* Calm White Header */}
            <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <h3 className="text-lg font-bold text-slate-900">
                  {quotingReq.status === "PRICE_ACCEPTED" ? "Update Flight Price" : "Send Flight Quote"}
                </h3>
                {quotingReq.status === "PRICE_ACCEPTED" && (
                  <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                    Sending an updated price will return this request to the member for re-confirmation before booking.
                  </p>
                )}
                <p className="text-xs font-semibold text-slate-500">
                  {quotingReq.employee?.fullName} • {quotingReq.departBaggage}
                </p>
                <p className="text-xs text-slate-700 font-bold">
                  {quotingReq.departRoute.replace(" to ", " → ")} ({formatShortDate(quotingReq.departDate)})
                  {quotingReq.tripType !== "ONE_WAY" && quotingReq.returnRoute
                    ? ` • ${quotingReq.returnRoute.replace(" to ", " → ")} (${formatShortDate(quotingReq.returnDate)})`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuotingReq(null)}
                className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer shrink-0"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Clean Option Tabs (1 Form Visible at a Time — Zero Scrolling Overload!) */}
            <div className="px-6 pt-3 pb-2 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {quoteOptionsDraft.map((opt, idx) => {
                  const isActive = idx === activeOptionIdx;
                  const ready = isOptionComplete(opt);
                  return (
                    <button
                      key={opt.id || idx}
                      type="button"
                      onClick={() => setActiveOptionIdx(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        isActive
                          ? "bg-slate-900 text-white shadow-2xs"
                          : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <span>Option {idx + 1}</span>
                      {ready && <span className={isActive ? "text-emerald-300" : "text-emerald-600"}>✓</span>}
                    </button>
                  );
                })}
                {quoteOptionsDraft.length < 3 && (
                  <button
                    type="button"
                    onClick={addOptionDraft}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-primary hover:bg-blue-50 cursor-pointer"
                  >
                    + Add Option
                  </button>
                )}
              </div>

              {quoteOptionsDraft.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeOptionDraft(activeOptionIdx)}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                >
                  Remove
                </button>
              )}
            </div>

            {/* Horizontal 2-Column PC Layout */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column (7 cols): Airline & Flight Schedule */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Field 1: Airline */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Airline
                    </label>
                    <select
                      value={activeOpt.airlineSelect}
                      onChange={(e) => updateOptionField(activeOptionIdx, "airlineSelect", e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                    >
                      <option value="">Select airline</option>
                      {AIRLINE_CHOICES.map((air) => (
                        <option key={air} value={air}>
                          {air}
                        </option>
                      ))}
                      <option value="__OTHER__">Other airline...</option>
                    </select>
                    {activeOpt.airlineSelect === "__OTHER__" && (
                      <input
                        type="text"
                        placeholder="Type airline name"
                        value={activeOpt.customAirline}
                        onChange={(e) => updateOptionField(activeOptionIdx, "customAirline", e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 px-3.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                      />
                    )}
                  </div>

                  {/* Field 2: Flight 1 */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {quotingReq.tripType === "CONNECTING" ? "Flight 1" : "Going Flight"} —{" "}
                      <span className="font-medium text-slate-500">
                        {quotingReq.departRoute.replace(" to ", " → ")}
                      </span>
                    </label>
                    <div className="grid grid-cols-3 gap-2.5 items-end">
                      <div>
                        <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Flight No.</span>
                        <input
                          type="text"
                          placeholder="Flight no."
                          value={activeOpt.departFlightNo}
                          onChange={(e) =>
                            updateOptionField(activeOptionIdx, "departFlightNo", e.target.value.toUpperCase())
                          }
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none placeholder:font-normal placeholder:text-slate-400"
                        />
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Depart</span>
                        <input
                          type="time"
                          value={activeOpt.departTime}
                          onChange={(e) => updateOptionField(activeOptionIdx, "departTime", e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                        />
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Arrive</span>
                        <input
                          type="time"
                          value={activeOpt.arriveTime}
                          onChange={(e) => updateOptionField(activeOptionIdx, "arriveTime", e.target.value)}
                          className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Field 3 (Only if Round-Trip or Connecting): Flight 2 */}
                  {quotingReq.tripType !== "ONE_WAY" && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        {quotingReq.tripType === "CONNECTING" ? "Flight 2" : "Return Flight"} —{" "}
                        <span className="font-medium text-slate-500">
                          {(quotingReq.returnRoute || "Leg 2").replace(" to ", " → ")}
                        </span>
                      </label>
                      <div className="grid grid-cols-3 gap-2.5 items-end">
                        <div>
                          <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Flight No.</span>
                          <input
                            type="text"
                            placeholder="Flight no."
                            value={activeOpt.returnFlightNo}
                            onChange={(e) =>
                              updateOptionField(activeOptionIdx, "returnFlightNo", e.target.value.toUpperCase())
                            }
                            className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none placeholder:font-normal placeholder:text-slate-400"
                          />
                        </div>
                        <div>
                          <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Depart</span>
                          <input
                            type="time"
                            value={activeOpt.returnDepartTime}
                            onChange={(e) =>
                              updateOptionField(activeOptionIdx, "returnDepartTime", e.target.value)
                            }
                            className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div>
                          <span className="block text-[11px] text-slate-500 mb-1 whitespace-nowrap">Arrive</span>
                          <input
                            type="time"
                            value={activeOpt.returnArriveTime}
                            onChange={(e) =>
                              updateOptionField(activeOptionIdx, "returnArriveTime", e.target.value)
                            }
                            className="w-full h-10 rounded-xl border border-slate-300 px-2.5 text-sm font-semibold text-slate-900 bg-white focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column (5 cols): Final Price & Editable Note */}
                <div className="lg:col-span-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 whitespace-nowrap">
                      Final Price (₱)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">
                        ₱
                      </span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        placeholder="Enter price"
                        value={activeOpt.price}
                        onChange={(e) => updateOptionField(activeOptionIdx, "price", e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-300 pl-8 pr-3 text-sm font-mono font-bold text-slate-900 bg-white focus:border-primary focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Note <span className="font-normal text-slate-400">(editable)</span>
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Optional note for the member"
                      value={activeOpt.notes}
                      onChange={(e) => updateOptionField(activeOptionIdx, "notes", e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:border-primary focus:outline-none placeholder:text-slate-400 resize-none leading-snug"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Minimal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setQuotingReq(null)}
                className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={busyId === quotingReq.id || !isQuoteDraftValid}
                onClick={handleSendQuotedOptions}
                className="h-10 px-6 rounded-xl bg-primary hover:bg-primary-hover disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
              >
                {busyId === quotingReq.id
                  ? "Sending..."
                  : quotingReq.status === "PRICE_ACCEPTED"
                  ? "Send Updated Price"
                  : quoteOptionsDraft.length > 1
                  ? `Send ${quoteOptionsDraft.length} Options`
                  : "Send Quote"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Small Modal for Declining a Request */}
      {decliningReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 animate-fadeIn">
            <div>
              <h3 className="text-base font-black text-slate-900">Decline Flight Request</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {decliningReq.requestCode} • {decliningReq.employee?.fullName}
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Reason for declining
              </label>
              <input
                type="text"
                autoFocus
                placeholder="Enter reason"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm bg-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecliningReq(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === decliningReq.id || !declineReason.trim()}
                onClick={() => runAction(decliningReq.id, "DECLINE", { declineReason })}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
              >
                {busyId === decliningReq.id ? "Declining..." : "Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Small Modal for Transferring Request to Another Booking Agent (Only when 2+ Agents exist) */}
      {transferReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 animate-fadeIn">
            <div>
              <h3 className="text-base font-black text-slate-900">Transfer Request to Another Agent</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {transferReq.requestCode} • {transferReq.employee?.fullName}
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Select Booking Agent
              </label>
              <select
                value={transferTargetId}
                onChange={(e) => setTransferTargetId(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm font-bold bg-white"
              >
                {agents
                  .filter((a) => a.id !== transferReq.assignedAgentId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferReq(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === transferReq.id || !transferTargetId}
                onClick={() => runAction(transferReq.id, "PASS", { targetAgentId: transferTargetId })}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-black cursor-pointer"
              >
                {busyId === transferReq.id ? "Transferring..." : "Confirm Transfer"}
              </button>
            </div>
          </div>
        </div>
      )}

      <AlertModal
        open={Boolean(errorMsg || bannerMsg)}
        variant={errorMsg ? "error" : "success"}
        title={errorMsg ? "Action Required" : "Request Updated"}
        message={errorMsg || bannerMsg}
        onClose={() => {
          setErrorMsg("");
          setBannerMsg("");
        }}
      />
    </div>
  );
}
