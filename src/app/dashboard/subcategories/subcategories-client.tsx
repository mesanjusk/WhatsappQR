"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/client-api";
import type { Translations } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SortableList } from "@/components/dashboard/sortable";
import { TranslationsFields } from "@/components/dashboard/translations-fields";
import type { Category } from "../categories/categories-client";

interface Sub { _id: string; categoryId: string; name: string; translations: Translations; isActive: boolean; itemCount: number }
type Draft = { _id?: string; categoryId: string; name: string; translations: Translations; isActive: boolean };

export function SubcategoriesClient({ canEdit }: { canEdit: boolean }) {
  const [cats, setCats] = React.useState<Category[] | null>(null);
  const [subs, setSubs] = React.useState<Sub[]>([]);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Sub | null>(null);
  const [delMode, setDelMode] = React.useState<"keep_items" | "delete_items">("keep_items");
  const load = () =>
    Promise.all([api<{ items: Category[] }>("/api/dashboard/categories"), api<{ items: Sub[] }>("/api/dashboard/subcategories")]).then(([c, s]) => {
      setCats(c.items);
      setSubs(s.items);
    });
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, []);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const { _id, ...body } = draft;
      await api(_id ? `/api/dashboard/subcategories/${_id}` : "/api/dashboard/subcategories", { method: _id ? "PATCH" : "POST", body });
      toast.success(_id ? "Subcategory updated" : "Subcategory added");
      setDraft(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (!cats) return <Skeleton className="h-72" />;
  if (!cats.length)
    return <EmptyState icon={<Layers />} title="Create a category first" description="Subcategories live inside categories, e.g. Starters → Paneer Starters." action={<Link href="/dashboard/categories" className={buttonVariants()}>Go to categories</Link>} />;

  return (
    <>
      <PageHeader title="Subcategories" description="Optional groups inside a category. Dishes can also sit directly under a category." actions={canEdit && <Button size="lg" onClick={() => setDraft({ categoryId: cats[0]._id, name: "", translations: {}, isActive: true })}><Plus /> Add subcategory</Button>} />
      <div className="space-y-6">
        {cats.map((c) => {
          const list = subs.filter((s) => s.categoryId === c._id);
          return (
            <section key={c._id}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold">{c.name} <span className="text-sm font-normal text-muted-foreground">({list.length})</span></h2>
                {canEdit && <Button size="sm" variant="ghost" onClick={() => setDraft({ categoryId: c._id, name: "", translations: {}, isActive: true })}><Plus /> Add</Button>}
              </div>
              {list.length === 0 ? <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No subcategories – dishes appear directly under {c.name}.</p> : (
                <SortableList
                  items={list}
                  disabled={!canEdit}
                  onReorder={async (ids, next) => {
                    setSubs((p) => [...p.filter((s) => s.categoryId !== c._id), ...next]);
                    await api("/api/dashboard/subcategories/reorder", { body: { ids } }).catch((e) => toast.error(e.message));
                  }}
                  render={(s, handle) => (
                    <div className="mb-2 flex items-center gap-3 rounded-xl border bg-card p-3">
                      {handle}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-medium">{s.name} {!s.isActive && <Badge>Hidden</Badge>}</div>
                        <div className="text-xs text-muted-foreground">{s.itemCount} dishes</div>
                      </div>
                      <Switch checked={s.isActive} disabled={!canEdit} label={`Show ${s.name}`} onChange={async (isActive) => { setSubs((p) => p.map((x) => (x._id === s._id ? { ...x, isActive } : x))); await api(`/api/dashboard/subcategories/${s._id}`, { method: "PATCH", body: { isActive } }).catch((e) => toast.error(e.message)); }} />
                      {canEdit && (
                        <>
                          <Button size="icon" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => setDraft({ _id: s._id, categoryId: s.categoryId, name: s.name, translations: s.translations ?? {}, isActive: s.isActive })}><Pencil /></Button>
                          <Button size="icon" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => { setDelMode("keep_items"); setDeleting(s); }}><Trash2 /></Button>
                        </>
                      )}
                    </div>
                  )}
                />
              )}
            </section>
          );
        })}
      </div>

      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft?._id ? "Edit subcategory" : "Add subcategory"} size="lg" footer={<Button size="lg" loading={saving} onClick={save}>Save</Button>}>
        {draft && (
          <div className="space-y-4">
            <Field label="Category" hint={draft._id ? "Changing the category moves this subcategory and its dishes." : undefined}>
              <Select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
            </Field>
            <Field label="Subcategory name *"><Input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Paneer Starters" /></Field>
            <TranslationsFields value={draft.translations} onChange={(translations) => setDraft({ ...draft, translations })} />
            <label className="flex items-center gap-3 text-sm"><Switch checked={draft.isActive} onChange={(isActive) => setDraft({ ...draft, isActive })} /> Visible to customers</label>
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        destructive
        title={`Delete "${deleting?.name}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          try {
            await api(`/api/dashboard/subcategories/${deleting!._id}`, { method: "DELETE", body: { strategy: delMode } });
            toast.success("Subcategory deleted");
            setDeleting(null);
            load();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      >
        {!!deleting?.itemCount && (
          <div className="space-y-2 text-sm">
            <p>It contains {deleting.itemCount} dishes.</p>
            <label className="flex items-center gap-2"><input type="radio" checked={delMode === "keep_items"} onChange={() => setDelMode("keep_items")} /> Keep dishes (move directly under the category)</label>
            <label className="flex items-center gap-2"><input type="radio" checked={delMode === "delete_items"} onChange={() => setDelMode("delete_items")} /> Delete the dishes too</label>
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
