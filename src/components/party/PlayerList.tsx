"use client";

import { useState } from "react";
import { NameForm } from "@/components/account/NameForm";
import { useLang } from "@/lib/i18n";
import { generateAvatarUrl } from "@/lib/identity";
import { Party, PartyMember } from "@/types/database";

const SIZES = [2, 4, 6, 8, 12, 16, 24];

export function PlayerList({
  party,
  members,
  currentUserId,
  isHost,
  onNameSaved,
  onChangeSize,
}: {
  party: Party;
  members: PartyMember[];
  currentUserId: string;
  isHost: boolean;
  onNameSaved: () => void;
  onChangeSize: (size: number) => void;
}) {
  const { t } = useLang();
  const [isRenaming, setIsRenaming] = useState(false);
  const sizes = SIZES.filter((n) => n >= members.length || n === party.target_players);

  return (
    <section aria-labelledby="players-title" className="rounded-3xl bg-surface p-4">
      <h2 id="players-title" className="text-lg">
        {t("Players", "Jugadores")} ({members.length}/{party.target_players})
      </h2>
      <ul className="mt-2 max-h-64 overflow-y-auto">
        {members.map((m) => {
          const name = m.profile?.username || t("Guest", "Invitado");
          return (
            <li key={m.user_id} className="flex min-h-11 items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={m.profile?.avatar_url || generateAvatarUrl(name)}
                alt=""
                className="h-8 w-8 rounded-lg"
              />
              <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
              {m.role === "host" && (
                <span className="rounded-md bg-sun px-1.5 text-sm font-semibold">
                  {t("Host", "Organiza")}
                </span>
              )}
              {m.user_id === currentUserId && (
                <span className="text-sm font-semibold text-ink-soft">{t("You", "Vos")}</span>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        aria-expanded={isRenaming}
        onClick={() => setIsRenaming((v) => !v)}
        className="link min-h-11"
      >
        {t("Change my name", "Cambiar mi nombre")}
      </button>
      {isRenaming && (
        <div className="mb-3">
          <NameForm
            onSaved={() => {
              setIsRenaming(false);
              onNameSaved();
            }}
          />
        </div>
      )}
      {isHost && (
        <label className="mt-2 flex items-center justify-between gap-3">
          {t("Room for", "Lugar para")}
          <select
            value={party.target_players}
            onChange={(e) => onChangeSize(Number(e.target.value))}
            className="field w-auto!"
          >
            {!sizes.includes(party.target_players) && (
              <option value={party.target_players}>
                {party.target_players} {t("players", "jugadores")}
              </option>
            )}
            {sizes.map((n) => (
              <option key={n} value={n}>
                {n} {t("players", "jugadores")}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}
