import "./_env";
import { ObjectId } from "mongodb";
import { createInterface } from "node:readline/promises";
import { cols } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth/password";
import { email as emailSchema, password as passwordSchema } from "../src/lib/validators";
import { closeDb } from "./_close";

/**
 * Secure one-time super admin bootstrap from the command line.
 * Refuses to run if a super admin already exists (use --force-additional to add another).
 * Password is read interactively (or from SKQR_ADMIN_PASSWORD for CI); never stored in plain text.
 */
(async () => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const { users } = await cols();
  const existing = await users.countDocuments({ role: "SUPER_ADMIN" });
  if (existing > 0 && !process.argv.includes("--force-additional")) {
    console.error("A super admin already exists. Refusing to create another (pass --force-additional to override).");
    process.exit(1);
  }
  const name = process.env.SKQR_ADMIN_NAME || (await rl.question("Name: "));
  const email = emailSchema.parse(process.env.SKQR_ADMIN_EMAIL || (await rl.question("Email: ")));
  const pw = passwordSchema.parse(process.env.SKQR_ADMIN_PASSWORD || (await rl.question("Password (10+ chars, letters and numbers): ")));
  rl.close();
  const now = new Date();
  await users.insertOne({
    _id: new ObjectId(), email, phone: "", name: name.trim() || "Super Admin", passwordHash: await hashPassword(pw), role: "SUPER_ADMIN", restaurantId: null,
    permissions: [], status: "active", sessionVersion: 1, createdAt: now, updatedAt: now, deletedAt: null,
  });
  console.log(`Super admin ${email} created. Sign in at /login.`);
  await closeDb();
})().catch(async (e) => {
  console.error(e?.issues?.[0]?.message ?? e);
  await closeDb();
  process.exit(1);
});
