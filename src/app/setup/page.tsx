import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupForm } from "@/components/auth/forms";
import { cols } from "@/lib/db";

export const metadata: Metadata = { title: "Initial setup", robots: { index: false } };
export const dynamic = "force-dynamic";

/** One-time bootstrap. 404 once a super admin exists or when SETUP_TOKEN is not configured. */
export default async function SetupPage() {
  if (!process.env.SETUP_TOKEN) notFound();
  const { users } = await cols();
  if ((await users.countDocuments({ role: "SUPER_ADMIN" }, { limit: 1 })) > 0) notFound();
  return (
    <AuthCard title="Create the first super admin" subtitle="This page works once. After setup, remove SETUP_TOKEN from the server environment.">
      <SetupForm />
    </AuthCard>
  );
}
