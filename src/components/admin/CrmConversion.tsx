"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { EntityForm } from "./form/EntityForm";
import type { FormSection } from "./form/types";
const sections: FormSection[] = [
  {
    title: "Convert to enquiry",
    description:
      "The source conversation is copied into the enquiry. Repeating conversion opens the existing enquiry.",
    fields: [
      { name: "name", label: "Guest name", type: "text", required: true },
      { name: "email", label: "Email", type: "email", required: true },
      { name: "phone", label: "Phone", type: "text" },
      {
        name: "requirements",
        label: "Additional requirements",
        type: "textarea",
      },
    ],
  },
];
export function CrmConversion({
  kind,
  id,
  initial,
}: {
  kind: "contact-messages" | "chats";
  id: string;
  initial: Record<string, unknown>;
}) {
  const { can } = useAuth();
  const router = useRouter();
  if (
    !can("enquiries:create") ||
    !can(kind === "chats" ? "bookings:update" : "contacts:update")
  )
    return null;
  return (
    <EntityForm
      sections={sections}
      initial={initial}
      submitLabel="Convert to enquiry"
      onSubmit={async (payload) => {
        const response = await api.post<{ id: string }>(
          `/admin/${kind}/${id}/convert`,
          payload,
        );
        router.push(`/admin/tailor-made/${response.data.id}`);
      }}
    />
  );
}
