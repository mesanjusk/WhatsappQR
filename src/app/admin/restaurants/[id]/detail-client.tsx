"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArrowLeft, Download, ExternalLink, KeyRound, LayoutDashboard, Mail, PauseCircle, PlayCircle, Plus, Trash2, UserX, UserCheck } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatDate, formatDateTime, formatINR } from "@/lib/format";
import { SUB_STATUS_LABEL, type SubState } from "@/lib/subscription-status";
import type { RestaurantDoc, SubscriptionDoc, SubscriptionPlanDoc, PaymentDoc, UserDoc, AuditLogDoc } from "@/lib/types";
import { plain } from "@/lib/plain";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, Select, Textarea, Checkbox } from "@/components/ui/form";
import { Badge, EmptyState, Skeleton, Table, Tabs, Td, Th } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { InviteShare } from "@/components/shared/invite-share";
import { formatPhone } from "@/lib/phone";
import { RestaurantForm, restaurantPayload, type RestaurantFormValues } from "@/components/shared/restaurant-form";
import { MenuImportPanel } from "@/components/menu-import/menu-import-panel";
import { statusTone, subTone } from "../restaurants-client";

type R = ReturnType<typeof plain<RestaurantDoc>>;
type Plan = ReturnType<typeof plain<SubscriptionPlanDoc>>;
type Tab = "profile" | "users" | "subscription" | "menu" | "qr" | "activity";

export function RestaurantDetail({ restaurant: r, plans, appUrl }: { restaurant: R; plans: Plan[]; appUrl: string }) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>("profile");
  const [confirm, setConfirm] = React.useState<null | "suspend" | "activate" | "archive" | "delete">(null);
  const [deleteText, setDeleteText] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const setStatus = async (status: "active" | "suspended" | "archived") => {
    setBusy(true);
    try {
      await api(`/api/admin/restaurants/${r._id}`, { method: "PATCH", body: { status } });
      toast.success(`Restaurant ${status === "active" ? "activated" : status}`);
      setConfirm(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const openDashboard = async () => {
    const res = await api<{ redirect: string }>(`/api/admin/restaurants/${r._id}/act`, { method: "POST" });
    router.push(res.redirect);
  };

  return (
    <>
      <Link href="/admin/restaurants" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All restaurants</Link>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          {r.logo?.url ? <img src={r.logo.url} alt="" className="size-14 rounded-xl border object-contain" /> : <div className="flex size-14 items-center justify-center rounded-xl bg-primary text-xl font-bold text-primary-foreground">{r.name[0]}</div>}
          <div>
            <h1 className="text-2xl font-bold">{r.name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge tone={statusTone(r.status)} className="capitalize">{r.status}</Badge>
              <span>/{r.slug}</span><span>·</span><span>Created {formatDate(r.createdAt)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openDashboard}><LayoutDashboard /> Open dashboard</Button>
          <a href={`/${r.slug}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}><ExternalLink /> View menu</a>
          {r.status === "active" ? (
            <Button variant="outline" onClick={() => setConfirm("suspend")}><PauseCircle /> Suspend</Button>
          ) : (
            <Button variant="outline" onClick={() => setConfirm("activate")}><PlayCircle /> Activate</Button>
          )}
          {r.status !== "archived" && <Button variant="outline" onClick={() => setConfirm("archive")}><Archive /> Archive</Button>}
          <Button variant="destructive" onClick={() => setConfirm("delete")}><Trash2 /> Delete</Button>
        </div>
      </div>

      <div className="mb-5">
        <Tabs value={tab} onChange={setTab} tabs={[{ value: "profile", label: "Profile" }, { value: "users", label: "Users" }, { value: "subscription", label: "Subscription" }, { value: "menu", label: "Menu import" }, { value: "qr", label: "QR code" }, { value: "activity", label: "Activity" }]} />
      </div>

      {tab === "profile" && (
        <Card><CardContent className="pt-5">
          <RestaurantForm
            mode="admin-edit"
            initial={{ ...(r as unknown as RestaurantFormValues), hours: { note: "", ...r.hours }, slug: r.slug, status: r.status, expiryBehaviour: r.expiryBehaviour ?? "default" }}
            onSubmit={async (v) => {
              try {
                await api(`/api/admin/restaurants/${r._id}`, { method: "PATCH", body: restaurantPayload(v, "admin-edit") });
                toast.success("Restaurant saved");
                router.refresh();
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          />
          {r.previousSlugs?.length > 0 && <p className="mt-4 text-xs text-muted-foreground">Old links redirecting here: {r.previousSlugs.map((s) => `/${s}`).join(", ")}</p>}
        </CardContent></Card>
      )}
      {tab === "users" && <UsersTab restaurantId={r._id} />}
      {tab === "subscription" && <SubscriptionTab restaurantId={r._id} plans={plans} />}
      {tab === "menu" && (
        <MenuImportPanel
          importBase={`/api/admin/restaurants/${r._id}/import`}
          exportHref={(f) => `/api/admin/restaurants/${r._id}/export?format=${f}`}
          restaurantName={r.name}
          canImport={r.status !== "archived"}
          cannotImportReason="Restore this restaurant before importing a menu."
          viewMenuHref={`/${r.slug}`}
          viewMenuExternal
        />
      )}
      {tab === "qr" && (
        <Card>
          <CardHeader><CardTitle>Main QR code</CardTitle><CardDescription>Encodes the permanent link {appUrl}/{r.slug}. Table QR codes are managed inside the restaurant dashboard.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-6 sm:flex-row">
            <img src={`/api/admin/restaurants/${r._id}/qr?format=svg&style=branded&size=qr&inline=1`} alt="QR code preview" className="size-48 rounded-lg border bg-white p-2" />
            <div className="flex flex-wrap content-start gap-2">
              {[["png", "PNG"], ["png-hd", "High-res PNG"], ["svg", "SVG (vector)"], ["pdf", "PDF"]].map(([f, l]) => (
                <a key={f} className={buttonVariants({ variant: "outline" })} href={`/api/admin/restaurants/${r._id}/qr?format=${f}&style=branded&size=qr`}><Download /> {l}</a>
              ))}
              <a className={buttonVariants({ variant: "outline" })} href={`/api/admin/restaurants/${r._id}/qr?format=pdf&style=bw&size=a5`}><Download /> A5 print (B&W PDF)</a>
              <Button variant="secondary" onClick={openDashboard}>More designs & table QR codes →</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {tab === "activity" && <ActivityTab restaurantId={r._id} />}

      <ConfirmDialog open={confirm === "suspend"} onClose={() => setConfirm(null)} onConfirm={() => setStatus("suspended")} loading={busy} title="Suspend restaurant?" description="Customers will see a 'temporarily unavailable' page and staff cannot edit the menu. No data is deleted." confirmLabel="Suspend" destructive />
      <ConfirmDialog open={confirm === "activate"} onClose={() => setConfirm(null)} onConfirm={() => setStatus("active")} loading={busy} title="Activate restaurant?" description="The public menu becomes visible again." confirmLabel="Activate" />
      <ConfirmDialog open={confirm === "archive"} onClose={() => setConfirm(null)} onConfirm={() => setStatus("archived")} loading={busy} title="Archive restaurant?" description="The public menu returns 'not found' and users can no longer sign in. Data is kept and the restaurant can be re-activated later." confirmLabel="Archive" destructive />
      <ConfirmDialog
        open={confirm === "delete"}
        onClose={() => { setConfirm(null); setDeleteText(""); }}
        loading={busy}
        destructive
        title="Permanently delete restaurant?"
        description="This deletes the restaurant, its menu, QR codes, users, analytics and images. This cannot be undone. Consider archiving instead."
        confirmLabel="Delete permanently"
        onConfirm={async () => {
          setBusy(true);
          try {
            await api(`/api/admin/restaurants/${r._id}`, { method: "DELETE", body: { confirm: deleteText } });
            toast.success("Restaurant deleted permanently");
            router.push("/admin/restaurants");
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={`Type "${r.slug}" to confirm`}><Input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" /></Field>
      </ConfirmDialog>
    </>
  );
}

type U = ReturnType<typeof plain<UserDoc>>;

function UsersTab({ restaurantId }: { restaurantId: string }) {
  const [users, setUsers] = React.useState<U[] | null>(null);
  const [inviting, setInviting] = React.useState(false);
  const [link, setLink] = React.useState<{ link: string; emailed: boolean; phone?: string; type?: string } | null>(null);
  const load = React.useCallback(() => api<{ users: U[] }>(`/api/admin/restaurants/${restaurantId}`).then((d) => setUsers(d.users)), [restaurantId]);
  React.useEffect(() => {
    load();
  }, [load]);
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div><CardTitle>Restaurant users</CardTitle><CardDescription>Users sign in with their WhatsApp number. Owners have full access; staff have limited permissions.</CardDescription></div>
        <Button onClick={() => setInviting(true)}><Plus /> Invite user</Button>
      </CardHeader>
      <CardContent>
        {!users ? <Skeleton className="h-32" /> : users.length === 0 ? <EmptyState title="No users yet" description="Invite the restaurant owner to give them access." /> : (
          <ul className="divide-y rounded-xl border">
            {users.map((u) => (
              <li key={u._id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{u.name}</span>
                    <Badge tone={u.role === "RESTAURANT_OWNER" ? "primary" : "default"}>{u.role === "RESTAURANT_OWNER" ? "Owner" : "Staff"}</Badge>
                    <Badge tone={u.status === "active" ? "success" : u.status === "invited" ? "info" : "default"} className="capitalize">{u.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-sm text-muted-foreground">{u.phone ? formatPhone(u.phone) : u.email}{u.phone && u.email ? ` · ${u.email}` : ""}</div>
                  <div className="text-xs text-muted-foreground">Last login: {formatDateTime(u.lastLoginAt)}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={async () => { try { setLink(await api(`/api/admin/users/${u._id}/reset-link`, { method: "POST" })); } catch (e) { toast.error((e as Error).message); } }}>
                    {u.status === "invited" ? <Mail /> : <KeyRound />} {u.status === "invited" ? "Invite link" : "Password link"}
                  </Button>
                  {u.status === "active" && <Button size="sm" variant="ghost" onClick={() => act(() => api(`/api/admin/users/${u._id}`, { method: "PATCH", body: { status: "disabled" } }), "User disabled")}><UserX /> Disable</Button>}
                  {u.status === "disabled" && <Button size="sm" variant="ghost" onClick={() => act(() => api(`/api/admin/users/${u._id}`, { method: "PATCH", body: { status: "active" } }), "User enabled")}><UserCheck /> Enable</Button>}
                  <Button size="icon-sm" variant="ghost" aria-label="Remove user" onClick={() => confirm(`Remove ${u.name}?`) && act(() => api(`/api/admin/users/${u._id}`, { method: "DELETE" }), "User removed")}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <InviteDialog open={inviting} onClose={() => setInviting(false)} restaurantId={restaurantId} onDone={(l) => { setInviting(false); setLink({ ...l, type: "invite" }); load(); }} />
      <Dialog open={!!link} onClose={() => setLink(null)} title={link?.type === "reset" ? "Password reset link" : "Invitation link"}>
        {link && <InviteShare link={link.link} phone={link.phone} emailed={link.emailed} kind={link.type === "reset" ? "reset" : "invite"} />}
      </Dialog>
    </Card>
  );
}

function InviteDialog({ open, onClose, restaurantId, onDone }: { open: boolean; onClose: () => void; restaurantId: string; onDone: (l: { link: string; emailed: boolean; phone: string }) => void }) {
  const empty = { name: "", phone: "", email: "", role: "RESTAURANT_OWNER" };
  const [v, setV] = React.useState(empty);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="Invite user" footer={<Button loading={busy} onClick={async () => {
      setBusy(true);
      try {
        onDone(await api(`/api/admin/restaurants/${restaurantId}/users`, { body: v }));
        setV(empty);
      } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
    }}>Create invitation</Button>}>
      <div className="space-y-4">
        <Field label="Name"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="WhatsApp number (login)" hint="The user signs in with this number"><Input type="tel" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} placeholder="98765 43210" /></Field>
        <Field label="Email (optional)"><Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Role"><Select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}><option value="RESTAURANT_OWNER">Owner</option><option value="RESTAURANT_STAFF">Staff</option></Select></Field>
      </div>
    </Dialog>
  );
}

type SubResp = { subscription: ReturnType<typeof plain<SubscriptionDoc>> | null; state: SubState; payments: ReturnType<typeof plain<PaymentDoc>>[] };

function SubscriptionTab({ restaurantId, plans }: { restaurantId: string; plans: Plan[] }) {
  const [d, setD] = React.useState<SubResp | null>(null);
  const [form, setForm] = React.useState<Record<string, string | number | boolean | null> | null>(null);
  const [pay, setPay] = React.useState({ amount: "", method: "UPI", reference: "", paidAt: new Date().toISOString().slice(0, 10), notes: "", extendMonths: "1" });
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => api<SubResp>(`/api/admin/restaurants/${restaurantId}/subscription`).then((res) => {
    setD(res);
    const s = res.subscription;
    setForm({
      planId: s?.planId ?? "", billingCycle: s?.billingCycle ?? "monthly", isTrial: s?.isTrial ?? false, isSuspended: s?.isSuspended ?? false,
      startDate: (s?.startDate ?? new Date().toISOString()).slice(0, 10), expiryDate: (s?.expiryDate ?? new Date(Date.now() + 30 * 864e5).toISOString()).slice(0, 10),
      graceDays: s?.graceDays ?? 3, amount: s?.amount ?? 0, notes: s?.notes ?? "",
    });
  }), [restaurantId]);
  React.useEffect(() => {
    load();
  }, [load]);
  if (!d || !form) return <Skeleton className="h-64" />;
  const f = (k: string) => String(form[k] ?? "");
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast.success(msg); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex-row items-center justify-between">
          <div><CardTitle>Subscription</CardTitle><CardDescription>Expiry never deletes data. Behaviour after expiry is set on the profile or in platform settings.</CardDescription></div>
          <Badge tone={subTone(d.state.status)} className="text-sm">{SUB_STATUS_LABEL[d.state.status]}{d.state.daysLeft != null && ` · ${d.state.daysLeft >= 0 ? `${d.state.daysLeft} days left` : `${-d.state.daysLeft} days ago`}`}</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Plan"><Select value={f("planId")} onChange={(e) => setForm({ ...form, planId: e.target.value })}><option value="">No plan (default limits)</option>{plans.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</Select></Field>
            <Field label="Billing cycle"><Select value={f("billingCycle")} onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom</option></Select></Field>
            <Field label="Amount (₹)"><Input type="number" min={0} value={f("amount")} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Start date"><Input type="date" value={f("startDate")} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
            <Field label="Expiry date"><Input type="date" value={f("expiryDate")} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></Field>
            <Field label="Grace period (days)"><Input type="number" min={0} max={90} value={f("graceDays")} onChange={(e) => setForm({ ...form, graceDays: e.target.value })} /></Field>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="inline-flex items-center gap-2"><Checkbox checked={!!form.isTrial} onChange={(e) => setForm({ ...form, isTrial: e.target.checked })} /> Free trial</label>
            <label className="inline-flex items-center gap-2"><Checkbox checked={!!form.isSuspended} onChange={(e) => setForm({ ...form, isSuspended: e.target.checked })} /> Suspend subscription</label>
          </div>
          <Field label="Notes"><Textarea value={f("notes")} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              {[1, 12].map((m) => <Button key={m} variant="outline" disabled={busy} onClick={() => run(() => api(`/api/admin/restaurants/${restaurantId}/subscription`, { body: { months: m } }), `Extended by ${m} month(s)`)}>+{m === 12 ? "1 year" : "1 month"}</Button>)}
              <Button variant="outline" disabled={busy} onClick={() => run(() => api(`/api/admin/restaurants/${restaurantId}/subscription`, { body: { days: 7 } }), "Extended by 7 days")}>+7 days</Button>
            </div>
            <Button loading={busy} onClick={() => run(() => api(`/api/admin/restaurants/${restaurantId}/subscription`, { method: "PUT", body: { ...form, planId: form.planId || null } }), "Subscription saved")}>Save subscription</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Record payment</CardTitle><CardDescription>Manual / offline payments (no gateway)</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Field label="Amount (₹)"><Input type="number" min={1} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Method"><Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{["UPI", "Cash", "Bank transfer", "Cheque", "Card"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
            <Field label="Paid on"><Input type="date" value={pay.paidAt} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} /></Field>
          </div>
          <Field label="Reference / UTR"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
          <Field label="Extend subscription by (months)"><Input type="number" min={0} max={60} value={pay.extendMonths} onChange={(e) => setPay({ ...pay, extendMonths: e.target.value })} /></Field>
          <Button className="w-full" loading={busy} onClick={() => run(async () => { await api(`/api/admin/restaurants/${restaurantId}/payments`, { body: pay }); setPay({ ...pay, amount: "", reference: "" }); }, "Payment recorded")}>Record payment</Button>
        </CardContent>
      </Card>
      <Card className="lg:col-span-3">
        <CardHeader><CardTitle>Payment history</CardTitle></CardHeader>
        <CardContent>
          {d.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments recorded yet.</p> : (
            <Table>
              <thead><tr><Th>Date</Th><Th>Amount</Th><Th>Method</Th><Th>Reference</Th><Th>Notes</Th></tr></thead>
              <tbody>{d.payments.map((p) => <tr key={p._id}><Td>{formatDate(p.paidAt)}</Td><Td className="font-semibold">{formatINR(p.amount)}</Td><Td>{p.method}</Td><Td>{p.reference || "—"}</Td><Td>{p.notes || "—"}</Td></tr>)}</tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ActivityTab({ restaurantId }: { restaurantId: string }) {
  const [items, setItems] = React.useState<(ReturnType<typeof plain<AuditLogDoc>> & { actor: string })[] | null>(null);
  React.useEffect(() => {
    api<{ items: (ReturnType<typeof plain<AuditLogDoc>> & { actor: string })[] }>(`/api/admin/restaurants/${restaurantId}/audit`).then((d) => setItems(d.items));
  }, [restaurantId]);
  if (!items) return <Skeleton className="h-64" />;
  if (!items.length) return <EmptyState title="No activity yet" />;
  return (
    <Table>
      <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Details</Th></tr></thead>
      <tbody>
        {items.map((l) => (
          <tr key={l._id}>
            <Td className="whitespace-nowrap">{formatDateTime(l.createdAt)}</Td>
            <Td>{l.actor} <span className="text-xs text-muted-foreground">({l.actorRole})</span></Td>
            <Td><code className="text-xs">{l.action}</code></Td>
            <Td className="max-w-md truncate text-xs text-muted-foreground" title={JSON.stringify(l.meta)}>{JSON.stringify(l.meta)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
