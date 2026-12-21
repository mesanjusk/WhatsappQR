"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ExternalLink, MessageCircle, ShoppingBag } from "lucide-react";
import { api } from "@/lib/client-api";
import { buildOrderMessage, type OrderingSettings } from "@/lib/ordering";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, SwitchRow, Textarea } from "@/components/ui/form";
import { Badge, PageHeader } from "@/components/ui/misc";

export function OrderingClient({ initial, restaurantName, restaurantWhatsapp, canEdit, menuUrl }: {
  initial: OrderingSettings; restaurantName: string; restaurantWhatsapp: string; canEdit: boolean; menuUrl: string;
}) {
  const [s, setS] = React.useState(initial);
  const [saved, setSaved] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const set = <K extends keyof OrderingSettings>(k: K, v: OrderingSettings[K]) => setS((p) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const number = s.whatsappNumber || restaurantWhatsapp;

  const save = async (next = s) => {
    setSaving(true);
    try {
      await api("/api/dashboard/ordering", { method: "PUT", body: { ...next, minOrderAmount: Number(next.minOrderAmount) || 0, deliveryCharge: Number(next.deliveryCharge) || 0 } });
      setSaved(next);
      setS(next);
      toast.success(next.whatsappEnabled ? "WhatsApp ordering is on" : "WhatsApp ordering is off");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const sample = buildOrderMessage(
    restaurantName,
    [
      { itemId: "a", variant: null, qty: 2, name: "Paneer Tikka", unit: 260, total: 520 },
      { itemId: "b", variant: "Full", qty: 1, name: "Dal Tadka", unit: 160, total: 160 },
    ],
    { type: s.dineIn ? "dine_in" : s.takeaway ? "takeaway" : "delivery", name: "Guest name", table: "Table 4", address: "House no., street, area", notes: "Less spicy please" },
    s,
  );

  return (
    <div className="pb-24 sm:pb-0">
      <PageHeader
        title="WhatsApp Ordering"
        description="Guests add dishes to a cart on your menu and send the order to your WhatsApp. No payment or app needed."
        actions={<a className={buttonVariants({ variant: "outline" })} href={menuUrl} target="_blank" rel="noreferrer"><ExternalLink /> Open menu</a>}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:gap-6">
        <div className="space-y-4">
          <Card>
            <CardContent className="flex items-start gap-3 pt-5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E]"><ShoppingBag className="size-5" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">Accept orders on WhatsApp</p>
                  <Badge tone={saved.whatsappEnabled ? "success" : "default"}>{saved.whatsappEnabled ? "On" : "Off"}</Badge>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">When off, your menu is view-only and no cart is shown.</p>
              </div>
              <SwitchOnly checked={s.whatsappEnabled} disabled={!canEdit || saving} onChange={(v) => (dirty ? set("whatsappEnabled", v) : save({ ...s, whatsappEnabled: v }))} label="Accept orders on WhatsApp" />
            </CardContent>
            {!number && (
              <CardContent className="pt-0">
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  Add a WhatsApp number below or in your <Link className="underline" href="/dashboard/profile">restaurant profile</Link> to turn this on.
                </p>
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader><CardTitle>Order types</CardTitle><CardDescription>Choose what guests can order.</CardDescription></CardHeader>
            <CardContent className="divide-y">
              <SwitchRow label="Dine-in" description="Table number is filled in from the table QR code" checked={s.dineIn} onChange={(v) => set("dineIn", v)} disabled={!canEdit} />
              <SwitchRow label="Takeaway / parcel" checked={s.takeaway} onChange={(v) => set("takeaway", v)} disabled={!canEdit} />
              <SwitchRow label="Home delivery" description="Guests must enter their address" checked={s.delivery} onChange={(v) => set("delivery", v)} disabled={!canEdit} />
              <SwitchRow label="Accept orders when closed" description="Uses your opening hours from the profile" checked={s.acceptWhenClosed} onChange={(v) => set("acceptWhenClosed", v)} disabled={!canEdit} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="WhatsApp number for orders" hint={restaurantWhatsapp ? `Leave blank to use ${restaurantWhatsapp}` : "10-digit mobile number"} className="sm:col-span-2">
                <Input type="tel" inputMode="tel" value={s.whatsappNumber} onChange={(e) => set("whatsappNumber", e.target.value)} placeholder={restaurantWhatsapp || "+91 98xxxxxxxx"} disabled={!canEdit} />
              </Field>
              <Field label="Minimum order (₹)" hint="0 = no minimum">
                <Input type="number" inputMode="decimal" min={0} value={s.minOrderAmount} onChange={(e) => set("minOrderAmount", e.target.value as unknown as number)} disabled={!canEdit} />
              </Field>
              <Field label="Delivery charge (₹)" hint="Added to delivery orders">
                <Input type="number" inputMode="decimal" min={0} value={s.deliveryCharge} onChange={(e) => set("deliveryCharge", e.target.value as unknown as number)} disabled={!canEdit || !s.delivery} />
              </Field>
              <Field label="Note for guests" hint="Shown in the cart, e.g. “Delivery within 3 km · 30–40 min”" className="sm:col-span-2">
                <Textarea value={s.note} maxLength={200} onChange={(e) => set("note", e.target.value)} disabled={!canEdit} />
              </Field>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader><CardTitle className="flex items-center gap-2"><MessageCircle className="size-4 text-[#25D366]" /> What you receive</CardTitle><CardDescription>Example WhatsApp message</CardDescription></CardHeader>
          <CardContent>
            <pre className="whitespace-pre-wrap rounded-xl bg-[#DCF8C6] p-3 font-sans text-[13px] leading-relaxed text-stone-900">{sample}</pre>
            <p className="mt-3 text-xs text-muted-foreground">Reply on WhatsApp to confirm the order. Orders are not stored on the server and no payment is taken.</p>
          </CardContent>
        </Card>
      </div>

      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mt-6 sm:border-0 sm:bg-transparent sm:p-0">
          <Button size="lg" className="w-full sm:w-auto" disabled={!dirty} loading={saving} onClick={() => save()}>Save changes</Button>
        </div>
      )}
    </div>
  );
}

function SwitchOnly({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-[#25D366]" : "bg-input"}`}
    >
      <span className={`inline-block size-6 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-7" : "translate-x-1"}`} />
    </button>
  );
}
