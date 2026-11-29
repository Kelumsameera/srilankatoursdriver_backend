import { Router, type Request } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { requirePermission as can } from "../../middleware/authenticate.js";
import { validate } from "../../middleware/validate.js";
import { Booking } from "../../models/Booking.js";
import { TailorMadeEnquiry } from "../../models/TailorMadeEnquiry.js";
import { ContactMessage } from "../../models/ContactMessage.js";
import { Customer } from "../../models/Customer.js";
import { ChatConversation } from "../../models/ChatConversation.js";
import { Review } from "../../models/Review.js";
import { Driver } from "../../models/Driver.js";
import { NotificationRead } from "../../models/NotificationRead.js";
import { RESOURCES } from "../../config/resources.js";
import { hasPermission } from "../../config/permissions.js";
import { crudRouter } from "./crudRouter.js";
import * as v from "../../validations/crm-workspace.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, created } from "../../utils/response.js";
import {
  escapeHtml,
  escapeRegex,
  generateReference,
} from "../../utils/helpers.js";
import { paymentSummary, quoteSummary } from "../../utils/crm-finance.js";
import { sendMail } from "../../services/email/index.js";
import { logActivity } from "../../services/activity.service.js";
import { supportsTransactions } from "../../config/db.js";
import { loadCrmHistory, resolveCrmMetadata } from "../../services/crm-profile.service.js";
import { CrmContact } from "../../models/CrmContact.js";
import { businessDayKey, quoteExpired } from "../../utils/business-date.js";

export const crmWorkspace = Router();
const id = validate({ params: v.routeId });
const body = <T>(req: Request) => req.validated?.body as T;
const audit = (req: Request, entity: string, summary: string) =>
  logActivity(req, {
    action: "update",
    entity,
    entityId: String(req.params.id ?? ""),
    summary,
  });
const activeTrip = { $nin: ["cancelled", "no_show", "completed"] as const };
const notificationSources = [
  {
    kind: "bookings",
    model: Booking,
    permission: "bookings:read",
    path: "/admin/bookings/",
    title: "New booking",
  },
  {
    kind: "enquiries",
    model: TailorMadeEnquiry,
    permission: "enquiries:read",
    path: "/admin/tailor-made/",
    title: "New enquiry",
  },
  {
    kind: "contacts",
    model: ContactMessage,
    permission: "contacts:read",
    path: "/admin/messages/",
    title: "New message",
  },
  {
    kind: "reviews",
    model: Review,
    permission: "reviews:read",
    path: "/admin/content/reviews/",
    title: "New review",
  },
] as const;

crmWorkspace.use(
  "/drivers",
  crudRouter({
    name: "driver",
    label: "Driver",
    model: Driver,
    permission: "bookings",
    createSchema: v.driverCreate,
    updateSchema: v.driverCreate.partial(),
    searchFields: ["name", "phone", "licenseNumber"],
    defaultSort: { name: 1 },
    cacheTags: [],
    beforeDelete: async (record) => {
      if (await Booking.exists({ driver: String(record._id) })) throw ApiError.conflict("This driver is referenced by a booking. Mark the driver inactive instead.");
    },
  }),
);

crmWorkspace.get(
  "/workspace/search",
  validate({ query: v.searchQuery }),
  async (req, res) => {
    const search = (req.validated?.query as z.infer<typeof v.searchQuery>)
      .search;
    const rx = new RegExp(escapeRegex(search), "i");
    const resources = [
      "tours",
      "destinations",
      "excursions",
      "vehicles",
      "blog",
      "reviews",
      "faqs",
      "gallery",
    ] as const;
    const results: {
      module: string;
      label: string;
      status: string;
      href: string;
    }[] = [];
    for (const key of resources) {
      const cfg = RESOURCES[key];
      if (!hasPermission(req.user!.permissions, `${cfg.permission}:read`))
        continue;
      const docs = await cfg.model.collection
        .find({ $or: cfg.searchFields.map((field) => ({ [field]: rx })) })
        .project({ title: 1, name: 1, guestName: 1, question: 1, status: 1 })
        .limit(5)
        .toArray();
      results.push(
        ...docs.map((doc) => ({
          module: key,
          label: String(
            doc.title || doc.name || doc.guestName || doc.question || key,
          ),
          status: String(doc.status || ""),
          href: `/admin/content/${key}/${doc._id}`,
        })),
      );
    }
    const { Page } = await import("../../models/Page.js");
    if (hasPermission(req.user!.permissions, "pages:read")) {
      const pages = await Page.find({ $or: [{ title: rx }, { slug: rx }] })
        .limit(5)
        .select("title slug status")
        .lean();
      results.push(
        ...pages.map((page) => ({
          module: "pages",
          label: page.title,
          status: String(page.status),
          href: `/admin/pages/${page.slug}`,
        })),
      );
    }
    const crm = [
      {
        module: "bookings",
        permission: "bookings:read",
        model: Booking,
        fields: ["reference", "customer.name", "customer.email"],
        path: "/admin/bookings/",
      },
      {
        module: "enquiries",
        permission: "enquiries:read",
        model: TailorMadeEnquiry,
        fields: ["reference", "personal.firstName", "personal.email"],
        path: "/admin/tailor-made/",
      },
      {
        module: "messages",
        permission: "contacts:read",
        model: ContactMessage,
        fields: ["subject", "name", "email"],
        path: "/admin/messages/",
      },
      {
        module: "customers",
        permission: "customers:read",
        model: Customer,
        fields: ["name", "email", "phone"],
        path: "/admin/customers/",
      },
      {
        module: "chats",
        permission: "bookings:read",
        model: ChatConversation,
        fields: ["contact.name", "contact.email", "messages.text"],
        path: "/admin/chats/",
      },
      {
        module: "drivers",
        permission: "bookings:read",
        model: Driver,
        fields: ["name", "phone"],
        path: "/admin/content/drivers/",
      },
    ];
    for (const source of crm) {
      if (!hasPermission(req.user!.permissions, source.permission)) continue;
      const docs = await source.model.collection
        .find({ $or: source.fields.map((field) => ({ [field]: rx })) })
        .project({ reference: 1, subject: 1, name: 1, email: 1, status: 1 })
        .limit(5)
        .toArray();
      results.push(
        ...docs.map((doc) => ({
          module: source.module,
          label: String(
            doc.reference ||
              doc.subject ||
              doc.name ||
              doc.email ||
              "Conversation",
          ),
          status: String(doc.status || ""),
          href: `${source.path}${doc._id}`,
        })),
      );
    }
    return ok(res, results);
  },
);

crmWorkspace.get("/notifications", async (req, res) => {
  const reads = new Set(
    (
      await NotificationRead.find({ user: req.user!.id }).select("key").lean()
    ).map((row) => row.key),
  );
  const items = [];
  for (const source of notificationSources) {
    if (!hasPermission(req.user!.permissions, source.permission)) continue;
    const rows = await source.model.collection
      .find({ createdAt: { $gte: new Date(Date.now() - 30 * 86400000) } })
      .sort({ createdAt: -1 })
      .limit(50)
      .project({
        reference: 1,
        name: 1,
        subject: 1,
        guestName: 1,
        createdAt: 1,
        status: 1,
      })
      .toArray();
    items.push(
      ...rows.map((row) => ({
        key: `${source.kind}:${row._id}`,
        title: source.title,
        label: String(
          row.reference ||
            row.subject ||
            row.name ||
            row.guestName ||
            source.title,
        ),
        href: `${source.path}${row._id}`,
        createdAt: row.createdAt,
        read: reads.has(`${source.kind}:${row._id}`),
      })),
    );
  }
  return ok(
    res,
    items.sort(
      (a, b) =>
        new Date(String(b.createdAt)).getTime() -
        new Date(String(a.createdAt)).getTime(),
    ),
  );
});
crmWorkspace.patch(
  "/notifications/read",
  validate({ body: v.notificationBody }),
  async (req, res) => {
    const input = body<z.infer<typeof v.notificationBody>>(req);
    for (const key of input.keys) {
      const source = notificationSources.find((item) =>
        key.startsWith(`${item.kind}:`),
      )!;
      if (!hasPermission(req.user!.permissions, source.permission))
        throw ApiError.forbidden("Notification permission required");
    }
    if (input.read)
      await NotificationRead.bulkWrite(
        input.keys.map((key) => ({
          updateOne: {
            filter: { user: req.user!.id, key },
            update: { $setOnInsert: { readAt: new Date() } },
            upsert: true,
          },
        })),
      );
    else
      await NotificationRead.deleteMany({
        user: req.user!.id,
        key: { $in: input.keys },
      });
    return ok(res, { updated: input.keys.length });
  },
);

crmWorkspace.get(
  "/bookings/calendar",
  can("bookings:read"),
  validate({ query: v.calendarQuery }),
  async (req, res) => {
    const { from, to } = req.validated?.query as z.infer<
      typeof v.calendarQuery
    >;
    const rows = await Booking.find({
      startDate: { $lte: to },
      $or: [
        { endDate: { $gte: from } },
        { endDate: null, startDate: { $gte: from } },
      ],
    })
      .sort({ startDate: 1 })
      .limit(500)
      .select(
        "reference customer.name itemTitle status startDate endDate driver dispatchVehicle",
      )
      .populate("driver", "name")
      .populate("dispatchVehicle", "name")
      .lean();
    return ok(res, rows);
  },
);
crmWorkspace.get(
  "/workspace/metrics",
  can("bookings:read"),
  async (_req, res) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) =>
      parts.find((item) => item.type === type)!.value;
    const today = new Date(
      `${part("year")}-${part("month")}-${part("day")}T00:00:00+05:30`,
    );
    const month = new Date(
      `${part("year")}-${part("month")}-01T00:00:00+05:30`,
    );
    const end = new Date(today.getTime() + 86400000);
    const [revenue, depositsPending, pickups, drivers] = await Promise.all([
      Booking.aggregate([
        { $unwind: "$payments" },
        { $match: { "payments.date": { $gte: month, $lte: new Date() } } },
        { $group: { _id: "$currency", amount: { $sum: "$payments.amount" } } },
      ]),
      Booking.countDocuments({
        status: activeTrip,
        $expr: {
          $gt: [
            { $ifNull: ["$depositAmount", 0] },
            { $sum: "$payments.amount" },
          ],
        },
      }),
      Booking.find({ status: activeTrip, startDate: { $gte: today, $lt: end } })
        .select(
          "reference customer.name pickupLocation pickupTime driver dispatchVehicle",
        )
        .populate("driver", "name")
        .lean(),
      Booking.distinct("driver", {
        driver: { $ne: null },
        status: activeTrip,
        startDate: { $lt: end },
        $or: [
          { endDate: { $gte: today } },
          { endDate: null, startDate: { $gte: today } },
        ],
      }),
    ]);
    return ok(res, {
      revenue,
      depositsPending,
      pickups,
      driversOnDuty: drivers.length,
    });
  },
);
crmWorkspace.get(
  "/bookings/:id/operations",
  can("bookings:read"),
  id,
  async (req, res) => {
    const booking = await Booking.findById(req.params.id).lean();
    if (!booking) throw ApiError.notFound("Booking not found");
    const vehicle = booking.dispatchVehicle ?? booking.vehicle;
    const assignments = [
      ...(booking.driver ? [{ driver: booking.driver }] : []),
      ...(vehicle ? [{ dispatchVehicle: vehicle }, { vehicle }] : []),
    ];
    const conflicts =
      assignments.length && booking.startDate
        ? await Booking.find({
            _id: { $ne: booking._id },
            status: activeTrip,
            $and: [
              { $or: assignments },
              { startDate: { $lte: booking.endDate ?? booking.startDate } },
              {
                $or: [
                  { endDate: { $gte: booking.startDate } },
                  { endDate: null, startDate: { $gte: booking.startDate } },
                ],
              },
            ],
          })
            .limit(50)
            .select("reference startDate endDate driver dispatchVehicle")
            .lean()
        : [];
    return ok(res, {
      booking: { ...booking, dispatchVehicle: vehicle },
      conflicts,
      finance: paymentSummary(
        booking.totalPrice ?? booking.quotedAmount ?? 0,
        booking.depositAmount ?? 0,
        booking.payments ?? [],
      ),
    });
  },
);
crmWorkspace.post(
  "/bookings/:id/payments",
  can("bookings:update"),
  id,
  validate({
    body: v.paymentBody.extend({ currency: z.string().regex(/^[A-Z]{3}$/) }),
  }),
  async (req, res) => {
    const input = body<z.infer<typeof v.paymentBody> & { currency: string }>(
      req,
    );
    const { currency, ...payment } = input;
    if (payment.date.toISOString().slice(0, 10) > businessDayKey())
      throw ApiError.badRequest("Payment date cannot be in the future");
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, currency, "payments.key": { $ne: payment.key } },
      {
        $push: { payments: { ...payment, author: req.user!.id } },
        $inc: { __v: 1 },
      },
      { returnDocument: "after", runValidators: true },
    );
    if (!booking) {
      const current = await Booking.findById(req.params.id).lean();
      if (current?.payments?.some((item) => item.key === payment.key))
        return ok(res, current, "Payment already recorded");
      throw ApiError.conflict(
        "Booking changed or currency does not match; reload before recording payment",
      );
    }
    await audit(
      req,
      "booking",
      `Recorded payment ${payment.amount} ${currency}`,
    );
    return created(res, booking);
  },
);

crmWorkspace.put(
  "/tailor-made-enquiries/:id/quote",
  can("enquiries:update"),
  id,
  validate({ body: v.quoteBody }),
  async (req, res) => {
    const input = body<z.infer<typeof v.quoteBody>>(req);
    let total: number;
    try {
      total = quoteSummary(input.items, input.discount).total;
    } catch {
      throw ApiError.badRequest("Discount cannot exceed quote subtotal");
    }
    const doc = await TailorMadeEnquiry.findOneAndUpdate(
      { _id: req.params.id, convertedBooking: null },
      { $set: { quote: { ...input, total }, quotedAmount: total } },
      { returnDocument: "after", runValidators: true },
    );
    if (!doc)
      throw ApiError.conflict(
        "Enquiry missing or already converted; edit the booking instead",
      );
    await audit(req, "tailorMadeEnquiry", "Saved itemised quote");
    return ok(res, doc);
  },
);
crmWorkspace.post(
  "/tailor-made-enquiries/:id/quote/send",
  can("enquiries:update"),
  id,
  validate({ body: v.emptyBody }),
  async (req, res) => {
    const doc = await TailorMadeEnquiry.findOneAndUpdate(
      {
        _id: req.params.id,
        "quote.items.0": { $exists: true },
        "quote.sentAt": null,
      },
      { $set: { "quote.sentAt": new Date() } },
      { returnDocument: "after" },
    );
    if (!doc?.quote?.items?.length)
      throw ApiError.conflict(
        "Save a new quote first. This quote may already have been sent.",
      );
    const quote = doc.quote;
    if (quote.validUntil && quoteExpired(quote.validUntil)) {
      await TailorMadeEnquiry.updateOne(
        { _id: doc._id },
        { $unset: { "quote.sentAt": 1 } },
      );
      throw ApiError.badRequest("Quote has expired");
    }
    const text = [
      `Quote ${doc.reference}`,
      ...quote.items.map(
        (item) => `${item.description}: ${item.quantity} × ${item.unitPrice}`,
      ),
      `Discount: ${quote.discount}`,
      `Total: ${quote.currency} ${quote.total}`,
      `Valid until: ${quote.validUntil?.toISOString().slice(0, 10)}`,
      quote.notes ?? "",
    ].join("\n");
    const sent = await sendMail({
      to: doc.personal!.email,
      subject: `Your tour quote ${doc.reference}`,
      text,
      html: `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</div>`,
    });
    if (!sent)
      throw new ApiError(
        502,
        "Email acceptance was not confirmed. Check delivery before sending a revised quote.",
      );
    await audit(req, "tailorMadeEnquiry", "Sent quote email");
    return ok(res, { sent: true });
  },
);

crmWorkspace.post(
  "/tailor-made-enquiries/:id/convert",
  can("enquiries:update", "bookings:create"),
  id,
  validate({ body: v.emptyBody }),
  async (req, res) => {
    const source = await TailorMadeEnquiry.findById(req.params.id).lean();
    if (!source) throw ApiError.notFound("Enquiry not found");
    if (!source.personal?.email || !source.travel?.arrivalDate)
      throw ApiError.badRequest(
        "Customer email and travel dates are required before conversion",
      );
    let booking = await Booking.findOne({ sourceEnquiry: source._id });
    if (!booking) {
      try {
        booking = await Booking.create({
          sourceEnquiry: source._id,
          reference: generateReference("B"),
          type: "general",
          customer: {
            name: [source.personal.firstName, source.personal.lastName]
              .filter(Boolean)
              .join(" "),
            email: source.personal.email,
            phone: source.personal.phone,
            whatsapp: source.personal.whatsapp,
            country: source.personal.country,
          },
          startDate: source.travel.arrivalDate,
          endDate: source.travel.departureDate,
          adults: source.travelers?.adults ?? 2,
          children: source.travelers?.children ?? 0,
          specialRequests: [source.additionalRequirements, source.travelers?.childAges ? `Children's ages: ${source.travelers.childAges}` : "", source.travelers?.infants ? `Infants: ${source.travelers.infants}` : ""].filter(Boolean).join("\n"),
          quoteSnapshot: source.quote,
          totalPrice: source.quote?.total ?? source.quotedAmount,
          quotedAmount: source.quote?.total ?? source.quotedAmount,
          currency: source.quote?.currency ?? "USD",
          status: source.quote?.items?.length || source.quotedAmount != null ? "quoted" : "new",
          source: "enquiry",
          locale: source.locale,
        });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        booking = await Booking.findOne({ sourceEnquiry: source._id });
      }
    }
    if (!booking)
      throw ApiError.conflict("Conversion is in progress; reload and retry");
    await TailorMadeEnquiry.updateOne(
      { _id: source._id },
      { $set: { convertedBooking: booking._id } },
    );
    await audit(
      req,
      "tailorMadeEnquiry",
      `Linked booking ${booking.reference}`,
    );
    return ok(res, { id: String(booking._id), reference: booking.reference });
  },
);

for (const kind of ["contact", "chat"] as const) {
  crmWorkspace.post(
    `/${kind === "contact" ? "contact-messages" : "chats"}/:id/convert`,
    can(
      kind === "contact" ? "contacts:update" : "bookings:update",
      "enquiries:create",
    ),
    id,
    validate({ body: v.conversionBody }),
    async (req, res) => {
      const input = body<z.infer<typeof v.conversionBody>>(req);
      const source =
        kind === "contact"
          ? await ContactMessage.findById(req.params.id).lean()
          : await ChatConversation.findById(req.params.id).lean();
      if (!source) throw ApiError.notFound("Source record not found");
      const field = kind === "contact" ? "sourceContact" : "sourceChat";
      const filter = { [field]: source._id };
      let enquiry = await TailorMadeEnquiry.findOne(filter);
      if (!enquiry) {
        const requirements =
          kind === "contact"
            ? String((source as { message?: string }).message ?? "")
            : (
                (source as { messages?: { role: string; text: string }[] })
                  .messages ?? []
              )
                .map((item) => `${item.role}: ${item.text}`)
                .join("\n");
        try {
          enquiry = await TailorMadeEnquiry.create({
            ...filter,
            reference: generateReference("T"),
            personal: {
              firstName: input.name,
              email: input.email,
              phone: input.phone,
            },
            additionalRequirements: [input.requirements, requirements]
              .filter(Boolean)
              .join("\n")
              .slice(0, 5000),
            status: "new",
          });
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
          enquiry = await TailorMadeEnquiry.findOne(filter);
        }
      }
      if (!enquiry)
        throw ApiError.conflict("Conversion in progress; reload and retry");
      if (kind === "contact")
        await ContactMessage.updateOne(
          { _id: source._id },
          { $set: { convertedEnquiry: enquiry._id } },
        );
      else {
        const customer = await Customer.findOne({
          mergedInto: null,
          $or: [{ email: input.email.toLowerCase() }, ...(input.phone ? [{ phone: input.phone }] : [])],
        })
          .select("_id")
          .lean();
        await ChatConversation.updateOne(
          { _id: source._id },
          {
            $set: {
              leadStatus: "converted",
              convertedEnquiry: enquiry._id,
              "contact.name": input.name,
              "contact.email": input.email,
              ...(input.phone ? { "contact.phone": input.phone } : {}),
              ...(customer ? { customerId: customer._id } : {}),
            },
          },
        );
      }
      await audit(req, kind, `Converted to enquiry ${enquiry.reference}`);
      return ok(res, { id: String(enquiry._id), reference: enquiry.reference });
    },
  );
}

crmWorkspace.post(
  "/contact-messages/:id/reply",
  can("contacts:update"),
  id,
  validate({ body: v.replyBody }),
  async (req, res) => {
    const input = body<z.infer<typeof v.replyBody>>(req);
    const doc = await ContactMessage.findOneAndUpdate(
      { _id: req.params.id, "replies.key": { $ne: input.key } },
      {
        $push: {
          replies: { ...input, author: req.user!.id, status: "sending" },
        },
      },
      { returnDocument: "after" },
    );
    if (!doc)
      throw ApiError.conflict(
        "Reply already submitted or message not found. Check the thread before retrying.",
      );
    const sent = await sendMail({
      to: doc.email,
      subject: `Re: ${doc.subject || "Your message"}`,
      text: input.message,
      html: `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(input.message)}</div>`,
    });
    await ContactMessage.updateOne(
      { _id: doc._id, "replies.key": input.key },
      {
        $set: {
          "replies.$.status": sent ? "sent" : "failed",
          "replies.$.sentAt": new Date(),
          ...(sent ? { status: "replied" } : {}),
        },
      },
    );
    await audit(
      req,
      "contactMessage",
      sent ? "Sent email reply" : "Reply delivery unconfirmed",
    );
    if (!sent)
      throw new ApiError(
        502,
        "Email acceptance was not confirmed. The thread records this attempt; check delivery before retrying.",
      );
    return ok(res, { sent: true });
  },
);

crmWorkspace.get(
  "/customers/:id/profile",
  can("customers:read"),
  id,
  async (req, res) => {
    const customer = await Customer.findById(req.params.id)
      .select(
        "name email phone whatsapp country tags crmNotes aliases mergedInto crmProfileUpdatedAt",
      )
      .lean();
    if (!customer) throw ApiError.notFound("Customer not found");
    const profile = resolveCrmMetadata(customer, await CrmContact.findOne({ email: customer.email }).lean());
    const history = await loadCrmHistory(req.user!.permissions, [profile.email, ...profile.aliases], String(customer._id), profile.phone ?? undefined);
    return ok(res, { customer: profile, ...history });
  },
);
crmWorkspace.patch(
  "/customers/:id/profile",
  can("customers:update"),
  id,
  validate({ body: v.customerProfileBody }),
  async (req, res) => {
    const doc = await Customer.findByIdAndUpdate(
      req.params.id,
      { $set: { ...body<z.infer<typeof v.customerProfileBody>>(req), crmProfileUpdatedAt: new Date() } },
      { returnDocument: "after", runValidators: true },
    )
      .select("name email phone whatsapp country tags crmNotes")
      .lean();
    if (!doc) throw ApiError.notFound("Customer not found");
    await audit(req, "customer", "Updated CRM profile");
    return ok(res, doc);
  },
);
crmWorkspace.post(
  "/customers/merge",
  can("customers:update", "customers:delete"),
  validate({ body: v.customerMergeBody }),
  async (req, res) => {
    if (!(await supportsTransactions()))
      throw ApiError.conflict(
        "Safe customer merging requires MongoDB replica-set transactions. No records were changed.",
      );
    const { source, target } = body<z.infer<typeof v.customerMergeBody>>(req);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const from = await Customer.findById(source)
          .select("+tokenVersion +refreshTokens")
          .session(session);
        const into = await Customer.findById(target).session(session);
        if (!from || !into || from.mergedInto || into.mergedInto)
          throw ApiError.conflict("Choose two existing, unmerged customers");
        const digits = (value: string | null | undefined) =>
          (value ?? "").replace(/\D/g, "");
        if (
          from.email !== into.email &&
          (!digits(from.phone) || digits(from.phone) !== digits(into.phone))
        )
          throw ApiError.badRequest(
            "Customers must share an email address or phone number",
          );
        into.aliases = [
          ...new Set([
            ...(into.aliases ?? []),
            from.email,
            ...(from.aliases ?? []),
          ]),
        ];
        into.tags = [...new Set([...(into.tags ?? []), ...(from.tags ?? [])])];
        into.crmNotes = [into.crmNotes, from.crmNotes]
          .filter(Boolean)
          .join("\n")
          .slice(0, 10000);
        await into.save({ session });
        await Booking.updateMany(
          { account: from._id },
          { $set: { account: into._id } },
          { session },
        );
        await ChatConversation.updateMany(
          { customerId: from._id },
          { $set: { customerId: into._id } },
          { session },
        );
        from.mergedInto = into._id;
        from.status = "suspended";
        from.tokenVersion += 1;
        from.refreshTokens.splice(0);
        await from.save({ session });
      });
    } finally {
      await session.endSession();
    }
    await audit(
      req,
      "customer",
      `Merged ${source} into ${target}; source identity retained and suspended`,
    );
    return ok(res, { target });
  },
);
