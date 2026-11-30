import type { Model, SortOrder } from "mongoose";
import { Booking, ContactMessage, Excursion, Review, TailorMadeEnquiry, Tour, User, Vehicle } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { assertObjectId, escapeRegex, fingerprint, generateReference, sha256, toCsv } from "../utils/helpers.js";
import type { ListQuery } from "../validations/common.js";
import { env } from "../config/env.js";
import { groupPriceFor, type GroupPrice } from "../utils/group-price.js";
import { dispatchConflicts } from "./dispatch.service.js";
import { notifyNewSubmission } from "./email/email.service.js";
import type { TourBookingEmailContext } from "./email/tour-card.js";

type AnyRecord = Record<string, unknown>;

/* ───────────────────────── Public submissions ───────────────────────── */

/** Identical submissions inside this window return the first result instead of creating duplicates. */
export const DUPLICATE_WINDOW_MS = 15 * 60 * 1000;

/**
 * HMAC key for submission fingerprints. Derived from JWT_REFRESH_SECRET rather than reusing that
 * secret directly, so one key is never used for two different purposes.
 */
const FINGERPRINT_KEY = sha256(`submission-fingerprint:${env.JWT_REFRESH_SECRET}`);

/** True when the hidden honeypot field was filled in – only bots do that. */
export function isBotSubmission(input: AnyRecord): boolean {
  return typeof input.website === "string" && input.website.trim().length > 0;
}

function withoutMeta(input: AnyRecord): AnyRecord {
  const { website: _hp, locale: _l, ...rest } = input;
  void _hp;
  void _l;
  return rest;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findRecentDuplicate(model: Model<any>, submissionHash: string) {
  return model
    .findOne({ submissionHash, createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } })
    .select("_id reference")
    .lean<{ _id: unknown; reference?: string }>();
}

/** `accountId`: the signed-in website customer, so the request shows up under their "My bookings". */
export async function createBooking(input: AnyRecord, accountId?: string) {
  if (isBotSubmission(input)) return { reference: generateReference("B"), id: "" };
  const data = { ...input };
  delete data.website;
  const submissionHash = fingerprint(withoutMeta(data), FINGERPRINT_KEY);
  const duplicate = await findRecentDuplicate(Booking, submissionHash);
  if (duplicate) return { reference: String(duplicate.reference), id: String(duplicate._id), duplicate: true };

  let itemTitle = "";
  let listPrice: { price: number; vehicle?: string; currency: string } | undefined;
  let bookingEmailContext: TourBookingEmailContext | undefined;
  const type = String(data.type ?? "general");
  const refModel: Record<string, Model<AnyRecord>> = {
    excursion: Excursion as unknown as Model<AnyRecord>,
    vehicle: Vehicle as unknown as Model<AnyRecord>,
  };
  const persons = Number(data.adults ?? 1) + Number(data.children ?? 0);
  if (type === "tour") {
    if (!data.tour) throw ApiError.badRequest("Please choose a tour", [{ path: "tour", message: "Required" }]);
    const tour = await Tour.findOne({ _id: data.tour, status: "published" })
      .select("title slug shortDescription heroMedia.url heroMedia.resourceType gallery.url gallery.resourceType durationDays durationNights groupPrices currency")
      .lean();
    if (!tour) throw ApiError.badRequest("Selected tour is not available");
    itemTitle = tour.title;
    const row = groupPriceFor(tour.groupPrices as GroupPrice[] | undefined, persons, typeof data.pricingVehicle === "string" ? data.pricingVehicle : undefined);
    if (row) listPrice = { price: row.price, vehicle: row.vehicle, currency: tour.currency ?? "USD" };
    bookingEmailContext = {
      tour: {
        title: tour.title,
        slug: tour.slug,
        shortDescription: tour.shortDescription,
        heroMedia: tour.heroMedia,
        gallery: tour.gallery,
        durationDays: tour.durationDays,
        durationNights: tour.durationNights,
      },
      locale: typeof data.locale === "string" ? data.locale : undefined,
      startDate: data.startDate instanceof Date ? data.startDate : undefined,
      endDate: data.endDate instanceof Date ? data.endDate : undefined,
      adults: Number(data.adults ?? 1),
      children: Number(data.children ?? 0),
    };
  } else if (type in refModel) {
    const id = data[type];
    if (!id) throw ApiError.badRequest(`Please choose a ${type}`, [{ path: type, message: "Required" }]);
    const item = await refModel[type].findOne({ _id: id, status: "published" }).select("title name groupPrices currency").lean();
    if (!item) throw ApiError.badRequest(`Selected ${type} is not available`);
    itemTitle = String(item.title ?? item.name ?? "");
    // Keep the selected price list row; staff can change the quote later.
    const row = groupPriceFor(item.groupPrices as GroupPrice[] | undefined, persons);
    if (row) listPrice = { price: row.price, vehicle: row.vehicle, currency: String(item.currency ?? "USD") };
  }
  for (const k of ["tour", "excursion", "vehicle"]) if (k !== type) delete data[k];

  const booking = await Booking.create({
    ...data,
    itemTitle,
    ...(listPrice && { quotedAmount: listPrice.price, currency: listPrice.currency }),
    account: accountId,
    submissionHash,
    reference: generateReference("B"),
    statusHistory: [{ status: "new", changedAt: new Date() }],
  });
  const customer = booking.customer!;
  void notifyNewSubmission(
    "booking request",
    booking.reference,
    customer.email,
    customer.name,
    [
      ["Name", customer.name],
      ["Email", customer.email],
      ["Phone", customer.phone],
      ["WhatsApp", customer.whatsapp],
      ["Country", customer.country],
      ["Booking for", itemTitle || type],
      ["Start date", booking.startDate],
      ["End date", booking.endDate],
      ["Adults", booking.adults],
      ["Children", booking.children],
      ["Children's ages", booking.childrenAges?.length ? booking.childrenAges.join(", ") : ""],
      ["Price list", listPrice ? `${listPrice.currency} ${listPrice.price}${listPrice.vehicle ? ` (${listPrice.vehicle})` : ""}` : ""],
      ["Pickup", booking.pickupLocation],
      ["Message", booking.message],
    ],
    bookingEmailContext,
  );
  return { reference: booking.reference, id: String(booking._id) };
}

export async function createTailorMadeEnquiry(input: AnyRecord) {
  if (isBotSubmission(input)) return { reference: generateReference("T"), id: "" };
  const data = { ...input };
  delete data.website;
  const submissionHash = fingerprint(withoutMeta(data), FINGERPRINT_KEY);
  const duplicate = await findRecentDuplicate(TailorMadeEnquiry, submissionHash);
  if (duplicate) return { reference: String(duplicate.reference), id: String(duplicate._id), duplicate: true };

  const travel = data.travel as { arrivalDate: Date; departureDate: Date };
  const durationDays = Math.max(1, Math.round((travel.departureDate.getTime() - travel.arrivalDate.getTime()) / 86_400_000));
  const enquiry = await TailorMadeEnquiry.create({
    ...data,
    submissionHash,
    travel: { ...(data.travel as AnyRecord), durationDays },
    reference: generateReference("T"),
    statusHistory: [{ status: "new", changedAt: new Date() }],
  });
  const p = enquiry.personal!;
  void notifyNewSubmission(
    "tailor-made tour enquiry",
    enquiry.reference,
    p.email,
    p.firstName,
    [
      ["Name", `${p.firstName} ${p.lastName ?? ""}`.trim()],
      ["Email", p.email],
      ["WhatsApp", p.whatsapp],
      ["Travelling", enquiry.trip?.travelType],
      ["Vehicle", enquiry.trip?.vehicleType],
      ["Transportation", enquiry.trip?.transportMethod],
      ["Holiday types", enquiry.interests],
      ["Accommodation", enquiry.accommodation],
      ["Meal plan", enquiry.mealPlan],
      ["Services", enquiry.services],
      ["Start", enquiry.travel?.arrivalDate],
      ["End", enquiry.travel?.departureDate],
      ["Days", durationDays],
      ["Adults", enquiry.travelers?.adults],
      ["Children", enquiry.travelers?.children],
      ["Children's ages", enquiry.travelers?.childAges],
      ["Requirements", enquiry.additionalRequirements],
    ],
  );
  return { reference: enquiry.reference, id: String(enquiry._id) };
}

export async function createContactMessage(input: AnyRecord) {
  if (isBotSubmission(input)) return { id: "" };
  const data = { ...input };
  delete data.website;
  const submissionHash = fingerprint(withoutMeta(data), FINGERPRINT_KEY);
  const duplicate = await findRecentDuplicate(ContactMessage, submissionHash);
  if (duplicate) return { id: String(duplicate._id), duplicate: true };

  const msg = await ContactMessage.create({ ...data, submissionHash });
  void notifyNewSubmission(
    "message",
    `SLTD-C-${String(msg._id).slice(-6).toUpperCase()}`,
    msg.email,
    msg.name,
    [
      ["Name", msg.name],
      ["Email", msg.email],
      ["Phone", msg.phone],
      ["Subject", msg.subject],
      ["Message", msg.message],
    ],
  );
  return { id: String(msg._id) };
}

/** Public review submission – always pending & unverified; bots and duplicates are dropped quietly. */
export async function createPublicReview(input: AnyRecord) {
  if (isBotSubmission(input)) return { id: "" };
  const data = withoutMeta(input);
  const submissionHash = fingerprint(data, FINGERPRINT_KEY);
  const duplicate = await findRecentDuplicate(Review, submissionHash);
  if (duplicate) return { id: String(duplicate._id), duplicate: true };
  if (data.tour && !(await Tour.exists({ _id: data.tour, status: "published" }))) data.tour = null;
  const review = await Review.create({ ...data, submissionHash, platform: "website", status: "pending", verified: false, date: new Date() });
  return { id: String(review._id) };
}

/* ───────────────────────── Admin CRM ───────────────────────── */

interface CrmConfig {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: Model<any>;
  label: string;
  searchFields: string[];
  populate: { path: string; select: string }[];
}

export const CRM = {
  bookings: {
    model: Booking,
    label: "Booking",
    searchFields: ["reference", "customer.name", "customer.email", "customer.phone", "itemTitle"],
    populate: [
      { path: "assignedTo", select: "name email" },
      { path: "tour", select: "title slug" },
      { path: "excursion", select: "title slug" },
      { path: "vehicle", select: "name slug" },
    ],
  },
  enquiries: {
    model: TailorMadeEnquiry,
    label: "Enquiry",
    searchFields: ["reference", "personal.firstName", "personal.lastName", "personal.email", "personal.phone"],
    populate: [
      { path: "assignedTo", select: "name email" },
      { path: "destinations", select: "name slug" },
      { path: "vehicle.vehicleRef", select: "name" },
    ],
  },
  contacts: {
    model: ContactMessage,
    label: "Message",
    searchFields: ["name", "email", "subject", "message"],
    populate: [],
  },
} satisfies Record<string, CrmConfig>;

export type CrmKind = keyof typeof CRM;

function crmFilter(cfg: CrmConfig, q: Partial<ListQuery>) {
  const filter: AnyRecord = {};
  if (q.status) filter.status = q.status;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (q.type) filter.type = q.type;
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = cfg.searchFields.map((f) => ({ [f]: rx }));
  }
  return filter;
}

function crmSort(q: Partial<ListQuery>): Record<string, SortOrder> {
  const allowed = ["createdAt", "updatedAt", "status", "startDate", "reference"];
  if (!q.sort) return { createdAt: -1 };
  const desc = q.sort.startsWith("-");
  const field = desc ? q.sort.slice(1) : q.sort;
  return allowed.includes(field) ? { [field]: desc ? -1 : 1 } : { createdAt: -1 };
}

export async function listCrm(kind: CrmKind, q: ListQuery) {
  const cfg = CRM[kind] as CrmConfig;
  const filter = crmFilter(cfg, q);
  let query = cfg.model.find(filter).sort(crmSort(q)).skip((q.page - 1) * q.limit).limit(q.limit);
  for (const p of cfg.populate) query = query.populate(p);
  const [items, total, counts] = await Promise.all([
    query.lean(),
    cfg.model.countDocuments(filter),
    cfg.model.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
  ]);
  return {
    items,
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
    statusCounts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
  };
}

export async function getCrm(kind: CrmKind, id: string) {
  assertObjectId(id);
  const cfg = CRM[kind] as CrmConfig;
  let query = cfg.model.findById(id);
  for (const p of cfg.populate) query = query.populate(p);
  query = query.populate({ path: "notes.author", select: "name" });
  const doc = await query.lean();
  if (!doc) throw ApiError.notFound(`${cfg.label} not found`);
  return doc;
}

export async function updateCrm(kind: CrmKind, id: string, patch: AnyRecord, userId?: string) {
  assertObjectId(id);
  const cfg = CRM[kind] as CrmConfig;
  const doc = await cfg.model.findById(id);
  if (!doc) throw ApiError.notFound(`${cfg.label} not found`);
  if (patch.assignedTo) {
    const user = await User.exists({ _id: patch.assignedTo, status: "active" });
    if (!user) throw ApiError.badRequest("Assigned user not found");
  }
  const before = doc.get("status");
  if (kind === "enquiries") {
    if (doc.get("convertedBooking") && ["personal", "travel", "travelers", "additionalRequirements"].some((key) => key in patch)) throw ApiError.conflict("Edit the linked booking after conversion");
    for (const field of ["personal", "travel", "travelers"]) if (patch[field]) patch[field] = { ...(doc.get(field)?.toObject?.() ?? doc.get(field)), ...patch[field] };
    const travel = patch.travel ?? doc.get("travel");
    if (travel?.arrivalDate && travel?.departureDate && new Date(travel.departureDate) < new Date(travel.arrivalDate)) throw ApiError.badRequest("Departure must be on or after arrival");
  }
  if (patch.customer && typeof patch.customer === "object") {
    patch = { ...patch, customer: { ...(doc.get("customer")?.toObject?.() ?? doc.get("customer")), ...(patch.customer as AnyRecord) } };
  }
  if (kind === "bookings") {
    const start = patch.startDate ?? doc.get("startDate");
    const end = patch.endDate ?? doc.get("endDate") ?? start;
    if (start && end && new Date(end) < new Date(start)) throw ApiError.badRequest("End date must be on or after start date");
    const total = patch.totalPrice ?? doc.get("totalPrice") ?? patch.quotedAmount ?? doc.get("quotedAmount") ?? 0;
    const deposit = patch.depositAmount ?? doc.get("depositAmount") ?? 0;
    const paid = (doc.get("payments") ?? []).reduce((sum: number, payment: { amount: number }) => sum + payment.amount, 0);
    const effectiveStatus = patch.status ?? doc.get("status");
    if (effectiveStatus === "fully_paid" && (!(total > 0) || paid + 0.005 < total)) throw ApiError.badRequest("Record all payments before marking fully paid");
    if (effectiveStatus === "deposit_paid" && (!(deposit > 0) || paid + 0.005 < deposit)) throw ApiError.badRequest("Record the required deposit before marking deposit paid");
    if (deposit > total) throw ApiError.badRequest("Deposit cannot exceed total price");
    if (patch.currency && patch.currency !== doc.get("currency") && doc.get("payments")?.length) throw ApiError.conflict("Currency cannot change after payments have been recorded");
    if (patch.driver) {
      const { Driver } = await import("../models/Driver.js");
      if (!await Driver.exists({ _id: patch.driver, active: true })) throw ApiError.badRequest("Choose an active driver");
    }
    if (patch.dispatchVehicle && !await Vehicle.exists({ _id: patch.dispatchVehicle })) throw ApiError.badRequest("Vehicle not found");
    if (patch.tour && !await Tour.exists({ _id: patch.tour })) throw ApiError.badRequest("Tour not found");
    if (["driver", "dispatchVehicle", "startDate", "endDate", "status"].some(key => key in patch)) {
      const conflicts = await dispatchConflicts(id, { ...doc.toObject(), ...patch });
      if (conflicts.length && patch.dispatchOverride !== true) throw ApiError.conflict(`Dispatch override confirmation required: overlaps ${conflicts.map((row: any) => row.reference).filter(Boolean).join(", ")}`);
    }
  }
  delete patch.dispatchOverride;
  doc.set(patch);
  if (patch.status && patch.status !== before && doc.schema.path("statusHistory")) {
    doc.get("statusHistory").push({ status: patch.status, changedBy: userId, changedAt: new Date() });
  }
  await doc.save();
  return { before, after: doc.toObject() as AnyRecord };
}

export async function addCrmNote(kind: CrmKind, id: string, text: string, user: { id: string; name: string }) {
  assertObjectId(id);
  const cfg = CRM[kind] as CrmConfig;
  const doc = await cfg.model.findByIdAndUpdate(
    id,
    { $push: { notes: { text, author: user.id, authorName: user.name, createdAt: new Date() } } },
    { returnDocument: "after" },
  ).lean();
  if (!doc) throw ApiError.notFound(`${cfg.label} not found`);
  return doc;
}

export async function deleteCrmNote(kind: CrmKind, id: string, noteId: string) {
  assertObjectId(id);
  assertObjectId(noteId, "note id");
  const cfg = CRM[kind] as CrmConfig;
  const doc = await cfg.model.findByIdAndUpdate(id, { $pull: { notes: { _id: noteId } } }, { returnDocument: "after" }).lean();
  if (!doc) throw ApiError.notFound(`${cfg.label} not found`);
  return doc;
}

export async function deleteCrm(kind: CrmKind, id: string) {
  assertObjectId(id);
  const cfg = CRM[kind] as CrmConfig;
  const doc = await cfg.model.findByIdAndDelete(id).lean();
  if (!doc) throw ApiError.notFound(`${cfg.label} not found`);
  return doc as AnyRecord;
}

const EXPORT_COLUMNS: Record<CrmKind, { key: string; label: string }[]> = {
  bookings: [
    { key: "reference", label: "Reference" },
    { key: "createdAt", label: "Received" },
    { key: "status", label: "Status" },
    { key: "type", label: "Type" },
    { key: "itemTitle", label: "Item" },
    { key: "customer.name", label: "Name" },
    { key: "customer.email", label: "Email" },
    { key: "customer.phone", label: "Phone" },
    { key: "customer.whatsapp", label: "WhatsApp" },
    { key: "customer.country", label: "Country" },
    { key: "startDate", label: "Start" },
    { key: "endDate", label: "End" },
    { key: "adults", label: "Adults" },
    { key: "children", label: "Children" },
    { key: "childrenAges", label: "Children's ages" },
    { key: "pickupLocation", label: "Pickup" },
    { key: "quotedAmount", label: "Quoted" },
    { key: "currency", label: "Currency" },
    { key: "assignedTo.name", label: "Assigned to" },
    { key: "message", label: "Message" },
  ],
  enquiries: [
    { key: "reference", label: "Reference" },
    { key: "createdAt", label: "Received" },
    { key: "status", label: "Status" },
    { key: "personal.firstName", label: "Name" },
    { key: "personal.lastName", label: "Last name" },
    { key: "personal.email", label: "Email" },
    { key: "personal.whatsapp", label: "WhatsApp" },
    { key: "personal.phone", label: "Phone" },
    { key: "travel.arrivalDate", label: "Start" },
    { key: "travel.departureDate", label: "End" },
    { key: "travel.durationDays", label: "Days" },
    { key: "travelers.adults", label: "Adults" },
    { key: "travelers.children", label: "Children" },
    { key: "trip.travelType", label: "Travelling" },
    { key: "trip.vehicleType", label: "Vehicle" },
    { key: "trip.transportMethod", label: "Transportation" },
    { key: "interests", label: "Holiday types" },
    { key: "accommodation", label: "Accommodation" },
    { key: "mealPlan", label: "Meal plan" },
    { key: "services", label: "Services" },
    { key: "assignedTo.name", label: "Assigned to" },
    { key: "additionalRequirements", label: "Requirements" },
  ],
  contacts: [
    { key: "createdAt", label: "Received" },
    { key: "status", label: "Status" },
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "phone", label: "Phone" },
    { key: "subject", label: "Subject" },
    { key: "message", label: "Message" },
  ],
};

export async function exportCrm(kind: CrmKind, q: Partial<ListQuery>) {
  const cfg = CRM[kind] as CrmConfig;
  const rows = await cfg.model
    .find(crmFilter(cfg, q))
    .sort({ createdAt: -1 })
    .limit(10_000)
    .populate({ path: "assignedTo", select: "name", strictPopulate: false })
    .lean();
  return toCsv(rows as AnyRecord[], EXPORT_COLUMNS[kind]);
}
