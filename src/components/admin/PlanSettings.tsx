"use client";

import React, { useState } from "react";
import { PLAN_TITLES } from "@/lib/passes";
import { updateMonetizationSettings } from "@/lib/store/platform-store";
import { MonetizationSettings } from "@/types/database";

const PLANS = [
  {
    title: PLAN_TITLES.party_pass_24h,
    onSale: "plan_party_pass_enabled",
    price: "party_pass_price_ars",
    rewards: "plan_party_pass_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.pro_monthly,
    onSale: "plan_pro_monthly_enabled",
    price: "pro_monthly_price_ars",
    rewards: "plan_pro_monthly_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.lifetime,
    onSale: "plan_lifetime_enabled",
    price: "lifetime_price_ars",
    rewards: "plan_lifetime_grants_rewarded_free",
  },
] as const;

/** Prices and passes on sale. Saved together, never while typing. */
export function PlanSettings({
  monetization,
  onSaved,
}: {
  monetization: MonetizationSettings;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Partial<MonetizationSettings>>({});
  const [message, setMessage] = useState<string | null>(null);
  const values = { ...monetization, ...draft };

  const change = (update: Partial<MonetizationSettings>) => {
    setDraft((prev) => ({ ...prev, ...update }));
    setMessage(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateMonetizationSettings(draft);
      await onSaved();
      setDraft({});
      setMessage("Saved.");
    } catch (err) {
      setMessage(`Not saved: ${(err as Error).message}`);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="card"
    >
      <h2 className="text-2xl">Passes on sale</h2>
      <p className="mt-1 text-ink-soft">
        Each pass is one payment in pesos through Mercado Pago, with no renewal.
      </p>
      <div className="mt-4 space-y-3">
        {PLANS.map((plan) => (
          <section
            key={plan.price}
            aria-label={plan.title}
            className="rounded-2xl bg-mist p-4"
          >
            <h3 className="text-lg font-bold">
              {plan.title}
            </h3>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.onSale]}
                onChange={(e) => change({ [plan.onSale]: e.target.checked })}
                className="h-5 w-5 accent-play"
              />
              On sale
            </label>
            <label className="block font-semibold">
              Price in ARS
              <input
                type="number"
                required
                min={1}
                step={1}
                value={values[plan.price] || ""}
                onChange={(e) => change({ [plan.price]: Number(e.target.value) })}
                className="field mt-1 font-normal"
              />
            </label>
            <label className="mt-1 flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.rewards]}
                onChange={(e) => change({ [plan.rewards]: e.target.checked })}
                className="h-5 w-5 accent-play"
              />
              Gives in-game rewards without watching an ad
            </label>
          </section>
        ))}
      </div>
      <button
        type="submit"
        disabled={Object.keys(draft).length === 0}
        className="btn btn-play mt-4"
      >
        Save passes
      </button>
      {message && (
        <p role="status" className="mt-2 font-semibold">
          {message}
        </p>
      )}
    </form>
  );
}
