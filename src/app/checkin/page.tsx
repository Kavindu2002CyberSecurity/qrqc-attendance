"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { checkInsideIdl } from "@/lib/idlGeofence";

const ACTIVE_EMP_STORAGE_KEY = "idl_active_emp_no_v1";
const ACTIVE_EMP_DATE_KEY = "idl_active_emp_date_v1";

function getTodayKey(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return "";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)}m`;
}

export default function CheckInPage() {
  const [regNo, setRegNo] = useState("");
  const [name, setName] = useState("");
  const [activeRegNo, setActiveRegNo] = useState<string>("");
  const [action, setAction] = useState<"in" | "out">("in");
  const [loading, setLoading] = useState(false);
  const [nowText, setNowText] = useState<string>("");
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [coords, setCoords] = useState<{
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
  }>({
    lat: null,
    lng: null,
    accuracy: null,
  });
  const [gpsLoading, setGpsLoading] = useState<boolean>(true);
  const [gpsStatus, setGpsStatus] = useState<string>("Requesting GPS location...");
  const [permissionState, setPermissionState] = useState<string>("prompt");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const geoCheck = checkInsideIdl(coords.lat, coords.lng);
  const isAccuracyPoor = coords.accuracy !== null && coords.accuracy > 150;
  const distanceFromOfficeText = formatDistance(geoCheck.distanceMeters);

  // Restore active checked-in employee number for today (survives data off/on & reload)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedDate = localStorage.getItem(ACTIVE_EMP_DATE_KEY);
    const savedEmp = localStorage.getItem(ACTIVE_EMP_STORAGE_KEY);
    if (savedDate === getTodayKey() && savedEmp) {
      setActiveRegNo(savedEmp);
    } else {
      localStorage.removeItem(ACTIVE_EMP_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_EMP_DATE_KEY);
    }
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const current = new Date();
      setNowText(`${current.toLocaleDateString()} • ${current.toLocaleTimeString()}`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const pushLiveLocation = useCallback(
    async (targetReg: string, lat: number | null, lng: number | null) => {
      if (!targetReg || lat === null || lng === null) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        await fetch("/api/attendance", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            regNo: targetReg,
            latitude: lat,
            longitude: lng,
          }),
        });
      } catch {
        // ignore transient network errors
      }
    },
    []
  );

  const startLocationTracking = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setGpsLoading(false);
      setGpsStatus("GPS not supported on this device");
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setGpsLoading(true);
    setGpsStatus("Please allow location access...");

    if ("permissions" in navigator && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((status) => {
          setPermissionState(status.state);
          status.onchange = () => setPermissionState(status.state);
        })
        .catch(() => {});
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy || 0);
        setCoords({ lat, lng, accuracy: acc });
        setGpsLoading(false);
        setPermissionState("granted");
        setGpsStatus(`${lat.toFixed(5)}, ${lng.toFixed(5)} (±${acc}m)`);

        const savedDate = localStorage.getItem(ACTIVE_EMP_DATE_KEY);
        const savedEmp = localStorage.getItem(ACTIVE_EMP_STORAGE_KEY);
        if (savedDate === getTodayKey() && savedEmp) {
          pushLiveLocation(savedEmp, lat, lng);
        }
      },
      (err) => {
        setCoords({ lat: null, lng: null, accuracy: null });
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setPermissionState("denied");
          setGpsStatus("Location blocked — tap Allow Location below");
        } else {
          setGpsStatus("GPS signal unavailable — tap Allow Location");
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy || 0);
        setCoords({ lat, lng, accuracy: acc });
        setGpsLoading(false);
        setPermissionState("granted");
        setGpsStatus(`${lat.toFixed(5)}, ${lng.toFixed(5)} (±${acc}m)`);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermissionState("denied");
          setGpsStatus("Location blocked — tap Allow Location below");
        }
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );

    watchIdRef.current = id;
  }, [pushLiveLocation]);

  useEffect(() => {
    startLocationTracking();
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [startLocationTracking]);

  // Immediately report fresh GPS & distance from office as soon as mobile data turns ON
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      startLocationTracking();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [startLocationTracking]);

  // Continuous live updates while active (whether inside or outside once checked in)
  useEffect(() => {
    if (!activeRegNo) return;

    pushLiveLocation(activeRegNo, coords.lat, coords.lng);

    const beat = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        pushLiveLocation(activeRegNo, coords.lat, coords.lng);
      }
    }, 5000);

    const handleActivePhone = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        startLocationTracking();
        pushLiveLocation(activeRegNo, coords.lat, coords.lng);
      }
    };

    document.addEventListener("visibilitychange", handleActivePhone);
    window.addEventListener("focus", handleActivePhone);

    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", handleActivePhone);
      window.removeEventListener("focus", handleActivePhone);
    };
  }, [activeRegNo, coords.lat, coords.lng, pushLiveLocation, startLocationTracking]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setMessage({
        type: "err",
        text: "Mobile Data / Internet ON කර සිටින්න.",
      });
      return;
    }

    if (coords.lat === null || coords.lng === null || !geoCheck.inside || isAccuracyPoor) {
      setMessage({
        type: "err",
        text:
          geoCheck.reason ||
          "IDL ඇතුළේ ඉද්දී Location Allow කර පමණක් mark කරන්න පුළුවන්.",
      });
      return;
    }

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
          action,
          latitude: coords.lat,
          longitude: coords.lng,
          accuracy: coords.accuracy,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Action blocked" });
      } else {
        if (action === "in") {
          setActiveRegNo(normalizedReg);
          localStorage.setItem(ACTIVE_EMP_STORAGE_KEY, normalizedReg);
          localStorage.setItem(ACTIVE_EMP_DATE_KEY, getTodayKey());
          setMessage({
            type: "ok",
            text: `Active (${normalizedReg}) - ${data.record.name}`,
          });
        } else {
          setActiveRegNo("");
          localStorage.removeItem(ACTIVE_EMP_STORAGE_KEY);
          localStorage.removeItem(ACTIVE_EMP_DATE_KEY);
          setMessage({
            type: "ok",
            text: `Out (${normalizedReg}) - ${data.record.name}`,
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

  if (gpsLoading) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-white">Checking IDL Location...</h1>
          <p className="text-xs text-slate-400">
            IDL ඇතුළේ සිටින බව තහවුරු කිරීමට Location Permission ලබා දෙන්න.
          </p>
        </div>
      </main>
    );
  }

  // Strictly block new attendance marking outside IDL, while still reporting distance if already checked in
  if (coords.lat === null || coords.lng === null || !geoCheck.inside || isAccuracyPoor) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-800/70 p-6 space-y-4 shadow-xl">
          <div className="rounded-xl bg-rose-950/60 border border-rose-700/60 p-4 space-y-2">
            <h1 className="text-lg font-bold text-rose-300">
              {coords.lat === null || coords.lng === null
                ? "Location Permission Required"
                : isAccuracyPoor
                ? "Weak GPS Signal"
                : `Out (${distanceFromOfficeText} from IDL office)`}
            </h1>
            <p className="text-xs text-rose-200">
              {coords.lat === null || coords.lng === null
                ? "මෙම QR link එක පිටතදී mark කරන්න බැහැ. Location Allow කර IDL ඇතුළට පැමිණ නැවත උත්සාහ කරන්න."
                : isAccuracyPoor
                ? `GPS accuracy (±${coords.accuracy}m) ප්‍රමාණවත් නැත. IDL ඇතුළේ එළිමහන් ස්ථානයක සිට Retry GPS ඔබන්න.`
                : `ඔබ දැනට IDL office එකේ සිට ${distanceFromOfficeText} දුරින් (පිටත) සිටින නිසා mark කළ නොහැක.`}
            </p>
            <p className="text-[11px] font-mono text-slate-400 pt-1">
              GPS: {gpsStatus} ({permissionState})
            </p>
            {activeRegNo && distanceFromOfficeText && (
              <p className="text-[11px] text-amber-300 pt-1">
                Employee No <strong>{activeRegNo}</strong> distance updated:{" "}
                <strong>{distanceFromOfficeText} from office</strong>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={startLocationTracking}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
          >
            Allow Location / Retry GPS
          </button>

          <Link
            href="/"
            className="block w-full text-center py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
          >
            Back to Live Monitor
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-white">IDL Attendance</h1>
            <p className="text-xs text-emerald-400">
              Active • {distanceFromOfficeText || "0m"} from office
            </p>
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
            <span className="text-slate-400">Mobile Data:</span>
            <span
              className={`font-semibold ${
                isOnline ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {isOnline ? "Data ON (Live)" : "Data OFF"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Distance from Office:</span>
            <span className="font-mono font-semibold text-emerald-300">
              {distanceFromOfficeText || "0m"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Live GPS:</span>
            <span className="font-mono text-sky-300">{gpsStatus}</span>
          </div>
          {activeRegNo && (
            <div className="text-[11px] text-emerald-300 border-t border-slate-700/70 pt-1.5">
              Live location active for Employee No: <strong>{activeRegNo}</strong>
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
            Check In (Active)
          </button>
          <button
            type="button"
            onClick={() => setAction("out")}
            className={`py-2.5 rounded-xl text-sm font-semibold transition ${
              action === "out"
                ? "bg-rose-600 text-white"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            Check Out (Out)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Employee Number
            </label>
            <input
              type="text"
              required
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              placeholder="e.g. EMP-014 or QC-014"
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