import type { EmailClassification, EmailMessage } from "./types";

const RULES: [EmailClassification, RegExp][] = [
  ["airport-transfers", /\b(airport|transfer|pickup|drop.?off|arrival|departure|flight)\b/i],
  ["vehicle-bookings", /\b(vehicle|van|car|bus|rental|hire|driver|guide)\b/i],
  ["private-driver-inquiries", /\b(private driver|hire driver|guide\+driver|driver guide)\b/i],
  ["tour-packages", /\b(tour package|itinerary|package|sri lanka tour)\b/i],
  ["tour-inquiries", /\b(tour|inquiry|enquiry|availability|quote)\b/i],
  ["booking-confirmations", /\b(booking confirmation|confirmed|reservation|reference)\b/i],
  ["payment-related-inquiries", /\b(payment|invoice|receipt|refund|price|pricing)\b/i],
  ["customer-complaints", /\b(complaint|unhappy|disappointed|cancel|refund|problem)\b/i],
  ["promotions", /\b(unsubscribe|newsletter|promotion|marketing|offer)\b/i],
  ["important", /\b(urgent|important|asap)\b/i],
];

/** Conservative rule-based classification. Never triggers deletion, archiving, sending or payment changes. */
export function classifyEmail(message: Pick<EmailMessage, "subject" | "text" | "snippet" | "from">): EmailClassification {
  const haystack = `${message.subject}\n${message.snippet}\n${message.text}`.slice(0, 20_000);
  for (const [category, pattern] of RULES) if (pattern.test(haystack)) return category;
  return "general-inquiries";
}
