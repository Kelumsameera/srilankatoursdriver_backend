"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { EntityForm } from "./form/EntityForm";
import type { FormSection } from "./form/types";
import {
  Card,
  ConfirmDialog,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
} from "./ui";
const sections: FormSection[] = [
  {
    title: "Contact details, tags and notes",
    fields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "phone", label: "Phone", type: "text" },
      { name: "whatsapp", label: "WhatsApp", type: "text" },
      { name: "country", label: "Country", type: "text" },
      { name: "tags", label: "Tags", type: "tags" },
      { name: "crmNotes", label: "Internal notes", type: "textarea" },
    ],
  },
];
interface Profile {
  customer: Record<string, unknown>;
  accountId?: string;
  lifetimeValue: Record<string, number>;
  bookings: Record<string, unknown>[];
  enquiries: Record<string, unknown>[];
  messages: Record<string, unknown>[];
  chats: Record<string, unknown>[];
  payments: Record<string, unknown>[];
}
export function CustomerProfilePanel({
  id,
  email,
}: {
  id?: string;
  email?: string;
}) {
  const endpoint = id
    ? `/admin/customers/${id}/profile`
    : `/admin/customer-profiles/${encodeURIComponent(email ?? "")}`;
  const { can } = useAuth();
  const [merge, setMerge] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["customer-profile", endpoint],
    queryFn: () => api.get<Profile>(endpoint),
  });
  const mergeSections: FormSection[] = [
    {
      title: "Merge duplicate profile",
      description:
        "Save both contact profiles first. They must share a phone number or email. Records are retained, and website accounts are never created for guests.",
      fields: id
        ? [
            {
              name: "source",
              label: "Duplicate website account",
              type: "relation",
              endpoint: "/admin/customers",
              labelKey: "email",
              required: true,
            },
          ]
        : [
            {
              name: "source",
              label: "Duplicate guest email address",
              type: "email",
              required: true,
            },
          ],
    },
  ];
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data || query.error)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const { customer, lifetimeValue } = query.data.data;
  const timeline = (
    ["bookings", "enquiries", "messages", "chats", "payments"] as const
  )
    .flatMap((kind) =>
      query.data.data[kind].map((item) => ({
        kind,
        item,
        date: String(item.createdAt ?? item.date),
        href:
          kind === "payments"
            ? `/admin/bookings/${item.booking}`
            : `/admin/${kind === "enquiries" ? "tailor-made" : kind}/${item._id}`,
      })),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-6">
      <PageHeader
        title={String(customer.name || customer.email)}
        description={String(customer.email)}
      />
      {!!customer.mergedInto && (
        <Link
          href={`/admin/customers/${customer.mergedInto}`}
          className="text-forest-700 underline"
        >
          Open main customer profile
        </Link>
      )}
      {!!customer.mergedIntoEmail && (
        <Link
          href={`/admin/customers/guest/${encodeURIComponent(String(customer.mergedIntoEmail))}`}
          className="text-forest-700 underline"
        >
          Open main guest profile
        </Link>
      )}
      {query.data.data.accountId && !id && (
        <Link
          href={`/admin/customers/${query.data.data.accountId}`}
          className="text-forest-700 underline"
        >
          Open website account profile
        </Link>
      )}
      <Card title="Lifetime payments received">
        <div className="flex flex-wrap gap-4">
          {Object.entries(lifetimeValue).map(([currency, value]) => (
            <strong key={currency}>
              {currency} {value.toFixed(2)}
            </strong>
          ))}
          {!Object.keys(lifetimeValue).length && (
            <p className="text-sm text-slate-500">No recorded payments.</p>
          )}
        </div>
      </Card>
      <EntityForm
        sections={sections}
        initial={customer}
        readOnly={
          !can("customers:update") ||
          !!customer.mergedInto ||
          !!customer.mergedIntoEmail
        }
        submitLabel="Save contact profile"
        onSubmit={async (payload) => {
          await api.patch(endpoint, payload);
          await query.refetch();
        }}
      />
      <Card title="Unified customer timeline">
        <ol className="divide-y divide-slate-100">
          {timeline.map(({ item, kind, date, href }, index) => (
            <li key={index} className="py-3">
              <Link href={href} className="text-sm text-forest-700">
                {kind} —{" "}
                {String(item.reference ?? item.subject ?? date.slice(0, 10))}
              </Link>
              <p className="text-xs text-slate-500">
                {date.slice(0, 10)}{" "}
                {item.amount ? ` · ${item.currency} ${item.amount}` : ""}
              </p>
            </li>
          ))}
        </ol>
        {!timeline.length && (
          <p className="text-sm text-slate-500">
            No activity for the modules you can access.
          </p>
        )}
      </Card>
      {can("customers:update") &&
      can("customers:delete") &&
      !customer.mergedInto &&
      !customer.mergedIntoEmail ? (
        <EntityForm
          sections={mergeSections}
          submitLabel="Review merge"
          onSubmit={async (payload) => setMerge(String(payload.source))}
        />
      ) : null}
      <ConfirmDialog
        open={!!merge}
        title="Merge duplicate customer?"
        message="History is retained. A source website account is suspended; a source guest profile is linked to this contact. Merging requires database transactions and cannot be automatically undone."
        confirmLabel="Merge profiles"
        loading={busy}
        onCancel={() => setMerge(null)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api.post(
              id ? "/admin/customers/merge" : `${endpoint}/merge`,
              id ? { source: merge, target: id } : { source: merge },
            );
            setMerge(null);
            await query.refetch();
          } catch (error) {
            toast.error(errorMessage(error));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
