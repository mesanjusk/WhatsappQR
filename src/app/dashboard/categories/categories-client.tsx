"use client";

import * as React from "react";
import { toast } from "sonner";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/client-api";
import type { ImageRef, Translations } from "@/lib/types";
import { imgUrl } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { SortableList } from "@/components/dashboard/sortable";
import { TranslationsFields } from "@/components/dashboard/translations-fields";

export interface Category { _id: string; name: string; description: string; translations: Translations; image: ImageRef | null; isActive: boolean; subcategoryCount: number; itemCount: number }
type Draft = { _id?: string; name: string; description: string; translations: Translations; image: ImageRef | null; isActive: boolean };

export function CategoriesClient({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = React.useState<Category[] | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ cat: Category; counts?: { subCount: number; itemCount: number } } | null>(null);
  const [strategy, setStrategy] = React.useState<{ mode: "move" | "delete_all"; target: string }>({ mode: "move", target: "" });
  const load = () => api<{ items: Category[] }>("/api/dashboard/categories").then((d) => setItems(d.items));
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, []);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const { _id, ...body } = draft;
      await api(_id ? `/api/dashboard/categories/${_id}` : "/api/dashboard/categories", { method: _id ? "PATCH" : "POST", body });
      toast.success(_id ? "Category updated" : "Category added");
      setDraft(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const toggle = async (c: Category, isActive: boolean) => {
    setItems((p) => p!.map((x) => (x._id === c._id ? { ...x, isActive } : x)));
    try {
      await api(`/api/dashboard/categories/${c._id}`, { method: "PATCH", body: { isActive } });
    } catch (e) {
      toast.error((e as Error).message);
      load();
    }
  };
  const doDelete = async () => {
    if (!deleting) return;
    try {
      const body = deleting.counts ? { strategy: strategy.mode, targetCategoryId: strategy.mode === "move" ? strategy.target : undefined } : {};
      await api(`/api/dashboard/categories/${deleting.cat._id}`, { method: "DELETE", body });
      toast.success("Category deleted");
      setDeleting(null);
      load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setDeleting({ ...deleting, counts: e.details as { subCount: number; itemCount: number } });
        setStrategy({ mode: "move", target: items?.find((x) => x._id !== deleting.cat._id)?._id ?? "" });
      } else toast.error((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader title="Categories" description="Drag to reorder. Hidden categories are not shown to customers." actions={canEdit && <Button size="lg" onClick={() => setDraft({ name: "", description: "", translations: {}, image: null, isActive: true })}><Plus /> Add category</Button>} />
      {!items ? <Skeleton className="h-72" /> : items.length === 0 ? (
        <EmptyState icon={<FolderTree />} title="No categories yet" description="Start with categories like Starters, Main Course, Beverages and Desserts." action={canEdit && <Button onClick={() => setDraft({ name: "", description: "", translations: {}, image: null, isActive: true })}><Plus /> Add first category</Button>} />
      ) : (
        <div className="space-y-2">
          <SortableList
            items={items}
            disabled={!canEdit}
            onReorder={async (ids, next) => {
              setItems(next);
              try {
                await api("/api/dashboard/categories/reorder", { body: { ids } });
              } catch (e) {
                toast.error((e as Error).message);
                load();
              }
            }}
            render={(c, handle) => (
              <div className="mb-2 flex items-center gap-3 rounded-xl border bg-card p-3">
                {handle}
                {c.image?.url ? <img src={imgUrl(c.image.url, 120)} alt="" className="size-12 rounded-lg object-cover" /> : <div className="flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground"><FolderTree className="size-5" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">{c.name} {!c.isActive && <Badge>Hidden</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{c.itemCount} dishes · {c.subcategoryCount} subcategories{c.translations?.hi?.name && ` · ${c.translations.hi.name}`}</div>
                </div>
                <Switch checked={c.isActive} onChange={(v) => toggle(c, v)} label={`Show ${c.name}`} disabled={!canEdit} />
                {canEdit && (
                  <>
                    <Button size="icon" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setDraft({ _id: c._id, name: c.name, description: c.description, translations: c.translations ?? {}, image: c.image, isActive: c.isActive })}><Pencil /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => setDeleting({ cat: c })}><Trash2 /></Button>
                  </>
                )}
              </div>
            )}
          />
        </div>
      )}

      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft?._id ? "Edit category" : "Add category"} size="lg" footer={<Button size="lg" loading={saving} onClick={save}>Save</Button>}>
        {draft && (
          <div className="space-y-4">
            <Field label="Category name *"><Input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Starters" /></Field>
            <Field label="Description (optional)"><Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <ImageUpload kind="category" label="Category image (optional)" library suggest={draft.name} value={draft.image} onChange={(image) => setDraft({ ...draft, image })} />
            <TranslationsFields value={draft.translations} onChange={(translations) => setDraft({ ...draft, translations })} withDescription />
            <label className="flex items-center gap-3 text-sm"><Switch checked={draft.isActive} onChange={(isActive) => setDraft({ ...draft, isActive })} /> Visible to customers</label>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        destructive
        title={`Delete "${deleting?.cat.name}"?`}
        description={deleting?.counts ? `This category still has ${deleting.counts.subCount} subcategories and ${deleting.counts.itemCount} dishes.` : "This category will be removed from your menu."}
        confirmLabel="Delete category"
      >
        {deleting?.counts && (
          <div className="space-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={strategy.mode === "move"} onChange={() => setStrategy({ ...strategy, mode: "move" })} /> Move them to another category</label>
            {strategy.mode === "move" && (
              <Select value={strategy.target} onChange={(e) => setStrategy({ ...strategy, target: e.target.value })}>
                {items?.filter((x) => x._id !== deleting.cat._id).map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
              </Select>
            )}
            <label className="flex items-center gap-2"><input type="radio" checked={strategy.mode === "delete_all"} onChange={() => setStrategy({ ...strategy, mode: "delete_all" })} /> Delete them as well</label>
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
