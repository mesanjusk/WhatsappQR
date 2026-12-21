import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/forms";
import { getAuth } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const auth = await getAuth();
  if (auth) redirect(auth.user.role === "SUPER_ADMIN" ? "/admin" : "/dashboard");
  const { error } = await searchParams;
  return (
    <AuthCard title="Sign in" subtitle="Manage your restaurant's digital menu">
      <LoginForm notice={error === "no-restaurant" ? "Your account is not linked to an active restaurant. Please contact S K Digital." : undefined} />
    </AuthCard>
  );
}
