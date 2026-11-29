import { Booking } from "../models/Booking.js";
import { TailorMadeEnquiry } from "../models/TailorMadeEnquiry.js";
import { ContactMessage } from "../models/ContactMessage.js";
import { ChatConversation } from "../models/ChatConversation.js";
import { hasPermission } from "../config/permissions.js";
interface Metadata { email: string; phone?: string | null; whatsapp?: string | null; country?: string | null; tags?: string[]; crmNotes?: string | null; aliases?: string[]; crmProfileUpdatedAt?: Date | null; }
export function resolveCrmMetadata<T extends Metadata>(account: T, guest?: Metadata | null) {
  return { ...account, ...(guest && !account.crmProfileUpdatedAt ? { phone: account.phone || guest.phone, whatsapp: account.whatsapp || guest.whatsapp, country: account.country || guest.country, tags: [...new Set([...(account.tags ?? []), ...(guest.tags ?? [])])], crmNotes: account.crmNotes ?? guest.crmNotes } : {}), aliases: [...new Set([...(account.aliases ?? []), ...(guest?.aliases ?? [])])] };
}
export async function loadCrmHistory(
  permissions: string[],
  emails: string[],
  accountId?: string,
  phone?: string,
) {
  const bookings = hasPermission(permissions, "bookings:read")
    ? await Booking.find({
        $or: [
          ...(accountId ? [{ account: accountId }] : []),
          { "customer.email": { $in: emails } },
          ...(phone ? [{ "customer.phone": phone }] : []),
        ],
      })
        .select(
          "reference createdAt startDate status currency totalPrice quotedAmount payments customer",
        )
        .lean()
    : [];
  const enquiries = hasPermission(permissions, "enquiries:read")
    ? await TailorMadeEnquiry.find({ "personal.email": { $in: emails } })
        .select("reference createdAt status")
        .lean()
    : [];
  const messages = hasPermission(permissions, "contacts:read")
    ? await ContactMessage.find({ email: { $in: emails } })
        .select("subject createdAt status")
        .lean()
    : [];
  const chats = hasPermission(permissions, "bookings:read")
    ? await ChatConversation.find({
        $or: [
          ...(accountId ? [{ customerId: accountId }] : []),
          { "contact.email": { $in: emails } },
          ...(phone ? [{ "contact.phone": phone }] : []),
        ],
      })
        .select("createdAt leadStatus")
        .lean()
    : [];
  const payments = bookings.flatMap((booking) =>
    (booking.payments ?? []).map((payment) => ({
      ...payment,
      currency: booking.currency,
      booking: booking._id,
      reference: booking.reference,
    })),
  );
  const lifetimeValue: Record<string, number> = {};
  for (const payment of payments)
    lifetimeValue[payment.currency] =
      Math.round(
        ((lifetimeValue[payment.currency] ?? 0) + payment.amount) * 100,
      ) / 100;
  return { bookings, enquiries, messages, chats, payments, lifetimeValue };
}
