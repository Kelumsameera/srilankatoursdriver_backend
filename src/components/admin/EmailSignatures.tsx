"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Input, Label, PageHeader, Select, Textarea } from "./ui";
import { emailApi, EmailApiError } from "@/lib/email/client";
import type { EmailAccountPublic, EmailSignature } from "@/lib/email/types";

const empty = (accountId: string): EmailSignature => ({ accountId, name: "Default", businessName: "Sri Lanka Tours Driver", senderName: "", jobTitle: "", phone: "", whatsapp: "", email: "", website: "", logoUrl: "", socialLinks: [], html: "", text: "", autoSelect: true });

export function EmailSignatures() {
  const [accounts, setAccounts] = useState<EmailAccountPublic[]>([]);
  const [accountId, setAccountId] = useState("");
  const [signature, setSignature] = useState<EmailSignature>(empty(""));
  useEffect(() => { void emailApi.get<EmailAccountPublic[]>("/accounts").then((list) => { setAccounts(list); setAccountId(list[0]?.id ?? ""); }); }, []);
  useEffect(() => { if (!accountId) return; void emailApi.get<EmailSignature | null>(`/accounts/${accountId}/signature`).then((data) => setSignature(data ?? empty(accountId))); }, [accountId]);
  async function save() {
    try { await emailApi.post(`/accounts/${accountId}/signature`, signature); toast.success("Signature saved"); } catch (error) { toast.error(error instanceof EmailApiError ? error.message : "Unable to save signature"); }
  }
  return <div className="space-y-5"><PageHeader title="Email Signatures" description="Independent signatures per account. HTML is sanitized server-side." /><Card><div className="grid gap-3"><div><Label htmlFor="signature-account">Account</Label><Select id="signature-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.emailAddress}</option>)}</Select></div><Field label="Name" value={signature.name} onChange={(value) => setSignature({ ...signature, name: value })} /><Field label="Business name" value={signature.businessName ?? ""} onChange={(value) => setSignature({ ...signature, businessName: value })} /><Field label="Sender name" value={signature.senderName ?? ""} onChange={(value) => setSignature({ ...signature, senderName: value })} /><Field label="Job title" value={signature.jobTitle ?? ""} onChange={(value) => setSignature({ ...signature, jobTitle: value })} /><Field label="Phone" value={signature.phone ?? ""} onChange={(value) => setSignature({ ...signature, phone: value })} /><Field label="WhatsApp" value={signature.whatsapp ?? ""} onChange={(value) => setSignature({ ...signature, whatsapp: value })} /><Field label="Email" value={signature.email ?? ""} onChange={(value) => setSignature({ ...signature, email: value })} /><Field label="Website" value={signature.website ?? ""} onChange={(value) => setSignature({ ...signature, website: value })} /><Field label="Logo URL" value={signature.logoUrl ?? ""} onChange={(value) => setSignature({ ...signature, logoUrl: value })} /><div><Label htmlFor="signature-html">Custom HTML</Label><Textarea id="signature-html" value={signature.html ?? ""} onChange={(event) => setSignature({ ...signature, html: event.target.value })} className="min-h-28" /></div><div><Label htmlFor="signature-text">Plain text</Label><Textarea id="signature-text" value={signature.text ?? ""} onChange={(event) => setSignature({ ...signature, text: event.target.value })} className="min-h-24" /></div><Button onClick={() => void save()}>Save signature</Button></div></Card></div>;
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = `signature-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return <div><Label htmlFor={id}>{label}</Label><Input id={id} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}
