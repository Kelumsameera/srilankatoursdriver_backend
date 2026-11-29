"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, downloadFile, errorMessage } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorBlock,
  Input,
  Label,
  LoadingBlock,
  PageHeader,
  PaginationBar,
  Select,
  StatusBadge,
  Textarea,
} from "./ui";
import { CrmConversion } from "./CrmConversion";
interface Message {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
  status: string;
  starred?: boolean;
  convertedEnquiry?: string;
  createdAt: string;
  replies?: { key: string; message: string; sentAt: string; status: string }[];
}
export function MessageThread({ id }: { id: string }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [reply, setReply] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["message-thread", id],
    queryFn: () => api.get<Message>(`/admin/contact-messages/${id}`),
  });
  const refresh = async () => {
    await query.refetch();
    await qc.invalidateQueries({ queryKey: ["inbox"] });
  };
  if (query.isLoading) return <LoadingBlock />;
  if (!query.data || query.error)
    return (
      <ErrorBlock
        message={errorMessage(query.error)}
        onRetry={() => query.refetch()}
      />
    );
  const message = query.data.data;
  const patch = async (payload: object) => {
    try {
      await api.patch(`/admin/contact-messages/${id}`, payload);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };
  return (
    <div className="space-y-5">
      <Card title={message.subject || "Contact message"}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <StatusBadge status={message.status} />
          <span className="text-sm">
            {message.name} · {message.email}
          </span>
        </div>
        <p className="whitespace-pre-wrap break-words text-sm leading-7">
          {message.message}
        </p>
        <p className="mt-4 text-xs text-slate-500">
          {new Date(message.createdAt).toLocaleString()}
        </p>
        {can("contacts:update") && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                patch({ status: message.status === "new" ? "read" : "new" })
              }
            >
              {message.status === "new" ? "Mark read" : "Mark unread"}
            </Button>
            <Button
              variant="outline"
              onClick={() => patch({ starred: !message.starred })}
            >
              {message.starred ? "Unstar" : "Star"}
            </Button>
            <Button
              variant="outline"
              onClick={() => patch({ status: "archived" })}
            >
              Archive
            </Button>
            <Button variant="outline" onClick={() => patch({ status: "spam" })}>
              Mark spam
            </Button>
          </div>
        )}
      </Card>
      <Card title="Reply thread">
        <ul className="space-y-4">
          {message.replies?.map((entry) => (
            <li key={entry.key} className="rounded-xl bg-slate-50 p-4 text-sm">
              <p className="whitespace-pre-wrap break-words">{entry.message}</p>
              <p className="mt-3 text-xs text-slate-500">
                {entry.sentAt?.slice(0, 10)} ·{" "}
                {entry.status === "failed"
                  ? "Delivery unconfirmed — check before resending"
                  : entry.status}
              </p>
            </li>
          ))}
        </ul>
        {can("contacts:update") && (
          <div className="mt-5 space-y-3">
            <Label htmlFor={`reply-${id}`}>Reply by email</Label>
            <Textarea
              id={`reply-${id}`}
              maxLength={10000}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
            />
            <Button
              disabled={!reply.trim() || busy}
              onClick={() => setConfirm(true)}
            >
              Send reply
            </Button>
          </div>
        )}
      </Card>
      {message.convertedEnquiry ? (
        <Link
          href={`/admin/tailor-made/${message.convertedEnquiry}`}
          className="text-forest-700 underline"
        >
          Open converted enquiry
        </Link>
      ) : (
        <CrmConversion
          kind="contact-messages"
          id={id}
          initial={{
            name: message.name,
            email: message.email,
            phone: message.phone,
          }}
        />
      )}
      <ConfirmDialog
        open={confirm}
        title="Send email reply?"
        message={`This reply will be sent to ${message.email} and saved in the thread.`}
        confirmLabel="Send reply"
        loading={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api.post(`/admin/contact-messages/${id}/reply`, {
              key,
              message: reply,
            });
            setKey(crypto.randomUUID());
            setReply("");
            setConfirm(false);
            toast.success("Reply accepted for delivery");
          } catch (error) {
            toast.error(errorMessage(error));
          } finally {
            await refresh();
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
export function ContactInbox({
  initialStatus = "",
}: {
  initialStatus?: string;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const query = useQuery({
    queryKey: ["inbox", search, status, page],
    queryFn: () =>
      api.get<Message[]>(
        `/admin/contact-messages?page=${page}&limit=25&search=${encodeURIComponent(search)}&status=${status}`,
      ),
  });
  return (
    <div className="space-y-5">
      <PageHeader
        title="Contact inbox"
        actions={
          <Button
            variant="outline"
            onClick={() =>
              downloadFile(
                `/admin/contact-messages/export?search=${encodeURIComponent(search)}&status=${status}`,
                "contact-messages.csv",
              ).catch((error) => toast.error(errorMessage(error)))
            }
          >
            Export CSV
          </Button>
        }
        description="Read messages, reply, archive and follow up with an enquiry."
      />
      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search messages"
          placeholder="Search name, subject or message"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          className="max-w-md"
        />
        <Select
          aria-label="Message status"
          value={status}
          className="max-w-xs"
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All messages</option>
          {["new", "read", "replied", "archived", "spam"].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid min-w-0 gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div>
          {query.isLoading ? (
            <LoadingBlock />
          ) : query.error ? (
            <ErrorBlock
              message={errorMessage(query.error)}
              onRetry={() => query.refetch()}
            />
          ) : (
            <>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {query.data?.data.map((message) => (
                  <li key={message._id}>
                    <button
                      type="button"
                      aria-pressed={selected === message._id}
                      onClick={() => setSelected(message._id)}
                      className={`block w-full p-4 text-start ${selected === message._id ? "bg-forest-50" : ""}`}
                    >
                      <strong className="block text-sm">
                        {message.starred && "★ "}
                        {message.subject || message.name}
                      </strong>
                      <span className="block text-xs text-slate-500">
                        {message.name} · {message.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {query.data?.meta && (
                <PaginationBar
                  page={page}
                  totalPages={query.data.meta.totalPages}
                  total={query.data.meta.total}
                  onPage={setPage}
                />
              )}
              {!query.data?.data.length && (
                <p className="p-4 text-sm text-slate-500">
                  No messages match these filters.
                </p>
              )}
            </>
          )}
        </div>
        <div className="min-w-0">
          {selected ? (
            <MessageThread key={selected} id={selected} />
          ) : (
            <Card title="Select a message">
              <p className="text-sm text-slate-500">
                Choose a message to read the thread and reply.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
