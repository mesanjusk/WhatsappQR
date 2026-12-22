"use client";

import * as React from "react";
import { toast } from "sonner";
import { ImagePlus, Images, Pencil, Search, Store, Trash2 } from "lucide-react";
import { api } from "@/lib/client-api";
import { imgUrl } from "@/lib/format";
import type { ImageRef } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { checkPhotos, expandZips, shrinkPhoto } from "@/components/menu-import/photos-client";

interface Photo { id: string; key: string; name: string; image: ImageRef }
interface Page { photos: Photo[]; total: number; page: number; limit: number }

export function PhotoLibraryClient() {
  const [q, setQ] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<Page | null>(null);
  const [restaurants, setRestaurants] = React.useState<{ id: string; name: string }[]>([]);
  const [rid, setRid] = React.useState("");
  const [replace, setReplace] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [upload, setUpload] = React.useState<{ done: number; total: number; failed: string[] } | null>(null);
  const [remove, setRemove] = React.useState<Photo | null>(null);
  const [rename, setRename] = React.useState<{ p: Photo; name: string } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(() => {
    api<Page>(`/api/admin/photo-library?q=${encodeURIComponent(q)}&page=${page}`).then(setData).catch((e) => toast.error((e as Error).message));
  }, [q, page]);
  React.useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  React.useEffect(() => {
    api<{ items: { id: string; name: string }[] }>("/api/admin/restaurants?limit=100&sort=name").then((d) => setRestaurants(d.items)).catch(() => {});
  }, []);

  const addFromRestaurant = async () => {
    if (!rid) return toast.error("Choose a restaurant");
    setBusy(true);
    try {
      const r = await api<{ added: number; replaced: number; skipped: number; dishesWithPhotos: number }>("/api/admin/photo-library", { body: { action: "fromRestaurant", restaurantId: rid, replace } });
      if (!r.dishesWithPhotos) toast.error("This restaurant has no dish photos yet");
      else toast.success(`${r.added} photo(s) added${r.replaced ? `, ${r.replaced} replaced` : ""}${r.skipped ? `, ${r.skipped} skipped (already in the library)` : ""}`);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadFiles = async (chosen: File[]) => {
    let files: File[];
    try {
      files = await expandZips(chosen);
    } catch (e) {
      return toast.error((e as Error).message);
    }
    const problem = checkPhotos(files);
    if (problem) return toast.error(problem);
    if (!files.length) return;
    const state = { done: 0, total: files.length, failed: [] as string[] };
    setUpload({ ...state });
    for (const f of files) {
      const form = new FormData();
      form.append("name", f.name);
      form.append("file", await shrinkPhoto(f), f.name);
      try {
        await api("/api/admin/photo-library", { form });
      } catch {
        state.failed.push(f.name);
      }
      state.done++;
      setUpload({ ...state, failed: [...state.failed] });
    }
    toast[state.failed.length ? "error" : "success"](`${state.done - state.failed.length} of ${state.total} photo(s) added${state.failed.length ? `. Not saved: ${state.failed.slice(0, 5).join(", ")}` : ""}`);
    setUpload(null);
    load();
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      <PageHeader
        title="Photo library"
        description="Dish photos every restaurant can use. Restaurants pick them when editing a dish, and menu imports fill missing photos from here by dish name."
        actions={<Button onClick={() => fileRef.current?.click()} loading={!!upload}><ImagePlus /> Upload photos or zip</Button>}
      />
      <input ref={fileRef} type="file" multiple className="hidden" data-testid="library-files" onChange={(e) => { uploadFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Store className="size-4" /> Add photos from a restaurant</CardTitle>
            <CardDescription>Copies the dish photos of a restaurant into the library, named after its dishes.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Restaurant" className="sm:w-72">
              <Select value={rid} onChange={(e) => setRid(e.target.value)} data-testid="library-restaurant">
                <option value="">Choose…</option>
                {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <label className="flex h-10 items-center gap-2 text-sm"><Checkbox checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace photos with the same dish name</label>
            <Button onClick={addFromRestaurant} loading={busy} data-testid="library-add-restaurant">Add photos</Button>
          </CardContent>
        </Card>

        {upload && (
          <div className="space-y-1 text-sm" data-testid="library-progress">
            <p>Uploading {upload.done} of {upload.total}…</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${(upload.done / upload.total) * 100}%` }} /></div>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative sm:w-80">
            <span className="sr-only">Search photos</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search dish name…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </label>
          <p className="text-sm text-muted-foreground" data-testid="library-total">{data ? `${data.total} photo(s)` : "Loading…"}</p>
        </div>

        {data && data.photos.length === 0 ? (
          <EmptyState icon={<Images />} title={q ? "No photos match" : "The library is empty"} description="Upload photos named after dishes (e.g. paneer-tikka.jpg), or add a restaurant's dish photos." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6" data-testid="library-grid">
            {data?.photos.map((p) => (
              <div key={p.id} className="overflow-hidden rounded-xl border bg-card">
                <img src={imgUrl(p.image.url, 300)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                <div className="flex items-start gap-1 p-2">
                  <p className="min-w-0 flex-1 text-sm font-medium leading-tight">{p.name}</p>
                  <button type="button" aria-label={`Rename ${p.name}`} className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => setRename({ p, name: p.name })}><Pencil className="size-3.5" /></button>
                  <button type="button" aria-label={`Delete ${p.name}`} className="cursor-pointer rounded p-1 text-destructive hover:bg-muted" onClick={() => setRemove(p)}><Trash2 className="size-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-sm">Page {page} of {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        title="Delete this photo from the library?"
        description="Dishes that already use it keep it."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          try {
            await api(`/api/admin/photo-library/${remove!.id}`, { method: "DELETE" });
            toast.success("Photo deleted");
            load();
          } catch (e) {
            toast.error((e as Error).message);
          }
          setRemove(null);
        }}
      />
      <Dialog
        open={!!rename}
        onClose={() => setRename(null)}
        title="Rename photo"
        description="Name it after the dish. Imports match photos to dishes by this name."
        footer={<Button onClick={async () => {
          try {
            await api(`/api/admin/photo-library/${rename!.p.id}`, { method: "PATCH", body: { name: rename!.name } });
            toast.success("Renamed");
            setRename(null);
            load();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}>Save</Button>}
      >
        {rename && <Field label="Dish name"><Input value={rename.name} onChange={(e) => setRename({ ...rename, name: e.target.value })} /></Field>}
      </Dialog>
    </>
  );
}
