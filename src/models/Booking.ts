import { Schema, model } from "mongoose";

export const BOOKING_STATUSES = ["new", "contacted", "quoted", "confirmed", "deposit_paid", "fully_paid", "completed", "cancelled", "no_show", "pending"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const noteSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    author: { type: Schema.Types.ObjectId, ref: "User" },
    authorName: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

export const statusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User" },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const bookingSchema = new Schema(
  {
    reference: { type: String, required: true, unique: true },
    type: { type: String, enum: ["tour", "excursion", "vehicle", "general"], default: "general", index: true },
    tour: { type: Schema.Types.ObjectId, ref: "Tour" },
    excursion: { type: Schema.Types.ObjectId, ref: "Excursion" },
    vehicle: { type: Schema.Types.ObjectId, ref: "Vehicle" },
    pricingVehicle: { type: String, trim: true, maxlength: 80 },
    driver: { type: Schema.Types.ObjectId, ref: "Driver" },
    dispatchVehicle: { type: Schema.Types.ObjectId, ref: "Vehicle" },
    sourceEnquiry: { type: Schema.Types.ObjectId, ref: "TailorMadeEnquiry", unique: true, sparse: true },
    totalPrice: { type: Number, min: 0 },
    depositAmount: { type: Number, min: 0, default: 0 },
    payments: { type: [{ key: { type: String, required: true }, kind: { type: String, enum: ["payment", "refund", "void"], default: "payment" }, originalKey: String, reason: { type: String, maxlength: 1000 }, date: { type: Date, required: true }, amount: { type: Number, required: true, min: -100000000 }, method: { type: String, enum: ["cash", "bank", "card", "online"], required: true }, reference: { type: String, maxlength: 120 }, note: { type: String, maxlength: 1000 }, author: { type: Schema.Types.ObjectId, ref: "User" } }], default: [] },
    quoteSnapshot: Schema.Types.Mixed,
    crmMigration: Schema.Types.Mixed,
    dropLocation: { type: String, maxlength: 200 },
    pickupTime: { type: String, maxlength: 5 },
    dropTime: { type: String, maxlength: 5 },
    flightNumber: { type: String, maxlength: 40 },
    luggage: { type: String, maxlength: 200 },
    specialRequests: { type: String, maxlength: 4000 },
    itineraryUrl: { type: String, maxlength: 2048 },
    itemTitle: { type: String, trim: true, default: "" },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true, lowercase: true },
      phone: { type: String, trim: true, default: "" },
      whatsapp: { type: String, trim: true, default: "" },
      country: { type: String, trim: true, default: "" },
    },
    /** Website account that submitted the request while signed in (guests: unset). Drives "My bookings". */
    account: { type: Schema.Types.ObjectId, ref: "Customer", index: true },
    startDate: Date,
    endDate: Date,
    adults: { type: Number, min: 1, default: 1 },
    children: { type: Number, min: 0, default: 0 },
    /** Age of each child, in years (one entry per child). */
    childrenAges: { type: [Number], default: [] },
    pickupLocation: { type: String, trim: true, default: "" },
    message: { type: String, trim: true, default: "" },
    status: { type: String, enum: BOOKING_STATUSES, default: "new", index: true },
    quotedAmount: Number,
    currency: { type: String, default: "USD" },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", index: true },
    notes: { type: [noteSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },
    locale: { type: String, default: "en" },
    /** Fingerprint of the public submission – repeated identical submissions are not stored twice. */
    submissionHash: { type: String, select: false },
    source: { type: String, default: "website" },
  },
  { timestamps: true, optimisticConcurrency: true },
);

bookingSchema.index({ createdAt: -1 });
bookingSchema.index({ submissionHash: 1, createdAt: -1 });
bookingSchema.index({ "customer.email": 1 });

export const Booking = model("Booking", bookingSchema);
