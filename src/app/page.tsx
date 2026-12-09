"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import QRCode from "qrcode";

interface AttendanceRecord {
  id: string;
  regNo: string;
  name: string;
  date: string;
  inTime: string;
  outTime: string | null;
  latitude: number | null;
  longitude: number | null;
  locationLabel: string | null;
}

function getLocalToday(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export default function HomePage() {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [checkinUrl, setCheckinUrl] = useState<string>("/checkin");
  const [date, setDate] = useState<string>("");
  const [liveTime, setLiveTime] = useState<string>("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadRecords = useCallback(async (targetDate: string) => {
    if (!targetDate) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/attendance?date=${encodeURIComponent(targetDate)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.records)) {
        setRecords(data.records);
      }
    } finally {
      setLoading(false);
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
    const url = `${window.location.origin}/checkin`;
    setCheckinUrl(url);
    QRCode.toDataURL(url, { width: 260, margin: 2 })
      .then(setQrDataUrl)
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (date) {
      loadRecords(date);
    }
  }, [date, loadRecords]);

  async function handleDelete(record: AttendanceRecord) {
    const ok = window.confirm(`Delete attendance record for ${record.regNo} (${record.name})?`);
    if (!ok) return;

    setDeletingId(record.id);
    try {
      const res = await fetch(`/api/attendance?id=${encodeURIComponent(record.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setRecords((prev) => prev.filter((item) => item.id !== record.id));
      }
    } finally {
      setDeletingId(null);
    }
  }

  function exportCsv() {
    const targetDate = date || getLocalToday();
    const headers = ["Reg No", "Name", "Date", "In Time", "Out Time", "Location"];
    const rows = records.map((r) => [
      r.regNo,
      r.name,
      r.date,
      new Date(r.inTime).toLocaleTimeString(),
      r.outTime ? new Date(r.outTime).toLocaleTimeString() : "",
      r.locationLabel || "",
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `qrqc-attendance-${targetDate}.csv`;
    link.click();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-white">QRQC Attendance System</h1>
            <p className="text-xs font-mono text-emerald-400 mt-1">
              {liveTime || "Loading live clock..."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/checkin"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white"
            >
              Open Check-In Form
            </Link>
            <button
              type="button"
              onClick={exportCsv}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
            >
              Export CSV
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col items-center text-center">
            <h2 className="text-base font-semibold text-white mb-1">Scan QR to Mark Attendance</h2>
            <p className="text-xs text-slate-400 mb-4 break-all">{checkinUrl}</p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QRQC Attendance QR Code"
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
                Attendance Records ({records.length})
              </h2>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => loadRecords(date)}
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
                    <th className="py-2.5 px-3">Reg No</th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3">In Time</th>
                    <th className="py-2.5 px-3">Out Time</th>
                    <th className="py-2.5 px-3">Location</th>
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
                    records.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-medium text-emerald-400">{r.regNo}</td>
                        <td className="py-2.5 px-3 text-white">{r.name}</td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {new Date(r.inTime).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {r.outTime ? new Date(r.outTime).toLocaleTimeString() : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-300">
                          {r.latitude !== null && r.longitude !== null ? (
                            <a
                              href={`https://maps.google.com/?q=${r.latitude},${r.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-sky-400 hover:underline"
                            >
                              {r.locationLabel || `${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}`}
                            </a>
                          ) : (
                            "—"
                          )}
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}