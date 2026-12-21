"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-slate-500">Please try again. If the problem continues, contact S K Digital support{error.digest ? ` (ref: ${error.digest})` : ""}.</p>
      <button onClick={reset} className="mt-2 cursor-pointer rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">Try again</button>
    </main>
  );
}
