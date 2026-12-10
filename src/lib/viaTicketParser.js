const MONTHS = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

const AIRPORT_LABELS = {
  MNL: "Manila (MNL)",
  PPS: "Palawan (PPS)",
  CEB: "Cebu (CEB)",
  DVO: "Davao (DVO)",
  ILO: "Iloilo (ILO)",
  BCD: "Bacolod (BCD)",
  CGY: "Cagayan de Oro (CGY)",
  BXU: "Butuan (BXU)",
  ZAM: "Zamboanga (ZAM)",
  GES: "General Santos (GES)",
  TAC: "Tacloban (TAC)",
  KLO: "Kalibo (KLO)",
  LGP: "Legazpi (LGP)",
  TUG: "Tuguegarao (TUG)",
  CYZ: "Cauayan / Isabela (CYZ)",
  WNP: "Naga (WNP)",
  OZC: "Ozamiz (OZC)",
  PAG: "Pagadian (PAG)",
};

function parseAmount(raw) {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/,/g, "").trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.round(num * 100) / 100;
}

function formatSector(fromCode, fromCity, toCode, toCity) {
  if (!fromCode || !toCode) return "";
  const from = AIRPORT_LABELS[fromCode] || `${fromCity || fromCode} (${fromCode})`;
  const to = AIRPORT_LABELS[toCode] || `${toCity || toCode} (${toCode})`;
  return `${from} to ${to}`;
}

function extractDateTimes(text) {
  // Flexible matcher for VIA PDF date+time (handles optional weekday, optional comma, spaces/newlines between date and HH:mm)
  const regex =
    /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})[,\s\n]+(\d{1,2})\s*:\s*(\d{2})/gi;
  const results = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    const day = m[1].padStart(2, "0");
    const month = MONTHS[m[2].toLowerCase()];
    const year = m[3];
    const hour = m[4].padStart(2, "0");
    const minute = m[5];
    results.push({
      date: `${year}-${month}-${day}`,
      time: `${hour}:${minute}`,
    });
  }

  // Fallback: if dates exist without adjacent time (some PDF extractors split columns onto separate lines)
  if (results.length === 0) {
    const dateOnlyRegex =
      /(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/gi;
    const timeOnlyRegex = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
    const dates = [];
    const times = [];
    let dm;
    while ((dm = dateOnlyRegex.exec(text)) !== null) {
      dates.push(`${dm[3]}-${MONTHS[dm[2].toLowerCase()]}-${dm[1].padStart(2, "0")}`);
    }
    let tm;
    while ((tm = timeOnlyRegex.exec(text)) !== null) {
      times.push(`${tm[1].padStart(2, "0")}:${tm[2]}`);
    }
    for (let i = 0; i < dates.length; i++) {
      results.push({ date: dates[i], time: times[i] || "" });
    }
  }

  return results;
}

function extractAirports(text) {
  // Matches VIA airport headers like "PPS Puerto Princesa", "MNL Manila", "CEB Cebu"
  const regex =
    /\b([A-Z]{3})\s+(Puerto Princesa|Manila|Cebu|Davao|Iloilo|Bacolod|Cagayan de Oro|Butuan|Zamboanga|General Santos|Tacloban|Kalibo|Legazpi|Tuguegarao|Cauayan|Naga|Ozamiz|Pagadian|Clark|Caticlan|Coron|El Nido|Tagbilaran|Dumaguete|Busuanga|Dipolog|Siargao|Laoag|San Vicente|Roxas|Cotabato|Surigao|Tawi-Tawi|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g;
  const found = [];
  const skipCodes = new Set(["PNR", "VIA", "AIR", "PDF", "TAX", "FEE", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN", "MRS", "DRK"]);
  let m;
  while ((m = regex.exec(text)) !== null) {
    const code = m[1];
    const city = m[2].trim();
    if (skipCodes.has(code)) continue;
    // Avoid matching flight numbers or non-airport words
    if (/^(Adult|Child|Infant|Flight|Terminal|Economy|Booking|Details|Status|Return|Onward|Confirmed|Cancelled|Included|Baggage|Total|Base|Refund|Important|All|Check|Please|For)$/i.test(city)) {
      continue;
    }
    found.push({ code, city });
  }
  return found;
}

function detectAirline(text, flightNumbers) {
  const joined = `${text} ${flightNumbers.join(" ")}`;
  if (/AirAsia|Z2-\d+/i.test(joined)) return "AirAsia Philippines";
  if (/Philippine\s+Airlines|PAL\s+Express|\bPR-\d+|\b2P-\d+/i.test(joined)) return "Philippine Airlines";
  if (/Cebu\s+Pacific|Cebgo|\b5J-\d+|\bDG-\d+/i.test(joined)) return "Cebu Pacific";
  return "";
}

function extractPassengers(text) {
  // Matches VIA passenger entries like:
  // "1 MS HAZEL MANAAY\nAdult (Jun 30, 1997)"
  // "1\nMS SOPHIA HANDREA\nENGALLA\nAdult (Nov 10, 1997)"
  const regex =
    /\b(?:MR|MS|MRS|MISS|MSTR|DR|ENGR|ATTY)\.?\s+([A-Z][A-Z\s.'-]{2,60}?)\s+(?:Adult|Child|Infant)\s*\(/g;
  const seen = new Set();
  const passengers = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    const cleaned = m[1].replace(/\s+/g, " ").trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      passengers.push(cleaned);
    }
  }
  return passengers;
}

function extractPnr(text) {
  // In VIA PDFs, PNR appears right after "Adult (Mon DD, YYYY)" or "Child (...)" as a 6-char uppercase alphanumeric code
  const afterPax = /(?:Adult|Child|Infant)\s*\([^)]+\)\s+([A-Z0-9]{6})\b/i.exec(text);
  if (afterPax) return afterPax[1].toUpperCase();

  // Fallback: look for 6-char alphanumeric followed by " - " (FF No placeholder)
  const beforeDash = /\b([A-Z0-9]{6})\s+-\s+(?:[A-Z0-9]{6,15}|-)/i.exec(text);
  if (beforeDash) return beforeDash[1].toUpperCase();

  return "";
}

/**
 * Parses raw text extracted from a VIA.com Philippines E-Ticket PDF
 * and maps all fields to match PADEMCO's BookingFormClient fields.
 */
export function parseViaTicketText(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n");
  const warnings = [];

  // 1. Booking ID & Booking Date
  const bookingIdMatch = /Booking\s+ID:\s*([A-Z0-9]+)/i.exec(text);
  const bookingId = bookingIdMatch ? bookingIdMatch[1].trim() : "";

  const bookingDateMatch = /Booking\s+Date:\s*([A-Za-z]{3}\s+\d{1,2},\s*\d{4})/i.exec(text);
  const bookingDate = bookingDateMatch ? bookingDateMatch[1].trim() : "";

  // 2. Flight Numbers
  const flightMatches = [...text.matchAll(/\b((?:Z2|PR|5J|DG|2P|T6|M8)-\d{2,4})\b/gi)].map((m) =>
    m[1].toUpperCase()
  );
  const flightNumbers = Array.from(new Set(flightMatches));

  // 3. Airline
  const airlineName = detectAirline(text, flightNumbers);

  // 4. Split Onward vs Return sections
  const hasReturnSection = /\bReturn\b[\s\S]{0,40}\bFlight\s+1\b/i.test(text) || /\bReturn\s+1\s+Flight/i.test(text);
  const returnIdx = text.search(/\bReturn\b/i);
  const paymentIdx = text.search(/\b(?:Payment\s+Details|Base\s+Fare)\b/i);

  const onwardChunk =
    hasReturnSection && returnIdx > 0
      ? text.slice(0, returnIdx)
      : paymentIdx > 0
      ? text.slice(0, paymentIdx)
      : text;

  const returnChunk =
    hasReturnSection && returnIdx > 0
      ? paymentIdx > returnIdx
        ? text.slice(returnIdx, paymentIdx)
        : text.slice(returnIdx)
      : "";

  const isReturnCancelled = returnChunk ? /\bCancelled\b/i.test(returnChunk) : false;
  const isOnwardCancelled = onwardChunk ? /\bCancelled\b/i.test(onwardChunk) : false;

  if (isReturnCancelled) {
    warnings.push("Return flight leg is marked CANCELLED in this VIA PDF. Please verify Trip Type and Total Fare.");
  }
  if (isOnwardCancelled) {
    warnings.push("Onward flight leg is marked CANCELLED in this VIA PDF.");
  }

  // 5. Dates & Times
  const allDateTimes = extractDateTimes(text);
  const onwardDateTimes = extractDateTimes(onwardChunk);
  const returnDateTimes = returnChunk ? extractDateTimes(returnChunk) : [];

  // Handle PDF text ordering where Departing/Arriving columns appear at the bottom of page 1
  const travelDate = onwardDateTimes[0]?.date || allDateTimes[0]?.date || "";
  const outboundTime = onwardDateTimes[0]?.time || allDateTimes[0]?.time || "";

  let returnDate = "";
  let returnTime = "";
  if (hasReturnSection) {
    if (returnDateTimes[0]) {
      returnDate = returnDateTimes[0].date;
      returnTime = returnDateTimes[0].time;
    } else if (allDateTimes[2]) {
      returnDate = allDateTimes[2].date;
      returnTime = allDateTimes[2].time;
    }
  }

  // 6. Airports & Routes (mapped to exact PADEMCO dropdown option strings)
  const allAirports = extractAirports(text);
  const onwardAirports = extractAirports(onwardChunk);
  const returnAirports = returnChunk ? extractAirports(returnChunk) : [];

  const depOrigin = onwardAirports[0] || allAirports[0] || null;
  const depDest = onwardAirports[1] || allAirports[1] || null;
  const destination = depOrigin && depDest
    ? formatSector(depOrigin.code, depOrigin.city, depDest.code, depDest.city)
    : "";

  let returnDestination = "";
  if (hasReturnSection) {
    const retOrigin = returnAirports[0] || allAirports[2] || depDest;
    const retDest = returnAirports[1] || allAirports[3] || depOrigin;
    if (retOrigin && retDest) {
      returnDestination = formatSector(retOrigin.code, retOrigin.city, retDest.code, retDest.city);
    }
  }

  const tripType = hasReturnSection ? "ROUND_TRIP" : "ONE_WAY";

  // 7. PNR & Passengers
  const pnr = extractPnr(text) || bookingId;
  const passengers = extractPassengers(text);
  const primaryPassenger = passengers[0] || "";
  if (passengers.length > 1) {
    warnings.push(`Multiple passengers detected (${passengers.join(", ")}). Primary passenger selected—please verify.`);
  }

  // 8. Payment Details (prevent double-counting Addon Fee!)
  const baseFareMatch = /Base\s+Fare\s+([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const taxesMatch = /Booking\s+Fee\s*&\s*Taxes\s+([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const addonFeeMatch = /Addon\s+Fee(?:\s*\([^)]*\))?\s+([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const refundMatch = /Refund\s+Amount\s+(-?[\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const totalFareMatch = /Total\s+Fare\s+([\d,]+(?:\.\d{1,2})?)/i.exec(text);

  const baseFare = parseAmount(baseFareMatch?.[1]);
  const bookingFeeAndTaxes = parseAmount(taxesMatch?.[1]);
  const addonFee = parseAmount(addonFeeMatch?.[1]);
  const refundAmount = parseAmount(refundMatch?.[1]);
  const totalFare = parseAmount(totalFareMatch?.[1]);

  if (refundAmount !== 0) {
    warnings.push(`Refund adjustment (${refundAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}) detected in Payment Details.`);
  }

  // Purchased baggage weight (for remarks)
  const purchasedBaggageMatch = /Purchased\s+Baggage[\s\S]{0,120}?(\d+(?:\.\d+)?\s*kg)/i.exec(text);
  const purchasedBaggage = purchasedBaggageMatch ? purchasedBaggageMatch[1].trim() : "";

  // Final Total Fare is the complete ticket amount (markup & baggage are manual declarations inside Total Fare, not added on top)
  const ticketCost =
    totalFare > 0
      ? totalFare
      : Math.round((baseFare + bookingFeeAndTaxes + addonFee) * 100) / 100;
  const baggageFee = 0;

  // 9. Build concise audit remarks
  const remarkParts = [];
  if (bookingId) remarkParts.push(`VIA ID: ${bookingId}`);
  if (flightNumbers.length > 0) remarkParts.push(`Flight: ${flightNumbers.join(", ")}`);
  if (purchasedBaggage) remarkParts.push(`Baggage: ${purchasedBaggage}`);
  if (addonFee > 0) remarkParts.push(`VIA Add-on: ₱${addonFee.toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
  if (bookingDate) remarkParts.push(`Booked: ${bookingDate}`);
  const remarks = remarkParts.join(" | ");

  if (!pnr) warnings.push("Could not detect PNR automatically—please enter manually.");
  if (!destination) warnings.push("Could not detect flight route—please select manually.");
  if (!travelDate) warnings.push("Could not detect departure date—please enter manually.");
  if (!ticketCost) warnings.push("Could not detect Total Fare—please enter manually.");

  return {
    bookingId,
    bookingDate,
    referenceNumber: pnr,
    airlineName,
    flightNumbers,
    tripType,
    destination,
    travelDate,
    outboundTime,
    returnDestination,
    returnDate,
    returnTime,
    passengerName: primaryPassenger,
    allPassengers: passengers,
    ticketCost: ticketCost > 0 ? String(ticketCost) : "",
    baggageFee: baggageFee > 0 ? String(baggageFee) : "",
    totalFare,
    baseFare,
    bookingFeeAndTaxes,
    addonFee,
    refundAmount,
    purchasedBaggage,
    remarks,
    warnings,
  };
}
