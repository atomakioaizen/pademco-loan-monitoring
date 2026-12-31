import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const targetUrl = new URL("/downloads/PADEMCO-App.apk", request.url);
  return NextResponse.redirect(targetUrl, { status: 302 });
}
