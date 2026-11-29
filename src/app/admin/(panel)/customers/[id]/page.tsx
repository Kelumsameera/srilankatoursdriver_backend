"use client";
import { use } from "react";
import { CustomerProfilePanel } from "@/components/admin/CustomerProfilePanel";
export default function CustomerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <CustomerProfilePanel id={id} />;
}
