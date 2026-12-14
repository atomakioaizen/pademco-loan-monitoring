/**
 * Shared parser for TicketRequest.quotedOptionsJson (1 to 3 real VIA.com flight options).
 * Gracefully falls back to legacy single-quote fields so existing records remain valid.
 */
export function parseQuotedOptions(req) {
  if (!req) return [];

  if (req.quotedOptionsJson) {
    try {
      const parsed = JSON.parse(req.quotedOptionsJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter((o) => o && Number(o.price) > 0)
          .slice(0, 3)
          .map((o, idx) => ({
            id: String(o.id || `opt-${idx + 1}`),
            airline: String(o.airline || "").trim() || req.departAirlinePref || "Airline",
            departFlight: String(o.departFlight || "").trim() || req.departTimePref || "",
            returnAirline:
              String(o.returnAirline || "").trim() ||
              String(o.airline || "").trim() ||
              req.returnAirlinePref ||
              "",
            returnFlight: String(o.returnFlight || "").trim() || "",
            price: Math.round(Number(o.price) * 100) / 100,
            notes: String(o.notes || "").trim(),
            selected: Boolean(o.selected),
          }));
      }
    } catch {
      // Ignore invalid JSON and fall back to scalar quote columns
    }
  }

  if (req.quotedAmount != null && Number(req.quotedAmount) > 0) {
    return [
      {
        id: "opt-1",
        airline: req.departAirlinePref || "Confirmed Airline",
        departFlight: req.departTimePref || "",
        returnAirline: req.returnAirlinePref || req.departAirlinePref || "",
        returnFlight: req.returnTimePref || "",
        price: Math.round(Number(req.quotedAmount) * 100) / 100,
        notes: req.quoteNotes || "",
        selected: req.status === "PRICE_ACCEPTED" || req.status === "BOOKED",
      },
    ];
  }

  return [];
}
