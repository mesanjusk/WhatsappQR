import { tenantForPage } from "@/lib/auth/guards";
import { PageHeader } from "@/components/ui/misc";
import { ChangePasswordCard } from "@/components/shared/change-password";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { formatPhone } from "@/lib/phone";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const t = await tenantForPage();
  return (
    <>
      <PageHeader title="Settings" description="Your account" />
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Account</CardTitle><CardDescription>{t.user.name} · {t.user.phone ? `Login: WhatsApp ${formatPhone(t.user.phone)}` : t.user.email}</CardDescription></CardHeader>
          {t.isOwner && (
            <CardContent className="flex flex-wrap gap-2">
              <a className={buttonVariants({ variant: "outline" })} href="/api/dashboard/export/backup">Download full data backup (JSON)</a>
              <a className={buttonVariants({ variant: "outline" })} href="/api/dashboard/export/menu">Export menu (Excel)</a>
            </CardContent>
          )}
        </Card>
        {t.user.role !== "SUPER_ADMIN" && <ChangePasswordCard />}
      </div>
    </>
  );
}
