"use client";

import * as React from "react";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export function ChangePasswordCard() {
  const [v, setV] = React.useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Other signed-in devices will be signed out.</CardDescription></CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (v.newPassword !== v.confirm) return toast.error("Passwords do not match");
            setBusy(true);
            try {
              await api("/api/auth/change-password", { body: { currentPassword: v.currentPassword, newPassword: v.newPassword } });
              toast.success("Password changed");
              setV({ currentPassword: "", newPassword: "", confirm: "" });
            } catch (err) {
              toast.error((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={v.currentPassword} onChange={(e) => setV({ ...v, currentPassword: e.target.value })} required /></Field>
          <Field label="New password" hint="10+ characters, letters and numbers"><Input type="password" autoComplete="new-password" value={v.newPassword} onChange={(e) => setV({ ...v, newPassword: e.target.value })} required minLength={10} /></Field>
          <Field label="Confirm new password"><Input type="password" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} required /></Field>
          <div className="sm:col-span-3"><Button type="submit" loading={busy}>Update password</Button></div>
        </form>
      </CardContent>
    </Card>
  );
}
