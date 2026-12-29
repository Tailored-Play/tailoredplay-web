"use client";

import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/games/Slider";
import { NameForm } from "@/components/account/NameForm";
import { useLang } from "@/lib/i18n";
import { generateAvatarUrl } from "@/lib/identity";
import { MAX_PARTY } from "@/lib/showcase";
import { Party, PartyMember } from "@/types/database";

/** While the thumb moves, only the number on screen changes. */
const SAVE_DELAY_MS = 500;

export function PlayerList({
  party,
  members,
  onlineUserIds,
  currentUserId,
  isHost,
  onNameSaved,
  onChangeSize,
}: {
  party: Party;
  members: PartyMember[];
  onlineUserIds?: Set<string> | null;
  currentUserId: string;
  isHost: boolean;
  onNameSaved: () => void;
  onChangeSize: (size: number) => Promise<void>;
}) {
  const { t } = useLang();
  const [isRenaming, setIsRenaming] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const size = draft ?? party.target_players;
  const changeSize = ([next]: number[]) => {
    // There is always room for the people who are already here
    const allowed = Math.max(next, members.length);
    setDraft(allowed);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await onChangeSize(allowed);
      setDraft(null);
    }, SAVE_DELAY_MS);
  };

  return (
    <section aria-labelledby="players-title" className="rounded-3xl bg-surface p-4">
      <h2 id="players-title" className="text-lg">
        {t("Players", "Jugadores")} ({members.length}/{party.target_players})
      </h2>
      <ul className="mt-2 max-h-64 overflow-y-auto">
        {members.map((m) => {
          const name = m.profile?.username || t("Guest", "Invitado");
          const isOnline =
            m.user_id === currentUserId ||
            Boolean(onlineUserIds?.has(m.user_id)) ||
            (!onlineUserIds && m.is_connected !== false);
          return (
            <li key={m.user_id} className="flex min-h-11 items-center gap-2.5">
              <div className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={m.profile?.avatar_url || generateAvatarUrl(name)}
                  alt=""
                  className="h-8 w-8 rounded-lg"
                />
                {isOnline && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-leaf"
                  />
                )}
              </div>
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
        <div className="mt-2">
          <Slider
            label={t("Party size", "Tamaño de la fiesta")}
            text={String(size)}
            min={2}
            max={Math.max(MAX_PARTY, party.target_players)}
            values={[size]}
            names={[[t("Party size", "Tamaño de la fiesta"), `${size} ${t("players", "jugadores")}`]]}
            onChange={changeSize}
            track="bg-line"
          />
          <p className="text-sm text-ink-soft">
            {t("Also hides the games that do not work for that many.", "También oculta los juegos que no sirven para esa cantidad.")}
          </p>
        </div>
      )}
    </section>
  );
}
