"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SignIn } from "@/components/account/SignIn";
import { MyPasses } from "@/components/account/MyPasses";
import { NameForm } from "@/components/account/NameForm";
import { formatDate, useLang } from "@/lib/i18n";
import { CONTACT_EMAIL } from "@/lib/site";
import { getUserScoreHistory } from "@/lib/store/platform-store";
import { useAuth } from "@/providers/AuthProvider";
import { ScoreEntry } from "@/types/database";

const SHOWN_PARTIES = 20;

export function AccountPage() {
  const { profile, isLiveSupabase, signOut } = useAuth();
  const { lang, t } = useLang();
  const [scores, setScores] = useState<ScoreEntry[] | null>(null);
  const profileId = profile?.id;

  useEffect(() => {
    if (!profileId) return;
    getUserScoreHistory(profileId).then(setScores, () => setScores([]));
  }, [profileId]);

  const parties = useMemo(() => {
    const byParty = new Map<string, ScoreEntry[]>();
    for (const score of scores ?? []) {
      byParty.set(score.party_id, [...(byParty.get(score.party_id) ?? []), score]);
    }
    return [...byParty.values()].slice(0, SHOWN_PARTIES);
  }, [scores]);

  if (!profile) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <h1 className="sr-only">{t("Your account", "Tu cuenta")}</h1>
        <div className="h-96 animate-pulse rounded-3xl bg-surface" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={profile.avatar_url} alt="" className="h-16 w-16 rounded-2xl" />
        <h1 className="min-w-0 break-words text-4xl">{profile.username}</h1>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:items-start">
        <div className="space-y-6">
          <section className="card">
            <NameForm />
          </section>

          {!profile.is_anonymous ? (
            <section className="card">
              <p>
                {t("Signed in as", "Entraste como")} <strong>{profile.email}</strong>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5">
                <button type="button" onClick={signOut} className="btn btn-sun">
                  {t("Sign out", "Salir")}
                </button>
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t("Delete my account", "Borrar mi cuenta"))}`}
                  className="link inline-flex min-h-11 items-center"
                >
                  {t("Delete my account", "Borrar mi cuenta")}
                </a>
              </div>
            </section>
          ) : (
            isLiveSupabase && (
              <SignIn
                reason={t(
                  "You are playing as a guest. Sign in to keep your name, points and passes on every device.",
                  "Estás jugando como invitado. Entrá para conservar tu nombre, tus puntos y tus pases en todos tus dispositivos."
                )}
              />
            )
          )}
        </div>

        <div className="space-y-8">
          <section aria-labelledby="passes-title">
            <h2 id="passes-title" className="text-2xl">{t("Passes", "Pases")}</h2>
            <div className="mt-3 space-y-4">
              <MyPasses />
              <Link href="/passes" className="btn">
                {t("Get a pass or use a code", "Obtener un pase o usar un código")}
              </Link>
            </div>
          </section>

          <section aria-labelledby="history-title">
            <h2 id="history-title" className="text-2xl">{t("Your parties", "Tus fiestas")}</h2>
            {scores === null ? (
              <div className="mt-3 h-24 animate-pulse rounded-2xl bg-surface" />
            ) : parties.length === 0 ? (
              <p className="mt-3 text-ink-soft">
                {t(
                  "Your results will be here after your first game.",
                  "Tus resultados van a estar acá después de tu primer juego."
                )}
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {parties.map((rounds) => (
                  <li
                    key={rounds[0].party_id}
                    className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-5 py-4"
                  >
                    <span>
                      <strong>
                        {[...new Set(rounds.map((r) => r.game?.title ?? t("A game", "Un juego")))].join(", ")}
                      </strong>
                      <span className="block text-sm text-ink-soft">
                        {formatDate(rounds[0].recorded_at, lang)}, {rounds.length}{" "}
                        {rounds.length === 1 ? t("round", "ronda") : t("rounds", "rondas")}
                      </span>
                    </span>
                    <span className="shrink-0 font-display text-xl font-extrabold">
                      {rounds.reduce((sum, r) => sum + Number(r.party_points), 0)} pts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
