import { z } from "zod";
import { optionalDate, optionalNumber, optionalRef, shortText } from "./common.js";
import { BOOKING_STATUSES } from "../models/Booking.js";
import {
  ACCOMMODATION_TYPES,
  ENQUIRY_STATUSES,
  EXTRA_SERVICES,
  HOLIDAY_TYPES,
  MEAL_PLANS,
  TRANSPORT_METHODS,
  TRAVEL_TYPES,
  VEHICLE_TYPES,
} from "../models/TailorMadeEnquiry.js";
import { SUPPORTED_LOCALES } from "../config/locales.js";

const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+\d][\d\s()-]*$|^$/, "Invalid phone number");

/**
 * Hidden "website" field that people never fill in. Bots that do are answered with a normal
 * success response but nothing is stored (see crm.service) – a validation error would teach them.
 */
export const honeypot = z.string().max(500).optional();
const MAX_DAYS_AHEAD = 3 * 365;
const daysFromNow = (d: Date) => (d.getTime() - Date.now()) / 86_400_000;
const locale = z.enum(SUPPORTED_LOCALES).optional();

/* ───────────── Bookings ───────────── */
export const bookingCreate = z
  .object({
    type: z.enum(["tour", "excursion", "vehicle", "general"]).default("general"),
    tour: optionalRef,
    excursion: optionalRef,
    vehicle: optionalRef,
    pricingVehicle: shortText(80).optional(),
    customer: z.object({
      name: shortText(120).min(2, "Please enter your name"),
      email: z.email("Please enter a valid email").max(254),
      phone: phone.optional(),
      whatsapp: phone.optional(),
      country: shortText(80).optional(),
    }),
    startDate: z.coerce.date(),
    endDate: optionalDate,
    adults: z.number().int().min(1).max(100),
    children: z.number().int().min(0).max(100).optional(),
    childrenAges: z.array(z.number().int().min(0).max(17)).max(100).optional(),
    pickupLocation: shortText(200).optional(),
    message: shortText(3000).optional(),
    locale,
    website: honeypot,
  })
  .refine((b) => (b.childrenAges?.length ?? 0) <= (b.children ?? 0), {
    message: "More ages than children",
    path: ["childrenAges"],
  })
  .refine((b) => !b.endDate || b.endDate >= b.startDate, { message: "End date must be after start date", path: ["endDate"] })
  .refine((b) => b.startDate.getTime() >= Date.now() - 24 * 3600 * 1000, {
    message: "Start date cannot be in the past",
    path: ["startDate"],
  })
  .refine((b) => daysFromNow(b.startDate) <= MAX_DAYS_AHEAD, { message: "Start date is too far in the future", path: ["startDate"] })
  .refine((b) => !b.endDate || (b.endDate.getTime() - b.startDate.getTime()) / 86_400_000 <= 365, {
    message: "Trips can be at most one year long",
    path: ["endDate"],
  });

export const bookingAdminUpdate = z
  .object({
    status: z.enum(BOOKING_STATUSES),
    driver: optionalRef,
    dispatchVehicle: optionalRef,
    dispatchOverride: z.boolean().optional(),
    totalPrice: z.number().finite().min(0).max(100000000),
    depositAmount: z.number().finite().min(0).max(100000000),
    dropLocation: shortText(200),
    pickupTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^$/),
    dropTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^$/),
    flightNumber: shortText(40),
    luggage: shortText(200),
    specialRequests: shortText(4000),
    itineraryUrl: z.union([z.literal(""), z.url().refine((value) => /^https?:\/\//.test(value), "Use an HTTP or HTTPS URL")]),
    tour: optionalRef,
    assignedTo: optionalRef,
    quotedAmount: optionalNumber,
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
    startDate: optionalDate,
    endDate: optionalDate,
    adults: z.number().int().min(1).max(100),
    children: z.number().int().min(0).max(100),
    pickupLocation: shortText(200),
    customer: z
      .object({
        name: shortText(120).min(2),
        email: z.email().max(254),
        phone: phone,
        whatsapp: phone,
        country: shortText(80),
      })
      .partial(),
  })
  .partial();

/* ───────────── Tailor-made ───────────── */
/** The public form: trip style, holiday types, stay, requirements, travellers + dates, contact. */
export const tailorMadeCreate = z
  .object({
    personal: z.object({
      firstName: shortText(80).min(1, "Name is required"),
      lastName: shortText(80).optional(),
      email: z.email("Please enter a valid email").max(254),
      phone: phone.optional(),
      whatsapp: phone.min(5, "WhatsApp number is required"),
      country: shortText(80).optional(),
    }),
    travel: z.object({
      arrivalDate: z.coerce.date(),
      departureDate: z.coerce.date(),
      flexibleDates: z.boolean().optional(),
    }),
    travelers: z.object({
      adults: z.number().int().min(1).max(100),
      children: z.number().int().min(0).max(100).optional(),
      infants: z.number().int().min(0).max(50).optional(),
      childAges: shortText(120).optional(),
    }),
    trip: z.object({
      travelType: z.enum(TRAVEL_TYPES),
      vehicleType: z.enum(VEHICLE_TYPES),
      transportMethod: z.enum(TRANSPORT_METHODS),
    }),
    interests: z.array(z.enum(HOLIDAY_TYPES)).min(1, "Choose at least one holiday type").max(HOLIDAY_TYPES.length),
    accommodation: z.enum(ACCOMMODATION_TYPES),
    mealPlan: z.enum(MEAL_PLANS).optional(),
    services: z.array(z.enum(EXTRA_SERVICES)).max(EXTRA_SERVICES.length).optional(),
    additionalRequirements: shortText(5000).optional(),
    locale,
    website: honeypot,
  })
  .refine((v) => v.travel.departureDate > v.travel.arrivalDate, {
    message: "Departure must be after arrival",
    path: ["travel", "departureDate"],
  })
  .refine((v) => v.travel.arrivalDate.getTime() >= Date.now() - 24 * 3600 * 1000, {
    message: "Arrival date cannot be in the past",
    path: ["travel", "arrivalDate"],
  })
  .refine((v) => daysFromNow(v.travel.arrivalDate) <= MAX_DAYS_AHEAD, { message: "Arrival date is too far in the future", path: ["travel", "arrivalDate"] })
  .refine((v) => (v.travel.departureDate.getTime() - v.travel.arrivalDate.getTime()) / 86_400_000 <= 365, {
    message: "Trips can be at most one year long",
    path: ["travel", "departureDate"],
  });

export const tailorMadeAdminUpdate = z
  .object({
    status: z.enum(ENQUIRY_STATUSES),
    assignedTo: optionalRef,
    quotedAmount: optionalNumber,
    personal: z.object({ firstName: shortText(80).min(1), lastName: shortText(80), email: z.email(), phone, whatsapp: phone, country: shortText(80) }).partial(),
    travel: z.object({ arrivalDate: optionalDate, departureDate: optionalDate }).partial(),
    travelers: z.object({ adults: z.number().int().min(1).max(100), children: z.number().int().min(0).max(100), infants: z.number().int().min(0).max(50), childAges: shortText(120) }).partial(),
    additionalRequirements: shortText(5000),
  })
  .partial();

/* ───────────── Contact ───────────── */
export const contactCreate = z.object({
  name: shortText(120).min(2),
  email: z.email().max(254),
  phone: phone.optional(),
  subject: shortText(200).optional(),
  message: shortText(5000).min(10, "Message must be at least 10 characters"),
  locale,
  website: honeypot,
});

export const contactAdminUpdate = z.object({ status: z.enum(["new", "read", "replied", "archived", "spam"]).optional(), starred: z.boolean().optional() });
