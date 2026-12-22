"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, ImageIcon, ArrowRight, Braces, CheckCircle2, Columns3, Download, ExternalLink, FileSpreadsheet, FileText, ListChecks, RefreshCw,
  Search, Trash2, Upload, X,
} from "lucide-react";
import { api } from "@/lib/client-api";
import { toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/lib/use-media";
import { applyMapping, checkRow, FIELDS, type FieldKey, type RawCategory, type RawRow, type RawSubcategory } from "@/lib/menu-import/fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Badge, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { checkFiles, download, newKey, packFile } from "./upload";
import { addPhotos, checkPhotos, expandZips, isPhotoFile, isZipFile, runPhotos, type PhotoSummary } from "./photos-client";
import { photoKey } from "@/lib/menu-import/fields";

type Mode = "add" | "update" | "upsert" | "replace";
type RowStatus = "new" | "update" | "skip" | "duplicate" | "error";
interface Parsed {
  fileName: string; kinds: string[]; headers: string[]; rows: string[][]; firstRow: number;
  categories: RawCategory[]; subcategories: RawSubcategory[]; warnings: string[]; mapping: Record<FieldKey, number>; restaurant: string;
}
interface Summary {
  totalRows: number; validItems: number; newCategories: number; newSubcategories: number; duplicates: number;
  toCreate: number; toUpdate: number; skipped: number; invalidRows: number; toDelete: number; missingFoodType: number;
}
interface Preview {
  restaurant: string; canReplace: boolean; summary: Summary; rows: { r: number; status: RowStatus; errors: string[]; warnings: string[] }[];
  newCategories: string[]; newSubcategories: { category: string; name: string }[]; limitError: string | null;
  photos: { links: number; files: string[]; skipped: number; skippedExisting: number; library: number; inLibrary: string[] };
}
interface Totals { rows: number; items: number; created: number; updated: number; skipped: number; failed: number; deleted: number; categoriesCreated: number; subcategoriesCreated: number }
interface Result { importId: string; replayed?: boolean; status: string; totals: Totals; photos: PhotoSummary }

export interface WizardProps {
  /** e.g. /api/dashboard/import or /api/admin/restaurants/<id>/import */
  importBase: string;
  restaurantName: string;
  /** Where "View imported menu" goes. */
  viewMenuHref: string;
  viewMenuExternal?: boolean;
  onDone?: () => void;
  onClose?: () => void;
}

const STEPS = [
  { n: 1, label: "Upload", icon: Upload },
  { n: 2, label: "Map columns", icon: Columns3 },
  { n: 3, label: "Preview & validate", icon: ListChecks },
  { n: 4, label: "Confirm & import", icon: CheckCircle2 },
] as const;

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "add", label: "Add new dishes only", hint: "Dishes already on the menu are left exactly as they are." },
  { value: "update", label: "Update existing dishes", hint: "Matches category + subcategory + dish name. Only the columns in your file are changed. New dishes are skipped." },
  { value: "upsert", label: "Add and update", hint: "New dishes are added and existing dishes are updated from the file." },
  { value: "replace", label: "Replace entire menu", hint: "The menu becomes exactly what is in the file. Anything not in the file is removed (a backup is saved and you can undo)." },
];

export const STATUS: Record<RowStatus | "checking", { label: string; tone: "success" | "info" | "default" | "warning" | "danger" }> = {
  new: { label: "New", tone: "success" },
  update: { label: "Update", tone: "info" },
  skip: { label: "Skip", tone: "default" },
  duplicate: { label: "Duplicate", tone: "warning" },
  error: { label: "Error", tone: "danger" },
  checking: { label: "Checking…", tone: "default" },
};

const PAGE = 50;
const fieldsShown = FIELDS.filter((f) => f.key !== "halfPrice" && f.key !== "fullPrice");

function FormatIcons() {
  return (
    <div className="flex flex-wrap justify-center gap-2 text-xs">
      {[["Excel .xlsx", FileSpreadsheet, "text-green-600"], ["Excel 97 .xls", FileSpreadsheet, "text-green-700"], ["CSV", FileText, "text-sky-600"], ["JSON", Braces, "text-amber-600"]].map(([label, Icon, cls]) => {
        const I = Icon as typeof FileText;
        return <span key={label as string} className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-1"><I className={cn("size-4", cls as string)} />{label as string}</span>;
      })}
    </div>
  );
}

export function ImportWizard({ importBase, restaurantName, viewMenuHref, viewMenuExternal, onDone, onClose }: WizardProps) {
  const mobile = useIsMobile();
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
  const [busy, setBusy] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const [parsed, setParsed] = React.useState<Parsed | null>(null);
  const [mapping, setMapping] = React.useState<Record<FieldKey, number> | null>(null);
  const [rows, setRows] = React.useState<RawRow[]>([]);
  const [mode, setMode] = React.useState<Mode>("add");
  const [useLibrary, setUseLibrary] = React.useState(true);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [confirmFood, setConfirmFood] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [key, setKey] = React.useState("");
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const photoRef = React.useRef<HTMLInputElement>(null);
  const checkSeq = React.useRef(0);
  const [photoFiles, setPhotoFiles] = React.useState<Map<string, File>>(new Map());
  const [photoProgress, setPhotoProgress] = React.useState<PhotoSummary | null>(null);
  const choosePhotos = async (chosen: File[]) => {
    let list: File[];
    try {
      list = await expandZips(chosen);
    } catch (e) {
      return toast.error((e as Error).message);
    }
    const problem = checkPhotos(list);
    if (problem) return toast.error(problem);
    setPhotoFiles((m) => addPhotos(m, list));
    if (list.length) toast.success(`${list.length} photo(s) added`);
  };

  // ---------- step 1: upload ----------
  const upload = async (all: File[]) => {
    let photos: File[];
    try {
      photos = await expandZips(all.filter((f) => isPhotoFile(f) || isZipFile(f)));
    } catch (e) {
      return toast.error((e as Error).message);
    }
    const list = all.filter((f) => !isPhotoFile(f) && !isZipFile(f));
    const photoProblem = checkPhotos(photos);
    if (photoProblem) return toast.error(photoProblem);
    if (!list.length && photos.length) return toast.error("Choose your menu file (Excel, CSV or JSON) together with the photos or photo zip.");
    const problem = checkFiles(list);
    if (problem) return toast.error(problem);
    if (photos.length) setPhotoFiles((m) => addPhotos(m, photos));
    setBusy(true);
    try {
      const form = new FormData();
      for (const f of list) form.append("files", await packFile(f));
      const p = await api<Parsed>(`${importBase}/parse`, { form });
      if (!p.rows.length) throw new Error("No menu items were found in this file. Check that the first sheet has a header row and dishes below it.");
      setParsed(p);
      setMapping(p.mapping);
      setPreview(null);
      setStep(2);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  // ---------- step 2: mapping ----------
  const mapped = (k: FieldKey) => (mapping?.[k] ?? -1) >= 0;
  const mappingError = !mapping ? null
    : !mapped("category") ? "Choose the column that holds the Category."
    : !mapped("name") ? "Choose the column that holds the Item Name."
    : !(mapped("price") || mapped("variantPrice") || mapped("halfPrice") || mapped("fullPrice")) ? "Choose the column that holds the Price."
    : null;
  const sample = (col: number) => {
    if (!parsed || col < 0) return "";
    for (const r of parsed.rows) if (r[col]?.trim()) return r[col].trim().slice(0, 40);
    return "";
  };
  const usedBy = React.useMemo(() => {
    const m = new Map<number, FieldKey>();
    if (mapping) for (const f of FIELDS) if (mapping[f.key] >= 0) m.set(mapping[f.key], f.key);
    return m;
  }, [mapping]);

  // ---------- step 3: preview ----------
  const runCheck = React.useCallback(async (list: RawRow[], m: Mode) => {
    if (!parsed) return;
    const seq = ++checkSeq.current;
    setChecking(true);
    try {
      const p = await api<Preview>(`${importBase}/preview`, { body: { rows: list, categories: parsed.categories, subcategories: parsed.subcategories, mode: m, fileName: parsed.fileName, useLibrary } });
      if (seq !== checkSeq.current) return;
      setPreview(p);
      setDirty(false);
    } catch (e) {
      if (seq === checkSeq.current) toast.error((e as Error).message);
    } finally {
      if (seq === checkSeq.current) setChecking(false);
    }
  }, [importBase, parsed, useLibrary]);

  const toPreview = async () => {
    if (!parsed || !mapping || mappingError) return;
    const list = applyMapping(parsed.rows, mapping, parsed.firstRow);
    if (!list.length) return toast.error("Every row is empty with this column mapping.");
    setRows(list);
    setPage(0);
    setStep(3);
    await runCheck(list, mode);
  };

  // Re-check automatically a moment after edits stop.
  React.useEffect(() => {
    if (!dirty || step !== 3) return;
    const t = setTimeout(() => runCheck(rows, mode), 700);
    return () => clearTimeout(t);
  }, [dirty, rows, mode, step, runCheck]);

  const edit = (r: number, k: FieldKey, value: string) => {
    setRows((list) => list.map((x) => (x.r === r ? { ...x, v: { ...x.v, [k]: value } } : x)));
    setDirty(true);
  };
  const remove = (r: number) => {
    setRows((list) => list.filter((x) => x.r !== r));
    setDirty(true);
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    setTyped("");
    if (step >= 3) setDirty(true);
  };

  const serverRow = React.useMemo(() => new Map((preview?.rows ?? []).map((x) => [x.r, x])), [preview]);
  const localCheck = React.useMemo(() => new Map(rows.map((x) => [x.r, checkRow(x)])), [rows]);
  const rowInfo = (x: RawRow) => {
    const local = localCheck.get(x.r)!;
    const server = dirty ? undefined : serverRow.get(x.r);
    const errors = local.errors.length ? local.errors : server?.errors ?? [];
    const warnings = server?.warnings ?? local.warnings;
    const status: RowStatus | "checking" = local.errors.length ? "error" : server ? server.status : "checking";
    return { status, errors, warnings };
  };
  const categories = React.useMemo(() => [...new Set(rows.map((x) => x.v.category?.trim() || "").filter(Boolean))], [rows]);
  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((x) => {
      if (needle && !`${x.v.name ?? ""} ${x.v.category ?? ""} ${x.v.subcategory ?? ""}`.toLowerCase().includes(needle)) return false;
      if (catFilter && (x.v.category?.trim() || "") !== catFilter) return false;
      if (statusFilter && rowInfo(x).status !== statusFilter) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, catFilter, statusFilter, serverRow, localCheck, dirty]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const hasVariants = rows.some((x) => x.v.variantName || x.v.variantPrice);

  const errorReport = () => {
    const lines = rows.map((x) => ({ x, i: rowInfo(x) })).filter(({ i }) => i.errors.length || i.warnings.length || i.status === "duplicate");
    if (!lines.length) return toast.info("There are no problems to report.");
    download(
      `${(parsed?.fileName || "menu").replace(/\.[^.]+$/, "")}-problems.csv`,
      toCsv([["Row", "Category", "Subcategory", "Item Name", "Status", "Errors", "Warnings"], ...lines.map(({ x, i }) => [x.r, x.v.category ?? "", x.v.subcategory ?? "", x.v.name ?? "", STATUS[i.status].label, i.errors.join("; "), i.warnings.join("; ")])]),
    );
  };

  // ---------- step 4: confirm ----------
  const s = preview?.summary;
  const work = s ? s.toCreate + s.toUpdate + (mode === "replace" ? s.toDelete : 0) + s.newCategories : 0;
  const replaceOk = mode !== "replace" || typed.trim().toLowerCase() === restaurantName.trim().toLowerCase();
  const blockers = [
    !preview ? "Wait for the check to finish." : null,
    dirty || checking ? "Wait for the check to finish." : null,
    preview?.limitError ?? null,
    mode === "replace" && preview && !preview.canReplace ? "Only the restaurant owner can replace the entire menu." : null,
    mode === "replace" && s && s.invalidRows > 0 ? `Fix or remove the ${s.invalidRows} invalid row(s) before replacing the menu.` : null,
    s && work === 0 ? "There is nothing to import with this mode." : null,
  ].filter(Boolean) as string[];
  const canConfirm = !blockers.length && replaceOk && (!s?.missingFoodType || confirmFood);

  const toConfirm = () => {
    setKey(newKey());
    setConfirmFood(false);
    setFailure(null);
    setStep(4);
  };

  const commit = async () => {
    if (!parsed || !canConfirm) return;
    setBusy(true);
    setFailure(null);
    setProgress({ done: 0, total: 0 });
    let stop = false;
    const poll = async () => {
      while (!stop) {
        await new Promise((r) => setTimeout(r, 800));
        if (stop) break;
        try {
          const p = await api<{ found: boolean; progress?: { done: number; total: number } }>(`${importBase}/progress?key=${encodeURIComponent(key)}`);
          if (!stop && p.found && p.progress) setProgress(p.progress);
        } catch {
          /* progress is best-effort */
        }
      }
    };
    void poll();
    try {
      let res = await api<Result>(`${importBase}/commit`, {
        body: { rows, categories: parsed.categories, subcategories: parsed.subcategories, mode, fileName: parsed.fileName, useLibrary, key, confirmFoodType: confirmFood, confirmReplace: typed },
      });
      stop = true;
      setProgress(null);
      // Then the photos: uploaded files first, then the ones from links.
      if (res.photos && (res.photos.files.length || res.photos.links)) {
        setPhotoProgress(res.photos);
        const photos = await runPhotos(`${importBase}/history/${res.importId}`, res.photos, photoFiles, setPhotoProgress);
        res = { ...res, photos };
      }
      setResult(res);
      onDone?.();
    } catch (e) {
      setFailure((e as Error).message);
      onDone?.();
    } finally {
      stop = true;
      setBusy(false);
      setProgress(null);
      setPhotoProgress(null);
    }
  };

  const reset = () => {
    setStep(1);
    setParsed(null);
    setMapping(null);
    setRows([]);
    setPreview(null);
    setResult(null);
    setFailure(null);
    setTyped("");
    setMode("add");
    setPhotoFiles(new Map());
    setQ("");
    setCatFilter("");
    setStatusFilter("");
  };

  // ---------- render ----------
  const fieldInput = (x: RawRow, k: FieldKey, label: string, cls = "") => (
    <Input aria-label={`${label}, row ${x.r}`} className={cn("h-10 min-w-0 sm:h-9", cls)} value={x.v[k] ?? ""} onChange={(e) => edit(x.r, k, e.target.value)} />
  );
  const foodSelect = (x: RawRow) => {
    const v = (x.v.foodType ?? "").trim();
    const known = ["", "Veg", "Non-Veg", "Egg"].some((o) => o.toLowerCase() === v.toLowerCase());
    return (
      <Select aria-label={`Food type, row ${x.r}`} className="h-10 min-w-0 sm:h-9" value={known ? ["Veg", "Non-Veg", "Egg"].find((o) => o.toLowerCase() === v.toLowerCase()) ?? "" : v} onChange={(e) => edit(x.r, "foodType", e.target.value)}>
        <option value="">Not set</option>
        <option>Veg</option>
        <option>Non-Veg</option>
        <option>Egg</option>
        {!known && <option value={v}>{v}</option>}
      </Select>
    );
  };
  const messages = (i: ReturnType<typeof rowInfo>) => (
    <>
      {i.errors.map((m) => <p key={`e${m}`} className="text-xs text-destructive">{m}</p>)}
      {i.warnings.map((m) => <p key={`w${m}`} className="text-xs text-amber-700 dark:text-amber-400">{m}</p>)}
    </>
  );

  return (
    <div className="space-y-5" data-testid="import-wizard">
      {/* Stepper */}
      <ol className="grid grid-cols-4 gap-1.5" aria-label="Import steps">
        {STEPS.map((st) => {
          const I = st.icon;
          const state = step === st.n ? "current" : step > st.n ? "done" : "todo";
          return (
            <li key={st.n} aria-current={state === "current" ? "step" : undefined} className={cn("flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-2 text-center text-xs sm:flex-row sm:gap-2 sm:px-3 sm:text-sm",
              state === "current" ? "border-primary bg-primary/10 font-semibold text-primary" : state === "done" ? "border-green-500/40 text-green-700 dark:text-green-400" : "text-muted-foreground")}>
              <I className="size-4 shrink-0" />
              <span className="min-w-0 truncate"><span className="sm:hidden">{st.n}. {st.label.split(" ")[0]}</span><span className="max-sm:hidden">{st.n}. {st.label}</span></span>
            </li>
          );
        })}
      </ol>

      <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm">Importing into <strong data-testid="import-restaurant">{restaurantName}</strong></div>

      {step === 1 && (
        <div className="space-y-4">
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose menu file, or drop it here"
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) upload([...e.dataTransfer.files]); }}
            className={cn("flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors", drag ? "border-primary bg-primary/5" : "hover:border-primary/60")}
          >
            <div className="rounded-full bg-primary/10 p-4 text-primary">{busy ? <RefreshCw className="size-7 animate-spin" /> : <Upload className="size-7" />}</div>
            <div>
              <p className="font-semibold">{busy ? "Reading your file…" : mobile ? "Tap to choose your menu file" : "Drag your menu file here, or click to browse"}</p>
              <p className="mt-1 text-sm text-muted-foreground">Menu file: up to 10 MB and 5,000 dishes. Several JSON files (e.g. categories.json + menuItems.json) can be chosen together.</p>
              <p className="mt-1 text-sm text-muted-foreground" data-testid="photo-limits">Dish photos: choose them (or one .zip of them) with the menu file, or add them in step 3. Photos don&apos;t count towards the 10 MB – each photo up to 25 MB, a zip up to 1 GB.</p>
            </div>
            <FormatIcons />
          </div>
          <input ref={inputRef} type="file" multiple className="hidden" data-testid="import-file" onChange={(e) => upload([...(e.target.files ?? [])])} />
          <p className="text-xs text-muted-foreground">Nothing is saved until you confirm in step 4. Formulas and macros in files are never run.</p>
        </div>
      )}

      {step === 2 && parsed && mapping && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="primary">{parsed.fileName}</Badge>
            <span className="text-muted-foreground">{parsed.rows.length} rows · {parsed.headers.length} columns</span>
            {parsed.categories.length > 0 && <Badge tone="info">{parsed.categories.length} categories sheet rows</Badge>}
            {parsed.subcategories.length > 0 && <Badge tone="info">{parsed.subcategories.length} subcategories</Badge>}
          </div>
          {parsed.warnings.map((w) => <p key={w} className="flex gap-2 text-sm text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</p>)}
          <p className="text-sm text-muted-foreground">We matched your columns automatically. Check them and change any that are wrong. Fields marked * are required.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {fieldsShown.map((f) => {
              const col = mapping[f.key];
              return (
                <Field key={f.key} label={`${f.label}${"required" in f && f.required ? " *" : ""}`} hint={col >= 0 ? (sample(col) ? `e.g. ${sample(col)}` : "Column is empty") : undefined}>
                  <Select value={col} onChange={(e) => {
                    const v = Number(e.target.value);
                    const next = { ...mapping };
                    for (const k of Object.keys(next) as FieldKey[]) if (next[k] === v && v >= 0) next[k] = -1;
                    next[f.key] = v;
                    setMapping(next);
                  }}>
                    <option value={-1}>— Not in file —</option>
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>{h || `Column ${i + 1}`}{usedBy.has(i) && usedBy.get(i) !== f.key ? " (in use)" : ""}</option>
                    ))}
                  </Select>
                </Field>
              );
            })}
          </div>
          {(mapped("halfPrice") || mapped("fullPrice")) && <p className="text-sm text-muted-foreground">Half / Full price columns were found: they become “Half” and “Full” variants.</p>}
          {mappingError && <p className="text-sm text-destructive" role="alert">{mappingError}</p>}
          <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
            <Button variant="outline" onClick={reset}><ArrowLeft /> Choose another file</Button>
            <Button disabled={!!mappingError} onClick={toPreview}>Preview <ArrowRight /></Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <Field label="Import mode">
            <Select value={mode} onChange={(e) => changeMode(e.target.value as Mode)} data-testid="import-mode">
              {MODES.map((m) => <option key={m.value} value={m.value} disabled={m.value === "replace" && preview?.canReplace === false}>{m.label}{m.value === "replace" && preview?.canReplace === false ? " (owner only)" : ""}</option>)}
            </Select>
          </Field>
          <p className={cn("-mt-2 text-xs", mode === "replace" ? "text-destructive" : "text-muted-foreground")}>{MODES.find((m) => m.value === mode)!.hint}</p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" data-testid="import-summary">
            <StatCard label="Total rows" value={s?.totalRows ?? "…"} />
            <StatCard label="Valid items" value={s?.validItems ?? "…"} tone="success" />
            <StatCard label="New categories" value={s?.newCategories ?? "…"} />
            <StatCard label="New subcategories" value={s?.newSubcategories ?? "…"} />
            <StatCard label="Duplicate items" value={s?.duplicates ?? "…"} tone="warning" />
            <StatCard label="Items to update" value={s?.toUpdate ?? "…"} />
            <StatCard label="Invalid rows" value={s?.invalidRows ?? "…"} tone="danger" />
          </div>
          {s && <p className="text-sm text-muted-foreground">{s.toCreate} new dish(es) will be added{s.toUpdate ? `, ${s.toUpdate} updated` : ""}{s.skipped ? `, ${s.skipped} skipped (already on the menu)` : ""}{mode === "replace" && s.toDelete ? `, ${s.toDelete} removed` : ""}.</p>}
          {preview?.limitError && <p className="text-sm text-destructive" role="alert">{preview.limitError}</p>}
          {preview && preview.photos.skippedExisting > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200" role="alert" data-testid="photos-skipped">
              <p className="flex items-center gap-2 font-medium"><ImageIcon className="size-4" /> {preview.photos.skippedExisting} photo(s) will be skipped</p>
              <p>These photos are for dishes already on your menu, and &quot;Add new dishes only&quot; leaves those dishes unchanged. To add the photos to them, choose &quot;Update existing dishes&quot; (or &quot;Add and update&quot; to also add the new dishes).</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => changeMode("update")}>Switch to Update existing dishes</Button>
                <Button size="sm" variant="outline" onClick={() => changeMode("upsert")}>Switch to Add and update</Button>
              </div>
            </div>
          )}
          {preview && (preview.photos.library > 0 || preview.photos.inLibrary.length > 0 || !useLibrary) && (
            <label className="flex items-start gap-2 rounded-xl border bg-muted/30 p-3 text-sm" data-testid="import-library">
              <Checkbox className="mt-0.5" checked={useLibrary} onChange={(e) => { setUseLibrary(e.target.checked); setDirty(true); }} />
              <span>
                <span className="font-medium">Use the S K Digital photo library</span>
                <span className="block text-muted-foreground">
                  {useLibrary
                    ? `${preview.photos.library} dish(es) without a photo will get one from the library (matched by dish name)${preview.photos.inLibrary.length ? `, and ${preview.photos.inLibrary.length} photo file(s) you don't choose will be taken from it` : ""}.`
                    : "Dishes without a photo stay without one."}
                </span>
              </span>
            </label>
          )}
          {preview && (preview.photos.links > 0 || preview.photos.files.length > 0) && (() => {
            const lib = new Set(useLibrary ? preview.photos.inLibrary.map(photoKey) : []);
            const missing = preview.photos.files.filter((n) => !photoFiles.has(photoKey(n)) && !lib.has(photoKey(n)));
            const fromLib = preview.photos.files.filter((n) => !photoFiles.has(photoKey(n)) && lib.has(photoKey(n))).length;
            const found = preview.photos.files.length - missing.length - fromLib;
            return (
              <div className="space-y-2 rounded-xl border bg-muted/30 p-3 text-sm" data-testid="import-photos">
                <p className="flex items-center gap-2 font-medium"><ImageIcon className="size-4" /> Dish photos</p>
                {preview.photos.links > 0 && <p>{preview.photos.links} photo(s) will be downloaded from the links in your file after the import.</p>}
                {preview.photos.files.length > 0 && (
                  <p>
                    {found} of {preview.photos.files.length} photo file(s) chosen{fromLib ? `, ${fromLib} from the photo library` : ""}.
                    {missing.length > 0 && <span className="text-amber-700 dark:text-amber-400"> Missing: {missing.slice(0, 6).join(", ")}{missing.length > 6 ? ` and ${missing.length - 6} more` : ""}. Dishes without their photo are still imported.</span>}
                  </p>
                )}
                {preview.photos.files.length > 0 && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => photoRef.current?.click()}><ImageIcon /> Add photos or zip</Button>
                    <input ref={photoRef} type="file" multiple className="hidden" data-testid="import-photo-files" onChange={(e) => { choosePhotos([...(e.target.files ?? [])]); e.target.value = ""; }} />
                  </>
                )}
              </div>
            );
          })()}

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search dishes" aria-label="Search dishes" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select className="sm:w-48" aria-label="Filter by category" value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(0); }}>
                <option value="">All categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select className="sm:w-40" aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}>
                <option value="">All statuses</option>
                {(["new", "update", "skip", "duplicate", "error"] as const).map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
              </Select>
            </div>
            <span className="text-xs text-muted-foreground sm:ml-auto" aria-live="polite">{checking || dirty ? "Checking…" : `${filtered.length} of ${rows.length} rows`}</span>
          </div>

          {mobile ? (
            <ul className="space-y-3" aria-label="Rows to import">
              {shown.map((x) => {
                const i = rowInfo(x);
                return (
                  <li key={x.r} className={cn("space-y-2 rounded-xl border bg-card p-3", i.status === "error" && "border-red-500/50")} data-testid="import-row">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Row {x.r}</span>
                      <div className="flex items-center gap-1">
                        <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                        <Button variant="ghost" size="icon-sm" aria-label={`Remove row ${x.r}`} onClick={() => remove(x.r)}><Trash2 /></Button>
                      </div>
                    </div>
                    {fieldInput(x, "name", "Item name", "font-medium")}
                    <div className="grid grid-cols-2 gap-2">
                      {fieldInput(x, "category", "Category")}
                      {fieldInput(x, "subcategory", "Subcategory")}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {fieldInput(x, x.v.variantPrice ? "variantPrice" : "price", x.v.variantPrice ? "Variant price" : "Price")}
                      {foodSelect(x)}
                    </div>
                    {(x.v.variantName || x.v.variantPrice) && fieldInput(x, "variantName", "Variant name")}
                    {messages(i)}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Table aria-label="Rows to import">
              <thead>
                <tr><Th>Row</Th><Th>Category</Th><Th>Subcategory</Th><Th>Item Name</Th>{hasVariants && <Th>Variant</Th>}<Th>Price</Th>{hasVariants && <Th>Variant price</Th>}<Th>Food Type</Th><Th>Import Status</Th><Th>Validation Errors</Th><Th><span className="sr-only">Remove</span></Th></tr>
              </thead>
              <tbody>
                {shown.map((x) => {
                  const i = rowInfo(x);
                  return (
                    <tr key={x.r} className={cn(i.status === "error" && "bg-red-500/5")} data-testid="import-row">
                      <Td className="text-xs text-muted-foreground">{x.r}</Td>
                      <Td className="min-w-44">{fieldInput(x, "category", "Category")}</Td>
                      <Td className="min-w-28">{fieldInput(x, "subcategory", "Subcategory")}</Td>
                      <Td className="min-w-56">{fieldInput(x, "name", "Item name")}</Td>
                      {hasVariants && <Td className="min-w-24">{fieldInput(x, "variantName", "Variant name")}</Td>}
                      <Td className="min-w-28">{fieldInput(x, "price", "Price")}</Td>
                      {hasVariants && <Td className="min-w-28">{fieldInput(x, "variantPrice", "Variant price")}</Td>}
                      <Td className="min-w-32">{foodSelect(x)}</Td>
                      <Td><Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge></Td>
                      <Td className="min-w-48">{messages(i)}</Td>
                      <Td><Button variant="ghost" size="icon-sm" aria-label={`Remove row ${x.r}`} onClick={() => remove(x.r)}><X /></Button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {!shown.length && <p className="py-6 text-center text-sm text-muted-foreground">No rows match these filters.</p>}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-sm text-muted-foreground">Page {page + 1} of {pages}</span>
              <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}

          <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
            <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft /> Columns</Button>
            <Button variant="outline" onClick={errorReport}><Download /> Error report</Button>
            <Button variant="outline" loading={checking} onClick={() => runCheck(rows, mode)}><RefreshCw /> Re-check</Button>
            <Button disabled={!preview || dirty || checking} onClick={toConfirm}>Continue <ArrowRight /></Button>
          </div>
        </div>
      )}

      {step === 4 && s && (
        <div className="space-y-4">
          <div className="rounded-xl border-2 border-primary/40 p-4">
            <p className="text-sm text-muted-foreground">Restaurant</p>
            <p className="text-lg font-bold" data-testid="confirm-restaurant">{restaurantName}</p>
            <p className="mt-2 text-sm"><span className="text-muted-foreground">Mode:</span> {MODES.find((m) => m.value === mode)!.label}</p>
            <p className="text-sm"><span className="text-muted-foreground">File:</span> {parsed?.fileName}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatCard label="Dishes to add" value={s.toCreate} tone="success" />
            <StatCard label="Dishes to update" value={s.toUpdate} />
            <StatCard label="New categories" value={s.newCategories + s.newSubcategories} hint={s.newSubcategories ? `incl. ${s.newSubcategories} subcategories` : undefined} />
            <StatCard label={mode === "replace" ? "Dishes to remove" : "Rows skipped"} value={mode === "replace" ? s.toDelete : s.skipped + s.invalidRows + s.duplicates} tone={mode === "replace" ? "danger" : "warning"} />
          </div>
          {s.invalidRows > 0 && mode !== "replace" && <p className="text-sm text-amber-700 dark:text-amber-400">{s.invalidRows} invalid row(s) and {s.duplicates} duplicate(s) will not be imported.</p>}
          {s.missingFoodType > 0 && (
            <label className="flex items-start gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <Checkbox className="mt-0.5" checked={confirmFood} onChange={(e) => setConfirmFood(e.target.checked)} data-testid="confirm-food" />
              <span>{s.missingFoodType} new dish(es) have no Food Type. I understand they will be saved without a veg / non-veg mark.</span>
            </label>
          )}
          {mode === "replace" && (
            <div className="space-y-2 rounded-lg border border-red-500/50 bg-red-500/5 p-3">
              <p className="text-sm font-medium text-destructive">This replaces the whole menu of {restaurantName}. {s.toDelete} dish(es) not in the file will be removed. A backup is saved first and the import can be undone from Import history.</p>
              <Field label={`Type the restaurant name "${restaurantName}" to confirm`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-testid="confirm-replace" />
              </Field>
            </div>
          )}
          {blockers.map((b) => <p key={b} className="text-sm text-destructive">{b}</p>)}
          {failure && (
            <div role="alert" className="rounded-lg border border-red-500/50 bg-red-500/5 p-3 text-sm text-destructive">
              <p className="font-medium">The import did not finish</p>
              <p>{failure}</p>
              <p className="mt-1 text-muted-foreground">You can try again safely: the same import is never saved twice. Anything partly saved can be undone from Import history.</p>
            </div>
          )}
          {photoProgress && (
            <div className="space-y-1" aria-live="polite" data-testid="photo-progress">
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-green-600 transition-all" style={{ width: `${photoProgress.total ? Math.round(((photoProgress.done + photoProgress.failed) / photoProgress.total) * 100) : 5}%` }} /></div>
              <p className="text-xs text-muted-foreground">Saving photos… {photoProgress.done + photoProgress.failed} of {photoProgress.total}</p>
            </div>
          )}
          {progress && (
            <div className="space-y-1" aria-live="polite">
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 5}%` }} /></div>
              <p className="text-xs text-muted-foreground">Saving… {progress.total ? `${progress.done} of ${progress.total} changes` : "starting"}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
            <Button variant="outline" disabled={busy} onClick={() => setStep(3)}><ArrowLeft /> Back to preview</Button>
            <Button size="lg" variant={mode === "replace" ? "destructive" : "default"} loading={busy} disabled={!canConfirm} onClick={commit} data-testid="import-confirm">
              {mode === "replace" ? "Replace menu" : `Import ${s.toCreate + s.toUpdate} dish(es)`}
            </Button>
          </div>
        </div>
      )}

      <Dialog
        open={!!result}
        onClose={() => { setResult(null); reset(); onClose?.(); }}
        title={result?.replayed ? "This import was already saved" : "Import complete"}
        description={restaurantName}
        footer={
          <>
            <Button variant="outline" onClick={() => { setResult(null); reset(); }}>Import another file</Button>
            {viewMenuExternal
              ? <a className={buttonVariants()} href={viewMenuHref} target="_blank" rel="noreferrer"><ExternalLink /> View imported menu</a>
              : <Link className={buttonVariants()} href={viewMenuHref}>View imported menu</Link>}
          </>
        }
      >
        {result && (
          <div className="space-y-3" data-testid="import-result">
            <div className="flex items-center gap-2 text-green-700 dark:text-green-400"><CheckCircle2 className="size-5" /><span className="font-medium">{result.totals.created} added · {result.totals.updated} updated{result.totals.deleted ? ` · ${result.totals.deleted} removed` : ""}</span></div>
            <ul className="space-y-1 text-sm text-muted-foreground">
              <li>{result.totals.categoriesCreated} new categories, {result.totals.subcategoriesCreated} new subcategories</li>
              <li>{result.totals.skipped} skipped, {result.totals.failed} rows with problems</li>
              {result.photos?.total > 0 && (
                <li data-testid="result-photos">
                  {result.photos.done} of {result.photos.total} photos added{result.photos.failed ? `, ${result.photos.failed} could not be saved (see the report)` : ""}
                  {result.photos.links > 0 ? `, ${result.photos.links} still downloading – finish them from Import history` : ""}
                </li>
              )}
            </ul>
            {(result.totals.failed > 0 || result.totals.skipped > 0 || result.photos?.failed > 0) && (
              <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`${importBase}/history/${result.importId}/errors`}><Download /> Download report</a>
            )}
            <p className="text-xs text-muted-foreground">Changed your mind? Undo this import from Import history.</p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
