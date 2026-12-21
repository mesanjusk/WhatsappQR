import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-6xl font-black text-teal-700">404</p>
      <h1 className="text-xl font-semibold">We couldn&apos;t find that page</h1>
      <p className="max-w-sm text-sm text-slate-500">If you scanned a QR code, the menu may have moved or is no longer available. Please ask the restaurant staff.</p>
      <Link href="/" className="mt-2 text-sm font-semibold text-teal-700 hover:underline">Go to homepage</Link>
    </main>
  );
}
