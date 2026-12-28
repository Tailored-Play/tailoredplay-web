"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useLang } from "@/lib/i18n";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLang();
  useEffect(() => console.error(error), [error]);

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-4xl">{t("Something went wrong", "Algo salió mal")}</h1>
      <p className="mt-4 text-lg text-ink-soft">
        {t(
          "Please try again. If you were in a party, your points are safe.",
          "Probá de nuevo. Si estabas en una fiesta, tus puntos están a salvo."
        )}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <button type="button" onClick={reset} className="btn btn-play">
          {t("Try again", "Probar de nuevo")}
        </button>
        <Link href="/" className="btn">
          {t("Home", "Inicio")}
        </Link>
      </div>
    </div>
  );
}
