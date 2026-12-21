"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Eye, FolderTree, Layers, Star, UtensilsCrossed } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { MenuPreviewDialog } from "@/components/dashboard/menu-preview";
import { MenuImportPanel } from "@/components/menu-import/menu-import-panel";

export function ManageClient({ canImport, cannotImportReason, isOwner, restaurantName }: { canImport: boolean; cannotImportReason?: string; isOwner: boolean; restaurantName: string }) {
  const [showPreview, setShowPreview] = React.useState(false);
  return (
    <>
      <PageHeader title="Menu management" description="Quick links, live preview, and menu import / export" actions={<Button size="lg" variant="outline" onClick={() => setShowPreview(true)}><Eye /> Live preview</Button>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["/dashboard/categories", "Categories", FolderTree], ["/dashboard/subcategories", "Subcategories", Layers], ["/dashboard/menu", "Menu items", UtensilsCrossed], ["/dashboard/specials", "Today's specials", Star]].map(([href, label, Icon]) => {
          const I = Icon as typeof FolderTree;
          return <Link key={href as string} href={href as string} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4 font-semibold hover:border-primary"><I className="size-5 shrink-0 text-primary" /><span className="min-w-0 truncate">{label as string}</span></Link>;
        })}
      </div>
      <MenuImportPanel
        importBase="/api/dashboard/import"
        exportHref={(f) => `/api/dashboard/export/menu?format=${f}`}
        restaurantName={restaurantName}
        canImport={canImport}
        cannotImportReason={cannotImportReason}
        viewMenuHref="/dashboard/menu"
      />
      {isOwner && (
        <p className="mt-4 text-sm text-muted-foreground">
          Need everything (settings, tables, photos list)? <a className={buttonVariants({ variant: "link", size: "sm" })} href="/api/dashboard/export/backup"><Download /> Full backup (JSON)</a>
        </p>
      )}
      <MenuPreviewDialog open={showPreview} onClose={() => setShowPreview(false)} />
    </>
  );
}
