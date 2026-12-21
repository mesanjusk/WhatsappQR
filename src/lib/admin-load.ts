import "server-only";
import { cols, oid } from "./db";
import { notFound } from "./errors";

export async function loadRestaurantParam(params: Promise<{ id: string }>) {
  const id = oid((await params).id);
  const { restaurants } = await cols();
  const r = id ? await restaurants.findOne({ _id: id, deletedAt: null }) : null;
  if (!r) throw notFound("Restaurant not found");
  return r;
}
