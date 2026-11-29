"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Input, Label, PageHeader, Textarea } from "./ui";
import { emailApi, EmailApiError } from "@/lib/email/client";
import type { EmailTemplate } from "@/lib/email/types";

export function EmailTemplates() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [text, setText] = useState("");
  const [shared, setShared] = useState(false);
  const load = async () => setTemplates(await emailApi.get<EmailTemplate[]>("/templates"));
  useEffect(() => { void load().catch((error) => toast.error(error instanceof EmailApiError ? error.message : "Unable to load templates")); }, []);
  async function create() {
    try { await emailApi.post("/templates", { name, subject, html, text, shared }); setName(""); setSubject(""); setHtml(""); setText(""); await load(); toast.success("Template saved"); } catch (error) { toast.error(error instanceof EmailApiError ? error.message : "Unable to save template"); }
  }
  return <div className="space-y-5"><PageHeader title="Email Templates" description="Reusable templates with safe allow-listed variables such as {{customerName}}, {{bookingReference}}, {{tourTitle}}, {{price}}." /><Card title="Create template"><div className="grid gap-3"><div><Label htmlFor="template-name">Name</Label><Input id="template-name" value={name} onChange={(event) => setName(event.target.value)} /></div><div><Label htmlFor="template-subject">Subject</Label><Input id="template-subject" value={subject} onChange={(event) => setSubject(event.target.value)} /></div><div><Label htmlFor="template-html">HTML</Label><Textarea id="template-html" value={html} onChange={(event) => setHtml(event.target.value)} className="min-h-32" /></div><div><Label htmlFor="template-text">Plain text</Label><Textarea id="template-text" value={text} onChange={(event) => setText(event.target.value)} className="min-h-24" /></div><label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} /> Shared across accounts</label><Button onClick={() => void create()}>Save template</Button></div></Card><Card title="Templates">{templates.length === 0 ? <p className="text-sm text-slate-500">No templates yet.</p> : <ul className="space-y-2">{templates.map((template) => <li key={template.id} className="rounded-lg border border-slate-200 p-3"><strong>{template.name}</strong><p className="text-sm text-slate-500">{template.subject}</p><Button variant="danger" size="sm" className="mt-2" onClick={async () => { await emailApi.del(`/templates/${template.id}`); await load(); }}>Delete</Button></li>)}</ul>}</Card></div>;
}
