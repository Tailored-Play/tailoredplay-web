"use client";

import React, { useEffect, useRef, useState } from "react";
import { Search, Send, Smile, X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import {
  EMOJI_CATEGORIES,
  formatGifMessage,
  parseChatMessage,
} from "@/lib/chat-media";
import type { GiphyItem } from "@/app/api/giphy/route";
import { PartyMessage, Profile } from "@/types/database";

type PickerPanel = "emoji" | "gif" | null;

/** The party's chat. While its field has focus, the game ignores the keyboard. */
export function PartyChatDrawer({
  messages,
  currentUser,
  onSendMessage,
}: {
  messages: PartyMessage[];
  currentUser: Profile;
  onSendMessage: (content: string) => Promise<void>;
}) {
  const { lang, t } = useLang();
  const [draft, setDraft] = useState("");
  const [hasError, setHasError] = useState(false);
  const [openPanel, setOpenPanel] = useState<PickerPanel>(null);
  const [emojiTab, setEmojiTab] = useState(EMOJI_CATEGORIES[0].id);

  const [gifQuery, setGifQuery] = useState("");
  const [gifItems, setGifItems] = useState<GiphyItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifEnabled, setGifEnabled] = useState(true);
  const [gifError, setGifError] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  // Close emoji/GIF popover on Escape or outside click
  useEffect(() => {
    if (!openPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPanel(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenPanel(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [openPanel]);

  // Fetch trending or searched GIFs from /api/giphy when the GIF panel is open
  useEffect(() => {
    if (openPanel !== "gif") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setGifLoading(true);
      setGifError(false);
      try {
        const params = new URLSearchParams({
          lang: lang === "es" ? "es" : "en",
          limit: "12",
        });
        if (gifQuery.trim()) params.set("q", gifQuery.trim());
        const res = await fetch(`/api/giphy?${params.toString()}`);
        if (!res.ok) throw new Error("GIPHY fetch failed");
        const data = (await res.json()) as {
          enabled?: boolean;
          items?: GiphyItem[];
        };
        if (cancelled) return;
        setGifEnabled(data.enabled !== false);
        setGifItems(data.items ?? []);
      } catch {
        if (!cancelled) setGifError(true);
      } finally {
        if (!cancelled) setGifLoading(false);
      }
    }, gifQuery.trim() ? 300 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [openPanel, gifQuery, lang]);

  const sendContent = async (content: string) => {
    setHasError(false);
    try {
      await onSendMessage(content);
      return true;
    } catch (err) {
      console.error("[chat]", err);
      setHasError(true);
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setOpenPanel(null);
    const ok = await sendContent(text);
    if (!ok) setDraft(text);
  };

  const handleInsertEmoji = (emoji: string) => {
    const input = inputRef.current;
    if (!input) {
      setDraft((prev) => `${prev}${emoji}`.slice(0, 500));
      return;
    }
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, 500);
    setDraft(next);
    requestAnimationFrame(() => {
      input.focus();
      const caret = Math.min(start + emoji.length, next.length);
      input.setSelectionRange(caret, caret);
    });
  };

  const handleSendGif = async (item: GiphyItem) => {
    setOpenPanel(null);
    await sendContent(formatGifMessage(item.url, item.title));
  };

  const activeCategory =
    EMOJI_CATEGORIES.find((c) => c.id === emojiTab) ?? EMOJI_CATEGORIES[0];

  return (
    <section
      ref={containerRef}
      aria-labelledby="chat-title"
      className="relative rounded-3xl bg-surface p-4"
    >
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
          const parsed = parseChatMessage(m.content);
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
              {parsed.kind === "gif" ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={parsed.url}
                  alt={parsed.title}
                  loading="lazy"
                  className="mt-1 max-h-44 rounded-xl object-contain"
                />
              ) : parsed.kind === "emoji" ? (
                <p className="text-3xl leading-snug">{parsed.text}</p>
              ) : (
                <p className="break-words">{parsed.text}</p>
              )}
            </div>
          );
        })}
      </div>

      {openPanel === "emoji" && (
        <div
          role="dialog"
          aria-label={t("Choose an emoji", "Elegí un emoji")}
          className="mt-3 rounded-2xl border-2 border-line bg-mist p-2.5"
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <div className="flex gap-1" role="tablist">
              {EMOJI_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={cat.id === activeCategory.id}
                  aria-label={lang === "es" ? cat.labelEs : cat.labelEn}
                  title={lang === "es" ? cat.labelEs : cat.labelEn}
                  onClick={() => setEmojiTab(cat.id)}
                  className={`rounded-lg px-2 py-1 text-base transition ${
                    cat.id === activeCategory.id
                      ? "bg-sun font-bold"
                      : "hover:bg-surface"
                  }`}
                >
                  {cat.icon}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={t("Close", "Cerrar")}
              onClick={() => setOpenPanel(null)}
              className="rounded-lg p-1 text-ink-soft hover:bg-surface"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {activeCategory.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleInsertEmoji(emoji)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-xl hover:bg-surface"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      {openPanel === "gif" && (
        <div
          role="dialog"
          aria-label={t("Search GIPHY", "Buscar en GIPHY")}
          className="mt-3 rounded-2xl border-2 border-line bg-mist p-2.5"
        >
          <div className="mb-2 flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft"
                aria-hidden="true"
              />
              <input
                type="search"
                value={gifQuery}
                onChange={(e) => setGifQuery(e.target.value)}
                placeholder={t("Search GIFs...", "Buscar GIFs...")}
                aria-label={t("Search GIFs", "Buscar GIFs")}
                className="field min-h-9 py-1 pl-8 pr-2 text-sm"
                autoFocus
              />
            </div>
            <button
              type="button"
              aria-label={t("Close", "Cerrar")}
              onClick={() => setOpenPanel(null)}
              className="rounded-lg p-1.5 text-ink-soft hover:bg-surface"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!gifEnabled ? (
            <p className="py-4 text-center text-sm text-ink-soft">
              {t(
                "GIFs are not connected yet (set GIPHY_API_KEY).",
                "Los GIFs todavía no están conectados (configurá GIPHY_API_KEY)."
              )}
            </p>
          ) : gifError ? (
            <p className="py-4 text-center text-sm text-ink-soft">
              {t("Could not load GIFs right now.", "No pudimos cargar GIFs ahora.")}
            </p>
          ) : gifLoading ? (
            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-surface" />
              ))}
            </div>
          ) : gifItems.length === 0 ? (
            <p className="py-4 text-center text-sm text-ink-soft">
              {t("No GIFs found.", "No encontramos GIFs.")}
            </p>
          ) : (
            <div className="grid max-h-52 grid-cols-2 gap-1.5 overflow-y-auto">
              {gifItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSendGif(item)}
                  className="overflow-hidden rounded-xl bg-surface transition hover:opacity-90"
                  title={item.title}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    loading="lazy"
                    className="h-20 w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          <p className="mt-2 text-right text-xs font-semibold text-ink-soft">
            Powered by GIPHY
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          aria-label={t("Emojis", "Emojis")}
          aria-expanded={openPanel === "emoji"}
          onClick={() => setOpenPanel((p) => (p === "emoji" ? null : "emoji"))}
          className={`btn px-2.5 ${openPanel === "emoji" ? "btn-sun" : ""}`}
        >
          <Smile className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("GIFs", "GIFs")}
          aria-expanded={openPanel === "gif"}
          onClick={() => setOpenPanel((p) => (p === "gif" ? null : "gif"))}
          className={`btn px-2.5 text-xs font-extrabold tracking-wide ${
            openPanel === "gif" ? "btn-sun" : ""
          }`}
        >
          GIF
        </button>
        <input
          ref={inputRef}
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
      {hasError && (
        <p role="alert" className="error-text mt-2">
          {t("Not sent. Please try again.", "No se envió. Probá de nuevo.")}
        </p>
      )}
    </section>
  );
}
