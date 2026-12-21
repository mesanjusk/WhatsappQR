import { tenantForPage } from "@/lib/auth/guards";
import { orderingOrDefault } from "@/lib/ordering";
import { env } from "@/lib/env";
import { OrderingClient } from "./ordering-client";

export const metadata = { title: "WhatsApp Ordering" };

export default async function OrderingPage() {
  const t = await tenantForPage();
  return (
    <OrderingClient
      initial={orderingOrDefault(t.restaurant.ordering)}
      restaurantName={t.restaurant.name}
      restaurantWhatsapp={t.restaurant.whatsapp}
      canEdit={t.can("profile.edit") && !t.readOnlyReason}
      menuUrl={`${env.appUrl}/${t.restaurant.slug}`}
    />
  );
}
