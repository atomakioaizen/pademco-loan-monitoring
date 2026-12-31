import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const setting = await db.systemSetting.findUnique({
      where: { key: "dev_system_banner" },
    });
    if (!setting?.value) {
      return NextResponse.json({ banner: null });
    }
    const parsed = JSON.parse(setting.value);
    if (!parsed?.enabled || !parsed?.message) {
      return NextResponse.json({ banner: null });
    }
    return NextResponse.json({ banner: parsed });
  } catch {
    return NextResponse.json({ banner: null });
  }
}
