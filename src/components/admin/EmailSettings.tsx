"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Input, Label, PageHeader } from "./ui";
import { emailApi, EmailApiError } from "@/lib/email/client";
import type { EmailAccountPublic } from "@/lib/email/types";

export function EmailSettings() {
  const [accounts, setAccounts] = useState<EmailAccountPublic[]>([]);
  const [emailAddress, setEmailAddress] = useState("info@srilankatoursdriver.com");
  const [displayName, setDisplayName] = useState("Sri Lanka Tours Driver");
  const [password, setPassword] = useState("");
  const [appendSent, setAppendSent] = useState(false);
  const load = async () => setAccounts(await emailApi.get<EmailAccountPublic[]>("/accounts"));
  useEffect(() => { void load().catch((error) => toast.error(error instanceof EmailApiError ? error.message : "Unable to load accounts")); }, []);
  async function addTitan() {
    try { await emailApi.post("/accounts", { provider: "titan", emailAddress, displayName, password, appendSent }); setPassword(""); await load(); toast.success("Titan account connected and tested"); } catch (error) { toast.error(error instanceof EmailApiError ? error.message : "Unable to connect Titan"); }
  }
  async function test(accountId: string) { try { await emailApi.post(`/accounts/${accountId}/test-connection`, {}); await load(); toast.success("Connection test completed"); } catch (error) { toast.error(error instanceof EmailApiError ? error.message : "Connection test failed"); } }
  async function disconnect(accountId: string) { try { await emailApi.post(`/accounts/${accountId}/disconnect`, {}); await load(); toast.success("Account disconnected"); } catch (error) { toast.error(error instanceof EmailApiError ? error.message : "Unable to disconnect"); } }
  return <div className="space-y-5"><PageHeader title="Email Settings" description="Connect independent Titan and Gmail accounts. Credentials stay server-side and encrypted." /><Card title="Connected accounts">{accounts.length === 0 ? <p className="text-sm text-slate-500">No accounts.</p> : <ul className="space-y-3">{accounts.map((account) => <li key={account.id} className="rounded-xl border border-slate-200 p-4"><strong>{account.emailAddress}</strong><p className="text-sm text-slate-500">{account.provider} · {account.status}</p>{account.lastError && <p className="text-xs text-red-600">{account.lastError}</p>}<div className="mt-3 flex gap-2"><Button variant="outline" size="sm" onClick={() => void test(account.id)}>Test connection</Button><Button variant="outline" size="sm" onClick={() => void emailApi.post(`/accounts/${account.id}/sync`, {}).then(() => load())}>Sync</Button><Button variant="danger" size="sm" onClick={() => void disconnect(account.id)}>Disconnect</Button></div></li>)}</ul>}</Card><Card title="Connect Gmail"><p className="mb-3 text-sm text-slate-500">Only srilankatoursdriver@gmail.com is accepted. Uses official Gmail API + OAuth2 with PKCE and refresh-token encryption.</p><Button onClick={() => { // OAuth must navigate to the external Google authorization endpoint, not a Next.js page.
// eslint-disable-next-line @next/next/no-location-assign-relative-destination
window.location.assign("/api/admin/email/oauth/google"); }}>Connect Gmail</Button></Card><Card title="Add Titan account"><div className="grid gap-3"><div><Label htmlFor="titan-email">Email address</Label><Input id="titan-email" value={emailAddress} onChange={(event) => setEmailAddress(event.target.value)} /></div><div><Label htmlFor="titan-name">Display name</Label><Input id="titan-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></div><div><Label htmlFor="titan-password">Password or application password</Label><Input id="titan-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" /></div><label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={appendSent} onChange={(event) => setAppendSent(event.target.checked)} /> Append sent message to Sent if provider does not already store it</label><Button onClick={() => void addTitan()}>Connect Titan</Button></div></Card></div>;
}
