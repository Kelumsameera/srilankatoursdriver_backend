"use client";
import { use, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/admin/api";
import { Button, ErrorBlock, LoadingBlock } from "@/components/admin/ui";
function Document({ id }: { id: string }) {
  const invoice = useSearchParams().get("document") === "invoice";
  const query = useQuery({
    queryKey: ["booking-document", id],
    queryFn: async () => {
      const [booking, branding, settings] = await Promise.all([
        api.get<{
          booking: Record<string, unknown>;
          finance: { total: number; paid: number; balance: number };
        }>(`/admin/bookings/${id}/operations`),
        api.get<{
          logoIcon?: { url?: string };
          primaryLogo?: { url?: string };
        }>("/branding"),
        api.get<{
          businessName?: string;
          siteName?: string;
          email?: string;
          phone?: string;
          address?: string;
        }>("/site-settings"),
      ]);
      return {
        ...booking.data,
        branding: branding.data,
        settings: settings.data,
      };
    },
  });
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const { booking, finance, branding, settings } = query.data;
  const customer = booking.customer as Record<string, string>;
  const logo =
    branding.logoIcon?.url ||
    branding.primaryLogo?.url ||
    "/favicon-fallback.svg";
  const payments = (booking.payments ?? []) as {
    key: string;
    date: string;
    amount: number;
    method: string;
    reference?: string;
  }[];
  return (
    <article className="booking-print mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-10">
      <div className="print:hidden">
        <Button onClick={() => window.print()}>Print / Save as PDF</Button>
      </div>
      <header className="my-8 flex flex-wrap items-center gap-4">
        <Image
          src={logo}
          width={72}
          height={72}
          alt="Company logo"
          unoptimized
          className="h-16 w-16 object-contain"
        />
        <div>
          <h1 className="text-2xl font-semibold">
            {settings.businessName ||
              settings.siteName ||
              "Sri Lanka Tours Driver"}
          </h1>
          <p className="text-sm">
            {settings.address} {settings.phone} {settings.email}
          </p>
        </div>
      </header>
      <h2 className="text-xl font-semibold">
        {invoice ? "Invoice" : "Booking confirmation"} —{" "}
        {String(booking.reference)}
      </h2>
      <p className="mt-2 text-sm">
        Status: {String(booking.status).replaceAll("_", " ")}
      </p>
      <dl className="my-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        {Object.entries({
          Guest: customer.name,
          Email: customer.email,
          Tour: booking.itemTitle,
          Start: String(booking.startDate ?? "").slice(0, 10),
          End: String(booking.endDate ?? "").slice(0, 10),
          Pickup: `${booking.pickupLocation ?? ""} ${booking.pickupTime ?? ""}`,
          Drop: `${booking.dropLocation ?? ""} ${booking.dropTime ?? ""}`,
          Travellers: `${booking.adults} adults, ${booking.children ?? 0} children`,
          Flight: booking.flightNumber,
          Requests: booking.specialRequests,
        }).map(([key, value]) => (
          <div key={key}>
            <dt className="font-medium">{key}</dt>
            <dd>{String(value ?? "—")}</dd>
          </div>
        ))}
      </dl>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="p-3 text-start">Description</th>
            <th className="p-3 text-end">
              Amount ({String(booking.currency)})
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="p-3">Agreed trip total</td>
            <td className="p-3 text-end">{finance.total.toFixed(2)}</td>
          </tr>
          <tr>
            <td className="p-3">Payments received</td>
            <td className="p-3 text-end">{finance.paid.toFixed(2)}</td>
          </tr>
          <tr className="font-semibold">
            <td className="p-3">Balance due</td>
            <td className="p-3 text-end">{finance.balance.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>
      {invoice && (
        <ul className="my-5 text-sm">
          {payments.map((payment) => (
            <li key={payment.key}>
              {payment.date.slice(0, 10)} · {payment.method} ·{" "}
              {payment.reference} · {payment.amount.toFixed(2)}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-xs text-slate-500">
        This document reflects the recorded booking and payments. Only a
        confirmed or paid booking constitutes confirmation.
      </p>
    </article>
  );
}
export default function BookingPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense>
      <Document id={id} />
    </Suspense>
  );
}
