"use client";

import React, { useState } from "react";
import { Dices } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/providers/AuthProvider";

export const MAX_NAME = 24;

/** The name other players see. */
export function NameForm({ onSaved }: { onSaved?: () => void }) {
  const { profile, updateUsername, randomizeIdentity } = useAuth();
  const { t } = useLang();
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  if (!profile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = (draft ?? "").trim();
    if (name && name !== profile.username) await updateUsername(name);
    setDraft(null);
    setIsSaved(true);
    onSaved?.();
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="display-name" className="field-label">
        {t("Your name in the games", "Tu nombre en los juegos")}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="display-name"
          required
          maxLength={MAX_NAME}
          autoComplete="nickname"
          value={draft ?? profile.username}
          onChange={(e) => {
            setDraft(e.target.value);
            setIsSaved(false);
          }}
          className="field min-w-40 flex-1"
        />
        <button type="submit" className="btn btn-play">
          {t("Save", "Guardar")}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(null);
            void randomizeIdentity();
          }}
          aria-label={t("Pick a random name", "Elegir un nombre al azar")}
          title={t("Pick a random name", "Elegir un nombre al azar")}
          className="btn btn-sun"
        >
          <Dices className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {isSaved && (
        <p role="status" className="mt-2 font-semibold text-leaf">
          {t("Saved.", "Guardado.")}
        </p>
      )}
    </form>
  );
}
