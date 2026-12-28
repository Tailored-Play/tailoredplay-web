"use client";

import { useEffect, useRef } from "react";

/** Whether a click on this takes the person away from the page or the form. */
function leaves(way: Element, e: MouseEvent) {
  if (!(way instanceof HTMLAnchorElement)) return true;
  if (way.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  const isHere = way.pathname === location.pathname && way.search === location.search && way.hash;
  return way.protocol.startsWith("http") && !isHere;
}

/**
 * Asks before leaving while there is something to lose: closing the page, going back,
 * following a link, or pressing a button marked with data-leaves. Pass null when
 * nothing is at risk.
 */
export function useUnsavedGuard(question: string | null) {
  const latest = useRef(question);
  useEffect(() => {
    latest.current = question;
  }, [question]);

  const isAtRisk = question !== null;
  useEffect(() => {
    if (!isAtRisk) return;
    // Going back first lands on a copy of this page, where there is still time to ask
    const addStep = () => window.history.pushState({ isGuard: true }, "", window.location.href);
    if (!window.history.state?.isGuard) addStep();

    const onBack = () => {
      // A # link, like "Skip to content", stays on this page
      if (window.history.state?.isGuard || window.location.hash) return;
      if (window.confirm(latest.current!)) {
        window.removeEventListener("popstate", onBack);
        window.history.back();
      } else addStep();
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const way = (e.target as Element).closest?.("a[href], [data-leaves]");
      if (!way || !leaves(way, e) || window.confirm(latest.current!)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("popstate", onBack);
    window.addEventListener("beforeunload", onUnload);
    // Before React and the router hear about the click
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [isAtRisk]);
}
