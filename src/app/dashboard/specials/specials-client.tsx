"use client";

import * as React from "react";
import { toast } from "sonner";
import { Search, Star } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatINR, imgUrl } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input, Switch } from "@/components/ui/form";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { FoodMark } from "@/components/menu/food-mark";
import type { FoodType, ImageRef } from "@/lib/types";

interface Item { _id: string; name: string; price: number; foodType: FoodType; image: ImageRef | null; isTodaySpecial: boolean; isAvailable: boolean; isActive: boolean }

export function SpecialsClient({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [q, setQ] = React.useState("");
  const load = () => api<{ items: Item[] }>("/api/dashboard/items").then((d) => setItems(d.items));
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, []);
  const set = async (i: Item, patch: Partial<Item>) => {
    setItems((p) => p!.map((x) => (x._id === i._id ? { ...x, ...patch } : x)));
    await api(`/api/dashboard/items/${i._id}`, { method: "PATCH", body: patch }).catch((e) => { toast.error(e.message); load(); });
  };
  if (!items) return <Skeleton className="h-96" />;
  const specials = items.filter((i) => i.isTodaySpecial);
  const others = items.filter((i) => !i.isTodaySpecial && i.name.toLowerCase().includes(q.toLowerCase()));
  const card = (i: Item) => (
    <div key={i._id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
      {i.image?.url ? <img src={imgUrl(i.image.url, 100)} alt="" className="size-12 rounded-lg object-cover" /> : <div className="size-12 rounded-lg bg-muted" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-semibold"><FoodMark type={i.foodType} size={14} />{i.name}</div>
        <div className="text-sm text-muted-foreground">{formatINR(i.price)}{!i.isActive && " · hidden"}</div>
      </div>
      <label className="flex flex-col items-center text-[10px] text-muted-foreground"><Switch checked={i.isAvailable} disabled={!canEdit} onChange={(v) => set(i, { isAvailable: v })} label="Available" />{i.isAvailable ? "Available" : "Sold out"}</label>
      <Button size="lg" variant={i.isTodaySpecial ? "default" : "outline"} disabled={!canEdit} onClick={() => set(i, { isTodaySpecial: !i.isTodaySpecial })}>
        <Star className={i.isTodaySpecial ? "fill-current" : ""} /> {i.isTodaySpecial ? "Special" : "Add"}
      </Button>
    </div>
  );
  return (
    <>
      <PageHeader title="Today's specials" description="Specials appear at the top of your menu. Update them every day in a tap." actions={specials.length > 0 && canEdit && <Button variant="outline" onClick={async () => { await api("/api/dashboard/items/bulk", { body: { action: "special", isTodaySpecial: false, ids: specials.map((s) => s._id) } }); load(); toast.success("Specials cleared"); }}>Clear all specials</Button>} />
      <section className="mb-8">
        <h2 className="mb-3 font-semibold">Current specials ({specials.length})</h2>
        {specials.length === 0 ? <EmptyState icon={<Star />} title="No specials today" description="Tap 'Add' on any dish below to feature it." /> : <div className="grid gap-2 lg:grid-cols-2">{specials.map(card)}</div>}
      </section>
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">All dishes</h2>
          <div className="relative w-64"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Find a dish…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        <div className="grid gap-2 lg:grid-cols-2">{others.map(card)}</div>
      </section>
    </>
  );
}
