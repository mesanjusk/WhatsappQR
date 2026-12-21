"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatDate, formatINR } from "@/lib/format";
import { SUB_STATUS_LABEL } from "@/lib/subscription-status";
import type { PlanLimits, SubscriptionStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/lib/use-media";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton, Table, Tabs, Td, Th } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { subTone } from "../restaurants/restaurants-client";

interface SubRow { id: string; restaurantId: string; restaurant: string; city: string; plan: string; billingCycle: string; expiryDate: string; amount: number; status: SubscriptionStatus; daysLeft: number | null }
interface Payment { _id: string; restaurant: string; amount: number; method: string; reference: string; paidAt: string }
interface Plan { _id: string; name: string; description: string; priceMonthly: number; priceYearly: number; trialDays: number; isActive: boolean; limits: PlanLimits; restaurants: number }

const emptyPlan = { name: "", description: "", priceMonthly: 499, priceYearly: 4999, trialDays: 14, isActive: true, limits: { maxCategories: 30, maxItems: 300, maxStaff: 3, maxTables: 30, brandedQr: true, multilingual: true, analytics: true, importExport: true } };

export function SubscriptionsClient() {
  const isMobile = useIsMobile();
  const [tab, setTab] = React.useState<"subs" | "plans">("subs");
  const [status, setStatus] = React.useState("");
  const [loaded, setLoaded] = React.useState<{ status: string; data: { items: SubRow[]; recentPayments: Payment[] } } | null>(null);
  const data = loaded?.status === status ? loaded.data : null;
  const [plans, setPlans] = React.useState<Plan[] | null>(null);
  const [editing, setEditing] = React.useState<(typeof emptyPlan & { _id?: string }) | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    api<{ items: SubRow[]; recentPayments: Payment[] }>(`/api/admin/subscriptions${status ? `?status=${status}` : ""}`).then((d) => setLoaded({ status, data: d })).catch((e) => toast.error(e.message));
  }, [status]);
  const loadPlans = () => api<{ items: Plan[] }>("/api/admin/plans").then((d) => setPlans(d.items));
  React.useEffect(() => {
    loadPlans();
  }, []);

  const savePlan = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const { _id, ...body } = editing;
      await api(_id ? `/api/admin/plans/${_id}` : "/api/admin/plans", { method: _id ? "PATCH" : "POST", body });
      toast.success("Plan saved");
      setEditing(null);
      loadPlans();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const lim = (k: keyof PlanLimits, v: number | boolean) => editing && setEditing({ ...editing, limits: { ...editing.limits, [k]: v } });

  return (
    <>
      <PageHeader title="Subscriptions" description="Plans, renewals and manual payments. No live payment gateway is connected." actions={tab === "plans" && <Button onClick={() => setEditing({ ...emptyPlan })}><Plus /> New plan</Button>} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "subs", label: "Restaurant subscriptions" }, { value: "plans", label: "Plans" }]} /></div>

      {tab === "subs" && (
        <div className="space-y-6">
          <Select className="w-full sm:w-56" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
            <option value="">All statuses</option>
            {(["trial", "active", "expiring_soon", "expired", "suspended"] as SubscriptionStatus[]).map((s) => <option key={s} value={s}>{SUB_STATUS_LABEL[s]}</option>)}
          </Select>
          {!data ? <Skeleton className="h-80" /> : data.items.length === 0 ? <EmptyState title="No subscriptions match" /> : isMobile ? (
            <ul className="space-y-3">
              {data.items.map((s) => (
                <li key={s.id} className="rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/admin/restaurants/${s.restaurantId}`} className="font-semibold hover:underline">{s.restaurant}</Link>
                      <div className="text-xs text-muted-foreground">{s.city}</div>
                    </div>
                    <Badge tone={subTone(s.status)} className="shrink-0">{SUB_STATUS_LABEL[s.status]}</Badge>
                  </div>
                  <div className="mt-2 text-sm">{s.plan} · <span className="capitalize">{s.billingCycle}</span> · {formatINR(s.amount)}</div>
                  <div className="mt-1 text-xs text-muted-foreground">Expires {formatDate(s.expiryDate)}{s.daysLeft != null && (s.daysLeft >= 0 ? ` · ${s.daysLeft} days left` : ` · ${-s.daysLeft} days ago`)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Table>
              <thead><tr><Th>Restaurant</Th><Th>Plan</Th><Th>Cycle</Th><Th>Amount</Th><Th>Expiry</Th><Th>Status</Th></tr></thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <Td><Link href={`/admin/restaurants/${s.restaurantId}`} className="font-medium hover:underline">{s.restaurant}</Link><div className="text-xs text-muted-foreground">{s.city}</div></Td>
                    <Td>{s.plan}</Td>
                    <Td className="capitalize">{s.billingCycle}</Td>
                    <Td>{formatINR(s.amount)}</Td>
                    <Td>{formatDate(s.expiryDate)}<div className="text-xs text-muted-foreground">{s.daysLeft != null && (s.daysLeft >= 0 ? `${s.daysLeft} days left` : `${-s.daysLeft} days ago`)}</div></Td>
                    <Td><Badge tone={subTone(s.status)}>{SUB_STATUS_LABEL[s.status]}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Card>
            <CardHeader><CardTitle>Recent payments</CardTitle></CardHeader>
            <CardContent>
              {!data?.recentPayments.length ? <p className="text-sm text-muted-foreground">No payments recorded yet. Record payments from a restaurant&apos;s Subscription tab.</p> : (
                <ul className="divide-y text-sm">
                  {data.recentPayments.map((p) => (
                    <li key={p._id} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between"><span>{p.restaurant} · {p.method}{p.reference && ` · ${p.reference}`}</span><span><b>{formatINR(p.amount)}</b> · {formatDate(p.paidAt)}</span></li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "plans" && (!plans ? <Skeleton className="h-60" /> : plans.length === 0 ? (
        <EmptyState title="No plans yet" description="Create plans with monthly/yearly prices and feature limits." action={<Button onClick={() => setEditing({ ...emptyPlan })}><Plus /> New plan</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => (
            <Card key={p._id}>
              <CardHeader className="flex-row items-start justify-between">
                <div><CardTitle>{p.name} {!p.isActive && <Badge>Inactive</Badge>}</CardTitle><p className="text-sm text-muted-foreground">{p.description}</p></div>
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label="Edit plan" onClick={() => setEditing({ ...p })}><Pencil /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Archive plan" onClick={async () => { if (confirm(`Archive plan ${p.name}? Restaurants on it keep their limits.`)) { await api(`/api/admin/plans/${p._id}`, { method: "DELETE" }); loadPlans(); } }}><Trash2 /></Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><b className="text-lg">{formatINR(p.priceMonthly)}</b>/month · {formatINR(p.priceYearly)}/year</p>
                <p className="text-muted-foreground">{p.trialDays}-day trial · {p.restaurants} restaurant(s)</p>
                <p>Up to {p.limits.maxItems} items, {p.limits.maxCategories} categories, {p.limits.maxTables} tables, {p.limits.maxStaff} staff</p>
                <div className="flex flex-wrap gap-1">
                  {p.limits.brandedQr && <Badge tone="primary">Branded QR</Badge>}{p.limits.multilingual && <Badge tone="primary">Multilingual</Badge>}
                  {p.limits.analytics && <Badge tone="primary">Analytics</Badge>}{p.limits.importExport && <Badge tone="primary">Excel import</Badge>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ))}

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing?._id ? "Edit plan" : "New plan"} size="lg" footer={<Button loading={busy} onClick={savePlan}>Save plan</Button>}>
        {editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Plan name" className="sm:col-span-2"><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
            <Field label="Monthly price (₹)"><Input type="number" min={0} value={editing.priceMonthly} onChange={(e) => setEditing({ ...editing, priceMonthly: Number(e.target.value) })} /></Field>
            <Field label="Yearly price (₹)"><Input type="number" min={0} value={editing.priceYearly} onChange={(e) => setEditing({ ...editing, priceYearly: Number(e.target.value) })} /></Field>
            <Field label="Free trial (days)"><Input type="number" min={0} value={editing.trialDays} onChange={(e) => setEditing({ ...editing, trialDays: Number(e.target.value) })} /></Field>
            <Field label="Max menu items"><Input type="number" min={1} value={editing.limits.maxItems} onChange={(e) => lim("maxItems", Number(e.target.value))} /></Field>
            <Field label="Max categories"><Input type="number" min={1} value={editing.limits.maxCategories} onChange={(e) => lim("maxCategories", Number(e.target.value))} /></Field>
            <Field label="Max table QR codes"><Input type="number" min={0} value={editing.limits.maxTables} onChange={(e) => lim("maxTables", Number(e.target.value))} /></Field>
            <Field label="Max staff users"><Input type="number" min={0} value={editing.limits.maxStaff} onChange={(e) => lim("maxStaff", Number(e.target.value))} /></Field>
            <div className="space-y-2 text-sm sm:col-span-2">
              {([["brandedQr", "Branded QR codes with logo"], ["multilingual", "Hindi & Marathi menu"], ["analytics", "Analytics"], ["importExport", "Excel import"]] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><Checkbox checked={editing.limits[k]} onChange={(e) => lim(k, e.target.checked)} /> {l}</label>
              ))}
              <label className="flex items-center gap-2"><Checkbox checked={editing.isActive} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Plan is available for new subscriptions</label>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
