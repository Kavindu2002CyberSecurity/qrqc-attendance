"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import QRCode from "qrcode";

interface AttendanceRecord {
  id: string;
  regNo: string;
  name: string;
  date: string;
  zone: string;
  inTime: string;
  outTime: string | null;
  lastSeenAt: string;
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
  const [selectedZoneQr, setSelectedZoneQr] = useState<string>("Production");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [date, setDate] = useState<string>("");
  const [liveTime, setLiveTime] = useState<string>("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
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
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/checkin?zone=${encodeURIComponent(selectedZoneQr)}`;
    setCheckinUrl(url);
    QRCode.toDataURL(url, { width: 240, margin: 2 })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [selectedZoneQr]);

  useEffect(() => {
    if (!date) return;
    loadRecords(date, false);
    const poll = setInterval(() => {
      loadRecords(date, true);
    }, 10000);
    return () => clearInterval(poll);
  }, [date, loadRecords]);

  async function handleDelete(record: AttendanceRecord) {
    const ok = window.confirm(`Delete record for ${record.regNo} (${record.name})?`);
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

  const visibleRecords =
    zoneFilter === "ALL" ? records : records.filter((r) => r.zone === zoneFilter);

  function exportCsv() {
    const targetDate = date || getLocalToday();
    const headers = ["Reg No", "Name", "Date", "IDL Zone", "In Time", "Out Time", "GPS"];
    const rows = visibleRecords.map((r) => [
      r.regNo,
      r.name,
      r.date,
      r.zone,
      new Date(r.inTime).toLocaleTimeString(),
      r.outTime ? new Date(r.outTime).toLocaleTimeString() : "",
      r.latitude !== null && r.longitude !== null ? `${r.latitude}, ${r.longitude}` : "",
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `idl-live-attendance-${targetDate}.csv`;
    link.click();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-white">IDL Live Location & Attendance</h1>
            <p className="text-xs font-mono text-emerald-400 mt-1">
              {liveTime || "Loading live clock..."} • Auto-syncing every 10s
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href={`/checkin?zone=${encodeURIComponent(selectedZoneQr)}`}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white"
            >
              Open Check-In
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
            <h2 className="text-base font-semibold text-white mb-2">Zone QR Code</h2>
            <select
              value={selectedZoneQr}
              onChange={(e) => setSelectedZoneQr(e.target.value)}
              className="w-full mb-3 rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="Production">Production</option>
              <option value="Loading Bay">Loading Bay</option>
              <option value="Quality Control (QC)">Quality Control (QC)</option>
              <option value="Warehouse / Dispatch">Warehouse / Dispatch</option>
              <option value="Raw Material Store">Raw Material Store</option>
              <option value="Office / Admin">Office / Admin</option>
            </select>
            <p className="text-[11px] text-slate-400 mb-3 break-all">{checkinUrl}</p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="IDL Zone QR Code"
                className="w-52 h-52 rounded-xl bg-white p-2"
              />
            ) : (
              <div className="w-52 h-52 rounded-xl bg-slate-800 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-4 w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
            >
              Print Zone QR
            </button>
          </div>

          <div className="md:col-span-2 rounded-2xl bg-slate-900 border border-slate-800 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-semibold text-white">
                Live Locations ({visibleRecords.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-white"
                >
                  <option value="ALL">All IDL Zones</option>
                  <option value="Production">Production</option>
                  <option value="Loading Bay">Loading Bay</option>
                  <option value="Quality Control (QC)">Quality Control (QC)</option>
                  <option value="Warehouse / Dispatch">Warehouse / Dispatch</option>
                  <option value="Raw Material Store">Raw Material Store</option>
                  <option value="Office / Admin">Office / Admin</option>
                </select>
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
                    <th className="py-2.5 px-3">Reg No</th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3">Live Zone</th>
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
                  ) : visibleRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No records for {date}
                      </td>
                    </tr>
                  ) : (
                    visibleRecords.map((r) => {
                      const isActive = !r.outTime;
                      return (
                        <tr key={r.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-medium text-emerald-400">{r.regNo}</td>
                          <td className="py-2.5 px-3 text-white">{r.name}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                isActive
                                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {r.zone}
                            </span>
                            {r.latitude !== null && r.longitude !== null && (
                              <div className="mt-0.5">
                                <a
                                  href={`https://maps.google.com/?q=${r.latitude},${r.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] text-sky-400 hover:underline"
                                >
                                  GPS Map
                                </a>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-300">
                            <div>In: {new Date(r.inTime).toLocaleTimeString()}</div>
                            <div>
                              Out: {r.outTime ? new Date(r.outTime).toLocaleTimeString() : "Active"}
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
      </div>
    </main>
  );
}