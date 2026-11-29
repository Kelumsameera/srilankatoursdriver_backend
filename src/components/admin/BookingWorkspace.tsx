"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { EntityForm } from "./form/EntityForm";
import type { FormSection } from "./form/types";
import { Card, ErrorBlock, LoadingBlock, StatusBadge } from "./ui";
const sections: FormSection[] = [
  {
    title: "Trip and guest details",
    fields: [
      { name: "startDate", label: "Start date", type: "date", required: true },
      { name: "endDate", label: "End date", type: "date" },
      { name: "pickupLocation", label: "Pickup location", type: "text" },
      { name: "pickupTime", label: "Pickup time (HH:MM)", type: "text" },
      { name: "dropLocation", label: "Drop location", type: "text" },
      { name: "dropTime", label: "Drop time (HH:MM)", type: "text" },
      { name: "flightNumber", label: "Flight number", type: "text" },
      { name: "luggage", label: "Luggage", type: "text" },
      { name: "adults", label: "Adults", type: "number", min: 1 },
      { name: "children", label: "Children", type: "number", min: 0 },
      {
        name: "tour",
        label: "Tour package",
        type: "relation",
        endpoint: "/admin/tours",
        labelKey: "title",
      },
      { name: "itineraryUrl", label: "Itinerary link", type: "url" },
      {
        name: "specialRequests",
        label: "Special requests",
        type: "textarea",
        span: 2,
      },
      {
        name: "customer",
        label: "Customer",
        type: "group",
        fields: [
          { name: "name", label: "Name", type: "text", required: true },
          { name: "email", label: "Email", type: "email", required: true },
          { name: "phone", label: "Phone", type: "text" },
          { name: "whatsapp", label: "WhatsApp", type: "text" },
          { name: "country", label: "Country", type: "text" },
        ],
      },
    ],
  },
  {
    title: "Dispatch and pricing",
    fields: [
      {
        name: "driver",
        label: "Driver",
        type: "relation",
        endpoint: "/admin/drivers",
        labelKey: "name",
      },
      {
        name: "dispatchVehicle",
        label: "Vehicle",
        type: "relation",
        endpoint: "/admin/vehicles",
        labelKey: "name",
      },
      { name: "totalPrice", label: "Total price", type: "number", min: 0 },
      { name: "currency", label: "Currency (ISO code)", type: "text" },
      {
        name: "depositAmount",
        label: "Required deposit",
        type: "number",
        min: 0,
      },
    ],
  },
];
const paymentSections: FormSection[] = [
  {
    title: "Record payment",
    fields: [
      { name: "date", label: "Date", type: "date", required: true },
      {
        name: "amount",
        label: "Amount",
        type: "number",
        min: 0.01,
        step: 0.01,
        required: true,
      },
      {
        name: "method",
        label: "Method",
        type: "select",
        options: ["cash", "bank", "card", "online"].map((value) => ({
          value,
          label: value,
        })),
      },
      { name: "reference", label: "Payment reference", type: "text" },
      { name: "note", label: "Note", type: "textarea" },
    ],
  },
];
interface Operations {
  booking: Record<string, unknown> & {
    payments?: {
      key: string;
      date: string;
      amount: number;
      method: string;
      reference?: string;
      note?: string;
    }[];
  };
  finance: {
    total: number;
    paid: number;
    balance: number;
    depositDue: number;
    overpaid: number;
    status: string;
  };
  conflicts: { _id: string; reference: string }[];
}
export function BookingWorkspace({ id }: { id: string }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [paymentKey, setPaymentKey] = useState(() => crypto.randomUUID());
  const query = useQuery({
    queryKey: ["booking-operations", id],
    queryFn: () => api.get<Operations>(`/admin/bookings/${id}/operations`),
  });
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data || query.error)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const { booking, finance, conflicts } = query.data.data;
  const sourceQuote = booking.quoteSnapshot as
    | {
        items?: { description: string; quantity: number; unitPrice: number }[];
        notes?: string;
        total?: number;
        currency?: string;
      }
    | undefined;
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["booking-operations", id] }),
      qc.invalidateQueries({ queryKey: ["crm-item", "/admin/bookings", id] }),
      qc.invalidateQueries({ queryKey: ["crm"] }),
      qc.invalidateQueries({ queryKey: ["booking-calendar"] }),
    ]);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Link
          target="_blank"
          href={`/admin/bookings/${id}/print`}
          className="rounded-xl border border-slate-300 px-4 py-3 text-sm"
        >
          Print confirmation / PDF
        </Link>
        <Link
          target="_blank"
          href={`/admin/bookings/${id}/print?document=invoice`}
          className="rounded-xl border border-slate-300 px-4 py-3 text-sm"
        >
          Print invoice / PDF
        </Link>
      </div>
      {conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Dispatch conflict: this driver or vehicle is also assigned to{" "}
          {conflicts.map((conflict) => (
            <Link
              key={conflict._id}
              href={`/admin/bookings/${conflict._id}`}
              className="ms-2 underline"
            >
              {conflict.reference}
            </Link>
          ))}
          . Review overlapping trips before confirming dispatch.
        </div>
      )}
      {!!booking.sourceEnquiry && can("enquiries:read") && (
        <Link
          href={`/admin/tailor-made/${String(booking.sourceEnquiry)}`}
          className="text-sm text-forest-700 underline"
        >
          Open source enquiry
        </Link>
      )}
      {sourceQuote?.items?.length ? (
        <Card title="Original enquiry quote">
          <ul className="space-y-2 text-sm">
            {sourceQuote.items.map((item, index) => (
              <li key={index}>
                {item.description}: {item.quantity} ×{" "}
                {item.unitPrice.toFixed(2)}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            Original quoted total: {sourceQuote.currency}{" "}
            {sourceQuote.total?.toFixed(2)}
          </p>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">
            {sourceQuote.notes}
          </p>
        </Card>
      ) : null}
      <Card title="Payments and balance">
        <div className="flex flex-wrap gap-5 text-sm">
          <span>
            Total: {String(booking.currency)} {finance.total.toFixed(2)}
          </span>
          <span>Paid: {finance.paid.toFixed(2)}</span>
          <strong>Balance due: {finance.balance.toFixed(2)}</strong>
          <span>Deposit due: {finance.depositDue.toFixed(2)}</span>
          <StatusBadge status={finance.status} />
        </div>
        {finance.overpaid > 0 && (
          <p className="mt-3 text-sm text-amber-700">
            Overpayment: {finance.overpaid.toFixed(2)}. Review with the
            customer.
          </p>
        )}
        <ul className="mt-4 divide-y divide-slate-100">
          {booking.payments?.map((payment) => (
            <li key={payment.key} className="py-3 text-sm">
              <strong>{payment.amount.toFixed(2)}</strong> · {payment.method} ·{" "}
              {payment.date.slice(0, 10)}
              <p className="text-slate-500">
                {payment.reference} {payment.note}
              </p>
            </li>
          ))}
        </ul>
      </Card>
      <EntityForm
        key={`${id}-${String(booking.updatedAt)}`}
        sections={sections}
        initial={{
          ...booking,
          totalPrice: booking.totalPrice ?? booking.quotedAmount ?? 0,
        }}
        readOnly={!can("bookings:update")}
        submitLabel="Save trip and dispatch"
        onSubmit={async (payload) => {
          await api.patch(`/admin/bookings/${id}`, payload);
          await refresh();
        }}
      />
      {can("bookings:update") && (
        <EntityForm
          key={paymentKey}
          sections={paymentSections}
          submitLabel="Record payment"
          onSubmit={async (payload) => {
            try {
              await api.post(`/admin/bookings/${id}/payments`, {
                ...payload,
                currency: booking.currency,
                key: paymentKey,
              });
              setPaymentKey(crypto.randomUUID());
              await refresh();
            } catch (error) {
              toast.error(errorMessage(error));
              throw error;
            }
          }}
        />
      )}
    </div>
  );
}
