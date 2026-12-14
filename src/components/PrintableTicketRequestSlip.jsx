"use client";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDate(d) {
  if (!d) return "—";
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return String(d);
  return parsed.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function openPrintableTicketRequestSlip(req) {
  if (typeof window === "undefined" || !req) return;

  const memberName = req.employee?.fullName || "—";
  const passengerDisplay = req.isForRelative && req.passengerName ? req.passengerName : memberName;
  const passengerDob = req.isForRelative ? (req.passengerBirthDate || "—") : (req.birthDate || req.employee?.birthDate || "—");
  const passengerContact = req.isForRelative
    ? (req.passengerContact || req.contactNumber || req.employee?.contactNumber || "—")
    : (req.contactNumber || req.employee?.contactNumber || "—");

  const bookingPnr = req.booking?.referenceNumber || "Pending Booking";
  const totalAmount =
    req.booking?.ticketCost != null
      ? `₱${Number(req.booking.ticketCost).toLocaleString("en-US", { minimumFractionDigits: 2 })}`
      : req.quotedAmount != null
      ? `₱${Number(req.quotedAmount).toLocaleString("en-US", { minimumFractionDigits: 2 })} (${req.status === "PRICE_ACCEPTED" ? "Accepted Flight Quote" : "Quoted Fare"})`
      : "Pending Fare Quote";

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>PADEMCO Ticketing Request — ${escapeHtml(req.requestCode)}</title>
  <style>
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; color: #111827; }
    body { margin: 24px; background: #fff; }
    .sheet { max-width: 720px; margin: 0 auto; border: 1.5px solid #cbd5e1; padding: 28px 34px; border-radius: 6px; }
    .header { text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 14px; font-weight: 900; letter-spacing: 0.4px; color: #1e3a8a; }
    .header p { margin: 2px 0; font-size: 11px; color: #334155; }
    .title-bar { display: flex; justify-content: space-between; align-items: center; margin: 14px 0 18px; }
    .title { font-size: 18px; font-weight: 900; letter-spacing: 3px; color: #0f172a; }
    .code { font-family: monospace; font-size: 12px; font-weight: 700; background: #eff6ff; border: 1px solid #bfdbfe; padding: 4px 10px; border-radius: 4px; color: #1e3a8a; }
    .section-title { font-size: 11px; font-weight: 900; letter-spacing: 0.8px; color: #1e3a8a; text-transform: uppercase; margin: 14px 0 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    td { padding: 4px 6px; vertical-align: top; }
    td.lbl { width: 34%; font-weight: 700; color: #475569; }
    td.val { border-bottom: 1px solid #cbd5e1; font-weight: 600; color: #0f172a; }
    .sigs { display: grid; grid-template-columns: 1fr 1fr 0.7fr; gap: 18px; margin-top: 22px; text-align: center; font-size: 11px; }
    .sig-line { border-bottom: 1px solid #334155; padding-bottom: 4px; font-weight: 700; min-height: 22px; }
    .sig-sub { color: #64748b; margin-top: 3px; font-size: 10px; }
    .verif { margin-top: 18px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 14px; border-radius: 6px; }
    .footer-note { margin-top: 16px; font-size: 10px; color: #64748b; text-align: center; }
    @media print { body { margin: 0; } .sheet { border: none; padding: 12px; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <h1>PALAWAN DENR EMPLOYEES' MULTI-PURPOSE COOPERATIVE (PADEMCO)</h1>
      <p>DENR PENRO Palawan Compound, Sta. Monica, Puerto Princesa City</p>
      <p>E-mail Address: pademco1995@gmail.com &bull; CDA Registration No. 9520-04002207</p>
    </div>

    <div class="title-bar">
      <div class="title">PADEMCO TICKETING</div>
      <div class="code">${escapeHtml(req.requestCode)} &bull; ${escapeHtml(req.status)}</div>
    </div>

    <table>
      <tr><td class="lbl">Passenger Name:</td><td class="val">${escapeHtml(passengerDisplay)}${req.isForRelative ? ` (${escapeHtml(req.passengerRelationship || "Relative/Non-Member")})` : " (Member)"}</td></tr>
      <tr><td class="lbl">Birthday:</td><td class="val">${escapeHtml(fmtDate(passengerDob))}</td></tr>
      <tr><td class="lbl">Contact No.:</td><td class="val">${escapeHtml(passengerContact)}</td></tr>
      <tr><td class="lbl">Member / Office:</td><td class="val">${escapeHtml(memberName)} &bull; ${escapeHtml(req.employee?.office?.name || "DENR")}</td></tr>
    </table>

    <div class="section-title">Departing Flight (${escapeHtml(req.tripType.replace("_", "-"))})</div>
    <table>
      <tr><td class="lbl">Date of Departure:</td><td class="val">${escapeHtml(fmtDate(req.departDate))}</td></tr>
      <tr><td class="lbl">Route (From / To):</td><td class="val">${escapeHtml(req.departRoute)}</td></tr>
      <tr><td class="lbl">Preferred Time:</td><td class="val">${escapeHtml(req.departTimePref)}</td></tr>
      <tr><td class="lbl">Preferred Airline:</td><td class="val">${escapeHtml(req.departAirlinePref || "Any / Cheapest")}</td></tr>
      <tr><td class="lbl">Baggage Allowance:</td><td class="val">${escapeHtml(req.departBaggage)}</td></tr>
    </table>

    ${req.tripType !== "ONE_WAY" ? `
    <div class="section-title">${req.tripType === "ROUND_TRIP" ? "Return Flight" : "Connecting Flight"}</div>
    <table>
      <tr><td class="lbl">Date of Departure:</td><td class="val">${escapeHtml(fmtDate(req.returnDate))}</td></tr>
      <tr><td class="lbl">Route (From / To):</td><td class="val">${escapeHtml(req.returnRoute || "—")}</td></tr>
      <tr><td class="lbl">Preferred Time:</td><td class="val">${escapeHtml(req.returnTimePref || "—")}</td></tr>
      <tr><td class="lbl">Preferred Airline:</td><td class="val">${escapeHtml(req.returnAirlinePref || "Any / Cheapest")}</td></tr>
      <tr><td class="lbl">Baggage Allowance:</td><td class="val">${escapeHtml(req.returnBaggage || "—")}</td></tr>
    </table>` : ""}

    <div class="section-title">Booking &amp; Financial Summary</div>
    <table>
      <tr><td class="lbl">Booking Reference No. (PNR):</td><td class="val">${escapeHtml(bookingPnr)}</td></tr>
      <tr><td class="lbl">TOTAL AMOUNT:</td><td class="val">${escapeHtml(totalAmount)}</td></tr>
      ${req.remarks ? `<tr><td class="lbl">Special Remarks:</td><td class="val">${escapeHtml(req.remarks)}</td></tr>` : ""}
    </table>

    <div class="sigs">
      <div>
        <div class="sig-line">${escapeHtml(passengerDisplay)}</div>
        <div class="sig-sub">Digital Consent — Passenger</div>
      </div>
      <div>
        <div class="sig-line">${escapeHtml(req.isForRelative ? memberName : "N/A (Member Self-Booking)")}</div>
        <div class="sig-sub">Member Sponsor / Digital Co-Maker</div>
      </div>
      <div>
        <div class="sig-line">${escapeHtml(fmtDate(req.createdAt))}</div>
        <div class="sig-sub">Date Requested</div>
      </div>
    </div>

    <div class="verif">
      <div class="section-title" style="margin-top:0;">System Auto-Verification Snapshot</div>
      <table>
        <tr><td class="lbl">Active Flights at Request:</td><td class="val">${escapeHtml(req.activeFlightsAtReq)} active flight(s)</td></tr>
        <tr><td class="lbl">Last System Booking Date:</td><td class="val">${escapeHtml(req.lastBookingDateAtReq ? fmtDate(req.lastBookingDateAtReq) : "None (Clean Slate)")}</td></tr>
        <tr><td class="lbl">Outstanding Balance at Request:</td><td class="val">₱${Number(req.outstandingBalAtReq || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</td></tr>
        <tr><td class="lbl">Assigned Booking Staff:</td><td class="val">${escapeHtml(req.assignedAgent?.name || "Open Queue / Admin")}</td></tr>
      </table>
    </div>

    <div class="footer-note">
      Electronically generated via PADEMCO Airline Ticket Loan Monitoring System &bull; Audit-Verified Digital Slip
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  const w = window.open("", "_blank", "width=820,height=920");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
