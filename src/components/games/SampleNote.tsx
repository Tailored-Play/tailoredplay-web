"use client";

import { useLang } from "@/lib/i18n";
import { HAS_SAMPLE_GAMES } from "@/lib/sample-games";

export function SampleNote() {
  const { t } = useLang();
  if (!HAS_SAMPLE_GAMES) return null;
  return (
    <p className="mb-6 rounded-2xl bg-sun px-4 py-3 font-semibold text-ink">
      {t(
        "Test version with sample games. Every sample opens Abyssal Relics.",
        "Versión de prueba con juegos de muestra. Todos abren Abyssal Relics."
      )}
    </p>
  );
}
