"use client";

import * as React from "react";
import { api } from "@/lib/client-api";
import type { PublicMenu } from "@/lib/public-menu";
import type { ThemeSettings } from "@/lib/types";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton, Tabs } from "@/components/ui/misc";
import { MenuView } from "@/components/menu/menu-view";
import { cn } from "@/lib/utils";

/** Renders the real public menu component inside a phone/desktop frame (no analytics). */
export function PreviewFrame({ menu, theme, device }: { menu: PublicMenu; theme?: ThemeSettings; device: "mobile" | "desktop" }) {
  return (
    <div className={cn("mx-auto overflow-hidden rounded-[2rem] border-8 border-slate-900 bg-white shadow-xl", device === "mobile" ? "w-[380px] max-w-full" : "w-full rounded-xl border-4")}>
      <div className="h-[640px] overflow-y-auto" style={{ contain: "layout paint" }}>
        <MenuView menu={theme ? { ...menu, theme } : menu} preview previewWidth={device} />
      </div>
    </div>
  );
}

export function useMenuPreview(open: boolean) {
  const [menu, setMenu] = React.useState<PublicMenu | null>(null);
  React.useEffect(() => {
    if (open) api<{ menu: PublicMenu }>("/api/dashboard/preview").then((d) => setMenu(d.menu));
  }, [open]);
  return menu;
}

export function MenuPreviewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const menu = useMenuPreview(open);
  const [device, setDevice] = React.useState<"mobile" | "desktop">("mobile");
  return (
    <Dialog open={open} onClose={onClose} title="Live menu preview" description="Exactly what customers see. Preview visits are not counted in analytics." size="xl">
      <div className="mb-3 flex justify-center">
        <Tabs value={device} onChange={setDevice} tabs={[{ value: "mobile", label: "Mobile" }, { value: "desktop", label: "Desktop" }]} />
      </div>
      {menu ? <PreviewFrame menu={menu} device={device} /> : <Skeleton className="mx-auto h-[640px] w-[380px] max-w-full" />}
    </Dialog>
  );
}
