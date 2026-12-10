"use client";

import React, { useState, useMemo } from "react";

export default function DueDateCalendarModal({ loans = [], onClose }) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0-11
  const [selectedDay, setSelectedDay] = useState(null);

  const activeLoans = useMemo(
    () => loans.filter((l) => (l.remainingBalance || 0) > 0 && l.dueDate),
    [loans]
  );

  // Map YYYY-MM-DD -> loans due that day
  const byDate = useMemo(() => {
    const map = {};
    for (const l of activeLoans) {
      const d = new Date(l.dueDate);
      if (isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!map[key]) map[key] = [];
      map[key].push(l);
    }
    return map;
  }, [activeLoans]);

  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = new Date(year, month, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  // Monthly expected cashflow
  const monthTotal = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const list = byDate[key] || [];
      count += list.length;
      sum += list.reduce((s, l) => s + (l.remainingBalance || 0), 0);
    }
    return { sum, count };
  }, [byDate, year, month, daysInMonth]);

  const selectedKey = selectedDay
    ? `${year}-${String(month + 1).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`
    : null;
  const selectedDayLoans = selectedKey ? byDate[selectedKey] || [] : [];

  const prevMonth = () => {
    setSelectedDay(null);
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    setSelectedDay(null);
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-primary text-white flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-200">
              Smart Cashflow & Due-Date Forecast
            </span>
            <h3 className="text-lg font-black">📅 Loan Due-Date Calendar</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center font-black cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Controls & Month KPI */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevMonth}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              ← Prev
            </button>
            <span className="text-sm font-black text-slate-800 min-w-36 text-center">{monthLabel}</span>
            <button
              type="button"
              onClick={nextMonth}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Next →
            </button>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Expected Cashflow ({monthLabel})</span>
            <span className="text-sm font-black font-mono text-emerald-700">
              ₱{monthTotal.sum.toLocaleString("en-US", { minimumFractionDigits: 2 })} ({monthTotal.count} due)
            </span>
          </div>
        </div>

        {/* Calendar Grid + Selected Day Breakdown */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-black text-slate-400 uppercase mb-2">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`empty-${i}`} className="h-16 rounded-xl bg-slate-50/40" />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const dayLoans = byDate[key] || [];
                const daySum = dayLoans.reduce((s, l) => s + (l.remainingBalance || 0), 0);
                const isSelected = selectedDay === day;
                const isToday =
                  day === today.getDate() && month === today.getMonth() && year === today.getFullYear();

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`h-16 rounded-xl border p-1.5 text-left flex flex-col justify-between transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary bg-blue-50 ring-2 ring-primary/20"
                        : dayLoans.length > 0
                        ? "border-amber-300 bg-amber-50/60 hover:bg-amber-100/70"
                        : "border-slate-100 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span className={`text-xs font-black ${isToday ? "text-primary underline" : "text-slate-700"}`}>
                      {day}
                    </span>
                    {dayLoans.length > 0 && (
                      <div>
                        <span className="block text-[9px] font-black text-amber-800">{dayLoans.length} due</span>
                        <span className="block text-[9px] font-mono font-bold text-rose-700 truncate">
                          ₱{Math.round(daySum).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Day Detail Panel */}
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
              {selectedDay ? `Due on ${monthLabel.split(" ")[0]} ${selectedDay}, ${year}` : "Select a Date"}
            </h4>
            {!selectedDay ? (
              <p className="text-xs text-slate-400">
                Click any highlighted date on the calendar to inspect which borrowers have payments due on that day.
              </p>
            ) : selectedDayLoans.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No loans due on this date.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {selectedDayLoans.map((l) => (
                  <div key={l.id} className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs space-y-0.5">
                    <span className="font-bold text-slate-800 block">
                      {l.booking?.employee?.fullName || "Borrower"}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      PNR: {l.booking?.referenceNumber}
                    </span>
                    <span className="font-mono font-black text-rose-700 block">
                      ₱{(l.remainingBalance || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
