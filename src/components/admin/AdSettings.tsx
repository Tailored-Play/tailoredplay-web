"use client";

import { useState } from "react";
import { updateMonetizationSettings } from "@/lib/store/platform-store";
import { MonetizationSettings } from "@/types/database";

const SWITCHES = [
  {
    key: "ads_enabled_globally",
    label: "Ads on the whole site",
    note: "Off means nobody sees any ad, whatever the other switches say.",
  },
  { key: "enable_web_banners", label: "Banners on the pages", note: "Home page and party page." },
  { key: "enable_preroll_ads", label: "Before a game starts", note: "" },
  { key: "enable_midgame_ads", label: "Breaks during a game", note: "Only when the game asks for one." },
  { key: "enable_rewarded_ads", label: "Ads that give a reward", note: "The player chooses to watch them." },
] as const;

export function AdSettings({
  monetization,
  onSaved,
}: {
  monetization: MonetizationSettings;
  onSaved: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);

  const save = async (update: Partial<MonetizationSettings>) => {
    try {
      setError(null);
      await updateMonetizationSettings(update);
      await onSaved();
    } catch (err) {
      setError(`Not saved: ${(err as Error).message}`);
    }
  };

  return (
    <section aria-labelledby="ads-title" className="card">
      <h2 id="ads-title" className="text-2xl">Ads</h2>
      <p className="mt-1 text-ink-soft">
        Until Google approves the site, these show our own placeholder and earn nothing.
      </p>
      <div className="mt-3 divide-y-2 divide-line">
        {SWITCHES.map(({ key, label, note }) => (
          <label key={key} className="flex min-h-14 items-center justify-between gap-4 py-2">
            <span>
              <strong>{label}</strong>
              {note && <span className="block text-ink-soft">{note}</span>}
            </span>
            <input
              type="checkbox"
              checked={Boolean(monetization[key])}
              onChange={(e) => save({ [key]: e.target.checked })}
              className="h-6 w-6 shrink-0 accent-play"
            />
          </label>
        ))}
        <label className="flex min-h-14 items-center justify-between gap-4 py-2 font-bold">
          Seconds between breaks
          <input
            key={monetization.midgame_ad_cooldown_seconds}
            type="number"
            min={0}
            defaultValue={monetization.midgame_ad_cooldown_seconds ?? 120}
            onBlur={(e) => {
              const seconds = e.target.valueAsNumber;
              if (seconds >= 0 && seconds !== monetization.midgame_ad_cooldown_seconds) {
                void save({ midgame_ad_cooldown_seconds: seconds });
              }
            }}
            className="field w-28! font-normal"
          />
        </label>
      </div>
      {error && <p role="alert" className="error-text mt-2">{error}</p>}
    </section>
  );
}
