import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { loadRestaurantParam } from "@/lib/admin-load";
import { paymentSchema } from "@/lib/validators";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

/** Records a manual (offline) payment, optionally extending the subscription. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const data = await body(req, paymentSchema);
  const { payments, subscriptions } = await cols();
  const sub = await subscriptions.findOne({ restaurantId: r._id });
  const payment = {
    _id: new ObjectId(), restaurantId: r._id, subscriptionId: sub?._id ?? null, amount: data.amount, currency: "INR" as const,
    method: data.method, reference: data.reference, paidAt: data.paidAt, notes: data.notes, recordedBy: user._id, createdAt: new Date(),
  };
  await payments.insertOne(payment);
  if (data.extendMonths > 0 && sub) {
    const base = new Date(Math.max(Date.now(), sub.expiryDate.getTime()));
    base.setMonth(base.getMonth() + data.extendMonths);
    await subscriptions.updateOne({ _id: sub._id }, { $set: { expiryDate: base, isTrial: false, isSuspended: false, amount: data.amount, updatedAt: new Date() } });
    await revalidateMenu(r._id);
  }
  await audit(user, "payment.record", { restaurantId: r._id, entityId: payment._id, meta: { amount: data.amount, reference: data.reference, extendMonths: data.extendMonths } });
  return { ok: true, id: payment._id };
});
