"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import type { RestaurantDoc } from "@/lib/types";
import type { plain } from "@/lib/plain";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { CopyLink } from "@/components/ui/copy-link";
import { RestaurantForm, restaurantPayload, type RestaurantFormValues } from "@/components/shared/restaurant-form";

export function ProfileClient({ restaurant: r, canEdit, menuUrl }: { restaurant: ReturnType<typeof plain<RestaurantDoc>>; canEdit: boolean; menuUrl: string }) {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Restaurant profile" description="Shown on your public menu" />
      <div className="mb-4 space-y-1">
        <p className="text-sm font-medium">Permanent menu link</p>
        <CopyLink value={menuUrl} />
        <p className="text-xs text-muted-foreground">This link is printed in your QR codes and cannot be changed here. Contact S K Digital if it must change — the old link will keep working.</p>
      </div>
      <Card>
        <CardContent className="pt-5">
          <fieldset disabled={!canEdit}>
            <RestaurantForm
              mode="owner"
              initial={{ ...(r as unknown as RestaurantFormValues), hours: { note: "", ...r.hours } }}
              onSubmit={async (v) => {
                try {
                  await api("/api/dashboard/profile", { method: "PUT", body: restaurantPayload(v, "owner") });
                  toast.success("Profile saved");
                  router.refresh();
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            />
          </fieldset>
        </CardContent>
      </Card>
    </>
  );
}
