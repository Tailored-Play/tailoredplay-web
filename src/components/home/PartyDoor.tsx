"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/lib/i18n";
import { createParty } from "@/lib/store/platform-store";
import { useAuth } from "@/providers/AuthProvider";
import { Game } from "@/types/database";

const CODE_LENGTH = 6;

/** Opens a party and goes to its lobby. Everything else can be changed there. */
export function useHostParty() {
  const router = useRouter();
  const { profile } = useAuth();
  const { t } = useLang();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const host = async (game?: Game, plan?: { players?: number; minutes?: number; lineup?: Game[] }) => {
    if (!profile || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const party = await createParty({
        hostProfile: profile,
        targetPlayers: plan?.players ?? game?.max_players ?? 8,
        targetDurationMins: plan?.minutes ?? 60,
        gameId: game?.id,
        gameQueue: plan?.lineup?.map((g) => g.id),
      });
      router.push(`/party/${party.invite_code}`);
    } catch (err) {
      console.error("[host]", err);
      setError(
        t(
          "We could not open your party. Please try again.",
          "No pudimos abrir tu fiesta. Probá de nuevo."
        )
      );
      setIsBusy(false);
    }
  };
  return { host, error, isReady: Boolean(profile) && !isBusy, isBusy };
}

/** One real text field, drawn as six letter tiles. */
export function JoinForm() {
  const router = useRouter();
  const { t } = useLang();
  const [code, setCode] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [isShort, setIsShort] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length < CODE_LENGTH) {
      setIsShort(true);
      return;
    }
    router.push(`/party/${code}`);
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="join-code" className="field-label">
        {t("Got a code? Type it here", "¿Tenés un código? Escribilo acá")}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <div className="flex gap-1 sm:gap-1.5" aria-hidden="true">
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <span
                key={i}
                className={`flex h-13 w-9 items-center justify-center rounded-lg bg-white pb-0.5 font-display text-2xl font-extrabold shadow-[0_4px_0_var(--color-sun-deep)] sm:w-11 ${
                  isFocused && i === Math.min(code.length, CODE_LENGTH - 1)
                    ? "ring-3 ring-play"
                    : ""
                }`}
              >
                {code[i] ?? ""}
              </span>
            ))}
          </div>
          <input
            id="join-code"
            value={code}
            maxLength={CODE_LENGTH}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby={isShort ? "join-code-error" : undefined}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onChange={(e) => {
              setIsShort(false);
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
            }}
            // A pasted invite link works too
            onPaste={(e) => {
              const link = e.clipboardData
                .getData("text")
                .match(/party\/([A-Za-z0-9]{6})/);
              if (!link) return;
              e.preventDefault();
              setCode(link[1].toUpperCase());
            }}
            className="absolute inset-0 h-full w-full cursor-text opacity-0"
          />
        </div>
        <button type="submit" className="btn btn-ink h-13">
          {t("Join", "Entrar")}
        </button>
      </div>
      {isShort && (
        <p id="join-code-error" role="alert" className="error-text mt-3">
          {t("A code has 6 letters or numbers.", "El código tiene 6 letras o números.")}
        </p>
      )}
    </form>
  );
}
