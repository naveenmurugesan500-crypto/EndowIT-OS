import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "endowit-os",
    timezone: "Asia/Kolkata",
    currency: "INR",
    timestamp: new Date().toISOString(),
  });
}
