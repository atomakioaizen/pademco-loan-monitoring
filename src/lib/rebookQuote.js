// Shared helper for storing/reading Replacement Flight Offers ("rebook_quote:<bookingId>")
// in SystemSetting without mutating Booking.remarks or requiring a DB schema migration.

export const REBOOK_QUOTE_PREFIX = "rebook_quote:";
export const DEFAULT_REBOOK_QUOTE_NOTE =
  "Fares may change anytime. Your agent will call you if the price updates.";

export function getRebookQuoteKey(bookingId) {
  return `${REBOOK_QUOTE_PREFIX}${bookingId}`;
}

export function parseRebookQuoteRecord(rawValue) {
  if (!rawValue) return null;
  try {
    const parsed = typeof rawValue === "string" ? JSON.parse(rawValue) : rawValue;
    if (!parsed || typeof parsed !== "object") return null;
    const options = Array.isArray(parsed.options)
      ? parsed.options
          .map((opt, idx) => ({
            id: String(opt?.id || `rebook-opt-${idx + 1}`),
            airlineId: String(opt?.airlineId || "").trim(),
            airline: String(opt?.airline || "").trim(),
            tripType: String(opt?.tripType || "ONE_WAY").trim(),
            destination: String(opt?.destination || "").trim(),
            travelDate: String(opt?.travelDate || "").trim(),
            outboundTime: String(opt?.outboundTime || "").trim(),
            departFlight: String(opt?.departFlight || "").trim(),
            returnDate: String(opt?.returnDate || "").trim(),
            returnTime: String(opt?.returnTime || "").trim(),
            returnFlight: String(opt?.returnFlight || "").trim(),
            rebookType: String(opt?.rebookType || "INVOLUNTARY").trim(),
            rebookingFee: Math.max(0, Number(opt?.rebookingFee) || 0),
            price: Number(opt?.price) || 0,
            notes: String(opt?.notes || "").trim(),
          }))
          .filter((o) => o.airline && o.travelDate && o.price > 0)
      : [];

    return {
      options,
      acceptedOption: parsed.acceptedOption || null,
      quotedBy: String(parsed.quotedBy || "").trim(),
      quotedAt: parsed.quotedAt || null,
      acceptedAt: parsed.acceptedAt || null,
    };
  } catch {
    return null;
  }
}

export function buildRebookQuoteMap(settingsList = []) {
  const map = {};
  for (const row of settingsList) {
    if (row?.key && row.key.startsWith(REBOOK_QUOTE_PREFIX)) {
      const bookingId = row.key.slice(REBOOK_QUOTE_PREFIX.length);
      const parsed = parseRebookQuoteRecord(row.value);
      if (bookingId && parsed) {
        map[bookingId] = parsed;
      }
    }
  }
  return map;
}
