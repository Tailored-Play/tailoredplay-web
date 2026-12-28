"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmailSignIn } from "@/components/account/EmailSignIn";
import { formatArs, useLang } from "@/lib/i18n";
import { codeErrorText, planTitle, quotePass } from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "@/providers/AuthProvider";
import { PassQuote, PlanType } from "@/types/database";

/** Choose a pass, use a promo code, pay. The database works out every price. */
export function PassShop({
  inviteCode,
  onGranted,
}: {
  inviteCode?: string;
  onGranted: () => void;
}) {
  const { t } = useLang();
  const { profile, monetization } = useAuth();
  const [chosenPlan, setChosenPlan] = useState<PlanType | null>(null);
  const [codeDraft, setCodeDraft] = useState("");
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<PassQuote | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plans = [
    {
      id: "party_pass_24h" as const,
      description: t(
        "For one event. No ads for anyone in your parties for 24 hours.",
        "Para un evento. Sin publicidad para nadie en tus fiestas durante 24 horas."
      ),
      ars: monetization.party_pass_price_ars,
      isOnSale: monetization.plan_party_pass_enabled,
    },
    {
      id: "pro_monthly" as const,
      description: t(
        "For regular get-togethers. 30 days, one payment, no renewal.",
        "Para juntarse seguido. 30 días, un solo pago, sin renovación."
      ),
      ars: monetization.pro_monthly_price_ars,
      isOnSale: monetization.plan_pro_monthly_enabled,
    },
    {
      id: "lifetime" as const,
      description: t(
        "No ads in any party you ever host.",
        "Sin publicidad en ninguna fiesta que organices."
      ),
      ars: monetization.lifetime_price_ars,
      isOnSale: monetization.plan_lifetime_enabled,
    },
    // A code may give a pass that is not on sale
  ].filter((p) => p.isOnSale || p.id === quote?.code_plan_type);

  const plan = plans.some((p) => p.id === chosenPlan)
    ? chosenPlan
    : (plans[0]?.id ?? null);
  const quotedPlan = plan ?? "party_pass_24h";
  const isOnline = isSupabaseConfigured();
  const profileId = profile?.id;

  useEffect(() => {
    if (!isOnline || !profileId) return;
    let isCurrent = true;
    quotePass(quotedPlan, code)
      .then((q) => {
        if (!isCurrent) return;
        setQuote(q);
        // Move to the pass that the code is for
        if (q.code_error === "other_pass") setChosenPlan(q.code_plan_type);
      })
      .catch(() => isCurrent && setError("quote"));
    return () => {
      isCurrent = false;
    };
  }, [isOnline, quotedPlan, code, profileId]);

  if (!isOnline) {
    return (
      <p className="card">
        {t(
          "Passes and codes work on the online version of the site.",
          "Los pases y códigos funcionan en la versión en línea del sitio."
        )}
      </p>
    );
  }

  const isQuoteReady = quote !== null && quote.plan_type === plan;
  const isFree = isQuoteReady && quote.amount_ars === 0;
  const isGuest = profile?.is_anonymous ?? true;

  const handleGetPass = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planType: plan, code, inviteCode }),
      });
      const data = await response.json();
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.granted) onGranted();
      else setError(response.status === 404 ? "closed" : "failed");
    } catch {
      setError("failed");
    }
    setIsBusy(false);
  };

  return (
    <div className="space-y-5">
      {plans.length === 0 ? (
        <p className="card">
          {t(
            "Passes are not on sale yet, and right now nobody sees ads. If someone gave you a code, you can use it here.",
            "Los pases todavía no están a la venta, y por ahora nadie ve publicidad. Si te dieron un código, podés usarlo acá."
          )}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
          {plans.map((p) => {
            const isSelected = plan === p.id;
            const isDiscounted = isSelected && isQuoteReady && quote.percent_off > 0;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setChosenPlan(p.id)}
                className={`flex flex-col rounded-3xl p-5 text-left ring-inset ${
                  isSelected ? "bg-sun ring-4 ring-ink" : "bg-white ring-2 ring-line hover:ring-ink-soft"
                }`}
              >
                <span className="font-display text-xl font-extrabold leading-tight">
                  {planTitle(p.id, t)}
                </span>
                <span className="mt-2 flex-1 leading-relaxed">{p.description}</span>
                <span className="mt-4 font-display text-2xl font-extrabold">
                  {isDiscounted && (
                    <s className="mr-2 text-base font-semibold">
                      {formatArs(quote.list_price_ars)}
                    </s>
                  )}
                  {!isDiscounted
                    ? formatArs(p.ars)
                    : quote.amount_ars === 0
                      ? t("Free", "Gratis")
                      : formatArs(quote.amount_ars)}
                </span>
                {isDiscounted && (
                  <span className="font-semibold">
                    {quote.percent_off}% {t("off", "de descuento")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setCode(codeDraft.trim());
        }}
        className="max-w-md"
      >
        <label htmlFor="promo-code" className="field-label">
          {t("Promo code", "Código promocional")}
        </label>
        <div className="flex gap-3">
          <input
            id="promo-code"
            value={codeDraft}
            maxLength={32}
            autoComplete="off"
            onChange={(e) => setCodeDraft(e.target.value)}
            className="field min-w-0 flex-1 uppercase"
          />
          <button type="submit" className="btn btn-sun">
            {t("Apply", "Aplicar")}
          </button>
        </div>
        {quote?.code_error && quote.code_error !== "other_pass" && (
          <p role="alert" className="error-text mt-2">
            {codeErrorText(quote.code_error, t)}
          </p>
        )}
      </form>

      {isGuest ? (
        <EmailSignIn
          reason={t(
            "Your pass is tied to your email, so you keep it on every device.",
            "Tu pase queda unido a tu correo, así lo tenés en todos tus dispositivos."
          )}
        />
      ) : (
        plan && (
          <div className="rounded-3xl bg-white p-5">
            <p className="font-semibold">
              {isFree
                ? t(
                    "The pass waits in your account until you start it.",
                    "El pase queda en tu cuenta hasta que lo inicies."
                  )
                : t(
                    "You have 10 days to change your mind and get all your money back, as long as you have not started the pass. A started pass counts as used and cannot be refunded.",
                    "Tenés 10 días para arrepentirte y recibir todo tu dinero, siempre que no hayas iniciado el pase. Un pase iniciado cuenta como usado y no se reembolsa."
                  )}{" "}
              <Link href="/refunds" className="link">
                {t("Refund terms", "Condiciones de reembolso")}
              </Link>
            </p>
            <button
              type="button"
              disabled={isBusy || !isQuoteReady || Boolean(quote.code_error)}
              onClick={handleGetPass}
              className="btn btn-play btn-big mt-4"
            >
              {isBusy
                ? t("One moment...", "Un momento...")
                : isFree
                  ? t("Get it free", "Obtenerlo gratis")
                  : t("Pay with Mercado Pago", "Pagar con Mercado Pago")}
            </button>
          </div>
        )
      )}

      {error && (
        <p role="alert" className="error-text">
          {error === "quote"
            ? t("We could not check the price. Please reload the page.", "No pudimos consultar el precio. Recargá la página.")
            : error === "closed"
              ? t("Payments are not open yet.", "Los pagos todavía no están habilitados.")
              : t("Something went wrong and you were not charged. Please try again.", "Algo falló y no se te cobró. Probá de nuevo.")}
        </p>
      )}
    </div>
  );
}
