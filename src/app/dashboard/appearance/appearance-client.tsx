"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { api } from "@/lib/client-api";
import type { ThemeSettings } from "@/lib/types";
import type { THEME_PRESETS } from "@/lib/themes";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, SwitchRow } from "@/components/ui/form";
import { PageHeader, Skeleton, Tabs } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PreviewFrame, useMenuPreview } from "@/components/dashboard/menu-preview";
import { cn } from "@/lib/utils";

type Preset = (typeof THEME_PRESETS)[number];

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded-lg border bg-card p-1" aria-label={label} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} className="font-mono" />
      </div>
    </Field>
  );
}

export function AppearanceClient({ canEdit }: { canEdit: boolean }) {
  const [theme, setTheme] = React.useState<ThemeSettings | null>(null);
  const [presets, setPresets] = React.useState<Preset[]>([]);
  const [device, setDevice] = React.useState<"mobile" | "desktop">("mobile");
  const [saving, setSaving] = React.useState(false);
  const menu = useMenuPreview(true);
  React.useEffect(() => {
    api<{ theme: ThemeSettings; presets: Preset[] }>("/api/dashboard/theme").then((d) => { setTheme(d.theme); setPresets(d.presets); }).catch((e) => toast.error(e.message));
  }, []);
  if (!theme) return <Skeleton className="h-96" />;
  const set = <K extends keyof ThemeSettings>(k: K, v: ThemeSettings[K]) => setTheme({ ...theme, [k]: v, preset: k === "preset" ? (v as string) : "custom" });

  return (
    <>
      <PageHeader title="Appearance" description="Change how your menu looks. Your dishes and prices are not affected." actions={<Button size="lg" disabled={!canEdit} loading={saving} onClick={async () => { setSaving(true); try { await api("/api/dashboard/theme", { method: "PUT", body: theme }); toast.success("Design published to your live menu"); } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); } }}>Save & publish</Button>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader><CardTitle>Preset themes</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {presets.map((p) => (
                <button key={p.id} type="button" onClick={() => setTheme({ ...p.theme })} className={cn("relative cursor-pointer overflow-hidden rounded-xl border text-left transition hover:shadow-md", theme.preset === p.id && "ring-2 ring-primary")}>
                  <div className="flex h-16 items-end gap-1 p-2" style={{ background: p.theme.backgroundColor }}>
                    <span className="h-8 w-8 rounded" style={{ background: p.theme.primaryColor }} />
                    <span className="h-5 w-5 rounded" style={{ background: p.theme.secondaryColor }} />
                    <span className="ml-auto text-xs font-bold" style={{ color: p.theme.textColor }}>Aa</span>
                  </div>
                  <div className="p-2.5">
                    <p className="text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.description}</p>
                  </div>
                  {theme.preset === p.id && <Check className="absolute right-2 top-2 size-5 rounded-full bg-primary p-0.5 text-primary-foreground" />}
                </button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Layout & style</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Menu layout">
                <Select value={theme.layout} onChange={(e) => set("layout", e.target.value as ThemeSettings["layout"])}>
                  <option value="classic">Classic printed menu</option><option value="cards">Modern photo cards</option><option value="minimal">Minimal list</option>
                  <option value="dark">Premium dark</option><option value="traditional">Traditional Indian</option>
                </Select>
              </Field>
              <Field label="Header style">
                <Select value={theme.headerStyle} onChange={(e) => set("headerStyle", e.target.value as ThemeSettings["headerStyle"])}>
                  <option value="cover">Cover photo</option><option value="compact">Compact</option><option value="centered">Centered</option>
                </Select>
              </Field>
              <Field label="Font style">
                <Select value={theme.fontStyle} onChange={(e) => set("fontStyle", e.target.value as ThemeSettings["fontStyle"])}>
                  <option value="modern">Modern (Inter)</option><option value="elegant">Elegant (Playfair)</option><option value="friendly">Friendly (Poppins)</option><option value="classic">Classic serif (Lora)</option>
                </Select>
              </Field>
              <Field label="Mode">
                <Select value={theme.mode} onChange={(e) => set("mode", e.target.value as ThemeSettings["mode"])}><option value="light">Light</option><option value="dark">Dark</option></Select>
              </Field>
              <ColorField label="Primary colour" value={theme.primaryColor} onChange={(v) => set("primaryColor", v)} />
              <ColorField label="Secondary colour" value={theme.secondaryColor} onChange={(v) => set("secondaryColor", v)} />
              <ColorField label="Background colour" value={theme.backgroundColor} onChange={(v) => set("backgroundColor", v)} />
              <ColorField label="Text colour" value={theme.textColor} onChange={(v) => set("textColor", v)} />
              <div className="sm:col-span-2">
                <SwitchRow label="Show food photos" checked={theme.showImages} onChange={(v) => set("showImages", v)} />
                <SwitchRow label="Show dish descriptions" checked={theme.showDescriptions} onChange={(v) => set("showDescriptions", v)} />
              </div>
              <Field label="Footer text" className="sm:col-span-2"><Input value={theme.footerText} maxLength={200} onChange={(e) => set("footerText", e.target.value)} placeholder="e.g. Thank you for visiting! GST extra as applicable." /></Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">Logo and cover photo are set in <Link href="/dashboard/profile" className="text-primary underline">Restaurant profile</Link>.</p>
            </CardContent>
          </Card>
        </div>
        <div className="min-w-0 xl:sticky xl:top-20 xl:self-start">
          <div className="mb-3 flex justify-center"><Tabs value={device} onChange={setDevice} tabs={[{ value: "mobile", label: "Mobile" }, { value: "desktop", label: "Desktop" }]} /></div>
          {menu ? <PreviewFrame menu={menu} theme={theme} device={device} /> : <Skeleton className="mx-auto h-[640px] w-[380px] max-w-full" />}
        </div>
      </div>
    </>
  );
}
