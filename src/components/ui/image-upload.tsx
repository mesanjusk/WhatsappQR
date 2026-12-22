"use client";

import * as React from "react";
import { ImagePlus, Images, Loader2, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { imgUrl } from "@/lib/format";
import type { ImageRef } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";

interface LibraryPhoto { id: string; name: string; image: ImageRef }

/** Picks a photo from the shared S K Digital photo library. */
function LibraryPicker({ open, onClose, onPick, suggest }: { open: boolean; onClose: () => void; onPick: (img: ImageRef) => void; suggest: string }) {
  const [q, setQ] = React.useState(suggest);
  const [photos, setPhotos] = React.useState<LibraryPhoto[] | null>(null);
  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      api<{ photos: LibraryPhoto[] }>(`/api/dashboard/photo-library?q=${encodeURIComponent(q)}`).then((d) => setPhotos(d.photos)).catch((e) => toast.error((e as Error).message));
    }, 250);
    return () => clearTimeout(t);
  }, [open, q]);
  return (
    <Dialog open={open} onClose={onClose} title="Photo library" description="Photos shared by S K Digital for every restaurant." size="lg">
      <label className="relative mb-3 block">
        <span className="sr-only">Search photos</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm" placeholder="Search dish name…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </label>
      {photos === null ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
      ) : photos.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{q ? "No photos match. Try a shorter name." : "The photo library is empty."}</p>
      ) : (
        <div className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4" data-testid="library-picker">
          {photos.map((p) => (
            <button key={p.id} type="button" onClick={() => { onPick(p.image); onClose(); }} className="cursor-pointer overflow-hidden rounded-lg border text-left hover:border-primary focus-visible:ring-2">
              <img src={imgUrl(p.image.url, 240)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              <span className="block truncate px-1.5 py-1 text-xs">{p.name}</span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

export function ImageUpload({ value, onChange, kind, label = "Upload image", className, aspect = "square", library, suggest = "" }: {
  value: ImageRef | null;
  onChange: (v: ImageRef | null) => void;
  kind: "logo" | "cover" | "category" | "item";
  label?: string;
  className?: string;
  aspect?: "square" | "wide";
  /** Offer the shared photo library; suggest pre-fills its search (e.g. the dish name). */
  library?: boolean;
  suggest?: string;
}) {
  const [busy, setBusy] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    if (file.size > 5 * 1024 * 1024) return toast.error("Image must be 5 MB or smaller");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast.error("Use a JPG, PNG or WebP image");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", kind);
      const res = await api<{ image: ImageRef }>("/api/dashboard/upload", { form });
      onChange(res.image);
      toast.success("Image uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={cn(
          "relative flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted text-muted-foreground hover:border-primary",
          aspect === "wide" ? "h-24 w-44" : "size-24",
        )}
        aria-label={label}
      >
        {value?.url ? <img src={imgUrl(value.url, 400)} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6" />}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
            <Loader2 className="size-5 animate-spin" />
          </span>
        )}
      </button>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>{label}</p>
        <p>JPG, PNG or WebP, up to 5 MB</p>
        {library && (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline" onClick={() => setPicking(true)}>
            <Images className="size-3" /> Choose from photo library
          </button>
        )}
        {value && (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-destructive hover:underline" onClick={() => onChange(null)}>
            <Trash2 className="size-3" /> Remove
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      {library && picking && <LibraryPicker open onClose={() => setPicking(false)} onPick={(img) => { onChange(img); toast.success("Photo chosen"); }} suggest={suggest} />}
    </div>
  );
}
