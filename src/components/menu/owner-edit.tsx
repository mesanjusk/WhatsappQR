"use client";

import * as React from "react";
import Link from "next/link";
import { Toaster } from "sonner";
import { Eye, EyeOff, Loader2, Trash2 } from "lucide-react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Field, Input, SwitchRow, Textarea } from "@/components/ui/form";
import { ImageUpload } from "@/components/ui/image-upload";
import { TranslationsFields } from "@/components/dashboard/translations-fields";
import type { ImageRef, Translations } from "@/lib/types";
import { draftFromItem, ItemEditor, newItem, toPayload, type ItemDraft } from "@/components/dashboard/item-editor";
import { Sheet } from "./menu-parts";

export interface OwnerAccess {
  canEdit: true;
  multilingual: boolean;
  canEditCategories: boolean;
  cats: { _id: string; name: string; description: string; translations: Translations; image: ImageRef | null; isActive: boolean }[];
  subs: { _id: string; name: string; categoryId: string; translations: Translations; isActive: boolean }[];
  hidden: { id: string; name: string; price: number; image: string | null }[];
}

/** Asks the server whether the signed-in user may edit this menu in place. Guests: null. */
export function useOwnerAccess(slug: string, disabled: boolean) {
  const [access, setAccess] = React.useState<OwnerAccess | null>(null);
  const load = React.useCallback(async () => {
    try {
      const r = await fetch(`/api/dashboard/menu-access?slug=${encodeURIComponent(slug)}`, { cache: "no-store", credentials: "same-origin" });
      const j = r.ok ? await r.json() : null;
      setAccess(j?.canEdit ? (j as OwnerAccess) : null);
    } catch {
      setAccess(null);
    }
  }, [slug]);
  React.useEffect(() => {
    if (disabled) return;
    // Only the owner's own browser gets edit access; everyone else sees the normal menu.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [disabled, load]);
  return { access, reload: load };
}

/** What the owner is editing: an existing dish, or a new one placed in a category (and subcategory). */
export type OwnerEditTarget = { id: string } | { categoryId: string; subcategoryId: string | null };

/** Full-screen dish editor on the public menu (owner / staff with menu permission). */
export function OwnerEditSheet({ target, access, onClose, onSaved }: { target: OwnerEditTarget; access: OwnerAccess; onClose: () => void; onSaved: () => void }) {
  const itemId = "id" in target ? target.id : null;
  const [draft, setDraft] = React.useState<ItemDraft | null>(() => {
    if ("id" in target) return null;
    const cat = access.cats.some((c) => c._id === target.categoryId) ? target.categoryId : access.cats[0]?._id;
    const sub = cat === target.categoryId && access.subs.some((x) => x._id === target.subcategoryId) ? target.subcategoryId : null;
    return cat ? newItem(cat, sub) : null;
  });
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [hiding, setHiding] = React.useState(false);

  React.useEffect(() => {
    if (!itemId) return;
    let live = true;
    api<{ item: Parameters<typeof draftFromItem>[0] }>(`/api/dashboard/items/${itemId}`)
      .then((r) => live && setDraft(draftFromItem(r.item)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [itemId]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await api(itemId ? `/api/dashboard/items/${itemId}` : "/api/dashboard/items", { method: itemId ? "PATCH" : "POST", body: toPayload(draft) });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!itemId) return;
    setDeleting(true);
    setError(null);
    try {
      await api(`/api/dashboard/items/${itemId}`, { method: "DELETE" });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  };

  /** Hide the dish from guests (or show a hidden one again) without opening the status tab. */
  const toggleHidden = async () => {
    if (!itemId || !draft) return;
    setHiding(true);
    setError(null);
    try {
      await api(`/api/dashboard/items/${itemId}`, { method: "PATCH", body: { isActive: !draft.isActive } });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setHiding(false);
    }
  };

  return (
    <Sheet
      full
      onClose={onClose}
      label={itemId ? "Edit dish" : "Add dish"}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">{error}</p>}
          {confirmDelete ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3" data-testid="delete-confirm">
              <p className="text-sm font-semibold text-red-700">Delete &ldquo;{draft?.name}&rdquo; from your menu?</p>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" size="lg" className="flex-1" onClick={() => setConfirmDelete(false)}>Keep it</Button>
                <Button variant="destructive" size="lg" className="flex-1" loading={deleting} onClick={remove}>Yes, delete</Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              {itemId && draft && (
                <>
                  <Button variant="outline" size="lg" className="shrink-0 px-3 text-red-600" aria-label="Delete dish" onClick={() => setConfirmDelete(true)}><Trash2 /></Button>
                  <Button variant="outline" size="lg" className="shrink-0 px-3" aria-label={draft.isActive ? "Hide dish" : "Show dish"} title={draft.isActive ? "Hide from guests" : "Show on menu again"} loading={hiding} onClick={toggleHidden}>
                    {draft.isActive ? <EyeOff /> : <Eye />}
                  </Button>
                </>
              )}
              <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>Cancel</Button>
              <Button size="lg" className="flex-[2] text-white" style={{ background: "var(--m-primary)" }} loading={saving} disabled={!draft} onClick={save}>{itemId ? "Save dish" : "Add dish"}</Button>
            </div>
          )}
        </div>
      }
    >
      <Toaster position="top-center" />
      <div className="pl-14">
        <h2 className="text-[26px] font-bold leading-tight" style={{ fontFamily: "var(--m-heading-font)" }}>{itemId ? "Edit dish" : "Add dish"}</h2>
        {draft && itemId && !draft.isActive && <p className="mb-1 inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700">Hidden from guests</p>}
        <p className="text-sm opacity-70">{itemId ? "Changes show on your menu as soon as you save." : "The new dish shows on your menu as soon as you add it."} <Link href="/dashboard/menu" className="font-semibold underline">Open dashboard</Link></p>
      </div>
      <div className="mt-5 rounded-2xl border bg-card p-3 text-foreground sm:p-4" data-testid="owner-editor">
        {draft ? (
          <ItemEditor draft={draft} setDraft={setDraft} cats={access.cats} subs={access.subs} multilingual={access.multilingual} />
        ) : !itemId ? (
          <p className="py-10 text-center text-sm">Add a category first in <Link href="/dashboard/categories" className="font-semibold underline">Dashboard → Categories</Link>.</p>
        ) : error ? null : (
          <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin opacity-60" /></div>
        )}
      </div>
    </Sheet>
  );
}

/** Category or subcategory being edited from the menu. */
export type OwnerCatTarget = { kind: "category" | "subcategory"; id: string };

/** Full-screen category / subcategory editor on the public menu (owner / staff with category permission). */
export function OwnerCategorySheet({ target, access, onClose, onSaved }: { target: OwnerCatTarget; access: OwnerAccess; onClose: () => void; onSaved: () => void }) {
  const isCat = target.kind === "category";
  const cat = isCat ? access.cats.find((c) => c._id === target.id) : undefined;
  const sub = isCat ? undefined : access.subs.find((s) => s._id === target.id);
  const [d, setD] = React.useState(() => ({
    name: cat?.name ?? sub?.name ?? "",
    description: cat?.description ?? "",
    translations: cat?.translations ?? sub?.translations ?? {},
    image: cat?.image ?? null,
    isActive: cat?.isActive ?? sub?.isActive ?? true,
  }));
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const title = isCat ? "Edit category" : "Edit subcategory";

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = isCat
        ? { name: d.name, description: d.description, translations: d.translations, image: d.image, isActive: d.isActive }
        : { name: d.name, translations: d.translations, isActive: d.isActive };
      await api(`/api/dashboard/${isCat ? "categories" : "subcategories"}/${target.id}`, { method: "PATCH", body });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Sheet
      full
      onClose={onClose}
      label={title}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button size="lg" className="flex-[2] text-white" style={{ background: "var(--m-primary)" }} loading={saving} disabled={!cat && !sub} onClick={save}>Save</Button>
          </div>
        </div>
      }
    >
      <div className="pl-14">
        <h2 className="text-[26px] font-bold leading-tight" style={{ fontFamily: "var(--m-heading-font)" }}>{title}</h2>
        <p className="text-sm opacity-70">Changes show on your menu as soon as you save. <Link href="/dashboard/categories" className="font-semibold underline">More in dashboard</Link></p>
      </div>
      <div className="mt-5 space-y-4 rounded-2xl border bg-card p-3 text-foreground sm:p-4" data-testid="owner-category-editor">
        {!cat && !sub ? (
          <p className="py-6 text-center text-sm">This {isCat ? "category" : "subcategory"} was not found. Reload the page.</p>
        ) : (
          <>
            <Field label={isCat ? "Category name *" : "Subcategory name *"}><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
            {isCat && <Field label="Description (optional)"><Textarea value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>}
            {isCat && <ImageUpload kind="category" label="Category image (optional)" library suggest={d.name} value={d.image} onChange={(image) => setD({ ...d, image })} />}
            {access.multilingual && <TranslationsFields value={d.translations} onChange={(translations) => setD({ ...d, translations })} withDescription={isCat} />}
            <SwitchRow label="Visible on menu" description={`Hidden ${isCat ? "categories" : "subcategories"} and their dishes are not shown to customers`} checked={d.isActive} onChange={(isActive) => setD({ ...d, isActive })} />
          </>
        )}
      </div>
    </Sheet>
  );
}
