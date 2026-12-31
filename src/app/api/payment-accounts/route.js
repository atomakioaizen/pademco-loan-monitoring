import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ACCOUNT_KEYS = [
  "cashier_gcash_name",
  "cashier_gcash_number",
  "cashier_gcash_qr",
  "cashier_bank_name",
  "cashier_bank_account_name",
  "cashier_bank_account_number",
  "cashier_bank_qr",
  "cashier_payment_updated_by",
  "cashier_payment_updated_at",
];

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: ACCOUNT_KEYS } },
      select: { key: true, value: true },
    });

    const map = rows.reduce((acc, row) => {
      acc[row.key] = row.value;
      return acc;
    }, {});

    return NextResponse.json(
      {
        success: true,
        accounts: {
          gcashName: map.cashier_gcash_name || "",
          gcashNumber: map.cashier_gcash_number || "",
          gcashQr: map.cashier_gcash_qr || "",
          bankName: map.cashier_bank_name || "",
          bankAccountName: map.cashier_bank_account_name || "",
          bankAccountNumber: map.cashier_bank_account_number || "",
          bankQr: map.cashier_bank_qr || "",
          updatedBy: map.cashier_payment_updated_by || "",
          updatedAt: map.cashier_payment_updated_at || "",
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (err) {
    console.error("GET /api/payment-accounts error:", err);
    return NextResponse.json(
      { error: "Failed to load payment receiving accounts." },
      { status: 500 }
    );
  }
}
