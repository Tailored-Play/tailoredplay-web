"use client";

import React, { useEffect, useState } from "react";
import { Crown, X } from "lucide-react";
import { EmailSignIn } from "@/components/account/EmailSignIn";
import { CODE_ERRORS, PLAN_TITLES, quotePass } from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useDialog } from "@/lib/use-dialog";
import {
  MonetizationSettings,
  PassQuote,
  PlanType,
  Profile,
} from "@/types/database";

interface HostUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  hostProfile: Profile;
  inviteCode?: string;
  monetization: MonetizationSettings;
  onEntitlementGranted: () => Promise<void>;
}

const formatArs = (amount: number) =>
  `$${amount.toLocaleString("es-AR", { maximumFractionDigits: 0 })} ARS`;

export function HostUpgradeModal({
  isOpen,
  onClose,
  hostProfile,
  inviteCode,
  monetization,
  onEntitlementGranted,
}: HostUpgradeModalProps) {
  const [chosenPlan, setChosenPlan] = useState<PlanType | null>(null);
  const [codeDraft, setCodeDraft] = useState("");
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<PassQuote | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isGranted, setIsGranted] = useState(false);

  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);

  const plans = [
    {
      id: "party_pass_24h" as const,
      description: "No ads for everyone in your parties for 24 hours.",
      ars: monetization.party_pass_price_ars,
      isOnSale: monetization.plan_party_pass_enabled,
    },
    {
      id: "pro_monthly" as const,
      description:
        "No ads in every party you host for 30 days. One payment, no renewal.",
      ars: monetization.pro_monthly_price_ars,
      isOnSale: monetization.plan_pro_monthly_enabled,
    },
    {
      id: "lifetime" as const,
      description: "No ads in any party you ever host.",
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

  useEffect(() => {
    if (!isOpen || !isOnline) return;
    let isCurrent = true;
    quotePass(quotedPlan, code)
      .then((q) => {
        if (!isCurrent) return;
        setQuote(q);
        // Move to the pass that the code is for
        if (q.code_error === "other_pass") setChosenPlan(q.code_plan_type);
      })
      .catch(() => isCurrent && setError("Could not check the price."));
    return () => {
      isCurrent = false;
    };
  }, [isOpen, isOnline, quotedPlan, code, hostProfile.id]);

  if (!isOpen) return null;

  const isQuoteReady = quote !== null && quote.plan_type === plan;
  const codeError =
    quote?.code_error && quote.code_error !== "other_pass"
      ? CODE_ERRORS[quote.code_error]
      : null;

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
      if (data.granted) {
        await onEntitlementGranted();
        setIsGranted(true);
      } else {
        setError(data.error || "Something went wrong. Please try again.");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setIsBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="host-upgrade-title"
        tabIndex={-1}
        className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-amber-500/30 bg-slate-900 p-6 text-slate-100 shadow-2xl outline-none"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 pr-10">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950">
            <Crown className="h-6 w-6" />
          </div>
          <h2 id="host-upgrade-title" className="text-xl font-bold text-white">
            {isGranted ? "Your pass is active" : "Play without ads"}
          </h2>
        </div>

        {isGranted ? (
          <p className="mt-4 text-sm text-slate-300">
            Nobody in the parties you host will see ads. Have fun!
          </p>
        ) : (
          <>
            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Only the host needs a pass. It removes ads for everyone in the
              party.
            </p>

            <div className="mt-4 space-y-2.5">
              {plans.length === 0 && (
                <p className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-center text-xs text-slate-400">
                  No passes are on sale right now. You can still use a code.
                </p>
              )}
              {plans.map((p) => {
                const isSelected = plan === p.id;
                const isDiscounted =
                  isSelected && isQuoteReady && quote.percent_off > 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setChosenPlan(p.id)}
                    className={`flex w-full items-start justify-between gap-4 rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? "border-amber-400 bg-amber-500/10"
                        : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                    }`}
                  >
                    <span>
                      <span className="block text-sm font-bold text-white">
                        {PLAN_TITLES[p.id]}
                      </span>
                      <span className="mt-1 block text-xs text-slate-400">
                        {p.description}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      {isDiscounted && (
                        <s className="block text-xs text-slate-400">
                          {formatArs(quote.list_price_ars)}
                        </s>
                      )}
                      <span className="block text-base font-extrabold text-amber-300">
                        {!isDiscounted
                          ? formatArs(p.ars)
                          : quote.amount_ars === 0
                            ? "Free"
                            : formatArs(quote.amount_ars)}
                      </span>
                      {isDiscounted && (
                        <span className="block text-[11px] font-semibold text-emerald-300">
                          {quote.percent_off}% off
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {!isOnline ? (
              <p className="mt-4 text-xs text-slate-400">
                Passes and codes need the online version.
              </p>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setCode(codeDraft.trim());
                  }}
                  className="mt-4"
                >
                  <label
                    htmlFor="promo-code"
                    className="text-xs font-semibold text-slate-300"
                  >
                    Promo code
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="promo-code"
                      value={codeDraft}
                      maxLength={32}
                      autoComplete="off"
                      onChange={(e) => setCodeDraft(e.target.value)}
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm uppercase text-white focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-11 rounded-xl bg-slate-800 px-4 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      Apply
                    </button>
                  </div>
                  {codeError && (
                    <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-300">
                      {codeError}
                    </p>
                  )}
                </form>

                {hostProfile.is_anonymous && (
                  <div className="mt-4">
                    <EmailSignIn reason="Your pass is tied to your email, so you keep it on every device." />
                  </div>
                )}
              </>
            )}

            {error && (
              <p role="alert" className="mt-4 text-xs font-semibold text-rose-300">
                {error}
              </p>
            )}
          </>
        )}

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-300 hover:text-white"
          >
            {isGranted ? "Done" : "Not now"}
          </button>
          {!isGranted && isOnline && plan && !hostProfile.is_anonymous && (
            <button
              type="button"
              disabled={isBusy || !isQuoteReady || Boolean(quote.code_error)}
              onClick={handleGetPass}
              className="min-h-11 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 text-xs font-extrabold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
            >
              {isBusy
                ? "One moment..."
                : isQuoteReady && quote.amount_ars === 0
                  ? "Get it free"
                  : "Pay with Mercado Pago"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
