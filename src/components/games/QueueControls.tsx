"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { moveItem } from "@/lib/showcase";
import { Game } from "@/types/database";

/** Moves one game of a queue up or down, or takes it out. */
export function QueueControls({
  queue,
  index,
  onChange,
}: {
  queue: Game[];
  index: number;
  onChange: (queue: Game[]) => void;
}) {
  const { t } = useLang();
  const { id, title } = queue[index];
  const style =
    "flex h-9 w-8 items-center justify-center rounded-lg hover:bg-current/15 disabled:opacity-30";
  return (
    <span className="flex shrink-0">
      <button
        type="button"
        disabled={index === 0}
        onClick={() => onChange(moveItem(queue, index, -1))}
        className={style}
      >
        <ArrowUp className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">{t(`Play ${title} earlier`, `Jugar ${title} antes`)}</span>
      </button>
      <button
        type="button"
        disabled={index === queue.length - 1}
        onClick={() => onChange(moveItem(queue, index, 1))}
        className={style}
      >
        <ArrowDown className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">{t(`Play ${title} later`, `Jugar ${title} después`)}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange(queue.filter((g) => g.id !== id))}
        className={style}
      >
        <X className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">{t(`Take out ${title}`, `Sacar ${title}`)}</span>
      </button>
    </span>
  );
}
