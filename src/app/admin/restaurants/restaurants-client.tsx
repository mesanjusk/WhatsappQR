"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpDown, ChevronLeft, ChevronRight, ExternalLink, LayoutDashboard, Plus, Search, Store } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import { SUB_STATUS_LABEL } from "@/lib/subscription-status";
import type { SubscriptionStatus } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { useIsMobile } from "@/lib/use-media";
import { Input, Select } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton, Table, Td, Th } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { InviteShare } from "@/components/shared/invite-share";
import { emptyRestaurant, RestaurantForm, restaurantPayload } from "@/components/shared/restaurant-form";

interface Row {
  id: string; name: string; slug: string; city: string; ownerName: string; mobile: string; email: string; status: string; createdAt: string; isDemo: boolean;
  subscription: { status: SubscriptionStatus; daysLeft: number | null; expiryDate: string } | null; itemCount: number; scanCount: number;
}

export const subTone = (s?: SubscriptionStatus) =>
  (({ active: "success", trial: "info", expiring_soon: "warning", expired: "danger", suspended: "danger", none: "default" }) as const)[s ?? "none"];
export const statusTone = (s: string) => (s === "active" ? "success" : s === "suspended" ? "warning" : "default");

export function RestaurantsClient({ plans }: { plans: { _id: string; name: string }[] }) {
  const isMobile = useIsMobile();
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = React.useState(sp.get("q") ?? "");
  const [status, setStatus] = React.useState("");
  const [sub, setSub] = React.useState("");
  const [sort, setSort] = React.useState<{ key: string; dir: "asc" | "desc" }>({ key: "created", dir: "desc" });
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<{ items: Row[]; total: number; limit: number } | null>(null);
  const [creating, setCreating] = React.useState(sp.get("new") === "1");
  const [invite, setInvite] = React.useState<{ link: string; emailed: boolean; phone: string; slug: string; id: string; name: string } | null>(null);
  const [reload, setReload] = React.useState(0);

  React.useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ page: String(page), limit: "20", sort: sort.key, dir: sort.dir });
      if (q) p.set("q", q);
      if (status) p.set("status", status);
      if (sub) p.set("subscription", sub);
      api<{ items: Row[]; total: number; limit: number }>(`/api/admin/restaurants?${p}`).then(setData).catch((e) => toast.error(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, status, sub, sort, page, reload]);

  const openDashboard = async (id: string) => {
    const r = await api<{ redirect: string }>(`/api/admin/restaurants/${id}/act`, { method: "POST" });
    router.push(r.redirect);
  };
  const sortBtn = (k: string, label: string) => (
    <button type="button" className="inline-flex cursor-pointer items-center gap-1 uppercase" onClick={() => setSort((s) => ({ key: k, dir: s.key === k && s.dir === "asc" ? "desc" : "asc" }))}>
      {label} <ArrowUpDown className="size-3" />
    </button>
  );
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <PageHeader title="Restaurants" description="Create, manage, suspend and archive restaurants" actions={<Button onClick={() => setCreating(true)}><Plus /> Add restaurant</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-0 basis-full sm:min-w-60 sm:basis-auto sm:flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search by name, city, owner, phone, slug…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <Select className="min-w-0 flex-1 sm:w-44 sm:flex-none" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status filter">
          <option value="">Active & suspended</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </Select>
        <Select className="min-w-0 flex-1 sm:w-48 sm:flex-none" value={sub} onChange={(e) => { setSub(e.target.value); setPage(1); }} aria-label="Subscription filter">
          <option value="">Any subscription</option>
          {(["trial", "active", "expiring_soon", "expired", "suspended"] as SubscriptionStatus[]).map((s) => <option key={s} value={s}>{SUB_STATUS_LABEL[s]}</option>)}
        </Select>
      </div>

      {!data ? (
        <Skeleton className="h-96" />
      ) : data.items.length === 0 ? (
        <EmptyState icon={<Store />} title="No restaurants found" description={q || status || sub ? "Try different filters." : "Add your first restaurant to get started."} action={<Button onClick={() => setCreating(true)}><Plus /> Add restaurant</Button>} />
      ) : (
        <>
          {isMobile ? (
            <ul className="space-y-3">
              {data.items.map((r) => (
                <li key={r.id} className="rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/admin/restaurants/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                      <div className="truncate text-xs text-muted-foreground">/{r.slug}{r.city && ` · ${r.city}`}</div>
                    </div>
                    <Badge tone={statusTone(r.status)} className="shrink-0 capitalize">{r.status}</Badge>
                  </div>
                  <div className="mt-2 text-sm">{r.ownerName || "—"}{r.mobile && <span className="text-muted-foreground"> · {r.mobile}</span>}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {r.subscription ? <Badge tone={subTone(r.subscription.status)}>{SUB_STATUS_LABEL[r.subscription.status]} · until {formatDate(r.subscription.expiryDate)}</Badge> : <Badge>No subscription</Badge>}
                    {r.isDemo && <Badge tone="info">Demo</Badge>}
                    <span>{r.itemCount} dishes · {r.scanCount} scans</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Button variant="outline" onClick={() => openDashboard(r.id)}><LayoutDashboard /> Open</Button>
                    <a className={buttonVariants({ variant: "outline" })} href={`/${r.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> Menu</a>
                    <Link href={`/admin/restaurants/${r.id}`} className={buttonVariants()}>Manage</Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
          <Table>
            <thead>
              <tr>
                <Th>{sortBtn("name", "Restaurant")}</Th>
                <Th>{sortBtn("city", "City")}</Th>
                <Th>Owner</Th>
                <Th>Status</Th>
                <Th>Subscription</Th>
                <Th className="text-right">Items</Th>
                <Th className="text-right">Scans</Th>
                <Th>{sortBtn("created", "Created")}</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className="hover:bg-muted/40">
                  <Td>
                    <Link href={`/admin/restaurants/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                    <div className="text-xs text-muted-foreground">/{r.slug} {r.isDemo && <Badge tone="info">Demo</Badge>}</div>
                  </Td>
                  <Td>{r.city || "—"}</Td>
                  <Td><div>{r.ownerName || "—"}</div><div className="text-xs text-muted-foreground">{r.mobile}</div></Td>
                  <Td><Badge tone={statusTone(r.status)} className="capitalize">{r.status}</Badge></Td>
                  <Td>
                    {r.subscription ? (
                      <>
                        <Badge tone={subTone(r.subscription.status)}>{SUB_STATUS_LABEL[r.subscription.status]}</Badge>
                        <div className="mt-0.5 text-xs text-muted-foreground">until {formatDate(r.subscription.expiryDate)}</div>
                      </>
                    ) : <Badge>None</Badge>}
                  </Td>
                  <Td className="text-right tabular-nums">{r.itemCount}</Td>
                  <Td className="text-right tabular-nums">{r.scanCount}</Td>
                  <Td className="whitespace-nowrap">{formatDate(r.createdAt)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon-sm" variant="ghost" title="Open restaurant dashboard" aria-label="Open restaurant dashboard" onClick={() => openDashboard(r.id)}><LayoutDashboard /></Button>
                      <a className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted" href={`/${r.slug}`} target="_blank" rel="noreferrer" title="View public menu" aria-label="View public menu"><ExternalLink className="size-4" /></a>
                      <Link href={`/admin/restaurants/${r.id}`} className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium hover:bg-muted">Manage</Link>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          )}
          <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
            <span>{data.total} restaurant{data.total === 1 ? "" : "s"}</span>
            <div className="flex items-center gap-2">
              <Button size="icon-sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
              <span>Page {page} of {pages}</span>
              <Button size="icon-sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={creating} onClose={() => setCreating(false)} title="Add restaurant" description="Creates the restaurant, its menu link, main QR code and a free trial." size="xl">
        <RestaurantForm
          initial={emptyRestaurant}
          mode="admin-create"
          plans={plans}
          submitLabel="Create restaurant"
          onSubmit={async (v) => {
            try {
              const res = await api<{ id: string; slug: string; invite: { link: string; emailed: boolean; phone: string } | null }>("/api/admin/restaurants", { body: restaurantPayload(v, "admin-create") });
              toast.success("Restaurant created");
              setCreating(false);
              setReload((x) => x + 1);
              if (res.invite) setInvite({ ...res.invite, slug: res.slug, id: res.id, name: v.name });
              else router.push(`/admin/restaurants/${res.id}`);
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        />
      </Dialog>

      <Dialog open={!!invite} onClose={() => setInvite(null)} title="Owner invitation created" footer={<Button onClick={() => invite && router.push(`/admin/restaurants/${invite.id}`)}>Manage restaurant</Button>}>
        {invite && (
          <div className="space-y-3 text-sm">
            <InviteShare link={invite.link} phone={invite.phone} emailed={invite.emailed} restaurantName={invite.name} />
            <p className="text-muted-foreground">Public menu: <a className="text-primary underline" href={`/${invite.slug}`} target="_blank" rel="noreferrer">/{invite.slug}</a></p>
          </div>
        )}
      </Dialog>
    </>
  );
}
