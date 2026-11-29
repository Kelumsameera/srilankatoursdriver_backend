import { z } from "zod";
import { mediaAsset, objectId, optionalRef, shortText } from "./common.js";
import { PAYMENT_METHODS } from "../utils/crm-finance.js";
export const paymentBody = z.object({
  key: z.uuid(),
  date: z.coerce.date(),
  amount: z.number().finite().positive().max(100000000).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001, "Use at most two decimal places"),
  method: z.enum(PAYMENT_METHODS),
  reference: shortText(120).optional(),
  note: shortText(1000).optional(),
});
export const driverCreate = z.object({
  name: shortText(120).min(2),
  phone: shortText(30).optional(),
  whatsapp: shortText(30).optional(),
  languages: z.array(shortText(60)).max(30).optional(),
  licenseNumber: shortText(80).optional(),
  photo: mediaAsset,
  active: z.boolean().optional(),
});
export const quoteBody = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  items: z
    .array(
      z.object({
        description: shortText(300).min(1),
        quantity: z.number().finite().positive().max(10000),
        unitPrice: z.number().finite().min(0).max(100000000),
      }),
    )
    .min(1)
    .max(100),
  discount: z.number().finite().min(0).max(100000000).default(0),
  validUntil: z.coerce.date(),
  notes: shortText(4000).default(""),
});
export const conversionBody = z.object({
  name: shortText(120).min(2),
  email: z.email(),
  phone: shortText(30).optional(),
  requirements: shortText(5000).optional(),
});
export const replyBody = z.object({
  key: z.uuid(),
  message: shortText(10000).min(1),
});
export const customerProfileBody = z.object({
  name: shortText(120).min(2).optional(),
  phone: shortText(30).optional(),
  whatsapp: shortText(30).optional(),
  country: shortText(80).optional(),
  tags: z.array(shortText(40)).max(40).optional(),
  crmNotes: shortText(10000).optional(),
});
export const customerMergeBody = z
  .object({ source: objectId, target: objectId })
  .refine(
    (value) => value.source !== value.target,
    "Choose two different customers",
  );
export const notificationBody = z.object({
  keys: z
    .array(
      z.string().regex(/^(bookings|enquiries|contacts|reviews):[a-f0-9]{24}$/),
    )
    .min(1)
    .max(200),
  read: z.boolean(),
});
export const calendarQuery = z
  .object({ from: z.coerce.date(), to: z.coerce.date() })
  .refine(
    (value) =>
      value.to >= value.from &&
      value.to.getTime() - value.from.getTime() <= 100 * 86400000,
    "Use a range of at most 100 days",
  );
export const searchQuery = z.object({ search: shortText(120).min(2) });
export const emptyBody = z.object({}).strict();
export const routeId = z.object({ id: objectId });
export const bookingLink = z.object({ driver: optionalRef });
