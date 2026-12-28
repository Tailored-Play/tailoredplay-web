"use client";

import { useEffect, useState } from "react";
import { RotateCcw, Timer } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { Party } from "@/types/database";

/** How long the party has been going, next to the time the host planned. */
export function PartyTimer({ party, onRestart }: { party: Party; onRestart: () => void }) {
  const { t } = useLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(interval);
  }, []);

  const start = Date.parse(party.timer_started_at ?? party.created_at);
  // This device's clock can be a little behind the server's
  const minutes = Math.max(0, Math.floor((now - start) / 60_000));
  const time =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
  // Only a party with a queue has a time that someone chose
  const planned = party.game_queue?.length ? party.target_duration_mins : null;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-6 w-6" aria-hidden="true" />
      <p className="leading-tight">
        <span className="sr-only">{t("Party time:", "Tiempo de fiesta:")} </span>
        <span className="font-display text-xl font-bold">{time}</span>
        {planned && <span className="ml-1.5">{t(`of ${planned}`, `de ${planned}`)}</span>}
      </p>
      {party.timer_started_at && (
        <button
          type="button"
          title={t("Start the timer again", "Reiniciar el tiempo")}
          onClick={() => {
            if (window.confirm(t("Start the party timer again from zero?", "¿Reiniciar el tiempo de la fiesta desde cero?"))) {
              onRestart();
            }
          }}
          className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-ink/10"
        >
          <RotateCcw className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">{t("Start the timer again", "Reiniciar el tiempo")}</span>
        </button>
      )}
    </div>
  );
}
