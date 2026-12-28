"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/layout/Logo";
import { Lang, setLang, useLang } from "@/lib/i18n";
import { setTheme, useTheme } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";

const IS_DEV = process.env.NODE_ENV === "development";

function LanguageSwitch() {
  const { lang, t } = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const names: Record<Lang, string> = { en: "English", es: "Español" };
  return (
    <div role="group" aria-label={t("Language", "Idioma")} className="flex">
      {(["en", "es"] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          title={names[code]}
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={`min-h-11 min-w-11 rounded-xl text-sm font-bold ${
            lang === code
              ? "text-ink underline decoration-sun decoration-4 underline-offset-4"
              : "text-ink-soft hover:text-ink"
          }`}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function ThemeSwitch() {
  const theme = useTheme();
  const { t } = useLang();
  const isDark = theme === "dark";
  const Icon = isDark ? Sun : Moon;
  return (
    <button
      type="button"
      aria-pressed={isDark}
      aria-label={t("Dark mode", "Modo oscuro")}
      title={isDark ? t("Use light mode", "Usar modo claro") : t("Use dark mode", "Usar modo oscuro")}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft hover:text-ink"
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

export function Navbar() {
  const { profile, isLoading, isLiveSupabase, toggleAdminRole } = useAuth();
  const { t } = useLang();
  const pathname = usePathname();

  const links = [
    { href: "/games", label: t("Games", "Juegos") },
    { href: "/passes", label: t("Passes", "Pases") },
    { href: "/help", label: t("Help", "Ayuda") },
  ];
  if (profile?.role === "admin") links.push({ href: "/admin", label: "Admin" });

  return (
    <header className="sticky top-0 z-40 bg-surface">
      <a
        href="#main"
        className="btn btn-ink sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2"
      >
        {t("Skip to content", "Ir al contenido")}
      </a>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 px-4 py-2 min-[44rem]:flex-nowrap sm:px-6">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 font-display text-xl font-extrabold"
        >
          <Logo className="h-12 w-auto" />
          {/* A very narrow screen has room for the mark only */}
          <span className="max-[26rem]:sr-only">TailoredPlay</span>
        </Link>

        <nav
          aria-label={t("Main", "Principal")}
          className="order-last -ml-2 flex w-full min-[44rem]:order-none min-[44rem]:ml-0 min-[44rem]:w-auto min-[44rem]:flex-1"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname.startsWith(href) ? "page" : undefined}
              className="flex min-h-11 items-center px-2.5 font-semibold text-ink-soft hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-sun aria-[current=page]:decoration-4 aria-[current=page]:underline-offset-4 sm:px-3"
            >
              {label}
            </Link>
          ))}
          {IS_DEV && !isLiveSupabase && profile && (
            <button
              type="button"
              onClick={toggleAdminRole}
              className="min-h-11 px-3 text-xs text-ink-soft"
            >
              Dev role: {profile.role}
            </button>
          )}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <ThemeSwitch />
          <LanguageSwitch />
          {isLoading || !profile ? (
            <div className="h-11 w-11 animate-pulse rounded-xl bg-mist lg:w-36" />
          ) : (
            <Link
              href="/account"
              aria-label={`${t("Your account", "Tu cuenta")}: ${profile.username}`}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-mist py-1 pl-1.5 pr-1.5 font-semibold hover:bg-line lg:pr-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.avatar_url}
                alt=""
                className="h-8 w-8 rounded-lg"
              />
              <span className="hidden max-w-36 truncate text-sm lg:block">
                {profile.username}
              </span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
