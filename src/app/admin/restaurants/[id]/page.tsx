import { notFound } from "next/navigation";
import { cols, oid } from "@/lib/db";
import { plain } from "@/lib/plain";
import { RestaurantDetail } from "./detail-client";

export const metadata = { title: "Restaurant" };
export const dynamic = "force-dynamic";

export default async function RestaurantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const id = oid((await params).id);
  if (!id) notFound();
  const c = await cols();
  const r = await c.restaurants.findOne({ _id: id, deletedAt: null });
  if (!r) notFound();
  const plans = await c.subscriptionPlans.find({ deletedAt: null }).sort({ priceMonthly: 1 }).toArray();
  return <RestaurantDetail restaurant={plain(r)} plans={plain(plans)} appUrl={process.env.APP_URL || ""} />;
}
