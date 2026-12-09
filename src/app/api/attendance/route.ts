import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function getTodayDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function GET(request: NextRequest) {
  try {
    const date = request.nextUrl.searchParams.get("date") || getTodayDateString();
    const records = await prisma.attendance.findMany({
      where: { date },
      orderBy: { inTime: "desc" },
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
    const locationLabel =
      typeof body.locationLabel === "string" && body.locationLabel.trim()
        ? body.locationLabel.trim()
        : latitude !== null && longitude !== null
        ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
        : null;

    if (!regNo) {
      return NextResponse.json(
        { error: "Registration number is required" },
        { status: 400 }
      );
    }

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
          latitude: latitude ?? existing.latitude,
          longitude: longitude ?? existing.longitude,
          locationLabel: locationLabel ?? existing.locationLabel,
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