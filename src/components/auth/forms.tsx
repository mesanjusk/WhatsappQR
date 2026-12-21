"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Toaster } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-10" />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1 text-muted-foreground" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function useSubmit<T>(fn: (data: Record<string, string>) => Promise<T>, onOk: (r: T) => void) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      onOk(await fn(data));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return { loading, error, onSubmit };
}

const ErrorBox = ({ error }: { error: string | null }) =>
  error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</p> : null;

/** Restaurant owners and staff sign in with their WhatsApp number; S K Digital admins with email. */
export function LoginForm({ notice }: { notice?: string }) {
  const [mode, setMode] = React.useState<"restaurant" | "admin">("restaurant");
  const { loading, error, onSubmit } = useSubmit(
    (d) => api<{ redirect: string }>("/api/auth/login", { body: { login: d.login, password: d.password } }),
    (r) => (window.location.href = r.redirect),
  );
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {notice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{notice}</p>}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Account type">
        {(["restaurant", "admin"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn("h-10 cursor-pointer rounded-lg text-sm font-medium transition-colors", mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
          >
            {m === "restaurant" ? "Restaurant" : "S K Digital admin"}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {mode === "restaurant" ? (
        <Field label="WhatsApp number" htmlFor="login" hint="The number your invitation was sent to">
          <Input key="phone" id="login" name="login" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" required autoFocus className="h-12 text-base" />
        </Field>
      ) : (
        <Field label="Email" htmlFor="login"><Input key="email" id="login" name="login" type="email" autoComplete="email" required autoFocus className="h-12 text-base" /></Field>
      )}
      <Field label="Password" htmlFor="password"><PasswordInput id="password" name="password" autoComplete="current-password" required /></Field>
      <Button type="submit" className="h-12 w-full text-base" size="lg" loading={loading}>Sign in</Button>
      <p className="text-center text-sm"><Link className="text-primary hover:underline" href="/forgot-password">Forgot your password?</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [done, setDone] = React.useState<string | null>(null);
  const { loading, error, onSubmit } = useSubmit((d) => api<{ message: string }>("/api/auth/forgot-password", { body: { login: d.login } }), (r) => setDone(r.message));
  if (done) return <div className="space-y-4"><p className="text-sm">{done}</p><Link className="text-sm text-primary hover:underline" href="/login">Back to sign in</Link></div>;
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <ErrorBox error={error} />
      <Field label="WhatsApp number or admin email" htmlFor="login"><Input id="login" name="login" required autoFocus className="h-12 text-base" placeholder="98765 43210" /></Field>
      <Button type="submit" className="h-12 w-full text-base" loading={loading}>Continue</Button>
      <p className="text-center text-sm"><Link className="text-primary hover:underline" href="/login">Back to sign in</Link></p>
    </form>
  );
}

const PW_HINT = "At least 10 characters, with letters and numbers";

function confirmMatch(d: Record<string, string>) {
  if (d.password !== d.confirm) throw new Error("Passwords do not match");
}

export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = React.useState(false);
  const { loading, error, onSubmit } = useSubmit(
    async (d) => {
      confirmMatch(d);
      return api("/api/auth/reset-password", { body: { token, password: d.password } });
    },
    () => setDone(true),
  );
  if (done) return <div className="space-y-4"><p className="text-sm">Your password has been changed. Please sign in with your new password.</p><Button onClick={() => (window.location.href = "/login")}>Go to sign in</Button></div>;
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <ErrorBox error={error} />
      <Field label="New password" hint={PW_HINT}><PasswordInput name="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Confirm password"><PasswordInput name="confirm" autoComplete="new-password" required /></Field>
      <Button type="submit" className="w-full" loading={loading}>Set new password</Button>
    </form>
  );
}

export function AcceptInviteForm({ token, loginId, name }: { token: string; loginId: string; name: string }) {
  const { loading, error, onSubmit } = useSubmit(
    async (d) => {
      confirmMatch(d);
      return api<{ redirect: string }>("/api/auth/accept-invite", { body: { token, password: d.password, name: d.name } });
    },
    (r) => (window.location.href = r.redirect),
  );
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <ErrorBox error={error} />
      <Field label="Your login" hint="Use this with your password to sign in"><Input value={loginId} disabled readOnly /></Field>
      <Field label="Your name"><Input name="name" defaultValue={name} required minLength={2} /></Field>
      <Field label="Create password" hint={PW_HINT}><PasswordInput name="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Confirm password"><PasswordInput name="confirm" autoComplete="new-password" required /></Field>
      <Button type="submit" className="w-full" loading={loading}>Activate account</Button>
    </form>
  );
}

export function SetupForm() {
  const { loading, error, onSubmit } = useSubmit(
    async (d) => {
      confirmMatch(d);
      return api<{ redirect: string }>("/api/auth/setup", { body: { setupToken: d.setupToken, name: d.name, email: d.email, password: d.password } });
    },
    (r) => {
      toast.success("Super admin created");
      window.location.href = r.redirect;
    },
  );
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Toaster />
      <ErrorBox error={error} />
      <Field label="Setup token" hint="The SETUP_TOKEN value configured on the server"><PasswordInput name="setupToken" required autoComplete="off" /></Field>
      <Field label="Your name"><Input name="name" required minLength={2} /></Field>
      <Field label="Email"><Input name="email" type="email" required /></Field>
      <Field label="Password" hint={PW_HINT}><PasswordInput name="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Confirm password"><PasswordInput name="confirm" autoComplete="new-password" required /></Field>
      <Button type="submit" className="w-full" loading={loading}>Create super admin</Button>
    </form>
  );
}
