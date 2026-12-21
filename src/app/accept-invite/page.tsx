import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AcceptInviteForm } from "@/components/auth/forms";
import { findValidToken } from "@/lib/tokens";
import { cols } from "@/lib/db";
import { formatPhone } from "@/lib/phone";

export const metadata: Metadata = { title: "Accept invitation", robots: { index: false } };

export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const tok = await findValidToken(token, "invite");
  const c = await cols();
  const user = tok ? await c.users.findOne({ _id: tok.userId, deletedAt: null }) : null;
  const r = user?.restaurantId ? await c.restaurants.findOne({ _id: user.restaurantId }, { projection: { name: 1 } }) : null;
  return (
    <AuthCard title={r ? `Join ${r.name}` : "Accept invitation"} subtitle="Create your password to start managing the digital menu.">
      {user ? <AcceptInviteForm token={token} loginId={user.phone ? `WhatsApp ${formatPhone(user.phone)}` : user.email} name={user.name} /> : <p className="text-sm">This invitation link is invalid or has expired. Please ask for a new invitation.</p>}
    </AuthCard>
  );
}
