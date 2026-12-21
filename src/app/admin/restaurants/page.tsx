import { cols } from "@/lib/db";
import { RestaurantsClient } from "./restaurants-client";

export const metadata = { title: "Restaurants" };
export const dynamic = "force-dynamic";

export default async function RestaurantsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const plans = await (await cols()).subscriptionPlans.find({ deletedAt: null, isActive: true }, { projection: { name: 1 } }).toArray();
  return <RestaurantsClient key={q} plans={plans.map((p) => ({ _id: p._id.toHexString(), name: p.name }))} />;
}
