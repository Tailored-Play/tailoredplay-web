"use client";

import { Check, Choice, Count, Text } from "@/components/admin/fields";
import { CHAT_LIMITS, CHAT_MOMENTS } from "@/lib/game-sheet";
import { ChatRule } from "@/types/database";

/** How much players may talk, moment by moment. */
export function ChatRulesEditor({
  rules,
  needsMute,
  onRules,
  onMute,
}: {
  rules: ChatRule[];
  needsMute: boolean;
  onRules: (rules: ChatRule[]) => void;
  onMute: (needsMute: boolean) => void;
}) {
  const change = (index: number, update: Partial<ChatRule>) =>
    onRules(
      rules.map((rule, i) => {
        if (i !== index) return rule;
        // Parts that no longer apply must not stay behind
        const { event = "", words = 1, ...next } = { ...rule, ...update };
        return {
          ...next,
          ...(next.moment === "event" && { event }),
          ...(next.limit === "words" && { words }),
        };
      })
    );
  const add = () => {
    const free = (["game", "tutorial", "after_tutorial"] as const).find(
      (moment) => !rules.some((rule) => rule.moment === moment)
    );
    onRules([...rules, { moment: free ?? "event", ...(!free && { event: "" }), limit: "free" }]);
  };

  return (
    <section className="card space-y-4">
      <h3 className="text-xl">Talking</h3>
      <Check label="Players must mute their call" checked={needsMute} onChange={onMute} />
      <p className="text-ink-soft">
        Each rule holds until the next moment that has one. Players do not see these rules yet.
      </p>
      <ol className="space-y-3">
        {rules.map((rule, i) => (
          <li key={i} className="rounded-2xl bg-mist p-4">
            <fieldset className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
              <legend className="sr-only">Chat rule {i + 1}</legend>
              <Choice label="When" value={rule.moment} options={CHAT_MOMENTS} onChange={(moment) => change(i, { moment })} />
              {rule.moment === "event" && (
                <Text
                  label="Name the game announces"
                  required
                  maxLength={40}
                  pattern="[a-z0-9]+([\-_][a-z0-9]+)*"
                  title="Small letters, numbers and hyphens, like final-round"
                  value={rule.event ?? ""}
                  onChange={(event) => change(i, { event })}
                />
              )}
              <Choice label="Rule" value={rule.limit} options={CHAT_LIMITS} onChange={(limit) => change(i, { limit })} />
              {rule.limit === "words" && (
                <Count label="Words each" min={1} max={100} value={rule.words ?? 1} onChange={(words) => change(i, { words })} />
              )}
              <div className="grid gap-x-4 gap-y-2 sm:col-span-2 sm:grid-cols-2 lg:col-span-4">
                <Text
                  label={rule.limit === "custom" ? "Your rule" : "Note for players (optional)"}
                  required={rule.limit === "custom"}
                  maxLength={200}
                  value={rule.note ?? ""}
                  onChange={(note) => change(i, { note })}
                />
                <Text
                  label={rule.limit === "custom" ? "Your rule (Spanish)" : "Note (Spanish)"}
                  maxLength={200}
                  value={rule.note_es ?? ""}
                  onChange={(note_es) => change(i, { note_es })}
                />
              </div>
            </fieldset>
            <button
              type="button"
              onClick={() => onRules(rules.filter((_, j) => j !== i))}
              className="min-h-11 font-semibold text-alert underline"
            >
              Remove<span className="sr-only"> chat rule {i + 1}</span>
            </button>
          </li>
        ))}
      </ol>
      <button type="button" onClick={add} disabled={rules.length >= 12} className="btn btn-small">
        Add a chat rule
      </button>
    </section>
  );
}
