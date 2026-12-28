"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/providers/AuthProvider";

type Result = "paid" | "pending" | "failed";

const MESSAGES: Record<Result, string> = {
  paid: "Thanks! Your pass turns on as soon as Mercado Pago confirms the payment, usually within a minute.",
  pending: "Your payment is still being processed. Your pass turns on when it is confirmed.",
  failed: "The payment did not go through. You can try again.",
};

/** Shown when someone comes back from Mercado Pago (?pass=paid). */
export function PassReturnNotice() {
  const { profile, refreshState } = useAuth();
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const url = new URL(window.location.href);
      const value = url.searchParams.get("pass");
      if (!value || !Object.hasOwn(MESSAGES, value)) return;
      setResult(value as Result);
      window.history.replaceState(null, "", url.pathname);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // The address only says what to show. The pass itself comes from the database.
  useEffect(() => {
    if (result !== "paid") return;
    let checks = 0;
    const timer = setInterval(() => {
      void refreshState();
      if (++checks >= 12) clearInterval(timer);
    }, 5000);
    return () => clearInterval(timer);
  }, [result, refreshState]);

  if (!result) return null;
  const hasPass = result === "paid" && Boolean(profile?.active_plan_type);

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 border-b border-indigo-500/30 bg-indigo-950 px-4 py-2 text-xs text-slate-100"
    >
      <span>{hasPass ? "Your pass is active. Have fun!" : MESSAGES[result]}</span>
      <button
        type="button"
        onClick={() => setResult(null)}
        className="min-h-11 px-2 font-semibold underline"
      >
        Close
      </button>
    </div>
  );
}
