"use client";

import React, { useEffect, useRef, useState } from "react";
import { MicOff, Send } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { PartyMessage, Profile } from "@/types/database";

/** The party's chat. While its field has focus, the game ignores the keyboard. */
export function PartyChatDrawer({
  messages,
  currentUser,
  closedBy,
  onSendMessage,
}: {
  messages: PartyMessage[];
  currentUser: Profile;
  /** The game that asks for silence right now. Messages can be read but not sent. */
  closedBy: string | null;
  onSendMessage: (content: string) => Promise<void>;
}) {
  const { t } = useLang();
  const [draft, setDraft] = useState("");
  const [hasError, setHasError] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setHasError(false);
    try {
      await onSendMessage(text);
    } catch (err) {
      console.error("[chat]", err);
      setDraft(text);
      setHasError(true);
    }
  };

  return (
    <section aria-labelledby="chat-title" className="rounded-3xl bg-surface p-4">
      <h2 id="chat-title" className="text-lg">
        Chat
      </h2>
      <div
        ref={listRef}
        role="log"
        tabIndex={0}
        aria-labelledby="chat-title"
        className="mt-2 max-h-72 min-h-32 space-y-2.5 overflow-y-auto"
      >
        {messages.length === 0 && (
          <p className="text-ink-soft">{t("Say hi to everyone.", "Saludá a todos.")}</p>
        )}
        {messages.map((m) => {
          const isMine = m.user_id === currentUser.id;
          return (
            <div
              key={m.id}
              className={`w-fit max-w-[88%] rounded-2xl px-3.5 py-2 ${
                isMine ? "ml-auto bg-sun" : "bg-mist"
              }`}
            >
              {!isMine && (
                <p className="text-sm font-bold">
                  {m.profile?.username || t("Guest", "Invitado")}
                </p>
              )}
              <p className="break-words">{m.content}</p>
            </div>
          );
        })}
      </div>
      {closedBy ? (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-mist px-3.5 py-2.5 font-semibold">
          <MicOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          {t(
            `Nobody can talk during a match of ${closedBy}. The chat opens again when it ends.`,
            `Durante la partida de ${closedBy} no se puede hablar. El chat se abre de nuevo cuando termina.`
          )}
        </p>
      ) : (
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <input
          type="text"
          value={draft}
          maxLength={500}
          aria-label={t("Message", "Mensaje")}
          placeholder={t("Message everyone", "Mensaje para todos")}
          onChange={(e) => setDraft(e.target.value)}
          className="field min-w-0 flex-1"
        />
        <button type="submit" aria-label={t("Send", "Enviar")} className="btn btn-play px-3.5">
          <Send className="h-5 w-5" aria-hidden="true" />
        </button>
      </form>
      )}
      {hasError && !closedBy && (
        <p role="alert" className="error-text mt-2">
          {t("Not sent. Please try again.", "No se envió. Probá de nuevo.")}
        </p>
      )}
    </section>
  );
}
