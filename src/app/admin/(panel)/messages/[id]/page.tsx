"use client";
import { use } from "react";
import Link from "next/link";
import { MessageThread } from "@/components/admin/ContactInbox";
export default function MessagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <div className="space-y-5">
      <Link
        href="/admin/messages"
        className="text-sm text-forest-700 underline"
      >
        Back to inbox
      </Link>
      <MessageThread id={id} />
    </div>
  );
}
