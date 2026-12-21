"use client";

import * as React from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { imgUrl } from "@/lib/format";
import type { ImageRef } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ImageUpload({ value, onChange, kind, label = "Upload image", className, aspect = "square" }: {
  value: ImageRef | null;
  onChange: (v: ImageRef | null) => void;
  kind: "logo" | "cover" | "category" | "item";
  label?: string;
  className?: string;
  aspect?: "square" | "wide";
}) {
  const [busy, setBusy] = React.useState(false);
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
        {value && (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-destructive hover:underline" onClick={() => onChange(null)}>
            <Trash2 className="size-3" /> Remove
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </div>
  );
}
