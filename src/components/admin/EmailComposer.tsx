"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Maximize2, Paperclip, Save, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, ConfirmDialog, Input, Label, Select, Textarea } from "./ui";
import { RichTextEditor } from "./form/RichTextEditor";
import { emailApi, EmailApiError } from "@/lib/email/client";
import type { EmailAccountPublic, EmailDraft } from "@/lib/email/types";

export interface ComposeInitial {
  accountId?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  html?: string;
  text?: string;
  inReplyTo?: string;
  references?: string[];
  threadId?: string;
  draftId?: string;
}

interface AttachmentItem {
  file: File;
  previewUrl?: string;
}

const HTML_MARKER = "<!--cms-html-->";

export function EmailComposer({
  accounts,
  initial,
  onClose,
  onSent,
}: {
  accounts: EmailAccountPublic[];
  initial?: ComposeInitial;
  onClose: () => void;
  onSent?: () => void;
}) {
  const defaultAccount = initial?.accountId ?? accounts[0]?.id ?? "";
  const [accountId, setAccountId] = useState(defaultAccount);
  const [to, setTo] = useState(initial?.to ?? "");
  const [cc, setCc] = useState(initial?.cc ?? "");
  const [bcc, setBcc] = useState(initial?.bcc ?? "");
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [html, setHtml] = useState(initial?.html ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showCc, setShowCc] = useState(Boolean(initial?.cc));
  const [showBcc, setShowBcc] = useState(Boolean(initial?.bcc));
  const [draftId, setDraftId] = useState<string | undefined>(initial?.draftId);
  const [inReplyTo] = useState(initial?.inReplyTo);
  const [references] = useState(initial?.references ?? []);
  const [threadId] = useState(initial?.threadId);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const account = accounts.find((item) => item.id === accountId) ?? accounts[0];
  const fromAddress = account?.emailAddress ?? "";

  const plainText = useMemo(() => text, [text]);

  // Unsaved changes protection.
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Auto-save drafts. Attachments remain local until send; draft metadata is saved.
  useEffect(() => {
    if (!dirty || !accountId || sending) return;
    const timer = setTimeout(() => void saveDraft(), 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, accountId, to, cc, bcc, subject, html, text, sending]);

  async function saveDraft(): Promise<EmailDraft | null> {
    if (!accountId) return null;
    setSaving(true);
    try {
      const body = {
        from: { address: fromAddress, name: account?.displayName ?? "" },
        to,
        cc,
        bcc,
        subject,
        html,
        text: plainText,
        ...(inReplyTo ? { inReplyTo } : {}),
        references,
        ...(threadId ? { threadId } : {}),
      };
      const saved = draftId
        ? await emailApi.patch<EmailDraft>(`/accounts/${accountId}/drafts/${draftId}`, body)
        : await emailApi.post<EmailDraft>(`/accounts/${accountId}/drafts`, body);
      setDraftId(saved.id);
      setDirty(false);
      setLastSaved(new Date().toLocaleTimeString());
      return saved;
    } catch (error) {
      toast.error(error instanceof EmailApiError ? error.message : "Unable to save draft");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function send() {
    if (!accountId || !to.trim() || !subject.trim()) {
      toast.error("From, To and Subject are required");
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.set("from", JSON.stringify({ address: fromAddress, name: account?.displayName ?? "" }));
      form.set("to", to);
      form.set("cc", cc);
      form.set("bcc", bcc);
      form.set("subject", subject);
      form.set("html", html.replace(HTML_MARKER, ""));
      form.set("text", plainText);
      form.set("confirmed", "true");
      form.set("appendSignature", "true");
      form.set("idempotencyKey", `${accountId}:${crypto.randomUUID()}`);
      if (inReplyTo) form.set("inReplyTo", inReplyTo);
      if (references.length) form.set("references", JSON.stringify(references));
      if (threadId) form.set("threadId", threadId);
      for (const item of attachments) form.append("attachments", item.file, item.file.name);
      await emailApi.postForm(`/accounts/${accountId}/send`, form);
      toast.success("Email accepted by provider. Delivery is not guaranteed.");
      setDirty(false);
      if (draftId) await emailApi.del(`/accounts/${accountId}/drafts/${draftId}`).catch(() => undefined);
      onSent?.();
      onClose();
    } catch (error) {
      toast.error(error instanceof EmailApiError ? error.message : "Email was not sent; check provider delivery before trying again");
    } finally {
      setSending(false);
      setConfirmSend(false);
    }
  }

  const markDirty = () => setDirty(true);

  return (
    <div className={fullscreen ? "fixed inset-0 z-50 bg-white p-4" : "fixed bottom-4 end-4 z-40 w-[min(760px,calc(100vw-2rem))]"}>
      <Card className="shadow-2xl" title="Compose email" actions={<div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setMinimized(!minimized)} aria-label="Minimize compose">{minimized ? <Maximize2 className="h-4 w-4" /> : "–"}</Button><Button variant="ghost" size="sm" onClick={() => setMaximized(!maximized)} aria-label="Maximize compose"><Maximize2 className="h-4 w-4" /></Button><Button variant="ghost" size="sm" onClick={() => setFullscreen(!fullscreen)} aria-label="Fullscreen compose"><Maximize2 className="h-4 w-4" /></Button><Button variant="ghost" size="sm" onClick={onClose} aria-label="Close compose"><X className="h-4 w-4" /></Button></div>}>
        {!minimized && (
          <div className={`space-y-3 ${maximized ? "max-h-[80vh] overflow-auto" : ""}`}>
            <div>
              <Label htmlFor="email-from">From account</Label>
              <Select id="email-from" value={accountId} onChange={(event) => { setAccountId(event.target.value); markDirty(); }}>
                {accounts.map((item) => <option key={item.id} value={item.id}>{item.emailAddress} ({item.provider})</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="email-to" required>To</Label>
              <Input id="email-to" value={to} onChange={(event) => { setTo(event.target.value); markDirty(); }} placeholder="recipient@example.com" autoComplete="off" />
              <div className="mt-1 flex gap-3 text-xs"><button type="button" className="text-forest-700" onClick={() => setShowCc(!showCc)}>Cc</button><button type="button" className="text-forest-700" onClick={() => setShowBcc(!showBcc)}>Bcc</button></div>
            </div>
            {showCc && <div><Label htmlFor="email-cc">CC</Label><Input id="email-cc" value={cc} onChange={(event) => { setCc(event.target.value); markDirty(); }} /></div>}
            {showBcc && <div><Label htmlFor="email-bcc">BCC</Label><Input id="email-bcc" value={bcc} onChange={(event) => { setBcc(event.target.value); markDirty(); }} /></div>}
            <div><Label htmlFor="email-subject" required>Subject</Label><Input id="email-subject" value={subject} onChange={(event) => { setSubject(event.target.value); markDirty(); }} maxLength={998} /></div>
            <div><Label htmlFor="email-body">Body</Label><RichTextEditor id="email-body" value={html} onChange={(value) => { setHtml(value.replace(HTML_MARKER, "")); markDirty(); }} /></div>
            <div><Label htmlFor="email-text">Plain text alternative</Label><Textarea id="email-text" value={plainText} onChange={(event) => { setText(event.target.value); markDirty(); }} className="min-h-24" /></div>
            <div>
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Paperclip className="h-4 w-4" /> Attach files</Button>
              <input ref={fileInput} type="file" multiple className="sr-only" onChange={(event) => { const files = [...(event.target.files ?? [])]; setAttachments((current) => [...current, ...files.map((file) => ({ file, previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined }))]); markDirty(); }} />
              {attachments.length > 0 && <ul className="mt-2 space-y-2">{attachments.map((item, index) => <li key={`${item.file.name}-${index}`} className="flex items-center justify-between rounded-lg border border-slate-200 p-2 text-sm">{item.previewUrl && <Image src={item.previewUrl} alt="" width={40} height={40} className="h-10 w-10 rounded object-cover" unoptimized />}<span className="truncate">{item.file.name} · {Math.ceil(item.file.size / 1024)} KB</span><Button variant="ghost" size="sm" onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))} aria-label={`Remove ${item.file.name}`}><X className="h-4 w-4" /></Button></li>)}</ul>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">{saving ? "Saving…" : lastSaved ? `Draft saved ${lastSaved}` : dirty ? "Unsaved changes" : "Draft"}</span>
              <div className="flex gap-2"><Button variant="outline" onClick={() => void saveDraft()} loading={saving}><Save className="h-4 w-4" /> Save draft</Button><Button onClick={() => setConfirmSend(true)} loading={sending} disabled={!to.trim() || !subject.trim()}><Send className="h-4 w-4" /> Send</Button></div>
            </div>
          </div>
        )}
      </Card>
      <ConfirmDialog open={confirmSend} title="Send email?" message={`This will send from ${fromAddress} to ${to || "the listed recipients"}. Provider acceptance is not proof of inbox delivery.`} confirmLabel="Send email" loading={sending} onCancel={() => setConfirmSend(false)} onConfirm={() => void send()} />
    </div>
  );
}
