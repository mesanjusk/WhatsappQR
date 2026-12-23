"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { FoodType, ImageRef, PriceVariant, Translations } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, SwitchRow, Textarea } from "@/components/ui/form";
import { Tabs } from "@/components/ui/misc";
import { ImageUpload } from "@/components/ui/image-upload";
import { TranslationsFields } from "./translations-fields";
import { FoodMark } from "@/components/menu/food-mark";

export interface ItemDraft {
  _id?: string;
  name: string; description: string; translations: Translations; categoryId: string; subcategoryId: string | null; image: ImageRef | null;
  price: number | string; discountPrice: number | string | null; variants: { name: string; price: number | string; discountPrice?: number | string | null }[];
  foodType: FoodType; dietary: string[]; allergens: string[]; spicyLevel: number;
  isBestseller: boolean; isChefSpecial: boolean; isTodaySpecial: boolean; isAvailable: boolean; isActive: boolean;
}

export const newItem = (categoryId: string, subcategoryId: string | null = null): ItemDraft => ({
  name: "", description: "", translations: {}, categoryId, subcategoryId, image: null, price: "", discountPrice: null, variants: [], foodType: "veg",
  dietary: [], allergens: [], spicyLevel: 0, isBestseller: false, isChefSpecial: false, isTodaySpecial: false, isAvailable: true, isActive: true,
});

/** Editor draft from a stored dish (API JSON). */
export function draftFromItem(i: {
  _id: string; name: string; description?: string; translations?: Translations; categoryId: string; subcategoryId: string | null; image: ImageRef | null;
  price: number; discountPrice: number | null; variants: PriceVariant[]; foodType: FoodType; dietary?: string[]; allergens?: string[]; spicyLevel?: number;
  isBestseller: boolean; isChefSpecial: boolean; isTodaySpecial: boolean; isAvailable: boolean; isActive: boolean;
}): ItemDraft {
  return {
    _id: i._id, name: i.name, description: i.description ?? "", translations: i.translations ?? {}, categoryId: i.categoryId, subcategoryId: i.subcategoryId, image: i.image,
    price: i.price, discountPrice: i.discountPrice, variants: i.variants.map((v) => ({ ...v, discountPrice: v.discountPrice ?? null })), foodType: i.foodType,
    dietary: i.dietary ?? [], allergens: i.allergens ?? [], spicyLevel: i.spicyLevel ?? 0, isBestseller: i.isBestseller, isChefSpecial: i.isChefSpecial,
    isTodaySpecial: i.isTodaySpecial, isAvailable: i.isAvailable, isActive: i.isActive,
  };
}

const PRESETS: Record<string, string[]> = { "Half / Full": ["Half", "Full"], "Small / Medium / Large": ["Small", "Medium", "Large"], "250 ml / 500 ml / 1 L": ["250 ml", "500 ml", "1 litre"], "Single / Double": ["Single", "Double"] };

export function toPayload(d: ItemDraft) {
  const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
  const variants: PriceVariant[] = d.variants.filter((v) => v.name.trim()).map((v) => ({ name: v.name.trim(), price: Number(v.price || 0), discountPrice: num(v.discountPrice) }));
  return {
    name: d.name, description: d.description, translations: d.translations, categoryId: d.categoryId, subcategoryId: d.subcategoryId || null, image: d.image,
    price: d.price === "" && variants.length ? variants[0].price : Number(d.price || 0), discountPrice: num(d.discountPrice), variants,
    foodType: d.foodType, dietary: d.dietary, allergens: d.allergens, spicyLevel: d.spicyLevel, isBestseller: d.isBestseller, isChefSpecial: d.isChefSpecial,
    isTodaySpecial: d.isTodaySpecial, isAvailable: d.isAvailable, isActive: d.isActive,
  };
}

export function ItemEditor({ draft, setDraft, cats, subs, multilingual }: {
  draft: ItemDraft; setDraft: (d: ItemDraft) => void;
  cats: { _id: string; name: string }[]; subs: { _id: string; name: string; categoryId: string }[]; multilingual: boolean;
}) {
  const [tab, setTab] = React.useState<"basic" | "price" | "lang" | "tags">("basic");
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => setDraft({ ...draft, [k]: v });
  const catSubs = subs.filter((s) => s.categoryId === draft.categoryId);
  const listInput = (v: string[]) => v.join(", ");
  const parseList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 15);
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "basic", label: "Details" }, { value: "price", label: "Prices" }, ...(multilingual ? [{ value: "lang" as const, label: "हिन्दी / मराठी" }] : []), { value: "tags", label: "Tags & status" }]} />
      {tab === "basic" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Dish name *" className="sm:col-span-2"><Input autoFocus value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Paneer Tikka" /></Field>
          <Field label="Category *"><Select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value, subcategoryId: null })}>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
          <Field label="Subcategory (optional)">
            <Select value={draft.subcategoryId ?? ""} onChange={(e) => set("subcategoryId", e.target.value || null)}>
              <option value="">— None (directly under category) —</option>
              {catSubs.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Food type" className="sm:col-span-2">
            <div className="flex flex-wrap gap-2">
              {(["veg", "nonveg", "egg"] as FoodType[]).map((f) => (
                <button key={f} type="button" onClick={() => set("foodType", f)} aria-pressed={draft.foodType === f} className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-medium ${draft.foodType === f ? "border-primary bg-primary/10" : ""}`}>
                  <FoodMark type={f} /> {f === "veg" ? "Veg" : f === "nonveg" ? "Non-Veg" : "Egg"}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Description" className="sm:col-span-2"><Textarea value={draft.description} onChange={(e) => set("description", e.target.value)} placeholder="Short, appetising description" /></Field>
          <div className="sm:col-span-2"><ImageUpload kind="item" label="Food photo" value={draft.image} onChange={(image) => set("image", image)} library suggest={draft.name} /></div>
        </div>
      )}
      {tab === "price" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Base price (₹)" hint={draft.variants.length ? "Used for sorting; customers see the variant prices." : undefined}><Input type="number" inputMode="decimal" min={0} step="0.01" value={draft.price} onChange={(e) => set("price", e.target.value)} /></Field>
            <Field label="Discounted price (₹, optional)"><Input type="number" inputMode="decimal" min={0} step="0.01" value={draft.discountPrice ?? ""} onChange={(e) => set("discountPrice", e.target.value === "" ? null : e.target.value)} /></Field>
          </div>
          <div className="rounded-xl border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Price variants <span className="font-normal text-muted-foreground">(e.g. Half / Full)</span></p>
              <Select className="h-8 w-auto text-xs" value="" onChange={(e) => e.target.value && set("variants", PRESETS[e.target.value].map((name) => ({ name, price: "", discountPrice: null })))} aria-label="Variant preset">
                <option value="">Use a preset…</option>
                {Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}
              </Select>
            </div>
            {draft.variants.length === 0 && <p className="text-sm text-muted-foreground">No variants – the base price is shown.</p>}
            <div className="space-y-2">
              {draft.variants.map((v, i) => (
                <div key={i} className="grid grid-cols-[1fr_6rem_6rem_auto] items-end gap-2">
                  <Field label={i === 0 ? "Name" : ""}><Input value={v.name} onChange={(e) => set("variants", draft.variants.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="e.g. Full" /></Field>
                  <Field label={i === 0 ? "Price ₹" : ""}><Input type="number" min={0} step="0.01" value={v.price} onChange={(e) => set("variants", draft.variants.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} /></Field>
                  <Field label={i === 0 ? "Offer ₹" : ""}><Input type="number" min={0} step="0.01" value={v.discountPrice ?? ""} onChange={(e) => set("variants", draft.variants.map((x, j) => (j === i ? { ...x, discountPrice: e.target.value === "" ? null : e.target.value } : x)))} /></Field>
                  <Button variant="ghost" size="icon" aria-label="Remove variant" onClick={() => set("variants", draft.variants.filter((_, j) => j !== i))}><Trash2 /></Button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => set("variants", [...draft.variants, { name: "", price: "", discountPrice: null }])}><Plus /> Add variant</Button>
          </div>
        </div>
      )}
      {tab === "lang" && <TranslationsFields value={draft.translations} onChange={(translations) => set("translations", translations)} withDescription />}
      {tab === "tags" && (
        <div className="space-y-1">
          <SwitchRow label="Available" description="Turn off to show as Sold Out" checked={draft.isAvailable} onChange={(v) => set("isAvailable", v)} />
          <SwitchRow label="Visible on menu" description="Hidden dishes are not shown to customers" checked={draft.isActive} onChange={(v) => set("isActive", v)} />
          <SwitchRow label="Today's special" checked={draft.isTodaySpecial} onChange={(v) => set("isTodaySpecial", v)} />
          <SwitchRow label="Bestseller" checked={draft.isBestseller} onChange={(v) => set("isBestseller", v)} />
          <SwitchRow label="Chef's special" checked={draft.isChefSpecial} onChange={(v) => set("isChefSpecial", v)} />
          <div className="grid gap-4 pt-3 sm:grid-cols-3">
            <Field label="Spicy level"><Select value={draft.spicyLevel} onChange={(e) => set("spicyLevel", Number(e.target.value))}><option value={0}>Not spicy</option><option value={1}>🌶 Mild</option><option value={2}>🌶🌶 Medium</option><option value={3}>🌶🌶🌶 Hot</option></Select></Field>
            <Field label="Dietary info" hint="Comma separated, e.g. Jain, Gluten-free"><Input defaultValue={listInput(draft.dietary)} onBlur={(e) => set("dietary", parseList(e.target.value))} /></Field>
            <Field label="Allergens" hint="Comma separated, e.g. Nuts, Dairy"><Input defaultValue={listInput(draft.allergens)} onBlur={(e) => set("allergens", parseList(e.target.value))} /></Field>
          </div>
        </div>
      )}
    </div>
  );
}
