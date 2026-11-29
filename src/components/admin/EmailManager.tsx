"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Archive, Inbox, Mail, PenSquare, RefreshCw, Search, Send, Settings, ShieldAlert, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, ConfirmDialog, Empty, ErrorBlock, Input, Label, LoadingBlock, PageHeader, Select, StatusBadge } from "./ui";
import { EmailComposer, type ComposeInitial } from "./EmailComposer";
import { emailApi, EmailApiError } from "@/lib/email/client";
import type { EmailAccountPublic, EmailFolder, EmailListResult, EmailMessage } from "@/lib/email/types";

const FOLDER_NAV = [
  { label: "Inbox", folder: "INBOX", icon: Inbox },
  { label: "Sent", folder: "SENT", icon: Send },
  { label: "Drafts", folder: "DRAFT", icon: Mail },
  { label: "Starred", folder: "STARRED", icon: Star },
  { label: "Archive", folder: "ARCHIVE", icon: Archive },
  { label: "Spam", folder: "SPAM", icon: ShieldAlert },
  { label: "Trash", folder: "TRASH", icon: Trash2 },
  { label: "All Mail", folder: "ALL", icon: Mail },
];

export function EmailManager() {
  const [accounts, setAccounts] = useState<EmailAccountPublic[]>([]);
  const [accountId, setAccountId] = useState("");
  const [folders, setFolders] = useState<EmailFolder[]>([]);
  const [folder, setFolder] = useState("INBOX");
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [limit] = useState(25);
  const [selected, setSelected] = useState<EmailMessage | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [hasAttachment, setHasAttachment] = useState(false);
  const [since, setSince] = useState("");
  const [before, setBefore] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<ComposeInitial>({});
  const [bulk, setBulk] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const abort = useRef<AbortController | null>(null);

  // Debounced search.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadAccounts = useCallback(async () => {
    try {
      const list = await emailApi.get<EmailAccountPublic[]>("/accounts");
      setAccounts(list);
      setAccountId((current) => current && list.some((item) => item.id === current) ? current : list[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof EmailApiError ? err.message : "Unable to load email accounts");
    }
  }, []);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  const loadFolders = useCallback(async () => {
    if (!accountId) return;
    try {
      const list = await emailApi.get<EmailFolder[]>(`/accounts/${accountId}/folders`);
      setFolders(list);
    } catch {
      // Folder listing can fail independently; messages may still load.
    }
  }, [accountId]);

  const loadMessages = useCallback(async () => {
    if (!accountId) { setLoading(false); return; }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ folder: providerFolder(folder, accounts.find((item) => item.id === accountId)?.provider ?? "titan"), offset: String(offset), limit: String(limit), unreadOnly: String(unreadOnly), starredOnly: String(starredOnly), hasAttachment: String(hasAttachment) });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (since) params.set("since", since);
      if (before) params.set("before", before);
      const result = await emailApi.get<EmailListResult>(`/accounts/${accountId}/messages?${params.toString()}`);
      if (controller.signal.aborted) return;
      setMessages(result.items);
      setTotal(result.total);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof EmailApiError ? err.message : "Unable to load messages");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [accountId, accounts, folder, offset, limit, unreadOnly, starredOnly, hasAttachment, since, before, debouncedSearch]);

  useEffect(() => { void loadFolders(); }, [loadFolders]);
  useEffect(() => { void loadMessages(); }, [loadMessages]);

  // Cancel stale requests and clear previous-account data on account switch.
  useEffect(() => {
    abort.current?.abort();
    setMessages([]);
    setSelected(null);
    setFolders([]);
    setBulk(new Set());
    setOffset(0);
    setLoading(Boolean(accountId));
  }, [accountId]);

  // Controlled polling only while page is visible.
  useEffect(() => {
    if (!accountId) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void loadMessages(); }, 60_000);
    return () => clearInterval(timer);
  }, [accountId, loadMessages]);

  const account = accounts.find((item) => item.id === accountId);

  async function refresh() {
    try { await emailApi.post(`/accounts/${accountId}/sync`, {}); } catch { /* provider listing can still work */ }
    await Promise.all([loadFolders(), loadMessages(), loadAccounts()]);
  }

  async function openMessage(message: EmailMessage) {
    try {
      const full = await emailApi.get<EmailMessage>(`/accounts/${accountId}/messages/${encodeURIComponent(message.id)}?folder=${encodeURIComponent(message.folder)}`);
      setSelected(full);
      if (!full.read) await patchMessage(full, { action: "read", folder: full.folder }, false);
    } catch (err) { toast.error(err instanceof EmailApiError ? err.message : "Unable to open message"); }
  }

  async function patchMessage(message: EmailMessage, body: Record<string, unknown>, reload = true) {
    try {
      await emailApi.patch(`/accounts/${accountId}/messages/${encodeURIComponent(message.id)}`, { folder: message.folder, ...body });
      if (reload) { await loadMessages(); if (selected?.id === message.id) setSelected(null); }
    } catch (err) { toast.error(err instanceof EmailApiError ? err.message : "Unable to update message"); }
  }

  function startCompose(initial: ComposeInitial = {}) { setComposeInitial({ accountId, ...initial }); setComposeOpen(true); }

  const visibleMessages = useMemo(() => messages, [messages]);

  return (
    <div className="space-y-5">
      <PageHeader title="Email Management" description="Gmail-inspired multi-account email inside Admin. No external webmail required." actions={<><Button onClick={() => startCompose()}><PenSquare className="h-4 w-4" /> Compose</Button><Link href="/admin/email/settings" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold"><Settings className="me-2 h-4 w-4" /> Settings</Link></>} />
      {accounts.length === 0 ? <Empty>No email accounts configured. Connect Titan or Gmail in Email Settings.</Empty> : (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[260px_minmax(0,1fr)_360px]">
          <Card title="Accounts">
            <div className="mb-4">
              <Label htmlFor="email-account">Account</Label>
              <Select id="email-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>{accounts.map((item) => <option key={item.id} value={item.id}>{item.emailAddress}</option>)}</Select>
              {account && <div className="mt-3 space-y-1 text-xs text-slate-500"><p>{account.provider} · <StatusBadge status={account.status} /></p><p>Unread: {account.unreadCount}</p><p>Last sync: {account.lastSuccessfulSyncAt ? new Date(account.lastSuccessfulSyncAt).toLocaleString() : "Never"}</p></div>}
            </div>
            <nav className="space-y-1" aria-label="Mail folders">
              {FOLDER_NAV.map((item) => { const Icon = item.icon; return <button key={item.folder} type="button" onClick={() => { setFolder(item.folder); setOffset(0); setSelected(null); }} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm ${folder === item.folder ? "bg-forest-50 font-semibold text-forest-800" : "text-slate-600 hover:bg-slate-50"}`}><Icon className="h-4 w-4" />{item.label}</button>; })}
            </nav>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase text-slate-400">Folders & labels</p>
              {folders.filter((item) => !["inbox", "sent", "drafts", "spam", "trash"].includes(item.kind)).map((item) => <button key={item.id} type="button" className="block w-full truncate rounded px-3 py-1.5 text-start text-sm text-slate-600 hover:bg-slate-50" onClick={() => { setFolder(item.path); setOffset(0); }}>{item.name}</button>)}
              <Link href="/admin/email/templates" className="mt-3 block rounded px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">Email Templates</Link>
              <Link href="/admin/email/signatures" className="block rounded px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">Email Signatures</Link>
            </div>
          </Card>
          <Card title={`${folder} · ${total} messages`} actions={<Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw className="h-4 w-4" /> Refresh</Button>}>
            <div className="mb-4 space-y-3">
              <label className="relative block"><span className="sr-only">Search email</span><Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input className="ps-9" placeholder="Search sender, subject, body, labels..." value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></label>
              <div className="flex flex-wrap gap-3 text-sm"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={unreadOnly} onChange={(event) => setUnreadOnly(event.target.checked)} /> Unread</label><label className="inline-flex items-center gap-2"><input type="checkbox" checked={starredOnly} onChange={(event) => setStarredOnly(event.target.checked)} /> Starred</label><label className="inline-flex items-center gap-2"><input type="checkbox" checked={hasAttachment} onChange={(event) => setHasAttachment(event.target.checked)} /> Attachments</label><Input type="date" aria-label="From date" value={since} onChange={(event) => setSince(event.target.value)} className="w-auto" /><Input type="date" aria-label="Before date" value={before} onChange={(event) => setBefore(event.target.value)} className="w-auto" /></div>
              <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => { for (const id of bulk) { const message = messages.find((item) => item.id === id); if (message) void patchMessage(message, { action: "read" }, false); } setBulk(new Set()); void loadMessages(); }}>Mark read</Button><Button variant="outline" size="sm" onClick={() => { for (const id of bulk) { const message = messages.find((item) => item.id === id); if (message) void patchMessage(message, { action: "archive" }, false); } setBulk(new Set()); void loadMessages(); }}>Archive</Button><Button variant="outline" size="sm" onClick={() => setConfirmDelete(true)}>Trash</Button></div>
            </div>
            {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={() => void loadMessages()} /> : visibleMessages.length === 0 ? <Empty>No messages match these filters.</Empty> : <ul className="divide-y divide-slate-100">{visibleMessages.map((message) => <li key={message.id}><div className="flex items-start gap-2 p-3 hover:bg-slate-50"><input type="checkbox" aria-label={`Select ${message.subject}`} checked={bulk.has(message.id)} onChange={(event) => { const next = new Set(bulk); if (event.target.checked) next.add(message.id); else next.delete(message.id); setBulk(next); }} /><button type="button" className="min-w-0 flex-1 text-start" onClick={() => void openMessage(message)}><span className="flex items-center gap-2"><strong className="truncate text-sm">{message.subject || "(no subject)"}</strong>{!message.read && <span className="h-2 w-2 rounded-full bg-forest-600" aria-label="Unread" />}{message.starred && <Star className="h-3 w-3 text-amber-500" />}</span><span className="block truncate text-xs text-slate-500">{message.from.map((address) => address.name ?? address.address).join(", ")}</span><span className="block truncate text-xs text-slate-500">{message.snippet}</span></button><Button variant="ghost" size="sm" onClick={() => void patchMessage(message, { action: message.starred ? "unstarred" : "starred", folder: message.folder })} aria-label="Star"><Star className="h-4 w-4" /></Button></div></li>)}</ul>}
            <div className="mt-4 flex items-center justify-between"><Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Button><Button variant="outline" size="sm" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>Next</Button></div>
          </Card>
          <Card title="Reading pane">
            {!selected ? <Empty>Select a message to read.</Empty> : <div className="space-y-4"><div><h3 className="text-lg font-semibold">{selected.subject || "(no subject)"}</h3><p className="text-xs text-slate-500">From {selected.from.map((address) => address.address).join(", ")} · {new Date(selected.date).toLocaleString()}</p><p className="text-xs text-slate-500">To {selected.to.map((address) => address.address).join(", ")}</p>{selected.cc.length > 0 && <p className="text-xs text-slate-500">CC {selected.cc.map((address) => address.address).join(", ")}</p>}</div><div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => startCompose({ to: selected.from.map((address) => address.address).join(", "), subject: selected.subject.toLowerCase().startsWith("re:") ? selected.subject : `Re: ${selected.subject}`, html: `<br><blockquote>${escapeHtml(selected.text)}</blockquote>`, inReplyTo: selected.messageId, references: selected.references, threadId: selected.threadId })}>Reply</Button><Button variant="outline" size="sm" onClick={() => startCompose({ subject: selected.subject.toLowerCase().startsWith("fwd:") ? selected.subject : `Fwd: ${selected.subject}`, html: `<blockquote>${escapeHtml(selected.text)}</blockquote>` })}>Forward</Button><Button variant="outline" size="sm" onClick={() => void patchMessage(selected, { action: selected.starred ? "unstarred" : "starred", folder: selected.folder })}>Star</Button><Button variant="outline" size="sm" onClick={() => void patchMessage(selected, { action: "archive", folder: selected.folder })}>Archive</Button><Button variant="outline" size="sm" onClick={() => void patchMessage(selected, { action: "trash", folder: selected.folder })}>Trash</Button></div>{selected.hasAttachments && <ul className="space-y-1">{selected.attachments.map((attachment) => <li key={attachment.id ?? attachment.filename}><a className="text-sm text-forest-700 underline" href={`/api/admin/email/accounts/${accountId}/messages/${encodeURIComponent(selected.id)}/attachments/${encodeURIComponent(attachment.id ?? attachment.providerAttachmentId ?? attachment.filename)}?folder=${encodeURIComponent(selected.folder)}`}>{attachment.filename}</a></li>)}</ul>}{selected.html ? <div className="prose max-w-none rounded-xl border border-slate-200 bg-white p-4 text-sm" dangerouslySetInnerHTML={{ __html: selected.html }} /> : <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-4 text-sm">{selected.text}</pre>}</div>}
          </Card>
        </div>
      )}
      <ConfirmDialog open={confirmDelete} title="Move selected to Trash?" message="Selected messages will be moved to Trash where supported." confirmLabel="Move to Trash" onCancel={() => setConfirmDelete(false)} onConfirm={async () => { for (const id of bulk) { const message = messages.find((item) => item.id === id); if (message) await patchMessage(message, { action: "trash", folder: message.folder }, false); } setBulk(new Set()); setConfirmDelete(false); await loadMessages(); }} />
      {composeOpen && accounts.length > 0 && <EmailComposer accounts={accounts} initial={composeInitial} onClose={() => setComposeOpen(false)} onSent={() => void refresh()} />}
    </div>
  );
}

function providerFolder(folder: string, provider: string): string {
  if (provider !== "gmail") return folder === "SENT" ? guessTitanSent(folder) : folder;
  const map: Record<string, string> = { INBOX: "INBOX", SENT: "SENT", DRAFT: "DRAFT", STARRED: "STARRED", ARCHIVE: "ALL", SPAM: "SPAM", TRASH: "TRASH", ALL: "ALL" };
  return map[folder] ?? folder;
}

function guessTitanSent(folder: string) { return folder === "SENT" ? "Sent" : folder; }

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
