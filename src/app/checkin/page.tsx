"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

const IDL_ZONES = [
  "Production",
  "Loading Bay",
  "Quality Control (QC)",
  "Warehouse / Dispatch",
  "Raw Material Store",
  "Office / Admin",
];

function CheckInInner() {
  const searchParams = useSearchParams();
  const initialZone = searchParams.get("zone") || "Production";

  const [regNo, setRegNo] = useState("");
  const [name, setName] = useState("");
  const [zone, setZone] = useState(
    IDL_ZONES.includes(initialZone) ? initialZone : "Production"
  );
  const [activeRegNo, setActiveRegNo] = useState<string>("");
  const [action, setAction] = useState<"in" | "out">("in");
  const [loading, setLoading] = useState(false);
  const [nowText, setNowText] = useState<string>("");
  const [coords, setCoords] = useState<{ lat: number | null; lng: number | null }>({
    lat: null,
    lng: null,
  });
  const [gpsStatus, setGpsStatus] = useState<string>("Starting live GPS...");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Live clock
  useEffect(() => {
    const updateClock = () => {
      const current = new Date();
      setNowText(`${current.toLocaleDateString()} • ${current.toLocaleTimeString()}`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Continuous GPS watch inside IDL
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGpsStatus("GPS not supported");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        setGpsStatus(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      },
      () => {
        setGpsStatus("GPS off / permission denied");
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const pushLiveLocation = useCallback(
    async (targetReg: string, targetZone: string, lat: number | null, lng: number | null) => {
      if (!targetReg) return;
      try {
        await fetch("/api/attendance", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            regNo: targetReg,
            zone: targetZone,
            latitude: lat,
            longitude: lng,
          }),
        });
      } catch {
        // ignore transient network errors during heartbeat
      }
    },
    []
  );

  // Live zone/location update every 5 seconds while checked in and page is open
  useEffect(() => {
    if (!activeRegNo || action === "out") return;
    pushLiveLocation(activeRegNo, zone, coords.lat, coords.lng);
    const beat = setInterval(() => {
      pushLiveLocation(activeRegNo, zone, coords.lat, coords.lng);
    }, 5000);
    return () => clearInterval(beat);
  }, [activeRegNo, zone, coords.lat, coords.lng, action, pushLiveLocation]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const normalizedReg = regNo.trim().toUpperCase();

    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regNo: normalizedReg,
          name,
          zone,
          action,
          latitude: coords.lat,
          longitude: coords.lng,
          locationLabel:
            coords.lat !== null && coords.lng !== null
              ? `${zone} (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`
              : zone,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Action failed" });
      } else {
        if (action === "in") {
          setActiveRegNo(normalizedReg);
          setMessage({
            type: "ok",
            text: `Checked IN at ${zone}: ${data.record.regNo} - ${data.record.name}`,
          });
        } else {
          if (activeRegNo === normalizedReg) {
            setActiveRegNo("");
          }
          setMessage({
            type: "ok",
            text: `Checked OUT from ${zone}: ${data.record.regNo} - ${data.record.name}`,
          });
        }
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
            <h1 className="text-xl font-bold text-white">IDL Live Attendance</h1>
            <p className="text-xs text-slate-400">Live Time • Zone • GPS Tracking</p>
          </div>
          <Link
            href="/"
            className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Live Monitor
          </Link>
        </div>

        <div className="mb-4 rounded-xl bg-slate-800/80 border border-slate-700/80 px-3.5 py-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Live Time:</span>
            <span className="font-mono font-semibold text-emerald-400">
              {nowText || "Loading..."}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Current IDL Zone:</span>
            <span className="font-semibold text-amber-300">{zone}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">GPS Coords:</span>
            <span className="font-mono text-sky-300">{gpsStatus}</span>
          </div>
          {activeRegNo && (
            <div className="text-[11px] text-emerald-300 border-t border-slate-700/70 pt-1.5">
              Live tracking active for <strong>{activeRegNo}</strong> in <strong>{zone}</strong>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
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
              IDL Location / Zone (Live)
            </label>
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            >
              {IDL_ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>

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

export default function CheckInPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
          Loading...
        </main>
      }
    >
      <CheckInInner />
    </Suspense>
  );
}