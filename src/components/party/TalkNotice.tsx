"use client";

import { Mic, MicOff } from "lucide-react";
import { useLang } from "@/lib/i18n";
import type { TalkState } from "@/lib/use-talk-rule";

/** Says over the game that the talking rule changed, then fades. It never blocks the game. */
export function TalkNotice({ talk }: { talk: TalkState }) {
  const { t } = useLang();
  const isMuted = talk.rule === "muted";
  const Icon = isMuted ? MicOff : Mic;
  return (
    <div role="status" className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center">
      {talk.hasChanged && (
        <p
          key={talk.rule}
          className="flex animate-[notice_8s_ease-out_forwards] [animation-duration:8s]! items-center gap-2 rounded-2xl bg-surface px-4 py-2.5 font-semibold"
        >
          <Icon className={`h-5 w-5 shrink-0 ${isMuted ? "text-alert" : ""}`} aria-hidden="true" />
          {isMuted
            ? t("No talking now. Mute your call until the match ends.", "Ahora no se habla. Silenciá la llamada hasta que termine la partida.")
            : t("You can talk again.", "Ya pueden volver a hablar.")}
        </p>
      )}
    </div>
  );
}
