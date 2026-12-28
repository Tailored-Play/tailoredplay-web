"use client";

import React, { useState } from "react";
import { Party, PartyMember } from "@/types/database";
import { isSafeHttpUrl } from "@/lib/identity";
import { ExternalLink, PhoneCall, Settings2 } from "lucide-react";

interface VoiceVideoBarProps {
  party: Party;
  members: PartyMember[];
  isHost: boolean;
  onUpdateVoiceConfig: (updates: {
    voice_provider_type: Party["voice_provider_type"];
    voice_room_url: string | null;
  }) => Promise<void>;
}

export function VoiceVideoBar({
  party,
  isHost,
  onUpdateVoiceConfig,
}: VoiceVideoBarProps) {
  const [isEditingConfig, setIsEditingConfig] = useState(false);
  const [roomUrl, setRoomUrl] = useState(party.voice_room_url || "");
  const [urlError, setUrlError] = useState<string | null>(null);

  const safeRoomUrl = isSafeHttpUrl(party.voice_room_url)
    ? party.voice_room_url!.trim()
    : null;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomUrl.trim();
    if (trimmed && !isSafeHttpUrl(trimmed)) {
      setUrlError("Please enter a valid https:// meeting link.");
      return;
    }
    setUrlError(null);
    await onUpdateVoiceConfig({
      voice_provider_type: trimmed ? "external_link" : "none",
      voice_room_url: trimmed || null,
    });
    setIsEditingConfig(false);
  };

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
            <PhoneCall className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white">
                Team Voice / Video Call
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {safeRoomUrl
                ? "External meeting room linked for this party"
                : "Share a Zoom, Google Meet, or Teams link so everyone can talk while playing"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {safeRoomUrl && (
            <a
              href={safeRoomUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Join Call</span>
            </a>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => setIsEditingConfig((v) => !v)}
              aria-label="Configure meeting link"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-indigo-500 hover:text-white"
            >
              <Settings2 className="h-4 w-4" />
              <span>{safeRoomUrl ? "Edit Link" : "Add Meeting Link"}</span>
            </button>
          )}
        </div>
      </div>

      {isHost && isEditingConfig && (
        <form
          onSubmit={handleSaveConfig}
          className="mt-3 border-t border-slate-800 pt-3"
        >
          <label
            htmlFor="party-meeting-link"
            className="block text-[10px] font-semibold uppercase text-slate-400"
          >
            Meeting Link (Zoom, Google Meet, or Microsoft Teams)
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="party-meeting-link"
              type="url"
              value={roomUrl}
              onChange={(e) => setRoomUrl(e.target.value)}
              placeholder="https://meet.google.com/... or https://zoom.us/j/..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
            >
              Save
            </button>
          </div>
          {urlError && (
            <p className="mt-1.5 text-[11px] text-rose-300">{urlError}</p>
          )}
        </form>
      )}
    </div>
  );
}
