"use client";

import * as React from "react";
import { ChevronDown, Download, FileSpreadsheet, History, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ImportWizard } from "./import-wizard";
import { ImportHistory } from "./import-history";

const FORMATS = [["xlsx", "Excel (.xlsx)"], ["csv", "CSV"], ["json", "JSON"]] as const;

/** A button that opens a small list of format links (works with touch and keyboard). */
export function FormatMenu({ label, icon, href, testId }: { label: string; icon: React.ReactNode; href: (f: string) => string; testId?: string }) {
  const ref = React.useRef<HTMLDetailsElement>(null);
  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details ref={ref} className="group relative" data-testid={testId}>
      <summary className={cn(buttonVariants({ variant: "outline" }), "w-full list-none [&::-webkit-details-marker]:hidden")}>
        {icon}{label}<ChevronDown className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute left-0 right-0 z-20 mt-1 min-w-44 overflow-hidden rounded-lg border bg-card shadow-lg sm:right-auto">
        {FORMATS.map(([f, name]) => (
          <a key={f} href={href(f)} className="flex min-h-11 items-center px-3 text-sm hover:bg-muted sm:min-h-9" onClick={() => ref.current && (ref.current.open = false)}>{name}</a>
        ))}
      </div>
    </details>
  );
}

export interface PanelProps {
  importBase: string;
  exportHref: (format: string) => string;
  restaurantName: string;
  canImport: boolean;
  cannotImportReason?: string;
  viewMenuHref: string;
  viewMenuExternal?: boolean;
  /** Open the wizard straight away. */
  startOpen?: boolean;
}

/** Import Menu / Download Sample Template / Export Menu, the 4-step wizard and the import history. */
export function MenuImportPanel({ importBase, exportHref, restaurantName, canImport, cannotImportReason, viewMenuHref, viewMenuExternal, startOpen }: PanelProps) {
  const [open, setOpen] = React.useState(!!startOpen && canImport);
  const [refresh, setRefresh] = React.useState(0);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4" /> Import / export menu</CardTitle>
          <CardDescription>Bring in a whole menu from Excel, CSV or JSON, or download it to edit and import back.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button disabled={!canImport} onClick={() => setOpen(true)} data-testid="open-import"><Upload /> Import Menu</Button>
            <FormatMenu label="Download Sample Template" icon={<Download />} href={(f) => `${importBase}/template?format=${f}`} testId="template-menu" />
            <FormatMenu label="Export Menu" icon={<FileSpreadsheet />} href={exportHref} testId="export-menu" />
          </div>
          {!canImport && <p className="text-sm text-muted-foreground">{cannotImportReason ?? "Import is not available for your account or plan."}</p>}
        </CardContent>
      </Card>

      {open && (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2"><Upload className="size-4" /> Import menu</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
          </CardHeader>
          <CardContent>
            <ImportWizard importBase={importBase} restaurantName={restaurantName} viewMenuHref={viewMenuHref} viewMenuExternal={viewMenuExternal} onDone={() => setRefresh((n) => n + 1)} onClose={() => setOpen(false)} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><History className="size-4" /> Import history</CardTitle></CardHeader>
        <CardContent><ImportHistory importBase={importBase} refreshKey={refresh} canImport={canImport} onChanged={() => setRefresh((n) => n + 1)} /></CardContent>
      </Card>
    </div>
  );
}
