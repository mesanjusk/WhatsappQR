"use client";

import * as React from "react";
import { toast } from "sonner";
import { Download, History, ImageIcon, RotateCcw, ShieldCheck } from "lucide-react";
import { api } from "@/lib/client-api";
import { useIsMobile } from "@/lib/use-media";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, EmptyState, Skeleton, Table, Td, Th } from "@/components/ui/misc";
import { addPhotos, checkPhotos, expandZips, PHOTO_ACCEPT, runPhotos, type PhotoSummary } from "./photos-client";

export interface ImportRecord {
  id: string; fileName: string; mode: string; modeLabel: string; status: "running" | "completed" | "failed" | "undone"; createdAt: string; finishedAt?: string | null;
  createdByName: string; restaurant: string; progress: { done: number; total: number };
  totals: { rows: number; items: number; created: number; updated: number; skipped: number; failed: number; deleted: number; categoriesCreated: number; subcategoriesCreated: number };
  issues: number; error: string | null; hasBackup: boolean; undoneAt: string | null; undoneByName: string | null;
  undoResult: { removed: number; restored: number; kept: number } | null; canUndo: boolean;
  photos?: PhotoSummary;
}

const tone = { running: "info", completed: "success", failed: "danger", undone: "default" } as const;
const label = { running: "Running", completed: "Completed", failed: "Failed", undone: "Undone" } as const;
const when = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function ImportHistory({ importBase, refreshKey, onChanged, canImport = false }: { importBase: string; refreshKey: number; onChanged?: () => void; canImport?: boolean }) {
  const mobile = useIsMobile();
  const [data, setData] = React.useState<{ restaurant: string; canUndo: boolean; imports: ImportRecord[] } | null>(null);
  const [undo, setUndo] = React.useState<ImportRecord | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [photoRun, setPhotoRun] = React.useState<{ id: string; s: PhotoSummary } | null>(null);
  const photoInput = React.useRef<HTMLInputElement>(null);
  const photoTarget = React.useRef<ImportRecord | null>(null);

  const load = React.useCallback(
    () => api<{ restaurant: string; canUndo: boolean; imports: ImportRecord[] }>(`${importBase}/history`).then(setData, (e: Error) => { toast.error(e.message); }),
    [importBase],
  );
  React.useEffect(() => {
    load();
  }, [load, refreshKey]);

  const finishPhotos = async (d: ImportRecord, chosen: File[] = []) => {
    let files: File[];
    try {
      files = await expandZips(chosen);
    } catch (e) {
      return toast.error((e as Error).message);
    }
    const problem = checkPhotos(files);
    if (problem) return toast.error(problem);
    setPhotoRun({ id: d.id, s: d.photos! });
    try {
      const s = await runPhotos(`${importBase}/history/${d.id}`, d.photos!, addPhotos(new Map(), files), (x) => setPhotoRun({ id: d.id, s: x }));
      toast.success(`${s.done} of ${s.total} photos saved${s.failed ? `, ${s.failed} could not be saved` : ""}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPhotoRun(null);
      await load();
      onChanged?.();
    }
  };
  const doUndo = async () => {
    if (!undo) return;
    setBusy(true);
    try {
      const r = await api<{ removed: number; restored: number; kept: number }>(`${importBase}/history/${undo.id}/undo`, { method: "POST" });
      toast.success(`Import undone: ${r.removed} removed, ${r.restored} restored${r.kept ? `, ${r.kept} kept because they were changed after the import` : ""}`);
      setUndo(null);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  if (!data.imports.length) return <EmptyState icon={<History />} title="No imports yet" description="Imports you run will be listed here, with reports and Undo." />;

  const photosOpen = (d: ImportRecord) => !!d.photos && d.status === "completed" && (d.photos.links > 0 || d.photos.files.length > 0);
  const actions = (d: ImportRecord) => (
    <div className="flex flex-wrap gap-1.5">
      {canImport && photosOpen(d) && (
        <Button
          variant="outline"
          size="sm"
          loading={photoRun?.id === d.id}
          disabled={!!photoRun}
          onClick={() => {
            if (d.photos!.files.length) {
              photoTarget.current = d;
              photoInput.current?.click();
            } else finishPhotos(d);
          }}
        >
          <ImageIcon /> {d.photos!.files.length ? "Add photos or zip" : "Finish photos"}
        </Button>
      )}
      {d.issues > 0 && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`${importBase}/history/${d.id}/errors`}><Download /> Report</a>}
      {d.hasBackup && data.canUndo && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`${importBase}/history/${d.id}/backup`}><ShieldCheck /> Backup</a>}
      {data.canUndo && d.canUndo && <Button variant="outline" size="sm" onClick={() => setUndo(d)}><RotateCcw /> Undo</Button>}
    </div>
  );
  const counts = (d: ImportRecord) => `${d.totals.rows} rows · ${d.totals.created + d.totals.updated} saved · ${d.totals.failed} failed${d.totals.deleted ? ` · ${d.totals.deleted} removed` : ""}`;
  const note = (d: ImportRecord) => (
    <>
      {d.error && <p className="text-xs text-destructive">{d.error}</p>}
      {d.photos && d.photos.total > 0 && (
        <p className="text-xs text-muted-foreground">
          {photoRun?.id === d.id
            ? `Saving photos… ${photoRun.s.done + photoRun.s.failed} of ${photoRun.s.total}`
            : `Photos: ${d.photos.done} of ${d.photos.total} saved${d.photos.failed ? `, ${d.photos.failed} failed` : ""}${d.photos.files.length ? ` · waiting for ${d.photos.files.length} file(s)` : ""}${d.photos.links ? ` · ${d.photos.links} to download` : ""}`}
        </p>
      )}
      {d.status === "undone" && d.undoResult && <p className="text-xs text-muted-foreground">Undone by {d.undoneByName}: {d.undoResult.removed} removed, {d.undoResult.restored} restored{d.undoResult.kept ? `, ${d.undoResult.kept} kept (edited later)` : ""}</p>}
    </>
  );

  return (
    <>
      {mobile ? (
        <ul className="space-y-3" data-testid="import-history">
          {data.imports.map((d) => (
            <li key={d.id} className="space-y-2 rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-medium">{d.fileName}</p><p className="text-xs text-muted-foreground">{when(d.createdAt)} · {d.createdByName}</p></div>
                <Badge tone={tone[d.status]}>{label[d.status]}</Badge>
              </div>
              <p className="text-xs">{d.modeLabel}</p>
              <p className="text-xs text-muted-foreground">{counts(d)}</p>
              {note(d)}
              {actions(d)}
            </li>
          ))}
        </ul>
      ) : (
        <Table data-testid="import-history">
          <thead><tr><Th>File</Th><Th>Date</Th><Th>Imported by</Th><Th>Restaurant</Th><Th>Mode</Th><Th>Total</Th><Th>Successful</Th><Th>Failed</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {data.imports.map((d) => (
              <tr key={d.id}>
                <Td className="max-w-48"><p className="truncate font-medium">{d.fileName}</p>{note(d)}</Td>
                <Td className="whitespace-nowrap">{when(d.createdAt)}</Td>
                <Td>{d.createdByName}</Td>
                <Td>{d.restaurant}</Td>
                <Td className="min-w-32">{d.modeLabel}</Td>
                <Td className="tabular-nums">{d.totals.rows}</Td>
                <Td className="tabular-nums">{d.totals.created + d.totals.updated}{d.totals.deleted ? <span className="text-xs text-muted-foreground"> (−{d.totals.deleted})</span> : null}</Td>
                <Td className="tabular-nums">{d.totals.failed}</Td>
                <Td><Badge tone={tone[d.status]}>{label[d.status]}</Badge></Td>
                <Td>{actions(d)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <input
        ref={photoInput}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (photoTarget.current) finishPhotos(photoTarget.current, files);
        }}
      />
      <ConfirmDialog
        open={!!undo}
        onClose={() => setUndo(null)}
        onConfirm={doUndo}
        loading={busy}
        destructive
        title="Undo this import?"
        description={undo ? `${undo.fileName} · ${data.restaurant}` : undefined}
        confirmLabel="Undo import"
      >
        <p className="text-sm text-muted-foreground">Dishes this import added are removed and dishes it changed or removed are put back. Anything edited after the import is kept as it is now.</p>
      </ConfirmDialog>
    </>
  );
}
