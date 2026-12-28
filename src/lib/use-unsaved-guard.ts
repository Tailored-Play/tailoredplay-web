"use client";

import { useEffect } from "react";

/**
 * Asks before leaving while there is something to lose: closing the page, following a
 * link, or pressing a button marked with data-leaves. Pass null when nothing is at risk.
 */
export function useUnsavedGuard(question: string | null) {
  useEffect(() => {
    if (!question) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const way = (e.target as Element).closest?.("a[href], [data-leaves]");
      if (!way || way.getAttribute("target") === "_blank" || window.confirm(question)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", onUnload);
    // Before React and the router hear about the click
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [question]);
}
