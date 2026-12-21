import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { ResetForm } from "@/components/auth/forms";
import { findValidToken } from "@/lib/tokens";

export const metadata: Metadata = { title: "Reset password", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const valid = await findValidToken(token, "reset");
  return (
    <AuthCard title="Set a new password">
      {valid ? <ResetForm token={token} /> : <p className="text-sm">This reset link is invalid or has expired. <Link className="text-primary hover:underline" href="/forgot-password">Request a new link</Link>.</p>}
    </AuthCard>
  );
}
