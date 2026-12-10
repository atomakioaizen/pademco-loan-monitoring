import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { parseViaTicketText } from "@/lib/viaTicketParser";
import { extractText } from "unpdf";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const session = await getSession();
  if (!session || !["ADMIN", "AGENT"].includes(session.role)) {
    return NextResponse.json(
      { error: "Unauthorized. Only Agents or Admins can upload VIA E-Ticket PDFs." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Please select a VIA E-Ticket PDF file." }, { status: 400 });
    }

    const fileName = (file.name || "").toLowerCase();
    if (!fileName.endsWith(".pdf") && file.type !== "application/pdf") {
      return NextResponse.json({ error: "Invalid file type. Please upload a PDF file." }, { status: 400 });
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "PDF file is too large (max 5 MB)." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);

    const { text } = await extractText(uint8Array, { mergePages: true });
    if (!text || text.trim().length < 20) {
      return NextResponse.json(
        { error: "No readable text found in this PDF. Please make sure it is an original VIA.com E-Ticket PDF (not a scanned image)." },
        { status: 422 }
      );
    }

    const parsed = parseViaTicketText(text);
    return NextResponse.json({ success: true, data: parsed }, { status: 200 });
  } catch (error) {
    console.error("Error parsing VIA PDF:", error);
    return NextResponse.json(
      { error: "Failed to parse VIA E-Ticket PDF. You can still encode the booking manually." },
      { status: 500 }
    );
  }
}
