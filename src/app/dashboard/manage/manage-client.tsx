"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Download, Eye, FileSpreadsheet, FolderTree, Layers, Star, Upload, UtensilsCrossed } from "lucide-react";
import { api } from "@/lib/client-api";
import { toCsv } from "@/lib/csv";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Badge, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MenuPreviewDialog } from "@/components/dashboard/menu-preview";

interface PlanRow { row: number; action: "create" | "update" | "skip" | "error"; name: string; category: string; subcategory: string; messages: string[] }
interface Preview { summary: { total: number; create: number; update: number; skip: number; errors: number }; limitExceeded: boolean; rows: PlanRow[] }

export function ManageClient({ canImport, isOwner }: { canImport: boolean; isOwner: boolean }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [mode, setMode] = React.useState<"upsert" | "create_only">("upsert");
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const send = async (path: string) => {
    const form = new FormData();
    form.append("file", file!);
    form.append("mode", mode);
    return api(path, { form });
  };
  const runPreview = async (f: File) => {
    setFile(f);
    setPreview(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", f);
      form.append("mode", mode);
      setPreview(await api<Preview>("/api/dashboard/import/preview", { form }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const commit = async () => {
    setBusy(true);
    try {
      const r = (await send("/api/dashboard/import/commit")) as { summary: Preview["summary"]; createdCategories: number; createdSubcategories: number };
      toast.success(`Imported: ${r.summary.create} new, ${r.summary.update} updated, ${r.createdCategories} new categories`);
      setPreview(null);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const errorReport = () => {
    if (!preview) return;
    const csv = toCsv([["Row", "Item", "Category", "Problem"], ...preview.rows.filter((r) => r.action === "error").map((r) => [r.row, r.name, r.category, r.messages.join("; ")])]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  const tone = { create: "success", update: "info", skip: "default", error: "danger" } as const;

  return (
    <>
      <PageHeader title="Menu management" description="Quick links, live preview, and Excel import / export" actions={<Button size="lg" variant="outline" onClick={() => setShowPreview(true)}><Eye /> Live preview</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["/dashboard/categories", "Categories", FolderTree], ["/dashboard/subcategories", "Subcategories", Layers], ["/dashboard/menu", "Menu items", UtensilsCrossed], ["/dashboard/specials", "Today's specials", Star]].map(([href, label, Icon]) => {
          const I = Icon as typeof FolderTree;
          return <Link key={href as string} href={href as string} className="flex items-center gap-3 rounded-xl border bg-card p-4 font-semibold hover:border-primary"><I className="size-5 text-primary" />{label as string}</Link>;
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2"><Upload className="size-4" /> Import menu from Excel / CSV</CardTitle><CardDescription>Download the template, fill it in, then upload. You&apos;ll see a preview before anything is saved.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <a className={buttonVariants({ variant: "outline" })} href="/api/dashboard/import/template"><FileSpreadsheet /> Download template</a>
              <Select className="w-auto" value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setPreview(null); }} aria-label="Import mode" disabled={!canImport}>
                <option value="upsert">Create new & update existing dishes</option>
                <option value="create_only">Only create new dishes (skip existing)</option>
              </Select>
              <Button disabled={!canImport} loading={busy && !preview} onClick={() => inputRef.current?.click()}><Upload /> Choose file</Button>
              <input ref={inputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && runPreview(e.target.files[0])} />
            </div>
            {!canImport && <p className="text-sm text-muted-foreground">Import is not available for your account or plan.</p>}
            {preview && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-sm">
                  <Badge tone="success">{preview.summary.create} new</Badge><Badge tone="info">{preview.summary.update} update</Badge>
                  <Badge>{preview.summary.skip} skip</Badge><Badge tone="danger">{preview.summary.errors} errors</Badge>
                  <span className="text-muted-foreground">from {file?.name}</span>
                </div>
                {preview.limitExceeded && <p className="text-sm text-destructive">This import exceeds your plan&apos;s item limit.</p>}
                <div className="max-h-96 overflow-y-auto">
                  <Table>
                    <thead><tr><Th>Row</Th><Th>Dish</Th><Th>Category</Th><Th>Result</Th></tr></thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.row}><Td>{r.row}</Td><Td>{r.name || "—"}</Td><Td>{r.category}{r.subcategory && ` › ${r.subcategory}`}</Td><Td><Badge tone={tone[r.action]} className="capitalize">{r.action}</Badge> <span className="text-xs text-muted-foreground">{r.messages.join("; ")}</span></Td></tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="lg" loading={busy} disabled={preview.limitExceeded || preview.summary.create + preview.summary.update === 0} onClick={commit}>Import {preview.summary.create + preview.summary.update} dishes</Button>
                  {preview.summary.errors > 0 && <Button variant="outline" onClick={errorReport}><Download /> Download error report</Button>}
                  <Button variant="ghost" onClick={() => { setPreview(null); setFile(null); }}>Cancel</Button>
                </div>
                <p className="text-xs text-muted-foreground">Rows with errors are skipped. Existing dishes are matched by category + subcategory + name; their photos and tags are kept.</p>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Download className="size-4" /> Export</CardTitle><CardDescription>Your data always belongs to you.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-2">
            <a className={buttonVariants({ variant: "outline" })} href="/api/dashboard/export/menu"><FileSpreadsheet /> Export menu (Excel)</a>
            {isOwner && <a className={buttonVariants({ variant: "outline" })} href="/api/dashboard/export/backup"><Download /> Full backup (JSON)</a>}
            <p className="pt-2 text-xs text-muted-foreground">Photo / PDF menu extraction is planned as a future optional feature.</p>
          </CardContent>
        </Card>
      </div>
      <MenuPreviewDialog open={showPreview} onClose={() => setShowPreview(false)} />
    </>
  );
}
