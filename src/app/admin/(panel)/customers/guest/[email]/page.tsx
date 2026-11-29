"use client";
import { use } from "react";
import { CustomerProfilePanel } from "@/components/admin/CustomerProfilePanel";
export default function GuestProfilePage({
  params,
}: {
  params: Promise<{ email: string }>;
}) {
  const { email } = use(params);
  return <CustomerProfilePanel email={email} />;
}
