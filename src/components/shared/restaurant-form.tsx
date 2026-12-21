"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { ImageUpload } from "@/components/ui/image-upload";
import type { ImageRef, LangCode } from "@/lib/types";
import { LANGS } from "@/lib/i18n";

export interface RestaurantFormValues {
  name: string; ownerName: string; mobile: string; whatsapp: string; email: string; address: string; city: string; state: string; pincode: string;
  mapsUrl: string; description: string; type: string; logo: ImageRef | null; cover: ImageRef | null;
  hours: { open: string; close: string; closedDays: number[]; note: string };
  languages: LangCode[]; defaultLanguage: LangCode;
  slug?: string; status?: "active" | "suspended" | "archived"; expiryBehaviour?: "unavailable" | "keep_visible" | "default";
  ownerPhone?: string; ownerEmail?: string; planId?: string; trialDays?: number;
}

export const emptyRestaurant: RestaurantFormValues = {
  name: "", ownerName: "", mobile: "", whatsapp: "", email: "", address: "", city: "", state: "Maharashtra", pincode: "", mapsUrl: "", description: "",
  type: "", logo: null, cover: null, hours: { open: "09:00", close: "22:00", closedDays: [], note: "" }, languages: ["en", "hi", "mr"], defaultLanguage: "en",
};

const TYPES = ["Family Restaurant", "Fine Dining", "Café", "Dhaba", "Hotel", "Bakery", "Fast Food", "Pure Veg", "Bar & Restaurant", "Cloud Kitchen", "Sweet Shop"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function RestaurantForm({
  initial, mode, onSubmit, submitLabel = "Save", plans = [], uploadsEnabled = true,
}: {
  initial: RestaurantFormValues;
  mode: "admin-create" | "admin-edit" | "owner";
  onSubmit: (v: RestaurantFormValues) => Promise<void>;
  submitLabel?: string;
  plans?: { _id: string; name: string }[];
  uploadsEnabled?: boolean;
}) {
  const [v, setV] = React.useState<RestaurantFormValues>(initial);
  const [saving, setSaving] = React.useState(false);
  const set = <K extends keyof RestaurantFormValues>(k: K, val: RestaurantFormValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const setHours = (k: keyof RestaurantFormValues["hours"], val: unknown) => setV((p) => ({ ...p, hours: { ...p.hours, [k]: val } }));

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await onSubmit(v);
        } finally {
          setSaving(false);
        }
      }}
    >
      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Restaurant name *" className="sm:col-span-2"><Input required value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={120} /></Field>
        <Field label="Owner name"><Input value={v.ownerName} onChange={(e) => set("ownerName", e.target.value)} /></Field>
        <Field label="Restaurant type">
          <Input list="restaurant-types" value={v.type} onChange={(e) => set("type", e.target.value)} placeholder="e.g. Family Restaurant" />
          <datalist id="restaurant-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Field label="Mobile number"><Input type="tel" value={v.mobile} onChange={(e) => set("mobile", e.target.value)} placeholder="+91 98xxxxxxxx" /></Field>
        <Field label="WhatsApp number"><Input type="tel" value={v.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+91 98xxxxxxxx" /></Field>
        <Field label="Email"><Input type="email" value={v.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Google Maps link"><Input type="url" value={v.mapsUrl} onChange={(e) => set("mapsUrl", e.target.value)} placeholder="https://maps.app.goo.gl/…" /></Field>
        <Field label="Address" className="sm:col-span-2"><Input value={v.address} onChange={(e) => set("address", e.target.value)} /></Field>
        <Field label="City"><Input value={v.city} onChange={(e) => set("city", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="State"><Input value={v.state} onChange={(e) => set("state", e.target.value)} /></Field>
          <Field label="PIN code"><Input inputMode="numeric" pattern="\d{6}" value={v.pincode} onChange={(e) => set("pincode", e.target.value)} /></Field>
        </div>
        <Field label="Short description" className="sm:col-span-2"><Textarea value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={500} /></Field>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Opening hours</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Opens"><Input type="time" value={v.hours.open} onChange={(e) => setHours("open", e.target.value)} /></Field>
          <Field label="Closes"><Input type="time" value={v.hours.close} onChange={(e) => setHours("close", e.target.value)} /></Field>
          <Field label="Note"><Input value={v.hours.note} onChange={(e) => setHours("note", e.target.value)} placeholder="e.g. Lunch 12–3" /></Field>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="text-muted-foreground">Weekly off:</span>
          {DAYS.map((d, i) => (
            <label key={d} className="inline-flex items-center gap-1.5">
              <Checkbox checked={v.hours.closedDays.includes(i)} onChange={(e) => setHours("closedDays", e.target.checked ? [...v.hours.closedDays, i] : v.hours.closedDays.filter((x) => x !== i))} />
              {d}
            </label>
          ))}
        </div>
      </section>

      {uploadsEnabled && (
        <section className="grid gap-4 sm:grid-cols-2">
          <ImageUpload kind="logo" label="Logo (square)" value={v.logo} onChange={(x) => set("logo", x)} />
          <ImageUpload kind="cover" label="Cover photo (wide)" aspect="wide" value={v.cover} onChange={(x) => set("cover", x)} />
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Menu languages">
          <div className="flex gap-4 pt-1 text-sm">
            {LANGS.map((l) => (
              <label key={l.code} className="inline-flex items-center gap-1.5">
                <Checkbox
                  checked={v.languages.includes(l.code)}
                  disabled={l.code === "en"}
                  onChange={(e) => set("languages", e.target.checked ? [...v.languages, l.code] : v.languages.filter((x) => x !== l.code))}
                />
                {l.native}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Default language">
          <Select value={v.defaultLanguage} onChange={(e) => set("defaultLanguage", e.target.value as LangCode)}>
            {LANGS.filter((l) => v.languages.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </Select>
        </Field>
      </section>

      {mode !== "owner" && (
        <section className="grid gap-4 rounded-xl border bg-muted/40 p-4 sm:grid-cols-2">
          <h3 className="text-sm font-semibold sm:col-span-2">Platform settings</h3>
          <Field label="Menu link (slug)" hint={mode === "admin-edit" ? "Changing this keeps the old link working via a permanent redirect." : "Leave blank to generate from the name."}>
            <Input value={v.slug ?? ""} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="e.g. vanasthali" />
          </Field>
          {mode === "admin-edit" && (
            <Field label="Status">
              <Select value={v.status} onChange={(e) => set("status", e.target.value as RestaurantFormValues["status"])}>
                <option value="active">Active</option><option value="suspended">Suspended</option><option value="archived">Archived</option>
              </Select>
            </Field>
          )}
          <Field label="When subscription expires">
            <Select value={v.expiryBehaviour ?? "default"} onChange={(e) => set("expiryBehaviour", e.target.value as RestaurantFormValues["expiryBehaviour"])}>
              <option value="default">Use platform default</option>
              <option value="unavailable">Show “temporarily unavailable” page</option>
              <option value="keep_visible">Keep menu visible</option>
            </Select>
          </Field>
          {mode === "admin-create" && (
            <>
              <Field label="Owner's login WhatsApp number" hint="The owner signs in with this number. An invitation link is created to send on WhatsApp.">
                <Input type="tel" inputMode="tel" value={v.ownerPhone ?? ""} onChange={(e) => set("ownerPhone", e.target.value)} placeholder={v.whatsapp || "98765 43210"} />
              </Field>
              <Field label="Owner email (optional)" hint="Only used to also email the invitation"><Input type="email" value={v.ownerEmail ?? ""} onChange={(e) => set("ownerEmail", e.target.value)} /></Field>
              <Field label="Plan">
                <Select value={v.planId ?? ""} onChange={(e) => set("planId", e.target.value)}>
                  <option value="">No plan (default limits)</option>
                  {plans.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </Select>
              </Field>
              <Field label="Free trial (days)"><Input type="number" min={0} max={365} value={v.trialDays ?? ""} onChange={(e) => set("trialDays", e.target.value === "" ? undefined : Number(e.target.value))} placeholder="Platform default" /></Field>
            </>
          )}
        </section>
      )}

      <div className="flex justify-end">
        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={saving}>{submitLabel}</Button>
      </div>
    </form>
  );
}

/** Strips fields the API should not receive for a given mode. */
export function restaurantPayload(v: RestaurantFormValues, mode: "admin-create" | "admin-edit" | "owner") {
  const { slug, status, expiryBehaviour, ownerPhone, ownerEmail, planId, trialDays, ...profile } = v;
  if (mode === "owner") return profile;
  if (mode === "admin-edit") return { ...profile, slug: slug || undefined, status, expiryBehaviour };
  return { ...profile, slug: slug || undefined, expiryBehaviour, ownerPhone: ownerPhone || "", ownerEmail: ownerEmail || "", planId: planId || "", trialDays };
}
