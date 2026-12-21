"use client";

import * as React from "react";
import { toast } from "sonner";
import { CheckCircle2, Download, ExternalLink, Pencil, Plus, QrCode, ScanLine, Trash2, XCircle } from "lucide-react";
import { api } from "@/lib/client-api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton, Tabs } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { CopyLink } from "@/components/ui/copy-link";

interface Qr { _id: string; type: "restaurant" | "table"; label: string; tableCode: string | null; isActive: boolean; url: string; scans: number }
const SIZES = [["qr", "QR code only"], ["card", "3.6 × 2.1 in"], ["4x6", "4 × 6 in"], ["5x7", "5 × 7 in"], ["a5", "A5"], ["a4", "A4"]] as const;
const FORMATS = [["png", "PNG"], ["png-hd", "PNG 300 DPI"], ["svg", "SVG vector"], ["pdf", "PDF (print)"]] as const;

export function QrClient({ canManage, maxTables }: { canManage: boolean; maxTables: number }) {
  const [data, setData] = React.useState<{ items: Qr[]; brandedAllowed: boolean } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [style, setStyle] = React.useState<"branded" | "bw">("branded");
  const [size, setSize] = React.useState<string>("4x6");
  const [adding, setAdding] = React.useState(false);
  const [addMode, setAddMode] = React.useState<"range" | "custom">("range");
  const [range, setRange] = React.useState({ prefix: "Table", from: 1, to: 10 });
  const [custom, setCustom] = React.useState("");
  const [renaming, setRenaming] = React.useState<Qr | null>(null);
  const [deleting, setDeleting] = React.useState<Qr | null>(null);
  const [scan, setScan] = React.useState<{ url: string; passed: boolean; results: { style: string; size: string; ok: boolean }[] } | null>(null);
  const [scanning, setScanning] = React.useState(false);

  const load = () =>
    api<{ items: Qr[]; brandedAllowed: boolean }>("/api/dashboard/qr").then((d) => {
      setData(d);
      setSelected((s) => s ?? d.items[0]?._id ?? null);
      if (!d.brandedAllowed) setStyle("bw");
    });
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, []);

  if (!data) return <Skeleton className="h-96" />;
  const q = data.items.find((x) => x._id === selected) ?? data.items[0];
  const tables = data.items.filter((x) => x.type === "table");
  const dl = (fmt: string) => `/api/dashboard/qr/${q._id}/download?format=${fmt}&style=${style}&size=${size}`;

  const createTables = async () => {
    const labels = addMode === "range"
      ? Array.from({ length: Math.max(0, range.to - range.from + 1) }, (_, i) => `${range.prefix} ${String(range.from + i).padStart(2, "0")}`.trim())
      : custom.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!labels.length) return toast.error("Add at least one table");
    try {
      const r = await api<{ created: number }>("/api/dashboard/qr", { body: { labels } });
      toast.success(`${r.created} table QR codes created`);
      setAdding(false);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader title="QR codes" description="Each QR code holds a permanent link. Edit your menu anytime – no need to reprint." actions={canManage && <Button size="lg" onClick={() => setAdding(true)}><Plus /> Add table QR codes</Button>} />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="space-y-2">
          {data.items.map((x) => (
            <button key={x._id} type="button" onClick={() => { setSelected(x._id); setScan(null); }} className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left ${x._id === q._id ? "border-primary bg-primary/5" : "bg-card hover:bg-muted"}`}>
              <QrCode className="size-5 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{x.label}</div>
                <div className="text-xs text-muted-foreground">{x.type === "restaurant" ? "Main menu" : `Table code: ${x.tableCode}`} · {x.scans} scans</div>
              </div>
              {!x.isActive && <Badge>Off</Badge>}
            </button>
          ))}
          {tables.length === 0 && <p className="px-1 text-xs text-muted-foreground">Optional: create a QR code per table to see table-wise scans. Up to {maxTables} on your plan.</p>}
        </div>
        {q && (
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
              <div><CardTitle>{q.label}</CardTitle><CardDescription>Encoded link</CardDescription></div>
              {canManage && q.type === "table" && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(q)}><Pencil /> Rename</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(q)}><Trash2 /> Delete</Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-5">
              <CopyLink value={q.url} />
              <div className="flex flex-wrap gap-3">
                {data.brandedAllowed && <Tabs value={style} onChange={setStyle} tabs={[{ value: "branded", label: "Branded (logo & colour)" }, { value: "bw", label: "Black & white" }]} />}
                <Select className="w-48" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Print size">{SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
              </div>
              <div className="flex justify-center rounded-xl bg-muted p-4">
                <img key={`${q._id}${style}${size}`} src={`${dl("svg")}&inline=1`} alt={`QR design preview for ${q.label}`} className="max-h-[420px] max-w-full rounded bg-white shadow-md" />
              </div>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map(([f, l]) => <a key={f} href={dl(f)} className={buttonVariants({ variant: f === "pdf" ? "default" : "outline" })}><Download /> {l}</a>)}
              </div>
              <p className="text-xs text-muted-foreground">PNG 300 DPI and PDF/SVG are print-ready. QR codes include the standard quiet zone and error correction (level H when a logo is added).</p>
              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <Button variant="secondary" loading={scanning} onClick={async () => { setScanning(true); try { setScan(await api(`/api/dashboard/qr/${q._id}/verify`)); } catch (e) { toast.error((e as Error).message); } finally { setScanning(false); } }}><ScanLine /> Run scan test</Button>
                <a href={q.url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost" })}><ExternalLink /> Open link</a>
              </div>
              {scan && (
                <div className={`rounded-lg border p-3 text-sm ${scan.passed ? "border-green-300 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-200" : "border-red-300 bg-red-50 text-red-900"}`}>
                  <p className="flex items-center gap-2 font-semibold">{scan.passed ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}{scan.passed ? `All ${scan.results.length} designs scanned correctly` : "Some designs failed the scan test"}</p>
                  <div className="mt-2 flex flex-wrap gap-1">{scan.results.map((r) => <Badge key={r.style + r.size} tone={r.ok ? "success" : "danger"}>{r.style} · {r.size}</Badge>)}</div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
        {!q && <EmptyState title="No QR codes" />}
      </div>

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add table QR codes" description="Table codes are permanent once printed. You can rename labels later." footer={<Button onClick={createTables}>Create</Button>}>
        <div className="space-y-4">
          <Tabs value={addMode} onChange={setAddMode} tabs={[{ value: "range", label: "Numbered tables" }, { value: "custom", label: "Custom names" }]} />
          {addMode === "range" ? (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Prefix"><Input value={range.prefix} onChange={(e) => setRange({ ...range, prefix: e.target.value })} /></Field>
              <Field label="From"><Input type="number" min={1} value={range.from} onChange={(e) => setRange({ ...range, from: Number(e.target.value) })} /></Field>
              <Field label="To"><Input type="number" min={1} value={range.to} onChange={(e) => setRange({ ...range, to: Number(e.target.value) })} /></Field>
            </div>
          ) : (
            <Field label="One table name per line"><Textarea rows={6} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={"Garden 1\nFamily Hall A\nRooftop"} /></Field>
          )}
        </div>
      </Dialog>
      <Dialog open={!!renaming} onClose={() => setRenaming(null)} title="Rename table" footer={<Button onClick={async () => { await api(`/api/dashboard/qr/${renaming!._id}`, { method: "PATCH", body: { label: renaming!.label } }).catch((e) => toast.error(e.message)); setRenaming(null); load(); }}>Save</Button>}>
        {renaming && <Field label="Label" hint="The printed QR code keeps working; only the name shown changes."><Input value={renaming.label} onChange={(e) => setRenaming({ ...renaming, label: e.target.value })} /></Field>}
      </Dialog>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} destructive title={`Delete ${deleting?.label}?`} description="Printed copies of this QR will still open your menu, but without the table name." confirmLabel="Delete" onConfirm={async () => { await api(`/api/dashboard/qr/${deleting!._id}`, { method: "DELETE" }).catch((e) => toast.error(e.message)); setDeleting(null); setSelected(null); load(); }} />
    </>
  );
}
