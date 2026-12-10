"use client";

import React, { useEffect, useState } from "react";

export default function BorrowerProfileDrawer({ employeeId, onClose }) {
  const [state, setState] = useState({ loadedId: null, data: null });

  useEffect(() => {
    if (!employeeId) return;
    let active = true;
    fetch(`/api/employees/${employeeId}/summary`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setState({ loadedId: employeeId, data: json.success ? json : null });
      })
      .catch(() => {
        if (active) setState({ loadedId: employeeId, data: null });
      });
    return () => {
      active = false;
    };
  }, [employeeId]);

  if (!employeeId) return null;
  const loading = state.loadedId !== employeeId;
  const data = loading ? null : state.data;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs no-print">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-primary text-white flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-200">
              360° Borrower Profile Drawer
            </span>
            <h3 className="text-base font-black mt-0.5">
              {data?.employee?.fullName || "Loading Borrower..."}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center font-black cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="space-y-3 py-8">
              <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-32 rounded-xl bg-slate-100 animate-pulse" />
            </div>
          ) : !data ? (
            <p className="text-sm text-slate-400 text-center py-10">Could not load borrower profile.</p>
          ) : (
            <>
              {/* Profile Info */}
              <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Member ID</span>
                  <span className="font-mono font-bold text-slate-800">{data.employee.employeeId}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Office / CENRO</span>
                  <span className="font-bold text-slate-800">{data.employee.office?.name || "DENR"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Contact</span>
                  <span className="font-mono text-slate-700">{data.employee.contactNumber || "N/A"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Status</span>
                  <span className="font-black text-emerald-700">{data.employee.status}</span>
                </div>
              </div>

              {/* Financial KPI Summary (Clean-Slate Active System Loans Only) */}
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black text-blue-700 uppercase block">Active System Ticket Loans</span>
                  <span className="text-2xl font-black font-mono text-blue-900">
                    ₱{data.summary.totalActiveLoanBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <span className="px-3 py-1 rounded-xl bg-white border border-blue-200 text-xs font-black text-blue-700">
                  {data.summary.activeBookingsCount} active flight(s)
                </span>
              </div>

              {data.summary.unpaidOldLoansCount > 0 && (
                <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 flex items-center gap-2">
                  <span>📚</span>
                  <span>Separate Legacy Note: Unsettled Schedule-6 old loan(s) on file with Bookkeeper (walk-in track only).</span>
                </div>
              )}

              {/* Recent Bookings & Loans */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-slate-600 uppercase tracking-wider">
                  ✈️ Recent Flight Bookings ({data.bookings.length})
                </h4>
                {data.bookings.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No active bookings recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {data.bookings.map((b) => (
                      <div key={b.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-slate-800">{b.referenceNumber}</span>
                          <span className="text-[10px] font-bold text-slate-500">{b.airline?.name}</span>
                        </div>
                        <p className="font-semibold text-slate-700">{b.destination}</p>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">
                            Due: {b.loan?.dueDate ? new Date(b.loan.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}
                          </span>
                          <span className="font-mono font-black text-rose-700">
                            Bal: ₱{(b.loan?.remainingBalance || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
