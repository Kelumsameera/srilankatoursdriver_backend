"use client";
import { use } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { CrmConversion } from "@/components/admin/CrmConversion";
import {
  Card,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  Select,
} from "@/components/admin/ui";
interface Chat {
  _id: string;
  leadStatus: string;
  customerId?: string;
  convertedEnquiry?: string;
  contact?: { name?: string; email?: string; phone?: string };
  bookingDraft?: { customer?: { name?: string; email?: string; phone?: string } };
  messages: { role: string; text: string; createdAt: string }[];
}
export default function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { can } = useAuth();
  const query = useQuery({
    queryKey: ["chat-record", id],
    queryFn: () => api.get<Chat>(`/admin/chats/${id}`),
  });
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data || query.error)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const chat = query.data.data;
  return (
    <div className="space-y-5">
      <PageHeader title="Chat conversation" />
      {chat.customerId && can("customers:read") && (
        <Link
          href={`/admin/customers/${chat.customerId}`}
          className="text-forest-700 underline"
        >
          Open customer profile
        </Link>
      )}
      {can("bookings:update") && (
        <Select
          aria-label="Lead status"
          value={chat.leadStatus}
          onChange={async (event) => {
            try {
              await api.patch(`/admin/chats/${id}`, {
                leadStatus: event.target.value,
              });
              await query.refetch();
            } catch (error) {
              toast.error(errorMessage(error));
            }
          }}
        >
          {["none", "new", "contacted", "converted", "closed"].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      )}
      <Card title="Messages">
        <ol className="space-y-4">
          {chat.messages.map((message, index) => (
            <li key={index} className="rounded-xl bg-slate-50 p-4">
              <strong className="text-xs">{message.role}</strong>
              <p className="whitespace-pre-wrap break-words text-sm leading-7">
                {message.text}
              </p>
              <time className="text-xs text-slate-500">
                {message.createdAt?.slice(0, 10)}
              </time>
            </li>
          ))}
        </ol>
      </Card>
      {chat.convertedEnquiry ? <Link href={`/admin/tailor-made/${chat.convertedEnquiry}`} className="text-forest-700 underline">Open converted enquiry</Link> : <CrmConversion
        kind="chats"
        id={id}
        initial={{
          name: chat.contact?.name || chat.bookingDraft?.customer?.name || "",
          email: chat.contact?.email || chat.bookingDraft?.customer?.email || "",
          phone: chat.contact?.phone || chat.bookingDraft?.customer?.phone || "",
        }}
      />}
    </div>
  );
}
