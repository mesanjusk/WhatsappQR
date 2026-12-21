import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { issueToken } from "@/lib/tokens";
import { sendMail } from "@/lib/mail";
import { email } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  await rateLimit(`forgot:${await clientIp()}`, 5, 15 * 60);
  const { email: addr } = await body(req, z.object({ email }));
  const { users } = await cols();
  const user = await users.findOne({ email: addr, deletedAt: null, status: "active" });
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
