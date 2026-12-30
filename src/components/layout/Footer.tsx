"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { CONTACT_EMAIL, SELLER } from "@/lib/site";

/** Keeps the statutory Spanish labels in Spanish and natural equivalents in English. */
export function Footer() {
  const { t } = useLang();
  const links = [
    { href: "/games", label: t("Games", "Juegos") },
    { href: "/passes", label: t("Passes", "Pases") },
    { href: "/help", label: t("Help", "Ayuda") },
    { href: "/credits", label: t("Credits", "Créditos") },
    { href: "/contact", label: t("Contact", "Contacto") },
    { href: "/terms", label: t("Terms", "Términos") },
    { href: "/refunds", label: t("Refunds", "Reembolsos") },
    { href: "/privacy", label: t("Privacy", "Privacidad") },
  ];

  return (
    <footer className="bg-night text-white phone-landscape:pb-[var(--tp-safe-bottom)]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-x-10 gap-y-6 px-4 py-10 sm:px-6">
        <div>
          <p className="font-display text-lg font-extrabold">TailoredPlay</p>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {CONTACT_EMAIL}
          </a>
          {SELLER.name && (
            <p className="text-sm text-white/80">
              {SELLER.name}, CUIT {SELLER.taxId}. {SELLER.address}
            </p>
          )}
        </div>
        <nav
          aria-label={t("More pages", "Más páginas")}
          className="grid grid-cols-2 gap-x-8 sm:grid-cols-4"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-11 items-center font-semibold hover:underline"
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-3">
          <Link href="/arrepentimiento" className="btn btn-small">
            {t("Cancel a purchase", "Botón de arrepentimiento")}
          </Link>
          <Link href="/baja" className="btn btn-small">
            {t("Cancel service", "Botón de baja de servicio")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
