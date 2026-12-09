"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import QRCode from "qrcode";

interface AttendanceRecord {
  id: string;
  regNo: string;
  name: string;
  date: string;
  inTime: string;
  outTime: string | null;
  lastSeenAt: string;
  latitude: number | null;
  longitude: number | null;
  locationLabel: string | null;
}

interface MonthlyEmployeeSummary {
  regNo: string;
  name: string;
  presentDays: number;
  absentDays: number;
  presentDates: string[];
  absentDates: string[];
}

function getLocalToday(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getLocalMonth(): string {
  return getLocalToday().slice(0, 7);
}

function extractDistanceBadge(label: string | null): string {
  if (!label) return "";
  const match = label.match(/\(([^)]+)\)/);
  return match ? match[1] : "";
}

export default function HomePage() {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [checkinUrl, setCheckinUrl] = useState<string>(
    "https://qrqc-attendance.vercel.app/checkin"
  );
  const [date, setDate] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [workingDays, setWorkingDays] = useState<number>(26);
  const [liveTime, setLiveTime] = useState<string>("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [monthRecords, setMonthRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [monthLoading, setMonthLoading] = useState<boolean>(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadRecords = useCallback(async (targetDate: string, silent = false) => {
    if (!targetDate) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/attendance?date=${encodeURIComponent(targetDate)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.records)) {
        setRecords(data.records);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadMonthRecords = useCallback(async (targetMonth: string, silent = false) => {
    if (!targetMonth) return;
    if (!silent) setMonthLoading(true);
    try {
      const res = await fetch(`/api/attendance?month=${encodeURIComponent(targetMonth)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.records)) {
        setMonthRecords(data.records);
      }
    } finally {
      if (!silent) setMonthLoading(false);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setLiveTime(`${now.toLocaleDateString()} • ${now.toLocaleTimeString()}`);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setDate(getLocalToday());
    setMonth(getLocalMonth());
    if (typeof window !== "undefined") {
      const url = `${window.location.origin}/checkin`;
      setCheckinUrl(url);
      QRCode.toDataURL(url, { width: 250, margin: 2 })
        .then(setQrDataUrl)
        .catch(console.error);
    }
  }, []);

  useEffect(() => {
    if (!date) return;
    loadRecords(date, false);
    const poll = setInterval(() => {
      loadRecords(date, true);
    }, 5000);
    return () => clearInterval(poll);
  }, [date, loadRecords]);

  useEffect(() => {
    if (!month) return;
    loadMonthRecords(month, false);
  }, [month, loadMonthRecords]);

  const monthlySummary = useMemo<MonthlyEmployeeSummary[]>(() => {
    const activeDatesSet = new Set<string>();
    const map = new Map<string, { regNo: string; name: string; dates: Set<string> }>();

    for (const r of monthRecords) {
      activeDatesSet.add(r.date);
      const key = r.regNo.trim().toUpperCase();
      if (!map.has(key)) {
        map.set(key, { regNo: key, name: r.name, dates: new Set<string>() });
      }
      const entry = map.get(key)!;
      if (r.name) entry.name = r.name;
      entry.dates.add(r.date);
    }

    const allActiveDates = Array.from(activeDatesSet).sort();

    return Array.from(map.values())
      .map((emp) => {
        const presentDates = Array.from(emp.dates).sort();
        const presentDays = presentDates.length;
        const absentDates = allActiveDates.filter((d) => !emp.dates.has(d));
        const absentDays = Math.max(0, workingDays - presentDays);

        return {
          regNo: emp.regNo,
          name: emp.name,
          presentDays,
          absentDays,
          presentDates,
          absentDates,
        };
      })
      .sort((a, b) => a.regNo.localeCompare(b.regNo));
  }, [monthRecords, workingDays]);

  async function handleDelete(record: AttendanceRecord) {
    const ok = window.confirm(`Delete record for Employee No ${record.regNo} (${record.name})?`);
    if (!ok) return;

    setDeletingId(record.id);
    try {
      const res = await fetch(`/api/attendance?id=${encodeURIComponent(record.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setRecords((prev) => prev.filter((item) => item.id !== record.id));
        if (month) loadMonthRecords(month, true);
      }
    } finally {
      setDeletingId(null);
    }
  }

  function exportCsv() {
    const targetDate = date || getLocalToday();
    const headers = [
      "Employee No",
      "Name",
      "Date",
      "Status",
      "Distance From Office",
      "In Time",
      "Out Time",
      "Last Seen",
      "Latitude",
      "Longitude",
    ];
    const rows = records.map((r) => {
      const isOut =
        Boolean(r.outTime) ||
        Boolean(r.locationLabel && r.locationLabel.includes("Outside IDL"));
      return [
        r.regNo,
        r.name,
        r.date,
        isOut ? "Out" : "Active",
        extractDistanceBadge(r.locationLabel),
        new Date(r.inTime).toLocaleTimeString(),
        r.outTime ? new Date(r.outTime).toLocaleTimeString() : "",
        new Date(r.lastSeenAt).toLocaleTimeString(),
        r.latitude !== null ? r.latitude.toFixed(6) : "",
        r.longitude !== null ? r.longitude.toFixed(6) : "",
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `idl-attendance-${targetDate}.csv`;
    link.click();
  }

  function exportMonthlyCsv() {
    const targetMonth = month || getLocalMonth();
    const headers = [
      "Employee No",
      "Name",
      "Month",
      "Working Days",
      "Present Days",
      "Absent Days",
      "Absent Dates (Recorded)",
    ];
    const rows = monthlySummary.map((s) => [
      s.regNo,
      s.name,
      targetMonth,
      workingDays,
      s.presentDays,
      s.absentDays,
      s.absentDates.join(" | "),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `idl-monthly-absents-${targetMonth}.csv`;
    link.click();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-white">IDL Live Attendance</h1>
            <p className="text-xs font-mono text-emerald-400 mt-1">
              {liveTime || "Loading live clock..."} • Auto-refreshing every 5s
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/checkin"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white"
            >
              Open Check-In
            </Link>
            <button
              type="button"
              onClick={exportCsv}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
            >
              Export Daily CSV
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col items-center text-center">
            <h2 className="text-base font-semibold text-white mb-1">Single IDL QR Code</h2>
            <p className="text-xs text-slate-400 mb-3 break-all">{checkinUrl}</p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="IDL Attendance QR Code"
                className="w-56 h-56 rounded-xl bg-white p-2"
              />
            ) : (
              <div className="w-56 h-56 rounded-xl bg-slate-800 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-4 w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
            >
              Print Wall QR
            </button>
          </div>

          <div className="md:col-span-2 rounded-2xl bg-slate-900 border border-slate-800 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-semibold text-white">
                Live Status, Distance & Employee Locations ({records.length})
              </h2>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => loadRecords(date, false)}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  Refresh
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Employee No</th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3">Status & Distance from Office</th>
                    <th className="py-2.5 px-3">In / Out</th>
                    <th className="py-2.5 px-3">Last Seen</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        Loading...
                      </td>
                    </tr>
                  ) : records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No attendance records for {date}
                      </td>
                    </tr>
                  ) : (
                    records.map((r) => {
                      const isCheckedOut = Boolean(r.outTime);
                      const isOutside = Boolean(
                        r.locationLabel && r.locationLabel.includes("Outside IDL")
                      );
                      const isOutStatus = isCheckedOut || isOutside;
                      const distanceBadge = extractDistanceBadge(r.locationLabel);
                      const secondsSinceSeen = Math.floor(
                        (Date.now() - new Date(r.lastSeenAt).getTime()) / 1000
                      );
                      const isDataOff = !isOutStatus && secondsSinceSeen > 20;

                      return (
                        <tr key={r.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">
                            {r.regNo}
                          </td>
                          <td className="py-2.5 px-3 text-white">{r.name}</td>
                          <td className="py-2.5 px-3">
                            {isOutStatus ? (
                              <span className="inline-block px-3 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white shadow-sm">
                                Out{distanceBadge ? ` • ${distanceBadge}` : ""}
                              </span>
                            ) : isDataOff ? (
                              <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                Data Off ({secondsSinceSeen}s)
                              </span>
                            ) : (
                              <span className="inline-block px-3 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-sm">
                                Active{distanceBadge ? ` • ${distanceBadge}` : ""}
                              </span>
                            )}

                            {r.latitude !== null && r.longitude !== null && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-300">
                                <span className="text-emerald-300 font-semibold">
                                  [{r.regNo}]
                                </span>
                                <span>
                                  {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}
                                </span>
                                <a
                                  href={`https://maps.google.com/?q=${r.latitude},${r.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-sky-400 hover:underline font-sans"
                                >
                                  Map
                                </a>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-300">
                            <div>In: {new Date(r.inTime).toLocaleTimeString()}</div>
                            <div>
                              Out:{" "}
                              {r.outTime
                                ? new Date(r.outTime).toLocaleTimeString()
                                : isOutside
                                ? "Left IDL"
                                : "Active"}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-xs font-mono text-slate-400">
                            {new Date(r.lastSeenAt).toLocaleTimeString()}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              disabled={deletingId === r.id}
                              onClick={() => handleDelete(r)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-600/40 text-xs font-medium transition disabled:opacity-50"
                            >
                              {deletingId === r.id ? "..." : "Delete"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Monthly Employee Present & Absent Summary */}
        <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Monthly Employee Present & Absent Summary ({monthlySummary.length})
              </h2>
              <p className="text-xs text-slate-400">
                මාසයට වැඩ කරන දින ගණන අනුව එක් එක් සේවකයාගේ Present සහ Absent දින ගණන.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-300 flex items-center gap-1.5">
                Month:
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-white"
                />
              </label>
              <label className="text-xs text-slate-300 flex items-center gap-1.5">
                Working Days:
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={workingDays}
                  onChange={(e) => setWorkingDays(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 rounded-xl bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-white text-center"
                />
              </label>
              <button
                type="button"
                onClick={() => loadMonthRecords(month, false)}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={exportMonthlyCsv}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Export Monthly CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Employee No</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3 text-center">Present Days</th>
                  <th className="py-2.5 px-3 text-center">Absent Days</th>
                  <th className="py-2.5 px-3">Absent Dates (Recorded)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {monthLoading ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Loading monthly summary...
                    </td>
                  </tr>
                ) : monthlySummary.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No records found for {month}
                    </td>
                  </tr>
                ) : (
                  monthlySummary.map((emp) => (
                    <tr key={emp.regNo} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">
                        {emp.regNo}
                      </td>
                      <td className="py-2.5 px-3 text-white">{emp.name}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-600/20 text-emerald-300 border border-emerald-500/40">
                          {emp.presentDays} days
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            emp.absentDays > 0
                              ? "bg-rose-600/25 text-rose-300 border border-rose-500/40"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {emp.absentDays} days
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-300">
                        {emp.absentDates.length > 0 ? emp.absentDates.join(", ") : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}