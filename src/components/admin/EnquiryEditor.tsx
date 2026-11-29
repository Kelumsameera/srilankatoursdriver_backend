"use client";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import type { FormSection } from "./form/types";
import { EntityForm } from "./form/EntityForm";
const sections: FormSection[] = [
  {
    title: "Guest and travel plans",
    description:
      "Complete dates and traveller details before converting this enquiry to a booking.",
    fields: [
      {
        name: "personal",
        label: "Guest",
        type: "group",
        fields: [
          {
            name: "firstName",
            label: "First name",
            type: "text",
            required: true,
          },
          { name: "lastName", label: "Last name", type: "text" },
          { name: "email", label: "Email", type: "email", required: true },
          { name: "phone", label: "Phone", type: "text" },
          { name: "whatsapp", label: "WhatsApp", type: "text" },
          { name: "country", label: "Country", type: "text" },
        ],
      },
      {
        name: "travel",
        label: "Dates",
        type: "group",
        fields: [
          { name: "arrivalDate", label: "Arrival", type: "date" },
          { name: "departureDate", label: "Departure", type: "date" },
        ],
      },
      {
        name: "travelers",
        label: "Travellers",
        type: "group",
        fields: [
          { name: "adults", label: "Adults", type: "number", min: 1 },
          { name: "children", label: "Children", type: "number", min: 0 },
          { name: "infants", label: "Infants", type: "number", min: 0 },
          { name: "childAges", label: "Children's ages", type: "text" },
        ],
      },
      {
        name: "additionalRequirements",
        label: "Requirements",
        type: "textarea",
      },
    ],
  },
];
export function EnquiryEditor({
  id,
  record,
}: {
  id: string;
  record: Record<string, unknown>;
}) {
  const { can } = useAuth();
  const qc = useQueryClient();
  return (
    <EntityForm
      sections={sections}
      initial={record}
      readOnly={!can("enquiries:update") || !!record.convertedBooking}
      submitLabel="Save enquiry details"
      onSubmit={async (payload) => {
        await api.patch(`/admin/tailor-made-enquiries/${id}`, payload);
        await qc.invalidateQueries({
          queryKey: ["crm-item", "/admin/tailor-made-enquiries", id],
        });
      }}
    />
  );
}
