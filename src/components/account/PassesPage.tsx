"use client";

import { useState } from "react";
import { MyPasses } from "@/components/account/MyPasses";
import { PassShop } from "@/components/account/PassShop";
import { useLang } from "@/lib/i18n";

export function PassesPage() {
  const { t } = useLang();
  const [grants, setGrants] = useState(0);

  const questions = [
    {
      q: t("Do my guests need a pass?", "¿Mis invitados necesitan un pase?"),
      a: t(
        "No. One pass, for the host, covers everyone in the party.",
        "No. Un solo pase, el de quien organiza, cubre a toda la fiesta."
      ),
    },
    {
      q: t("When does the time start?", "¿Cuándo empieza a correr el tiempo?"),
      a: t(
        "When you press Start pass. Until then the pass waits in your account.",
        "Cuando tocás Iniciar pase. Hasta entonces, el pase espera en tu cuenta."
      ),
    },
    {
      q: t("Does it renew by itself?", "¿Se renueva solo?"),
      a: t("No. You pay once and that is all.", "No. Pagás una vez y nada más."),
    },
    {
      q: t("Can I get my money back?", "¿Me devuelven el dinero?"),
      a: t(
        "Yes, all of it, within 10 days and while the pass has not been started.",
        "Sí, todo, dentro de los 10 días y mientras el pase no se haya iniciado."
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="text-5xl">{t("Play without ads", "Jugar sin publicidad")}</h1>
      <p className="mt-4 max-w-2xl text-xl leading-relaxed">
        {t(
          "Every game is free to play. A pass removes the ads, and only the host needs one.",
          "Todos los juegos son gratis. Un pase quita la publicidad, y solo lo necesita quien organiza."
        )}
      </p>
      <div className="mt-8 space-y-6">
        <MyPasses key={grants} onlyWaiting />
        <PassShop onGranted={() => setGrants((n) => n + 1)} />
      </div>
      <dl className="mt-14 grid gap-x-10 gap-y-7 sm:grid-cols-2">
        {questions.map(({ q, a }) => (
          <div key={q}>
            <dt className="font-display text-xl font-extrabold">{q}</dt>
            <dd className="mt-1 leading-relaxed text-ink-soft">{a}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
