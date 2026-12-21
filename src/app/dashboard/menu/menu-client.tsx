"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Copy, Eye, IndianRupee, MoveRight, Pencil, Plus, Search, Trash2, UtensilsCrossed, X } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatINR, imgUrl } from "@/lib/format";
import type { MenuItemDoc } from "@/lib/types";
import type { plain } from "@/lib/plain";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SortableList } from "@/components/dashboard/sortable";
import { ItemEditor, newItem, toPayload, type ItemDraft } from "@/components/dashboard/item-editor";
import { FoodMark } from "@/components/menu/food-mark";
import { MenuPreviewDialog } from "@/components/dashboard/menu-preview";

type Item = ReturnType<typeof plain<MenuItemDoc>>;
interface Cat { _id: string; name: string }
interface Sub { _id: string; name: string; categoryId: string }

export function MenuItemsClient({ canEdit, canQuick, multilingual }: { canEdit: boolean; canQuick: boolean; multilingual: boolean }) {
  const sp = useSearchParams();
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [cats, setCats] = React.useState<Cat[]>([]);
  const [subs, setSubs] = React.useState<Sub[]>([]);
  const [q, setQ] = React.useState(sp.get("q") ?? "");
  const [cat, setCat] = React.useState("");
  const [food, setFood] = React.useState("");
  const [status, setStatus] = React.useState(sp.get("status") ?? "");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [draft, setDraft] = React.useState<ItemDraft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [bulk, setBulk] = React.useState<null | "price" | "move" | "delete">(null);
  const [priceForm, setPriceForm] = React.useState({ mode: "percent", value: "10", round: true });
  const [moveForm, setMoveForm] = React.useState({ categoryId: "", subcategoryId: "" });
  const [deleting, setDeleting] = React.useState<Item | null>(null);
  const [preview, setPreview] = React.useState(false);

  const wantNew = React.useRef(sp.get("new") === "1" && canEdit);
  const load = React.useCallback(
    () =>
      Promise.all([
        api<{ items: Item[] }>("/api/dashboard/items"),
        api<{ items: Cat[] }>("/api/dashboard/categories"),
        api<{ items: Sub[] }>("/api/dashboard/subcategories"),
      ]).then(([i, c, s]) => {
        setItems(i.items);
        setCats(c.items);
        setSubs(s.items);
        if (wantNew.current && c.items.length) {
          wantNew.current = false;
          setDraft(newItem(c.items[0]._id));
        }
      }),
    [],
  );
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, [load]);

  const filtering = !!(q || cat || food || status);
  const visible = (items ?? []).filter((i) => {
    if (cat && i.categoryId !== cat) return false;
    if (food && i.foodType !== food) return false;
    if (status === "available" && !i.isAvailable) return false;
    if (status === "soldout" && i.isAvailable) return false;
    if (status === "hidden" && i.isActive) return false;
    if (status === "special" && !i.isTodaySpecial) return false;
    const n = q.trim().toLowerCase();
    return !n || i.name.toLowerCase().includes(n) || i.translations?.hi?.name?.includes(n) || i.translations?.mr?.name?.includes(n);
  });

  const patchLocal = (id: string, patch: Partial<Item>) => setItems((p) => p!.map((x) => (x._id === id ? { ...x, ...patch } : x)));
  const quick = async (i: Item, patch: Partial<Pick<Item, "isAvailable" | "isActive" | "isTodaySpecial">>) => {
    patchLocal(i._id, patch);
    try {
      await api(`/api/dashboard/items/${i._id}`, { method: "PATCH", body: patch });
    } catch (e) {
      toast.error((e as Error).message);
      load();
    }
  };
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await api(draft._id ? `/api/dashboard/items/${draft._id}` : "/api/dashboard/items", { method: draft._id ? "PATCH" : "POST", body: toPayload(draft) });
      toast.success(draft._id ? "Dish updated" : "Dish added");
      setDraft(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const runBulk = async (body: Record<string, unknown>, msg: string) => {
    try {
      const r = await api<{ modified: number }>("/api/dashboard/items/bulk", { body: { ...body, ids: [...selected] } });
      toast.success(`${msg} (${r.modified} updated)`);
      setSelected(new Set());
      setBulk(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const edit = (i: Item) =>
    setDraft({
      _id: i._id, name: i.name, description: i.description, translations: i.translations ?? {}, categoryId: i.categoryId, subcategoryId: i.subcategoryId, image: i.image,
      price: i.price, discountPrice: i.discountPrice, variants: i.variants.map((v) => ({ ...v, discountPrice: v.discountPrice ?? null })), foodType: i.foodType,
      dietary: i.dietary ?? [], allergens: i.allergens ?? [], spicyLevel: i.spicyLevel ?? 0, isBestseller: i.isBestseller, isChefSpecial: i.isChefSpecial,
      isTodaySpecial: i.isTodaySpecial, isAvailable: i.isAvailable, isActive: i.isActive,
    });
  const toggleSel = (id: string, on: boolean) => setSelected((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });

  const row = (i: Item, handle?: React.ReactNode) => (
    <div className="mb-2 flex items-center gap-2 rounded-xl border bg-card p-2 sm:gap-3 sm:p-3">
      {handle}
      {canQuick && <Checkbox aria-label={`Select ${i.name}`} checked={selected.has(i._id)} onChange={(e) => toggleSel(i._id, e.target.checked)} />}
      {i.image?.url ? <img src={imgUrl(i.image.url, 120)} alt="" className="size-12 shrink-0 rounded-lg object-cover" loading="lazy" /> : <div className="hidden size-12 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground sm:flex"><UtensilsCrossed className="size-5" /></div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <FoodMark type={i.foodType} size={14} />
          <span className="font-semibold">{i.name}</span>
          {!i.isActive && <Badge>Hidden</Badge>}
          {!i.isAvailable && <Badge tone="danger">Sold out</Badge>}
          {i.isTodaySpecial && <Badge tone="warning">Special</Badge>}
          {i.isBestseller && <Badge tone="primary">Bestseller</Badge>}
        </div>
        <div className="text-sm text-muted-foreground">
          {i.variants.length ? i.variants.map((v) => `${v.name} ${formatINR(v.discountPrice ?? v.price)}`).join(" · ") : formatINR(i.discountPrice ?? i.price)}
          {i.discountPrice != null && !i.variants.length && <s className="ml-1">{formatINR(i.price)}</s>}
        </div>
      </div>
      <label className="flex flex-col items-center gap-1 text-[10px] text-muted-foreground">
        <Switch checked={i.isAvailable} disabled={!canQuick} onChange={(v) => quick(i, { isAvailable: v })} label={`${i.name} available`} />
        {i.isAvailable ? "Available" : "Sold out"}
      </label>
      {canEdit && (
        <div className="flex">
          <Button size="icon" variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => edit(i)}><Pencil /></Button>
          <Button size="icon" variant="ghost" className="hidden sm:inline-flex" aria-label={`Duplicate ${i.name}`} onClick={async () => { await api(`/api/dashboard/items/${i._id}/duplicate`, { method: "POST" }).then(() => toast.success("Duplicated (hidden until you publish it)")).catch((e) => toast.error(e.message)); load(); }}><Copy /></Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${i.name}`} onClick={() => setDeleting(i)}><Trash2 /></Button>
        </div>
      )}
    </div>
  );

  if (!items) return <Skeleton className="h-96" />;
  if (!cats.length) return <EmptyState icon={<UtensilsCrossed />} title="Add a category first" description="Dishes are organised into categories like Starters and Main Course." action={<Link className={buttonVariants()} href="/dashboard/categories">Add categories</Link>} />;

  return (
    <>
      <PageHeader
        title="Menu items"
        description={`${items.length} dishes · drag to reorder within a category`}
        actions={<>
          <Button variant="outline" size="lg" onClick={() => setPreview(true)}><Eye /> Live preview</Button>
          {canEdit && <Button size="lg" onClick={() => setDraft(newItem(cat || cats[0]._id))}><Plus /> Add dish</Button>}
        </>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-11 pl-9" placeholder="Search dishes…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="h-11 w-44" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select className="h-11 w-36" value={food} onChange={(e) => setFood(e.target.value)} aria-label="Food type"><option value="">Veg & non-veg</option><option value="veg">Veg</option><option value="nonveg">Non-Veg</option><option value="egg">Egg</option></Select>
        <Select className="h-11 w-40" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="available">Available</option><option value="soldout">Sold out</option><option value="hidden">Hidden</option><option value="special">Today&apos;s specials</option></Select>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg">
          <span className="text-sm font-semibold">{selected.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => runBulk({ action: "availability", isAvailable: true }, "Marked available")}>Available</Button>
          <Button size="sm" variant="outline" onClick={() => runBulk({ action: "availability", isAvailable: false }, "Marked sold out")}>Sold out</Button>
          {canEdit && <>
            <Button size="sm" variant="outline" onClick={() => runBulk({ action: "active", isActive: true }, "Shown")}>Show</Button>
            <Button size="sm" variant="outline" onClick={() => runBulk({ action: "active", isActive: false }, "Hidden")}>Hide</Button>
          </>}
          <Button size="sm" variant="outline" onClick={() => runBulk({ action: "special", isTodaySpecial: true }, "Added to specials")}>Special</Button>
          {canEdit && <>
            <Button size="sm" variant="outline" onClick={() => setBulk("price")}><IndianRupee /> Update prices</Button>
            <Button size="sm" variant="outline" onClick={() => { setMoveForm({ categoryId: cats[0]._id, subcategoryId: "" }); setBulk("move"); }}><MoveRight /> Move</Button>
            <Button size="sm" variant="destructive" onClick={() => setBulk("delete")}><Trash2 /> Delete</Button>
          </>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}><X /> Clear</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(visible.map((i) => i._id)))}>Select all {visible.length}</Button>
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={<UtensilsCrossed />} title={filtering ? "No dishes match these filters" : "No dishes yet"} description={filtering ? undefined : "Add your first dish, or import your menu from Excel."} action={canEdit && !filtering && <div className="flex gap-2"><Button onClick={() => setDraft(newItem(cats[0]._id))}><Plus /> Add dish</Button><Link className={buttonVariants({ variant: "outline" })} href="/dashboard/manage">Import from Excel</Link></div>} />
      ) : filtering ? (
        <div>{visible.map((i) => <React.Fragment key={i._id}>{row(i)}</React.Fragment>)}</div>
      ) : (
        <div className="space-y-6">
          {cats.map((c) => {
            const catItems = visible.filter((i) => i.categoryId === c._id);
            const groups: [string, string | null, Item[]][] = [
              [c.name, null, catItems.filter((i) => !i.subcategoryId)],
              ...subs.filter((s) => s.categoryId === c._id).map((s) => [`${c.name} › ${s.name}`, s._id, catItems.filter((i) => i.subcategoryId === s._id)] as [string, string, Item[]]),
            ];
            if (!catItems.length) return null;
            return groups.filter((g) => g[2].length).map(([title, subId, list]) => (
              <section key={`${c._id}-${subId}`}>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-semibold">{title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span></h2>
                  {canEdit && <Button size="sm" variant="ghost" onClick={() => setDraft(newItem(c._id, subId))}><Plus /> Add here</Button>}
                </div>
                <SortableList
                  items={list}
                  disabled={!canEdit}
                  onReorder={async (ids, next) => {
                    setItems((p) => [...p!.filter((x) => !ids.includes(x._id)), ...next]);
                    await api("/api/dashboard/items/reorder", { body: { ids } }).catch((e) => toast.error(e.message));
                  }}
                  render={(i, handle) => row(i, handle)}
                />
              </section>
            ));
          })}
        </div>
      )}

      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft?._id ? "Edit dish" : "Add dish"} size="xl" footer={<><Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button><Button size="lg" loading={saving} onClick={save}>Save dish</Button></>}>
        {draft && <ItemEditor draft={draft} setDraft={setDraft} cats={cats} subs={subs} multilingual={multilingual} />}
      </Dialog>

      <Dialog open={bulk === "price"} onClose={() => setBulk(null)} title={`Update prices of ${selected.size} dishes`} description="Applies to base, discounted and variant prices. Prices never go below ₹0." footer={<Button onClick={() => runBulk({ action: "price", mode: priceForm.mode, value: Number(priceForm.value), round: priceForm.round }, "Prices updated")}>Apply</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Change by"><Select value={priceForm.mode} onChange={(e) => setPriceForm({ ...priceForm, mode: e.target.value })}><option value="percent">Percentage (%)</option><option value="amount">Fixed amount (₹)</option></Select></Field>
          <Field label="Value" hint="Use a negative number to reduce"><Input type="number" value={priceForm.value} onChange={(e) => setPriceForm({ ...priceForm, value: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={priceForm.round} onChange={(e) => setPriceForm({ ...priceForm, round: e.target.checked })} /> Round to the nearest rupee</label>
        </div>
      </Dialog>
      <Dialog open={bulk === "move"} onClose={() => setBulk(null)} title={`Move ${selected.size} dishes`} footer={<Button onClick={() => runBulk({ action: "move", categoryId: moveForm.categoryId, subcategoryId: moveForm.subcategoryId || null }, "Dishes moved")}>Move</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><Select value={moveForm.categoryId} onChange={(e) => setMoveForm({ categoryId: e.target.value, subcategoryId: "" })}>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
          <Field label="Subcategory"><Select value={moveForm.subcategoryId} onChange={(e) => setMoveForm({ ...moveForm, subcategoryId: e.target.value })}><option value="">— None —</option>{subs.filter((s) => s.categoryId === moveForm.categoryId).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select></Field>
        </div>
      </Dialog>
      <ConfirmDialog open={bulk === "delete"} onClose={() => setBulk(null)} destructive title={`Delete ${selected.size} dishes?`} confirmLabel="Delete" onConfirm={() => runBulk({ action: "delete" }, "Dishes deleted")} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} destructive title={`Delete "${deleting?.name}"?`} description="It will be removed from your menu." confirmLabel="Delete" onConfirm={async () => { await api(`/api/dashboard/items/${deleting!._id}`, { method: "DELETE" }).then(() => toast.success("Dish deleted")).catch((e) => toast.error(e.message)); setDeleting(null); load(); }} />
      <MenuPreviewDialog open={preview} onClose={() => setPreview(false)} />
    </>
  );
}
