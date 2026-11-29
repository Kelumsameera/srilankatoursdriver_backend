"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { EntityForm } from "./form/EntityForm";
import type { FormSection } from "./form/types";
import { Button, Card, ConfirmDialog } from "./ui";
interface Quote {
  currency?: string;
  items?: { description: string; quantity: number; unitPrice: number }[];
  discount?: number;
  validUntil?: string;
  notes?: string;
  total?: number;
  sentAt?: string;
}
const sections: FormSection[] = [
  {
    title: "Itemised quote",
    fields: [
      { name: "currency", label: "Currency", type: "text", required: true },
      {
        name: "validUntil",
        label: "Valid until",
        type: "date",
        required: true,
      },
      {
        name: "items",
        label: "Line items",
        type: "objectList",
        itemTitle: "description",
        addLabel: "Add line item",
        fields: [
          {
            name: "description",
            label: "Description",
            type: "text",
            required: true,
          },
          {
            name: "quantity",
            label: "Quantity",
            type: "number",
            min: 0.01,
            step: 0.01,
            required: true,
          },
          {
            name: "unitPrice",
            label: "Unit price",
            type: "number",
            min: 0,
            step: 0.01,
            required: true,
          },
        ],
      },
      {
        name: "discount",
        label: "Discount",
        type: "number",
        min: 0,
        step: 0.01,
      },
      { name: "notes", label: "Quote notes", type: "textarea" },
    ],
  },
];
function QuoteTotals() {
  const values = useWatch() as Quote;
  const subtotal = (values.items ?? []).reduce(
    (sum, item) =>
      sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0,
  );
  const discount = Number(values.discount) || 0;
  return (
    <Card title="Calculation">
      <p className="text-sm">Subtotal: {subtotal.toFixed(2)}</p>
      <p className="text-sm">Discount: {discount.toFixed(2)}</p>
      <p className="mt-3 text-lg font-semibold">
        Total: {values.currency} {(subtotal - discount).toFixed(2)}
      </p>
      {discount > subtotal && (
        <p role="alert" className="text-sm text-red-600">
          Discount exceeds subtotal.
        </p>
      )}
    </Card>
  );
}
export function QuoteBuilder({
  id,
  quote,
  convertedBooking,
  reference,
}: {
  id: string;
  quote?: Quote;
  convertedBooking?: string;
  reference?: string;
}) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState<"send" | "convert" | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const initial = useMemo(() => quote ?? {
    currency: "USD",
    items: [],
    discount: 0,
    notes: "",
  }, [quote]);
  const action = async () => {
    setBusy(true);
    try {
      if (confirm === "convert") {
        const response = await api.post<{ id: string }>(
          `/admin/tailor-made-enquiries/${id}/convert`,
          {},
        );
        router.push(`/admin/bookings/${response.data.id}`);
      } else {
        await api.post(`/admin/tailor-made-enquiries/${id}/quote/send`, {});
        toast.success("Quote email accepted for delivery");
        await qc.invalidateQueries({
          queryKey: ["crm-item", "/admin/tailor-made-enquiries", id],
        });
      }
      setConfirm(null);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      {convertedBooking ? (
        <Link
          href={`/admin/bookings/${convertedBooking}`}
          className="inline-block text-forest-700 underline"
        >
          Open converted booking
        </Link>
      ) : (
        <>
          <EntityForm
            sections={sections}
            initial={initial as Record<string, unknown>}
            aside={<QuoteTotals />}
            readOnly={!can("enquiries:update")}
            submitLabel="Save quote"
            onDirtyChange={setDirty}
            onSubmit={async (payload) => {
              await api.put(
                `/admin/tailor-made-enquiries/${id}/quote`,
                payload,
              );
              await qc.invalidateQueries({
                queryKey: ["crm-item", "/admin/tailor-made-enquiries", id],
              });
            }}
          />
          <div className="flex flex-wrap gap-3">
            {can("enquiries:update") && (
              <Button
                variant="outline"
                disabled={dirty || !quote?.items?.length || !!quote.sentAt}
                onClick={() => setConfirm("send")}
              >
                {quote?.sentAt
                  ? "Quote send already attempted"
                  : "Send saved quote by email"}
              </Button>
            )}
            {!!quote?.items?.length && (
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      [
                        `Quote ${reference ?? ""}`,
                        ...quote.items!.map(
                          (item) =>
                            `${item.description}: ${item.quantity} × ${item.unitPrice}`,
                        ),
                        `Discount: ${quote.discount ?? 0}`,
                        `Total: ${quote.currency} ${quote.total}`,
                        `Valid until: ${quote.validUntil?.slice(0, 10)}`,
                        quote.notes ?? "",
                      ].join("\n"),
                    );
                    toast.success("WhatsApp message copied");
                  } catch {
                    toast.error(
                      "Clipboard unavailable. Allow clipboard access and retry.",
                    );
                  }
                }}
              >
                Copy WhatsApp quote
              </Button>
            )}
            {can("enquiries:update") && can("bookings:create") && (
              <Button disabled={dirty} onClick={() => setConfirm("convert")}>
                Convert to booking
              </Button>
            )}
          </div>
        </>
      )}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm === "send"
            ? "Send saved quote by email?"
            : "Convert enquiry to booking?"
        }
        message={
          confirm === "send"
            ? "The saved quote will be sent to the guest's email address."
            : "Customer details, dates, travellers and the saved quote will be copied. This enquiry can only create one booking."
        }
        confirmLabel={confirm === "send" ? "Send quote" : "Convert"}
        loading={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={action}
      />
    </div>
  );
}
