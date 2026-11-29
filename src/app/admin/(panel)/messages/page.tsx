"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ContactInbox } from "@/components/admin/ContactInbox";
function Inbox() { const params = useSearchParams(); return <ContactInbox initialStatus={params.get("status") ?? ""} />; }
export default function MessagesPage() { return <Suspense><Inbox /></Suspense>; }
