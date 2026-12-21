"use client";

import { Field, Input, Textarea } from "@/components/ui/form";
import type { Translations } from "@/lib/types";

export function TranslationsFields({ value, onChange, withDescription }: { value: Translations; onChange: (v: Translations) => void; withDescription?: boolean }) {
  const set = (lang: "hi" | "mr", key: "name" | "description", v: string) => onChange({ ...value, [lang]: { ...(value[lang] ?? {}), [key]: v } });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(["hi", "mr"] as const).map((l) => (
        <div key={l} className="space-y-3 rounded-lg border p-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">{l === "hi" ? "Hindi · हिन्दी" : "Marathi · मराठी"}</p>
          <Field label="Name"><Input lang={l} className="font-deva" value={value[l]?.name ?? ""} onChange={(e) => set(l, "name", e.target.value)} /></Field>
          {withDescription && <Field label="Description"><Textarea lang={l} className="font-deva" value={value[l]?.description ?? ""} onChange={(e) => set(l, "description", e.target.value)} /></Field>}
        </div>
      ))}
      <p className="text-xs text-muted-foreground sm:col-span-2">Leave blank to show the English text. Prices are the same in every language.</p>
    </div>
  );
}
