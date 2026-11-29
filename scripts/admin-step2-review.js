// Read-only checks against the real isolated local review API.
(async () => {
  const get = async (path) => (await fetch(`/api${path}`, { credentials: "include" })).json();
  const me = await get("/auth/me");
  const bookings = await get("/admin/bookings?limit=25");
  const enquiries = await get("/admin/tailor-made-enquiries?limit=25");
  const customers = await get("/admin/customers?limit=25");
  const messages = await get("/admin/contact-messages?limit=25");
  const chats = await get("/admin/chats?limit=25");
  return { authenticated: me.success && !!me.data.user, role: me.data?.user?.role?.name,
    booking: bookings.data?.find((row) => row.reference === "TEST-B-001")?._id,
    enquiry: enquiries.data?.find((row) => row.reference === "TEST-T-001")?._id,
    openEnquiry: enquiries.data?.find((row) => !row.convertedBooking)?._id,
    customer: customers.data?.find((row) => row.email === "guest@example.invalid")?._id,
    message: messages.data?.[0]?._id, chat: chats.data?.[0]?._id };
})();
