"use client";

import React, { useState, useMemo } from "react";

function getRoleLabel(role) {
  switch (role) {
    case "ADMIN":
      return "Administrator";
    case "AGENT":
      return "Booking Agent";
    case "CASHIER":
      return "Cashier";
    case "BOOKKEEPER":
      return "Bookkeeper";
    case "MANAGER":
      return "Manager";
    case "VIEWER":
      return "Member";
    default:
      return role || "System";
  }
}

function getActionDisplay(log) {
  const act = String(log.action || "").toUpperCase();
  const res = String(log.resource || "").toUpperCase();
  const det = String(log.details || "").toLowerCase();

  if (act === "BOOKING" || (act === "CREATE" && res === "BOOKING")) {
    return { label: "Booked Flight", category: "BOOKING", tone: "bg-indigo-50 text-indigo-800 border-indigo-200" };
  }
  if (act === "REBOOK" || (res === "BOOKING" && det.includes("rebook"))) {
    return { label: "Rebooked Flight", category: "REBOOK", tone: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  if (act === "REFUND" || (res === "BOOKING" && (det.includes("refund") || det.includes("travel_fund") || det.includes("non_refundable")))) {
    return { label: "Refund / Cancel", category: "REFUND", tone: "bg-orange-50 text-orange-800 border-orange-200" };
  }
  if (act === "ARCHIVE" || (act === "DELETE" && res === "BOOKING")) {
    return { label: "Archived Booking", category: "BOOKING", tone: "bg-rose-50 text-rose-800 border-rose-200" };
  }
  if (act === "RESTORE") {
    return { label: "Restored Booking", category: "BOOKING", tone: "bg-teal-50 text-teal-800 border-teal-200" };
  }
  if (act === "TICKET_REQUEST" || (act === "CREATE" && res === "TICKET_REQUEST")) {
    return { label: "Flight Request", category: "QUOTE", tone: "bg-sky-50 text-sky-800 border-sky-200" };
  }
  if (act === "QUOTE_SENT" || (res === "TICKET_REQUEST" && det.includes("sent "))) {
    return { label: "Quote Sent", category: "QUOTE", tone: "bg-sky-50 text-sky-800 border-sky-200" };
  }
  if (act === "PRICE_UPDATE" || (res === "TICKET_REQUEST" && det.includes("updated price"))) {
    return { label: "Price Updated", category: "QUOTE", tone: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  if (act === "QUOTE_ACCEPTED" || (res === "TICKET_REQUEST" && det.includes("accepted"))) {
    return { label: "Quote Accepted", category: "QUOTE", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  }
  if (act === "QUOTE_DECLINED" || (res === "TICKET_REQUEST" && det.includes("declined"))) {
    return { label: "Quote Declined", category: "QUOTE", tone: "bg-rose-50 text-rose-800 border-rose-200" };
  }
  if (act === "COMMISSION_PAID" || (res === "COMMISSION" && act === "PAYMENT")) {
    return { label: "Commission Paid", category: "PAYMENT", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  }
  if (act === "COMMISSION_REVERT") {
    return { label: "Commission Reverted", category: "PAYMENT", tone: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  if (act === "PAYMENT" || res === "PAYMENT") {
    return {
      label: act === "CREATE" ? "Payment Proof" : "Payment Recorded",
      category: "PAYMENT",
      tone: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (act === "LOGIN") {
    return { label: "Signed In", category: "AUTH", tone: "bg-slate-100 text-slate-700 border-slate-200" };
  }
  if (act === "LOGOUT") {
    return { label: "Signed Out", category: "AUTH", tone: "bg-slate-100 text-slate-600 border-slate-200" };
  }
  if (act === "DELETE") {
    return { label: "Deleted", category: "ACCOUNT", tone: "bg-rose-50 text-rose-800 border-rose-200" };
  }
  if (act === "CREATE") {
    return { label: "Created", category: "ACCOUNT", tone: "bg-blue-50 text-blue-800 border-blue-200" };
  }
  if (act === "UPDATE") {
    return { label: "Updated", category: "ACCOUNT", tone: "bg-slate-100 text-slate-800 border-slate-200" };
  }
  return { label: act || "Action", category: "OTHER", tone: "bg-slate-100 text-slate-700 border-slate-200" };
}

export default function AuditTableClient({ auditLogs = [] }) {
  const [activityScope, setActivityScope] = useState("OPERATIONS"); // "OPERATIONS" | "ALL" | "AUTH"
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState("date"); // "date" | "name" | "role" | "action" | "module"
  const [sortDir, setSortDir] = useState("desc"); // "desc" | "asc"
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);

  const enrichedLogs = useMemo(
    () =>
      auditLogs.map((log) => {
        const display = getActionDisplay(log);
        return {
          ...log,
          displayAction: display.label,
          displayCategory: display.category,
          displayTone: display.tone,
          actorName: log.user?.name || "System",
          actorRole: log.user?.role || "SYSTEM",
          actorRoleLabel: getRoleLabel(log.user?.role),
          timestampMs: new Date(log.createdAt).getTime(),
        };
      }),
    [auditLogs]
  );

  const operationsCount = useMemo(
    () => enrichedLogs.filter((l) => l.displayCategory !== "AUTH").length,
    [enrichedLogs]
  );
  const authCount = enrichedLogs.length - operationsCount;

  const filteredAndSorted = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    const filtered = enrichedLogs.filter((log) => {
      if (activityScope === "OPERATIONS" && log.displayCategory === "AUTH") return false;
      if (activityScope === "AUTH" && log.displayCategory !== "AUTH") return false;
      if (roleFilter !== "ALL" && log.actorRole !== roleFilter) return false;
      if (categoryFilter !== "ALL" && log.displayCategory !== categoryFilter) return false;
      if (fromMs && log.timestampMs < fromMs) return false;
      if (toMs && log.timestampMs > toMs) return false;

      if (term) {
        const haystack = [
          log.actorName,
          log.actorRoleLabel,
          log.user?.username || "",
          log.displayAction,
          log.action,
          log.resource,
          log.details,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }

      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === "date") return (a.timestampMs - b.timestampMs) * dir;
      if (sortBy === "name") return a.actorName.localeCompare(b.actorName) * dir || (b.timestampMs - a.timestampMs);
      if (sortBy === "role") return a.actorRoleLabel.localeCompare(b.actorRoleLabel) * dir || (b.timestampMs - a.timestampMs);
      if (sortBy === "action") return a.displayAction.localeCompare(b.displayAction) * dir || (b.timestampMs - a.timestampMs);
      if (sortBy === "module") return String(a.resource || "").localeCompare(String(b.resource || "")) * dir || (b.timestampMs - a.timestampMs);
      return (b.timestampMs - a.timestampMs);
    });
  }, [enrichedLogs, activityScope, roleFilter, categoryFilter, fromDate, toDate, searchTerm, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = filteredAndSorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleHeaderSort(column) {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(column === "date" ? "desc" : "asc");
    }
    setCurrentPage(1);
  }

  function handleSortDropdown(val) {
    const [col, dir] = val.split(":");
    setSortBy(col);
    setSortDir(dir);
    setCurrentPage(1);
  }

  function resetAllFilters() {
    setSearchTerm("");
    setRoleFilter("ALL");
    setCategoryFilter("ALL");
    setFromDate("");
    setToDate("");
    setSortBy("date");
    setSortDir("desc");
    setCurrentPage(1);
  }

  const sortIndicator = (col) => {
    if (sortBy !== col) return <span className="text-slate-300 ml-1">↕</span>;
    return <span className="text-primary ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>;
  };

  return (
    <div className="space-y-4">
      {/* Scope Switcher: Operations Only (Default) | All Activity | Logins & Sessions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          {[
            { id: "OPERATIONS", label: "Operations & Transactions", count: operationsCount },
            { id: "ALL", label: "All Activity", count: enrichedLogs.length },
            { id: "AUTH", label: "Logins & Sessions", count: authCount },
          ].map((tab) => {
            const active = activityScope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActivityScope(tab.id);
                  setCurrentPage(1);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? "bg-white text-primary shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    active ? "bg-blue-50 text-primary" : "bg-slate-200/80 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <span className="text-xs font-semibold text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-xl font-mono">
          Showing {filteredAndSorted.length} of {auditLogs.length} logs
        </span>
      </div>

      {/* Responsive Filter & Sort Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Search */}
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Search
            </label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Name, PNR, OR#, member, action, or details..."
              className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900"
            />
          </div>

          {/* Role Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Role
            </label>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900 font-medium"
            >
              <option value="ALL">All Roles</option>
              <option value="ADMIN">Administrator</option>
              <option value="AGENT">Booking Agent</option>
              <option value="CASHIER">Cashier</option>
              <option value="BOOKKEEPER">Bookkeeper</option>
              <option value="MANAGER">Manager</option>
              <option value="VIEWER">Member / Loaner</option>
            </select>
          </div>

          {/* Action Category Filter */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Action Type
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900 font-medium"
            >
              <option value="ALL">All Actions</option>
              <option value="BOOKING">Bookings &amp; Archives</option>
              <option value="QUOTE">Quotes &amp; Requests</option>
              <option value="REBOOK">Rebookings</option>
              <option value="REFUND">Refunds &amp; Cancellations</option>
              <option value="PAYMENT">Payments &amp; Commissions</option>
              <option value="ACCOUNT">Accounts &amp; Settings</option>
              <option value="AUTH">Logins &amp; Logouts</option>
            </select>
          </div>

          {/* Sort By Dropdown */}
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Sort By
            </label>
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => handleSortDropdown(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900 font-semibold"
            >
              <option value="date:desc">Date &amp; Time (Newest First)</option>
              <option value="date:asc">Date &amp; Time (Oldest First)</option>
              <option value="name:asc">Actor Name (A → Z)</option>
              <option value="name:desc">Actor Name (Z → A)</option>
              <option value="action:asc">Action (A → Z)</option>
              <option value="action:desc">Action (Z → A)</option>
              <option value="role:asc">Role (A → Z)</option>
              <option value="module:asc">Module (A → Z)</option>
            </select>
          </div>
        </div>

        {/* Date Range & Reset Row */}
        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
          <div className="w-full sm:w-44">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Date From
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900 font-mono"
            />
          </div>
          <div className="w-full sm:w-44">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Date To
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-primary bg-white text-slate-900 font-mono"
            />
          </div>

          <div className="flex items-center gap-2 sm:ml-auto">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white text-slate-700 font-medium"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th scope="col" className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHeaderSort("date")}
                    className="inline-flex items-center hover:text-primary cursor-pointer uppercase"
                  >
                    Date &amp; Time {sortIndicator("date")}
                  </button>
                </th>
                <th scope="col" className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHeaderSort("name")}
                    className="inline-flex items-center hover:text-primary cursor-pointer uppercase"
                  >
                    Actor / Name {sortIndicator("name")}
                  </button>
                </th>
                <th scope="col" className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHeaderSort("role")}
                    className="inline-flex items-center hover:text-primary cursor-pointer uppercase"
                  >
                    Role {sortIndicator("role")}
                  </button>
                </th>
                <th scope="col" className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHeaderSort("action")}
                    className="inline-flex items-center hover:text-primary cursor-pointer uppercase"
                  >
                    Action {sortIndicator("action")}
                  </button>
                </th>
                <th scope="col" className="px-5 py-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleHeaderSort("module")}
                    className="inline-flex items-center hover:text-primary cursor-pointer uppercase"
                  >
                    Module {sortIndicator("module")}
                  </button>
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Activity Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 bg-white">
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400 font-medium">
                    No audit records matched your active filters.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3.5 text-slate-500 text-[11px] whitespace-nowrap font-mono">
                      {new Date(log.createdAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="block font-semibold text-slate-900">{log.actorName}</span>
                      {log.user?.username && (
                        <span className="block text-[10px] text-slate-400 font-mono">
                          @{log.user.username}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700">
                        {log.actorRoleLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold border ${log.displayTone}`}
                      >
                        {log.displayAction}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
                      {String(log.resource || "").replace("_", " ")}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 leading-relaxed min-w-[260px] max-w-xl break-words">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-500 font-medium">
              Page <strong className="text-slate-800">{safePage}</strong> of{" "}
              <strong className="text-slate-800">{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-semibold cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-semibold cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
