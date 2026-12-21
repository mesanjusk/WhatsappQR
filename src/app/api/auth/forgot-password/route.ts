import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { issueToken } from "@/lib/tokens";
import { sendMail } from "@/lib/mail";
import { email } from "@/lib/validators";
import { audit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";

export const POST = route(async (req) => {
  await rateLimit(`forgot:${await clientIp()}`, 5, 15 * 60);
  const raw = await body(req, z.object({ login: z.string().trim().max(200).optional(), email: z.string().trim().max(200).optional() }));
  const login = (raw.login || raw.email || "").toLowerCase();
  const { users } = await cols();

  // Restaurant owners/staff (WhatsApp login): no automatic WhatsApp sending, so the request is
  // logged and the owner (for staff) or S K Digital (for owners) shares a secure reset link.
  if (!login.includes("@")) {
    const phone = normalizePhone(login);
    const user = phone ? await users.findOne({ phone, deletedAt: null, status: "active" }) : null;
    if (user) await audit(user, "auth.password_reset_requested", { restaurantId: user.restaurantId, meta: { via: "whatsapp" } });
    return {
      ok: true,
      message:
        "Staff: ask your restaurant owner to send you a new password link on WhatsApp (Staff Management). Owners: contact S K Digital – Mahi Creation, who will send a secure reset link to your WhatsApp.",
    };
  }

  const addr = email.safeParse(login);
  const user = addr.success ? await users.findOne({ email: addr.data, deletedAt: null, status: "active" }) : null;
  let emailed = false;
  if (user) {
    const { link } = await issueToken(user._id, "reset");
    emailed = await sendMail(
      user.email,
      "Reset your SK QR Menu password",
      `Hello ${user.name},\n\nUse this link to set a new password (valid for 60 minutes):\n${link}\n\nIf you did not request this, you can ignore this email.\n\n— S K Digital – Mahi Creation`,
    );
    await audit(user, "auth.password_reset_requested", { restaurantId: user.restaurantId, meta: { emailed } });
  }
  // Same response whether or not the account exists (no user enumeration).
  return {
    ok: true,
    message: "If an account exists for this email, a reset link has been sent. If you do not receive it, contact S K Digital support for a secure reset link.",
  };
});
