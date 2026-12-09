"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface GeoState {
  latitude: number | null;
  longitude: number | null;
  status: string;
}

export default function CheckInPage() {
  const [regNo, setRegNo] = useState("");
  const [name, setName] = useState("");
  const [action, setAction] = useState<"in" | "out">("in");
  const [loading, setLoading] = useState(false);
  const [nowText, setNowText] = useState<string>("");
  const [geo, setGeo] = useState<GeoState>({
    latitude: null,
    longitude: null,
    status: "Fetching location...",
  });
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const updateClock = () => {
      const current = new Date();
      setNowText(
        `${current.toLocaleDateString()} • ${current.toLocaleTimeString()}`
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchLocation = () => {
    if (!("geolocation" in navigator)) {
      setGeo({ latitude: null, longitude: null, status: "GPS not supported" });
      return;
    }
    setGeo((prev) => ({ ...prev, status: "Fetching location..." }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          status: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        });
      },
      () => {
        setGeo({
          latitude: null,
          longitude: null,
          status: "Location permission denied / unavailable",
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  useEffect(() => {
    fetchLocation();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regNo,
          name,
          action,
          latitude: geo.latitude,
          longitude: geo.longitude,
          locationLabel:
            geo.latitude !== null && geo.longitude !== null
              ? `${geo.latitude.toFixed(5)}, ${geo.longitude.toFixed(5)}`
              : null,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Action failed" });
      } else {
        setMessage({
          type: "ok",
          text:
            action === "in"
              ? `Checked IN: ${data.record.regNo} - ${data.record.name}`
              : `Checked OUT: ${data.record.regNo} - ${data.record.name}`,
        });
        setRegNo("");
        setName("");
      }
    } catch {
      setMessage({ type: "err", text: "Network error. Please try again." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-white">QRQC Attendance</h1>
            <p className="text-xs text-slate-400">Employee Check-In / Check-Out</p>
          </div>
          <Link
            href="/"
            className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            QR & Log
          </Link>
        </div>

        <div className="mb-4 rounded-xl bg-slate-800/80 border border-slate-700/80 px-3.5 py-2.5 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Live Time:</span>
            <span className="font-mono font-semibold text-emerald-400">
              {nowText || "Loading..."}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Location:</span>
            <span className="text-slate-200 truncate">{geo.status}</span>
            <button
              type="button"
              onClick={fetchLocation}
              className="text-[11px] px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-white shrink-0"
            >
              GPS
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-5">
          <button
            type="button"
            onClick={() => setAction("in")}
            className={`py-2.5 rounded-xl text-sm font-semibold transition ${
              action === "in"
                ? "bg-emerald-600 text-white"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            Check In
          </button>
          <button
            type="button"
            onClick={() => setAction("out")}
            className={`py-2.5 rounded-xl text-sm font-semibold transition ${
              action === "out"
                ? "bg-amber-600 text-white"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            Check Out
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Registration Number (Reg No)
            </label>
            <input
              type="text"
              required
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              placeholder="e.g. QC-014"
              className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {action === "in" && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Employee Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white transition"
          >
            {loading ? "Saving..." : action === "in" ? "Submit Check In" : "Submit Check Out"}
          </button>
        </form>

        {message && (
          <div
            className={`mt-4 p-3 rounded-xl text-sm ${
              message.type === "ok"
                ? "bg-emerald-950/70 border border-emerald-700 text-emerald-300"
                : "bg-rose-950/70 border border-rose-700 text-rose-300"
            }`}
          >
            {message.text}
          </div>
        )}
      </div>
    </main>
  );
}