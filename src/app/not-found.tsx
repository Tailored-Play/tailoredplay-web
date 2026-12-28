"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useLang();
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-4xl">{t("This page is not here", "Esta página no está")}</h1>
      <p className="mt-4 text-lg text-ink-soft">
        {t("The link may be old or have a typo.", "El enlace puede ser viejo o tener un error.")}
      </p>
      <Link href="/" className="btn btn-play mt-8">
        {t("Go to the home page", "Ir al inicio")}
      </Link>
    </div>
  );
}
