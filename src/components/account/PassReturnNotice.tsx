"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { listMyOrders } from "@/lib/passes";
import { useAuth } from "@/providers/AuthProvider";

const RESULTS = ["paid", "pending", "failed"] as const;
type Result = (typeof RESULTS)[number];

/** Shown when someone comes back from Mercado Pago (?pass=paid). */
export function PassReturnNotice() {
  const { profile } = useAuth();
  const { t } = useLang();
  const [result, setResult] = useState<Result | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const url = new URL(window.location.href);
      const value = RESULTS.find((r) => r === url.searchParams.get("pass"));
      if (!value) return;
      setResult(value);
      window.history.replaceState(null, "", url.pathname);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // The address only says what to show. The pass itself comes from the database.
  const profileId = profile?.id;
  useEffect(() => {
    if (result !== "paid" || !profileId || isReady) return;
    let checks = 0;
    const check = async () => {
      const orders = await listMyOrders(profileId).catch(() => []);
      if (orders.some((o) => o.status === "paid" && !o.started_at)) setIsReady(true);
      else if (++checks >= 12) clearInterval(timer);
    };
    const timer = setInterval(check, 5000);
    const first = setTimeout(check, 500);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [result, profileId, isReady]);

  if (!result) return null;
  const text = {
    paid: isReady
      ? t("Your pass is ready. Start it when your party begins.", "Tu pase está listo. Inicialo cuando empiece tu fiesta.")
      : t(
          "Thanks! Your pass appears in your account as soon as Mercado Pago confirms the payment, usually within a minute.",
          "¡Gracias! Tu pase aparece en tu cuenta cuando Mercado Pago confirma el pago, casi siempre en menos de un minuto."
        ),
    pending: t(
      "Your payment is still being processed. Your pass appears in your account when it is confirmed.",
      "Tu pago se está procesando. Tu pase aparece en tu cuenta cuando se confirme."
    ),
    failed: t("The payment did not go through. You can try again.", "El pago no se completó. Podés probar de nuevo."),
  }[result];

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-5 bg-night px-4 py-1.5 text-white"
    >
      <span>{text}</span>
      {isReady && (
        <Link href="/account" className="inline-flex min-h-11 items-center font-semibold underline">
          {t("Go to my passes", "Ir a mis pases")}
        </Link>
      )}
      <button type="button" onClick={() => setResult(null)} className="min-h-11 font-semibold underline">
        {t("Close", "Cerrar")}
      </button>
    </div>
  );
}
