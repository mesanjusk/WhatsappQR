"use client";

import * as React from "react";

function subscribe(query: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  };
}

/** True when the media query matches. Always false during server rendering. */
export function useMediaQuery(query: string) {
  return React.useSyncExternalStore(subscribe(query), () => window.matchMedia(query).matches, () => false);
}

/** Phones and small tablets (below Tailwind's `md` breakpoint). */
export const useIsMobile = () => useMediaQuery("(max-width: 767px)");
