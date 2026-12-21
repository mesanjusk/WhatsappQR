"use client";

import * as React from "react";
import { toast } from "sonner";
import { Database, Trash2 } from "lucide-react";
import { api } from "@/lib/client-api";
import type { GlobalSettingsDoc } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, SwitchRow } from "@/components/ui/form";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ChangePasswordCard } from "@/components/shared/change-password";

type S = Omit<GlobalSettingsDoc, "_id" | "updatedAt">;

export function SettingsClient({ initial }: { initial: S & { _id?: string; updatedAt?: string } }) {
  const { _id: _i, updatedAt: _u, ...rest } = initial;
  void _i; void _u;
  const [s, setS] = React.useState<S>(rest);
  const [busy, setBusy] = React.useState(false);
  const [demoCount, setDemoCount] = React.useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [created, setCreated] = React.useState<{ restaurant: string; slug: string; login: string; password: string }[] | null>(null);
  const loadDemo = () => api<{ count: number }>("/api/admin/demo").then((d) => setDemoCount(d.count));
  React.useEffect(() => {
    loadDemo();
  }, []);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((p) => ({ ...p, [k]: v }));

  return (
    <>
      <PageHeader title="Global settings" description="Platform-wide defaults for SK QR Menu" />
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Platform</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Platform name"><Input value={s.platformName} onChange={(e) => set("platformName", e.target.value)} /></Field>
            <Field label="Support email"><Input type="email" value={s.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} /></Field>
            <Field label="Support phone"><Input value={s.supportPhone} onChange={(e) => set("supportPhone", e.target.value)} /></Field>
            <Field label="Support WhatsApp"><Input value={s.supportWhatsapp} onChange={(e) => set("supportWhatsapp", e.target.value)} /></Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Subscriptions</CardTitle><CardDescription>Restaurant data is never deleted when a subscription expires.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Default free trial (days)"><Input type="number" min={0} value={s.defaultTrialDays} onChange={(e) => set("defaultTrialDays", Number(e.target.value))} /></Field>
            <Field label="Default grace period (days)"><Input type="number" min={0} value={s.defaultGraceDays} onChange={(e) => set("defaultGraceDays", Number(e.target.value))} /></Field>
            <Field label="'Expiring soon' warning (days before expiry)"><Input type="number" min={1} value={s.expiringSoonDays} onChange={(e) => set("expiringSoonDays", Number(e.target.value))} /></Field>
            <Field label="After expiry + grace, customers see">
              <Select value={s.expiryBehaviour} onChange={(e) => set("expiryBehaviour", e.target.value as S["expiryBehaviour"])}>
                <option value="unavailable">A “temporarily unavailable” page</option>
                <option value="keep_visible">The menu as usual</option>
              </Select>
            </Field>
            <div className="sm:col-span-2"><SwitchRow label="Lock menu editing for expired subscriptions" description="Owners can still sign in, view their data and export it." checked={s.lockEditingWhenExpired} onChange={(v) => set("lockEditingWhenExpired", v)} /></div>
            <div className="sm:col-span-2">
              <Button loading={busy} onClick={async () => { setBusy(true); try { await api("/api/admin/settings", { method: "PUT", body: s }); toast.success("Settings saved"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Save settings</Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Database className="size-4" /> Demo data</CardTitle><CardDescription>Two demo restaurants for testing tenant isolation, menus and QR codes. Every demo record is flagged and can be removed safely.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <span className="text-sm">{demoCount == null ? "…" : demoCount ? `${demoCount} demo restaurant(s) present` : "No demo data"}</span>
            {!demoCount ? (
              <Button variant="outline" onClick={async () => { try { const r = await api<{ created: typeof created }>("/api/admin/demo", { method: "POST" }); setCreated(r.created); loadDemo(); } catch (e) { toast.error((e as Error).message); } }}>Create demo data</Button>
            ) : (
              <Button variant="destructive" onClick={() => setConfirmRemove(true)}><Trash2 /> Remove all demo data</Button>
            )}
          </CardContent>
        </Card>
        <ChangePasswordCard />
      </div>
      <ConfirmDialog open={confirmRemove} onClose={() => setConfirmRemove(false)} destructive title="Remove demo data?" description="Deletes only records flagged as demo (demo restaurants, their menus, users, QR codes and analytics)." confirmLabel="Remove" onConfirm={async () => { const r = await api<{ restaurants: number; records: number }>("/api/admin/demo", { method: "DELETE" }); toast.success(`Removed ${r.restaurants} restaurants (${r.records} records)`); setConfirmRemove(false); loadDemo(); }} />
      <Dialog open={!!created} onClose={() => setCreated(null)} title="Demo restaurants created" description="These passwords are shown only once." size="lg">
        {created && (
          <Table>
            <thead><tr><Th>Restaurant</Th><Th>Login WhatsApp number</Th><Th>Password</Th></tr></thead>
            <tbody>{created.map((c) => <tr key={c.slug}><Td><a className="text-primary underline" href={`/${c.slug}`} target="_blank" rel="noreferrer">{c.restaurant}</a></Td><Td className="text-xs">{c.login}</Td><Td><code className="text-xs">{c.password}</code></Td></tr>)}</tbody>
          </Table>
        )}
      </Dialog>
    </>
  );
}
