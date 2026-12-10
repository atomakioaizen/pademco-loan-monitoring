"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { openPrintableTicketRequestSlip } from "@/components/PrintableTicketRequestSlip";

export default function TicketRequestsQueueClient({
  requests: initialRequests = [],
  agents = [],
  session,
  onConvertToBooking,
}) {
  const router = useRouter();
  const [requests, setRequests] = useState(initialRequests);
  const [filterTab, setFilterTab] = useState(session?.role === "ADMIN" ? "ALL_PENDING" : "MY_ASSIGNED");
  const [busyId, setBusyId] = useState(null);
  const [passTargetMap, setPassTargetMap] = useState({});
  const [decliningId, setDecliningId] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  const [bannerMsg, setBannerMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isAdmin = session?.role === "ADMIN";

  const myAssigned = requests.filter(
    (r) => r.status === "ASSIGNED" && r.assignedAgentId === session?.id
  );
  const openPool = requests.filter((r) => r.status === "OPEN_POOL");
  const allPending = requests.filter((r) => r.status === "ASSIGNED" || r.status === "OPEN_POOL");
  const completedHistory = requests.filter((r) =>
    ["BOOKED", "DECLINED", "CANCELLED"].includes(r.status)
  );

  // Round-robin fairness summary across agents
  const agentCounts = agents.map((a) => ({
    ...a,
    assignedTotal: requests.filter((r) => r.assignedAgentId === a.id && r.status !== "CANCELLED").length,
    pendingCount: requests.filter((r) => r.assignedAgentId === a.id && r.status === "ASSIGNED").length,
  }));

  const displayedRequests =
    filterTab === "MY_ASSIGNED"
      ? myAssigned
      : filterTab === "OPEN_POOL"
      ? openPool
      : filterTab === "ALL_PENDING"
      ? allPending
      : completedHistory;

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

      // Refresh fresh list from API
      const listRes = await fetch("/api/ticket-requests", { cache: "no-store" });
      const listJson = await listRes.json();
      if (listRes.ok && listJson.success) {
        setRequests(listJson.requests);
      }

      setDecliningId(null);
      setDeclineReason("");
      setBannerMsg(
        action === "CLAIM"
          ? "Ticket request claimed and locked to your queue!"
          : action === "RELEASE"
          ? "Ticket request released to Open Pool."
          : action === "PASS" || action === "REASSIGN"
          ? "Ticket request reassigned successfully."
          : "Ticket request declined."
      );
      router.refresh();
    } catch {
      setErrorMsg("Network error updating ticket request.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Round-Robin Distribution Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-primary block">
            ⚖️ Auto Round-Robin (50/50 Salitan) Distribution
          </span>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Incoming loaner ticket requests alternate automatically across active Booking Agents. Use <strong>Pass / Release</strong> anytime an agent is on leave.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {agentCounts.length === 0 ? (
            <span className="text-xs text-slate-400 italic">No active Booking Agents configured yet.</span>
          ) : (
            agentCounts.map((a) => (
              <div
                key={a.id}
                className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 ${
                  a.id === session?.id
                    ? "bg-blue-50 border-blue-200 text-primary font-black"
                    : "bg-slate-50 border-slate-200 text-slate-700 font-bold"
                }`}
              >
                <span>👤 {a.name}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-mono">
                  {a.pendingCount} pending / {a.assignedTotal} total
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {bannerMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-800">
          ✅ {bannerMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-800">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          ...(!isAdmin
            ? [{ id: "MY_ASSIGNED", label: "📥 My Assigned", count: myAssigned.length, active: "bg-primary text-white", idle: "bg-blue-50 text-primary border-blue-200" }]
            : []),
          { id: "OPEN_POOL", label: "🌐 Open Pool (Claimable)", count: openPool.length, active: "bg-amber-600 text-white", idle: "bg-amber-50 text-amber-800 border-amber-200" },
          { id: "ALL_PENDING", label: "📋 All Pending Queue", count: allPending.length, active: "bg-slate-800 text-white", idle: "bg-slate-100 text-slate-700 border-slate-200" },
          { id: "HISTORY", label: "✅ Booked / History", count: completedHistory.length, active: "bg-emerald-700 text-white", idle: "bg-emerald-50 text-emerald-800 border-emerald-200" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterTab(t.id)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              filterTab === t.id ? `${t.active} border-transparent shadow-sm` : t.idle
            }`}
          >
            <span>{t.label}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-black/10 text-[10px] font-mono">{t.count}</span>
          </button>
        ))}
      </div>

      {/* Request Cards List */}
      {displayedRequests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-semibold text-slate-400">
          No flight ticket requests in this view right now.
        </div>
      ) : (
        <div className="space-y-4">
          {displayedRequests.map((req) => {
            const isAssignedToMe = req.assignedAgentId === session?.id;
            const canOperate = (req.status === "ASSIGNED" && (isAssignedToMe || isAdmin)) || (req.status === "OPEN_POOL" && isAdmin);
            const otherAgents = agents.filter((a) => a.id !== req.assignedAgentId);

            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden hover:border-blue-300 transition-all"
              >
                {/* Card Header */}
                <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-primary bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg text-xs">
                      {req.requestCode}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        req.status === "ASSIGNED"
                          ? "bg-blue-100 text-blue-800 border-blue-200"
                          : req.status === "OPEN_POOL"
                          ? "bg-amber-100 text-amber-800 border-amber-200"
                          : req.status === "BOOKED"
                          ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                          : "bg-rose-100 text-rose-800 border-rose-200"
                      }`}
                    >
                      {req.status === "BOOKED" && req.booking?.referenceNumber
                        ? `✅ BOOKED (${req.booking.referenceNumber})`
                        : req.status}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {req.tripType.replace("_", "-")} ({req.flightCount} flight{req.flightCount > 1 ? "s" : ""})
                    </span>
                    <span className="text-[11px] text-slate-400">
                      • {new Date(req.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {req.assignedAgent ? (
                      <span className="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
                        👤 Assigned: <strong className="text-primary">{req.assignedAgent.name}</strong>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                        🌐 Open Pool — Unclaimed
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                  {/* Col 1: Borrower & Passenger Info */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Member / Passenger Info
                    </span>
                    <p className="text-sm font-black text-slate-800">{req.employee?.fullName}</p>
                    <p className="text-[11px] text-slate-500 font-semibold">
                      {req.employee?.office?.name || "DENR"} • ID: <span className="font-mono">{req.employee?.employeeId}</span>
                    </p>
                    <p className="text-[11px] text-slate-600">
                      🎂 DOB: <strong>{req.birthDate || req.employee?.birthDate || "—"}</strong> • 📞 <span className="font-mono">{req.contactNumber || req.employee?.contactNumber || "—"}</span>
                    </p>
                    {req.isForRelative && req.passengerName && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-0.5 text-[11px]">
                        <span className="font-black text-rose-800 block">
                          🎫 Passenger: {req.passengerName} ({req.passengerRelationship})
                        </span>
                        <span className="text-rose-700 block">
                          DOB: <strong>{req.passengerBirthDate || "—"}</strong>{req.passengerContact ? ` • 📞 ${req.passengerContact}` : ""}
                        </span>
                        <span className="text-[10px] text-rose-600 font-semibold block">
                          Digital Co-Maker: {req.employee?.fullName}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Col 2: Flight Preferences */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Requested Flight Schedule
                    </span>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <p className="font-black text-slate-800">🛫 {req.departRoute}</p>
                      <p className="text-[11px] text-slate-600 font-semibold">
                        📅 {new Date(req.departDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} • 🕒 {req.departTimePref}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        ✈️ {req.departAirlinePref || "Any"} • 🎒 {req.departBaggage}
                      </p>
                    </div>
                    {req.tripType !== "ONE_WAY" && req.returnRoute && (
                      <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200 space-y-1">
                        <p className="font-black text-blue-900">🛬 {req.returnRoute}</p>
                        <p className="text-[11px] text-blue-800 font-semibold">
                          📅 {req.returnDate ? new Date(req.returnDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"} • 🕒 {req.returnTimePref || "Any"}
                        </p>
                        <p className="text-[11px] text-blue-700">
                          ✈️ {req.returnAirlinePref || "Any"} • 🎒 {req.returnBaggage || req.departBaggage}
                        </p>
                      </div>
                    )}
                    {req.remarks && (
                      <p className="text-[11px] text-slate-600 italic bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                        Note: {req.remarks}
                      </p>
                    )}
                  </div>

                  {/* Col 3: Auto-Verification & Actions */}
                  <div className="space-y-3 flex flex-col justify-between">
                    <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1 text-[11px]">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                        ✅ System Auto-Verification
                      </span>
                      <p className="text-slate-700">
                        Active Flights at Request: <strong>{req.activeFlightsAtReq}</strong>
                      </p>
                      <p className="text-slate-700">
                        Outstanding Balance: <strong className="font-mono">₱{Number(req.outstandingBalAtReq || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>
                      </p>
                      <p className="text-slate-700">
                        Last Booking: <strong>{req.lastBookingDateAtReq ? new Date(req.lastBookingDateAtReq).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Clean Slate (None)"}</strong>
                      </p>
                    </div>

                    {/* Action Buttons */}
                    <div className="space-y-2">
                      {req.status === "OPEN_POOL" && (
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => runAction(req.id, "CLAIM")}
                          className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          {busyId === req.id ? "Claiming..." : "🙋 Claim & Lock Ticket"}
                        </button>
                      )}

                      {canOperate && (
                        <button
                          type="button"
                          onClick={() => onConvertToBooking(req)}
                          className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs shadow-sm cursor-pointer"
                        >
                          ✈️ Process &amp; Auto-Fill Booking Form →
                        </button>
                      )}

                      {/* Pass to Another Agent / Release to Pool */}
                      {canOperate && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {otherAgents.length > 0 && (
                            <>
                              <select
                                value={passTargetMap[req.id] || otherAgents[0].id}
                                onChange={(e) =>
                                  setPassTargetMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                                }
                                className="flex-1 min-w-[120px] rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] bg-white font-semibold"
                              >
                                {otherAgents.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    Pass to {a.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() =>
                                  runAction(req.id, "PASS", {
                                    targetAgentId: passTargetMap[req.id] || otherAgents[0].id,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Pass
                              </button>
                            </>
                          )}
                          {req.status === "ASSIGNED" && (
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => runAction(req.id, "RELEASE")}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Release to Pool
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openPrintableTicketRequestSlip(req)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer"
                        >
                          🖨️ Print Slip
                        </button>
                        {canOperate && (
                          <button
                            type="button"
                            onClick={() => {
                              setDecliningId(decliningId === req.id ? null : req.id);
                              setDeclineReason("");
                            }}
                            className="py-1.5 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer"
                          >
                            Decline
                          </button>
                        )}
                      </div>

                      {decliningId === req.id && (
                        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                          <input
                            type="text"
                            placeholder="Reason for declining (required)..."
                            value={declineReason}
                            onChange={(e) => setDeclineReason(e.target.value)}
                            className="w-full rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs bg-white"
                          />
                          <button
                            type="button"
                            disabled={busyId === req.id || !declineReason.trim()}
                            onClick={() => runAction(req.id, "DECLINE", { declineReason })}
                            className="w-full py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Decline
                          </button>
                        </div>
                      )}

                      {req.status === "DECLINED" && req.declineReason && (
                        <p className="text-[11px] text-rose-700 font-semibold">
                          Declined: {req.declineReason}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
