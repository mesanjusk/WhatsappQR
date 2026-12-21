"use client";

import * as React from "react";
import { toast } from "sonner";
import { KeyRound, Pencil, Plus, Trash2, Users } from "lucide-react";
import { api } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { STAFF_PERMISSIONS, type StaffPermission } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { InviteShare } from "@/components/shared/invite-share";
import { formatPhone } from "@/lib/phone";

const PERM_LABEL: Record<StaffPermission, string> = {
  "menu.edit": "Add & edit dishes and prices",
  "availability.edit": "Mark dishes sold out / today's specials",
  "categories.edit": "Manage categories & subcategories",
  "qr.manage": "Create table QR codes",
  "appearance.edit": "Change menu design",
  "analytics.view": "View analytics",
  "profile.edit": "Edit restaurant profile",
};

interface Staff { _id: string; name: string; email: string; phone: string; role: string; status: string; permissions: StaffPermission[]; lastLoginAt?: string }

export function StaffClient({ canEdit, maxStaff }: { canEdit: boolean; maxStaff: number }) {
  const [users, setUsers] = React.useState<Staff[] | null>(null);
  const [draft, setDraft] = React.useState<{ _id?: string; name: string; phone: string; email: string; permissions: StaffPermission[] } | null>(null);
  const [link, setLink] = React.useState<{ link: string; emailed?: boolean; type?: string; phone?: string } | null>(null);
  const [removing, setRemoving] = React.useState<Staff | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = () => api<{ items: Staff[] }>("/api/dashboard/staff").then((d) => setUsers(d.items));
  React.useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, []);
  const staffCount = users?.filter((u) => u.role === "RESTAURANT_STAFF").length ?? 0;

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if (draft._id) {
        await api(`/api/dashboard/staff/${draft._id}`, { method: "PATCH", body: { name: draft.name, permissions: draft.permissions } });
        toast.success("Staff updated");
      } else {
        setLink({ ...(await api<{ link: string; emailed: boolean; phone: string }>("/api/dashboard/staff", { body: draft })), type: "invite" });
      }
      setDraft(null);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Staff" description={`Give your team limited access. ${staffCount}/${maxStaff} staff accounts used.`} actions={canEdit && <Button size="lg" onClick={() => setDraft({ name: "", phone: "", email: "", permissions: ["availability.edit"] })}><Plus /> Add staff</Button>} />
      {!users ? <Skeleton className="h-60" /> : users.length <= 1 && staffCount === 0 ? (
        <EmptyState icon={<Users />} title="No staff yet" description="Invite a manager or waiter so they can mark dishes sold out without your password." action={canEdit && <Button onClick={() => setDraft({ name: "", phone: "", email: "", permissions: ["availability.edit"] })}><Plus /> Add staff</Button>} />
      ) : (
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u._id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold">{u.name}<Badge tone={u.role === "RESTAURANT_OWNER" ? "primary" : "default"}>{u.role === "RESTAURANT_OWNER" ? "Owner" : "Staff"}</Badge><Badge tone={u.status === "active" ? "success" : u.status === "invited" ? "info" : "default"} className="capitalize">{u.status}</Badge></div>
                <div className="text-sm text-muted-foreground">{u.phone ? formatPhone(u.phone) : u.email} · last login {formatDateTime(u.lastLoginAt)}</div>
                {u.role === "RESTAURANT_STAFF" && <div className="mt-1 flex flex-wrap gap-1">{u.permissions.length ? u.permissions.map((p) => <Badge key={p}>{PERM_LABEL[p]}</Badge>) : <span className="text-xs text-muted-foreground">View only</span>}</div>}
              </div>
              {u.role === "RESTAURANT_STAFF" && canEdit && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={async () => setLink(await api(`/api/dashboard/staff/${u._id}/invite-link`, { method: "POST" }))}><KeyRound /> {u.status === "invited" ? "Invite link" : "Password link"}</Button>
                  {u.status !== "invited" && <Button variant="outline" size="sm" onClick={async () => { await api(`/api/dashboard/staff/${u._id}`, { method: "PATCH", body: { status: u.status === "active" ? "disabled" : "active" } }).catch((e) => toast.error(e.message)); load(); }}>{u.status === "active" ? "Disable" : "Enable"}</Button>}
                  <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setDraft({ _id: u._id, name: u.name, phone: u.phone, email: u.email, permissions: u.permissions })}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => setRemoving(u)}><Trash2 /></Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft?._id ? "Edit staff" : "Add staff member"} footer={<Button loading={busy} onClick={save}>{draft?._id ? "Save" : "Create invitation"}</Button>}>
        {draft && (
          <div className="space-y-4">
            <Field label="Name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="WhatsApp number (login)" hint="They sign in with this number and a password they set"><Input type="tel" inputMode="tel" value={draft._id ? formatPhone(draft.phone) : draft.phone} disabled={!!draft._id} placeholder="98765 43210" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
            {!draft._id && <Field label="Email (optional)"><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field>}
            <div className="space-y-2">
              <p className="text-sm font-medium">Permissions</p>
              {STAFF_PERMISSIONS.map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-3 rounded-lg px-1 text-sm">
                  <Checkbox checked={draft.permissions.includes(p)} onChange={(e) => setDraft({ ...draft, permissions: e.target.checked ? [...draft.permissions, p] : draft.permissions.filter((x) => x !== p) })} />
                  {PERM_LABEL[p]}
                </label>
              ))}
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={!!link} onClose={() => setLink(null)} title={link?.type === "reset" ? "Password reset link" : "Invitation link"}>
        {link && <InviteShare link={link.link} phone={link.phone} emailed={link.emailed} kind={link.type === "reset" ? "reset" : "invite"} />}
      </Dialog>
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} destructive title={`Remove ${removing?.name}?`} description="They will be signed out and lose access immediately." confirmLabel="Remove" onConfirm={async () => { await api(`/api/dashboard/staff/${removing!._id}`, { method: "DELETE" }).catch((e) => toast.error(e.message)); setRemoving(null); load(); }} />
    </>
  );
}
