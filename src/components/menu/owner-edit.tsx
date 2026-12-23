"use client";

import * as React from "react";
import Link from "next/link";
import { Toaster } from "sonner";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { draftFromItem, ItemEditor, toPayload, type ItemDraft } from "@/components/dashboard/item-editor";
import { Sheet } from "./menu-parts";

export interface OwnerAccess {
  canEdit: true;
  multilingual: boolean;
  cats: { _id: string; name: string }[];
  subs: { _id: string; name: string; categoryId: string }[];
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

/** Full-screen dish editor on the public menu (owner / staff with menu permission). */
export function OwnerEditSheet({ itemId, access, onClose, onSaved }: { itemId: string; access: OwnerAccess; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = React.useState<ItemDraft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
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
      await api(`/api/dashboard/items/${itemId}`, { method: "PATCH", body: toPayload(draft) });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      full
      onClose={onClose}
      label="Edit dish"
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button size="lg" className="flex-[2] text-white" style={{ background: "var(--m-primary)" }} loading={saving} disabled={!draft} onClick={save}>Save dish</Button>
          </div>
        </div>
      }
    >
      <Toaster position="top-center" />
      <div className="pl-14">
        <h2 className="text-[26px] font-bold leading-tight" style={{ fontFamily: "var(--m-heading-font)" }}>Edit dish</h2>
        <p className="text-sm opacity-70">Changes show on your menu as soon as you save. <Link href="/dashboard/menu" className="font-semibold underline">Open dashboard</Link></p>
      </div>
      <div className="mt-5 rounded-2xl border bg-card p-3 text-foreground sm:p-4" data-testid="owner-editor">
        {draft ? (
          <ItemEditor draft={draft} setDraft={setDraft} cats={access.cats} subs={access.subs} multilingual={access.multilingual} />
        ) : error ? null : (
          <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin opacity-60" /></div>
        )}
      </div>
    </Sheet>
  );
}
