import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkInsideIdl } from "@/lib/idlGeofence";

function getTodayDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function GET(request: NextRequest) {
  try {
    const month = request.nextUrl.searchParams.get("month")?.trim();
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const records = await prisma.attendance.findMany({
        where: {
          date: {
            startsWith: month,
          },
        },
        orderBy: [{ date: "asc" }, { inTime: "asc" }],
      });
      return NextResponse.json({ month, records });
    }

    const date = request.nextUrl.searchParams.get("date") || getTodayDateString();
    const records = await prisma.attendance.findMany({
      where: { date },
      orderBy: { lastSeenAt: "desc" },
    });
    return NextResponse.json({ date, records });
  } catch (error) {
    console.error("GET /api/attendance error:", error);
    return NextResponse.json(
      { error: "Failed to load attendance records" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const regNo = String(body.regNo || "").trim().toUpperCase();
    const name = String(body.name || "").trim();
    const action = body.action === "out" ? "out" : "in";
    const latitude =
      typeof body.latitude === "number" && Number.isFinite(body.latitude)
        ? body.latitude
        : null;
    const longitude =
      typeof body.longitude === "number" && Number.isFinite(body.longitude)
        ? body.longitude
        : null;
    const accuracy =
      typeof body.accuracy === "number" && Number.isFinite(body.accuracy)
        ? body.accuracy
        : null;

    if (!regNo) {
      return NextResponse.json(
        { error: "Employee number is required" },
        { status: 400 }
      );
    }

    if (latitude === null || longitude === null) {
      return NextResponse.json(
        { error: "GPS location permission is required. Outside access is blocked." },
        { status: 403 }
      );
    }

    if (accuracy !== null && accuracy > 150) {
      return NextResponse.json(
        { error: `GPS signal too weak (±${Math.round(accuracy)}m). Move to an open area inside IDL.` },
        { status: 403 }
      );
    }

    const geoCheck = checkInsideIdl(latitude, longitude);
    if (!geoCheck.inside) {
      return NextResponse.json(
        { error: geoCheck.reason || "Blocked: Attendance can only be marked inside IDL." },
        { status: 403 }
      );
    }

    const locationLabel =
      geoCheck.distanceMeters !== null
        ? `Inside IDL (${geoCheck.distanceMeters}m)`
        : "Inside IDL";

    const today = getTodayDateString();
    const now = new Date();

    const existing = await prisma.attendance.findFirst({
      where: { regNo, date: today },
      orderBy: { inTime: "desc" },
    });

    if (action === "in") {
      if (existing && !existing.outTime) {
        return NextResponse.json(
          { error: `${regNo} is already checked in today` },
          { status: 409 }
        );
      }

      if (!name) {
        return NextResponse.json(
          { error: "Employee name is required for check-in" },
          { status: 400 }
        );
      }

      const created = await prisma.attendance.create({
        data: {
          regNo,
          name,
          date: today,
          inTime: now,
          lastSeenAt: now,
          latitude,
          longitude,
          locationLabel,
        },
      });

      return NextResponse.json({ record: created, status: "checked_in" }, { status: 201 });
    } else {
      if (!existing) {
        return NextResponse.json(
          { error: `No check-in record found today for ${regNo}` },
          { status: 404 }
        );
      }

      const updated = await prisma.attendance.update({
        where: { id: existing.id },
        data: {
          outTime: now,
          lastSeenAt: now,
          latitude,
          longitude,
          locationLabel,
        },
      });

      return NextResponse.json({ record: updated, status: "checked_out" });
    }
  } catch (error) {
    console.error("POST /api/attendance error:", error);
    return NextResponse.json(
      { error: "Failed to save attendance" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const regNo = String(body.regNo || "").trim().toUpperCase();
    const latitude =
      typeof body.latitude === "number" && Number.isFinite(body.latitude)
        ? body.latitude
        : null;
    const longitude =
      typeof body.longitude === "number" && Number.isFinite(body.longitude)
        ? body.longitude
        : null;

    if (!regNo) {
      return NextResponse.json({ error: "regNo is required" }, { status: 400 });
    }

    if (latitude === null || longitude === null) {
      return NextResponse.json(
        { error: "GPS coordinates are required inside IDL" },
        { status: 403 }
      );
    }

    const today = getTodayDateString();
    const active = await prisma.attendance.findFirst({
      where: { regNo, date: today, outTime: null },
      orderBy: { inTime: "desc" },
    });

    if (!active) {
      return NextResponse.json({ ok: false, reason: "Not actively checked in" });
    }

    const geoCheck = checkInsideIdl(latitude, longitude);

    // Block outside updates and mark record as Out (Outside IDL)
    if (!geoCheck.inside) {
      await prisma.attendance.update({
        where: { id: active.id },
        data: {
          lastSeenAt: new Date(),
          locationLabel: `Outside IDL (${geoCheck.distanceMeters ?? "?"}m away)`,
        },
      });

      return NextResponse.json(
        {
          ok: false,
          insideIdl: false,
          error: geoCheck.reason || "Blocked: Outside IDL boundary.",
        },
        { status: 403 }
      );
    }

    const nextLabel =
      geoCheck.distanceMeters !== null
        ? `Inside IDL (${geoCheck.distanceMeters}m)`
        : "Inside IDL";

    const updatedInside = await prisma.attendance.update({
      where: { id: active.id },
      data: {
        lastSeenAt: new Date(),
        latitude,
        longitude,
        locationLabel: nextLabel,
      },
    });

    return NextResponse.json({
      ok: true,
      insideIdl: true,
      distanceMeters: geoCheck.distanceMeters,
      record: updatedInside,
    });
  } catch (error) {
    console.error("PATCH /api/attendance error:", error);
    return NextResponse.json({ error: "Failed to update live location" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "Record id is required" },
        { status: 400 }
      );
    }

    await prisma.attendance.delete({
      where: { id },
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    console.error("DELETE /api/attendance error:", error);
    return NextResponse.json(
      { error: "Failed to delete attendance record" },
      { status: 500 }
    );
  }
}