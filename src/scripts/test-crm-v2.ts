import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
process.env.DOTENV_CONFIG_PATH = "tests/.env-not-used";
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI =
  "mongodb://127.0.0.1:27029/sltd_step2_tests?replicaSet=sltdStep2";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString("hex");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString("hex");
process.env.COOKIE_SECURE = "false";
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.AUTH_RATE_LIMIT = "1000";
process.env.REVALIDATE_SECRET = "";
const direct = new mongoose.mongo.MongoClient(
  "mongodb://127.0.0.1:27029/?directConnection=true",
);
await direct.connect();
try {
  await direct.db("admin").command({
    replSetInitiate: {
      _id: "sltdStep2",
      members: [{ _id: 0, host: "127.0.0.1:27029" }],
    },
  });
} catch (error) {
  if ((error as { code?: number }).code !== 23) throw error;
}
await direct.close();
const { connectDatabase, disconnectDatabase } = await import("../config/db.js");
const { createApp } = await import("../app.js");
const { Role } = await import("../models/Role.js");
const { User } = await import("../models/User.js");
const { Booking } = await import("../models/Booking.js");
const { TailorMadeEnquiry } = await import("../models/TailorMadeEnquiry.js");
const { ContactMessage } = await import("../models/ContactMessage.js");
const { Customer } = await import("../models/Customer.js");
const { Vehicle } = await import("../models/Vehicle.js");
const { ChatConversation } = await import("../models/ChatConversation.js");
const { SiteSetting } = await import("../models/SiteSetting.js");
const { setMailTransport } = await import("../services/email/index.js");
const { backfillCrmV2 } = await import("./backfill-crm-v2.js");
await connectDatabase();
if (
  mongoose.connection.name !== "sltd_step2_tests" ||
  mongoose.connection.host !== "127.0.0.1"
)
  throw new Error("Refusing to use a non-isolated database");
await mongoose.connection.dropDatabase();
for (const model of Object.values(mongoose.models)) await model.init();
await SiteSetting.create({
  key: "default",
  siteName: "Isolated CRM Review",
  businessName: "Sri Lanka Tours Driver - Local Review",
  email: "review@example.invalid",
  phone: "+94 000 000 000",
  address: "Local test environment",
});
let mailCount = 0;
setMailTransport({
  verify: async () => undefined,
  sendMail: async (mail) => {
    mailCount += 1;
    return {
      accepted: Array.isArray(mail.to) ? mail.to : [mail.to],
      rejected: [],
    };
  },
});
const role = await Role.create({
  name: "Isolated CRM reviewer",
  permissions: ["*"],
});
const readerRole = await Role.create({
  name: "Isolated read-only",
  permissions: ["bookings:read", "customers:read"],
});
const password = "Step2-local-review-only!";
await User.create({
  name: "Isolated CRM Review",
  email: "crm-review@example.invalid",
  passwordHash: await bcrypt.hash(password, 4),
  role: role._id,
});
await User.create({
  name: "Read Only Review",
  email: "crm-reader@example.invalid",
  passwordHash: await bcrypt.hash(password, 4),
  role: readerRole._id,
});
const server = createApp().listen(5009, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const base = "http://127.0.0.1:5009/api";
async function login(email: string) {
  const result = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(result.status, 200, "Real login must succeed");
  return result.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}
const cookie = await login("crm-review@example.invalid");
const reader = await login("crm-reader@example.invalid");
async function request<T = Record<string, unknown>>(
  path: string,
  method = "GET",
  payload?: unknown,
  expected = 200,
  session = cookie,
) {
  const response = await fetch(`${base}/admin${path}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: session },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const json = (await response.json()) as { data: T };
  assert.equal(
    response.status,
    expected,
    `${method} ${path}: ${JSON.stringify(json)}`,
  );
  return json;
}
let passed = false;
try {
  await request("/notifications", "GET", undefined, 401, "");
  const driver = (
    await request(
      "/drivers",
      "POST",
      { name: "Review Driver", active: true, languages: ["English"] },
      201,
    )
  ).data;
  const vehicle = await Vehicle.create({
    name: "Review Van",
    slug: "review-van",
    type: "van",
    status: "published",
  });
  const startDate = new Date(Date.now() + 2 * 86400000);
  const endDate = new Date(Date.now() + 5 * 86400000);
  const booking = await Booking.create({
    reference: "TEST-B-001",
    type: "general",
    customer: { name: "Review Guest", email: "guest@example.invalid" },
    startDate,
    endDate,
    adults: 2,
    status: "confirmed",
    totalPrice: 500,
    depositAmount: 100,
    currency: "USD",
  });
  await request(`/bookings/${booking._id}`, "PATCH", {
    driver: String(driver._id),
    dispatchVehicle: String(vehicle._id),
    dropLocation: "Airport",
    pickupTime: "09:30",
    flightNumber: "TEST123",
    luggage: "2 bags",
    specialRequests: "Child seat",
  });
  await request(
    `/bookings/${booking._id}`,
    "PATCH",
    { endDate: new Date(Date.now() - 86400000) },
    400,
  );
  await request(
    `/bookings/${booking._id}`,
    "PATCH",
    { status: "fully_paid" },
    403,
    reader,
  );
  const payment = {
    key: crypto.randomUUID(),
    date: new Date(),
    amount: 150,
    method: "bank",
    currency: "USD",
    reference: "TEST-PAYMENT",
  };
  await request(`/bookings/${booking._id}/payments`, "POST", payment, 201);
  await request(`/bookings/${booking._id}/payments`, "POST", payment);
  const operations = (
    await request<{
      booking: { payments: unknown[] };
      finance: { balance: number };
    }>(`/bookings/${booking._id}/operations`)
  ).data;
  assert.equal(operations.booking.payments.length, 1);
  assert.equal(operations.finance.balance, 350);
  await request(`/bookings/${booking._id}`, "PATCH", { status: "fully_paid" }, 400);
  await request(`/bookings/${booking._id}`, "PATCH", { status: "deposit_paid" });
  await request(`/bookings/${booking._id}`, "PATCH", { currency: "EUR" }, 409);
  await request(
    `/bookings/${booking._id}/payments`,
    "POST",
    { ...payment, key: crypto.randomUUID(), amount: -1 },
    400,
  );
  await Booking.create({
    reference: "TEST-B-002",
    customer: { name: "Other Guest", email: "other@example.invalid" },
    startDate,
    endDate,
    adults: 2,
    status: "confirmed",
    driver: String(driver._id),
  });
  assert.equal(
    (
      await request<{ conflicts: unknown[] }>(
        `/bookings/${booking._id}/operations`,
      )
    ).data.conflicts.length,
    1,
  );
  assert.ok(
    (
      await request<unknown[]>(
        `/bookings/calendar?from=${startDate.toISOString()}&to=${endDate.toISOString()}`,
      )
    ).data.length >= 2,
  );
  const enquiry = await TailorMadeEnquiry.create({
    reference: "TEST-T-001",
    personal: { firstName: "Review Guest", email: "guest@example.invalid" },
    travel: { arrivalDate: startDate, departureDate: endDate },
    travelers: { adults: 2 },
    status: "new",
  });
  const quote = {
    currency: "USD",
    items: [{ description: "Transport", quantity: 3, unitPrice: 100 }],
    discount: 25,
    validUntil: new Date(Date.now() + 86400000),
    notes: "Integration review",
  };
  await request(`/tailor-made-enquiries/${enquiry._id}/quote`, "PUT", quote);
  await request(`/tailor-made-enquiries/${enquiry._id}/quote/send`, "POST", {});
  await request(
    `/tailor-made-enquiries/${enquiry._id}/quote/send`,
    "POST",
    {},
    409,
  );
  const conversions = await Promise.all([
    request(`/tailor-made-enquiries/${enquiry._id}/convert`, "POST", {}),
    request(`/tailor-made-enquiries/${enquiry._id}/convert`, "POST", {}),
  ]);
  assert.equal(conversions[0].data.id, conversions[1].data.id);
  assert.equal(await Booking.countDocuments({ sourceEnquiry: enquiry._id }), 1);
  assert.equal(
    (await Booking.findById(conversions[0].data.id).lean())!.totalPrice,
    275,
  );
  const message = await ContactMessage.create({
    name: "Message Guest",
    email: "message@example.invalid",
    subject: "Review message",
    message: "Please plan a family holiday for us.",
  });
  const reply = {
    key: crypto.randomUUID(),
    message: "Thanks — we will prepare a quote.",
  };
  await request(`/contact-messages/${message._id}/reply`, "POST", reply);
  await request(`/contact-messages/${message._id}/reply`, "POST", reply, 409);
  await request(`/contact-messages/${message._id}`, "PATCH", {
    starred: true,
    status: "spam",
  });
  const contactConversion = await request(
    `/contact-messages/${message._id}/convert`,
    "POST",
    { name: "Message Guest", email: "message@example.invalid" },
  );
  assert.ok(contactConversion.data.id);
  await request(
    `/tailor-made-enquiries/${contactConversion.data.id}`,
    "PATCH",
    {
      travel: { arrivalDate: startDate, departureDate: endDate },
      travelers: { adults: 2, children: 1 },
    },
  );
  assert.ok(
    (await TailorMadeEnquiry.findById(
      contactConversion.data.id,
    ).lean())!.additionalRequirements.includes("family holiday"),
  );
  const beforeGuestProfile = await Customer.countDocuments();
  await request("/customer-profiles/message%40example.invalid", "PATCH", {
    name: "Message Guest",
    phone: "+94222222222",
    tags: ["Guest"],
    crmNotes: "Guest contact note",
  });
  await request("/customer-profiles/second-guest%40example.invalid", "PATCH", {
    name: "Duplicate guest",
    phone: "+94222222222",
  });
  await request("/customer-profiles/message%40example.invalid/merge", "POST", {
    source: "second-guest@example.invalid",
  });
  assert.equal(
    await Customer.countDocuments(),
    beforeGuestProfile,
    "Guest CRM work must not create website login accounts",
  );
  assert.ok(
    (
      await request<{ messages: unknown[] }>(
        "/customer-profiles/message%40example.invalid",
      )
    ).data.messages.length > 0,
  );
  const chat = await ChatConversation.create({
    sessionHash: crypto.randomUUID(),
    expiresAt: new Date(Date.now() + 86400000),
    messages: [{ role: "user", text: "I want a 5 day tour" }],
    contact: { email: "chat@example.invalid", name: "Chat Guest" },
  });
  await request(`/chats/${chat._id}/convert`, "POST", {
    name: "Chat Guest",
    email: "chat@example.invalid",
  });
  const customer = await Customer.create({
    name: "Review Guest",
    email: "guest@example.invalid",
    phone: "+94111111111",
  });
  const duplicate = await Customer.create({
    name: "Duplicate Guest",
    email: "duplicate@example.invalid",
    phone: "+94111111111",
  });
  await request(`/customers/${customer._id}/profile`, "PATCH", {
    tags: ["Family"],
    crmNotes: "Integration review",
  });
  assert.equal(
    (
      await request<{ lifetimeValue: { USD: number } }>(
        `/customers/${customer._id}/profile`,
      )
    ).data.lifetimeValue.USD,
    150,
  );
  await request("/customers/merge", "POST", {
    source: String(duplicate._id),
    target: String(customer._id),
  });
  assert.equal(
    (await Customer.findById(duplicate._id).lean())!.status,
    "suspended",
  );
  const notifications = (
    await request<{ key: string; read: boolean }[]>("/notifications")
  ).data;
  assert.ok(notifications.length > 0);
  await request("/notifications/read", "PATCH", {
    keys: notifications.map((item: { key: string }) => item.key),
    read: true,
  });
  assert.ok(
    (await request<{ read: boolean }[]>("/notifications")).data.every(
      (item) => item.read,
    ),
  );
  await request(
    "/notifications/read",
    "PATCH",
    { keys: [`contacts:${message._id}`], read: true },
    403,
    reader,
  );
  const readerSearch = (
    await request<{ module: string }[]>(
      "/workspace/search?search=Review",
      "GET",
      undefined,
      200,
      reader,
    )
  ).data;
  assert.ok(
    readerSearch.every((item: { module: string }) =>
      ["bookings", "customers", "drivers", "chats"].includes(item.module),
    ),
  );
  const legacy = await Booking.create({
    reference: "TEST-LEGACY",
    status: "pending",
    customer: { name: "Legacy", email: "legacy@example.invalid" },
    quotedAmount: 200,
  });
  await Booking.collection.updateOne({ _id: legacy._id }, { $unset: { payments: "" } });
  const legacyProfile = await request<{ payments: unknown[] }>("/customer-profiles/legacy%40example.invalid");
  assert.deepEqual(legacyProfile.data.payments, [], "Historical bookings without a payment field must remain readable");
  const migration = await backfillCrmV2(true);
  assert.ok(migration.changed > 0);
  assert.equal((await backfillCrmV2(true)).changed, 0);
  assert.equal((await Booking.findById(legacy._id).lean())!.status, "quoted");
  await backfillCrmV2(true, true);
  assert.equal((await Booking.findById(legacy._id).lean())!.status, "pending");
  assert.equal(
    mailCount,
    2,
    "Only the two explicitly requested test emails should be captured",
  );
  passed = true;
  console.log(
    "PASS: real login, permissions, payments/retry, date validation, dispatch conflicts, calendar, quote email capture, duplicate conversion, threaded reply capture, profiles, transactional merge, notification read state, search permissions, migration apply/idempotence/rollback.",
  );
  if (process.argv.includes("--serve")) {
    console.log(
      "Isolated authenticated review API available on http://127.0.0.1:5009/api. No external mail delivery. Press Ctrl+C to clean up.",
    );
    await new Promise<void>((resolve) => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
    });
  }
} finally {
  setMailTransport(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (mongoose.connection.name === "sltd_step2_tests")
    await mongoose.connection.dropDatabase();
  await disconnectDatabase();
  if (!passed) process.exitCode = 1;
}
