"use client";

import React, { useState } from "react";
import { useLang } from "@/lib/i18n";
import { isSafeHttpUrl } from "@/lib/identity";
import { Party } from "@/types/database";

/** The group's own Meet, Zoom or Teams link. Hidden for guests until there is one. */
export function VoiceVideoBar({
  party,
  isHost,
  onUpdateVoiceConfig,
}: {
  party: Party;
  isHost: boolean;
  onUpdateVoiceConfig: (updates: {
    voice_provider_type: Party["voice_provider_type"];
    voice_room_url: string | null;
  }) => Promise<void>;
}) {
  const { t } = useLang();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [hasError, setHasError] = useState(false);
  const callUrl = isSafeHttpUrl(party.voice_room_url)
    ? party.voice_room_url!.trim()
    : null;
  if (!isHost && !callUrl) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = draft.trim();
    if (url && !isSafeHttpUrl(url)) {
      setHasError(true);
      return;
    }
    setHasError(false);
    await onUpdateVoiceConfig({
      voice_provider_type: url ? "external_link" : "none",
      voice_room_url: url || null,
    });
    setIsEditing(false);
  };

  return (
    <section aria-labelledby="call-title" className="rounded-3xl bg-surface p-4">
      <h2 id="call-title" className="text-lg">
        {t("Your call", "La llamada")}
      </h2>
      {isEditing ? (
        <form onSubmit={handleSave} className="mt-2">
          <label htmlFor="party-meeting-link" className="field-label">
            {t("Meet, Zoom or Teams link", "Enlace de Meet, Zoom o Teams")}
          </label>
          <input
            id="party-meeting-link"
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://meet.google.com/..."
            className="field"
          />
          {hasError && (
            <p role="alert" className="error-text mt-1">
              {t("Use a full link that starts with https://", "Usá un enlace completo que empiece con https://")}
            </p>
          )}
          <div className="mt-3 flex gap-3">
            <button type="submit" className="btn btn-play btn-small">
              {t("Save", "Guardar")}
            </button>
            <button type="button" onClick={() => setIsEditing(false)} className="btn btn-small">
              {t("Cancel", "Cancelar")}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          {callUrl && (
            <a
              href={callUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sun btn-small"
            >
              {t("Join the call", "Entrar a la llamada")}
            </a>
          )}
          {isHost && (
            <button
              type="button"
              onClick={() => {
                setDraft(party.voice_room_url ?? "");
                setIsEditing(true);
              }}
              className="link min-h-11 text-left"
            >
              {callUrl
                ? t("Change the link", "Cambiar el enlace")
                : t("Add your Meet, Zoom or Teams link", "Agregar tu enlace de Meet, Zoom o Teams")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
