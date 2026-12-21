"use client";

import { LogOut } from "lucide-react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/button";

export function LogoutButton({ compact }: { compact?: boolean }) {
  return (
    <Button
      variant="ghost"
      size={compact ? "icon-sm" : "sm"}
      aria-label="Sign out"
      onClick={async () => {
        await api("/api/auth/logout", { method: "POST" }).catch(() => {});
        window.location.href = "/login";
      }}
    >
      <LogOut /> {!compact && "Sign out"}
    </Button>
  );
}
