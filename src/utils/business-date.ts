/** Operational dates are Sri Lanka calendar dates, independent of the server timezone. */
export function businessDayKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function quoteExpired(validUntil: Date, now = new Date()): boolean {
  return validUntil.toISOString().slice(0, 10) < businessDayKey(now);
}
