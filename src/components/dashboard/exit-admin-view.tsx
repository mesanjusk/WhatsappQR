"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";

export function ExitAdminView({ name }: { name: string }) {
  const router = useRouter();
  return (
    <div className="flex items-center justify-center gap-3 bg-slate-900 px-4 py-2 text-sm text-white">
      <span>Super admin view: <b>{name}</b></span>
      <button
        type="button"
        className="cursor-pointer rounded bg-white/15 px-2 py-0.5 hover:bg-white/25"
        onClick={async () => {
          const r = await api<{ redirect: string }>("/api/admin/act", { method: "DELETE" });
          router.push(r.redirect);
          router.refresh();
        }}
      >
        Back to admin
      </button>
    </div>
  );
}
