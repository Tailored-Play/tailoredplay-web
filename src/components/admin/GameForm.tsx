"use client";

import React, { useState } from "react";
import { ChatRulesEditor } from "@/components/admin/ChatRulesEditor";
import { Check, Choice, Count, FileButton, Status, Text } from "@/components/admin/fields";
import { TagPicker } from "@/components/admin/TagPicker";
import { GamePicture } from "@/components/games/GameCard";
import {
  applyFields,
  changedFields,
  CHAT_LIMITS,
  CHAT_MOMENTS,
  checkGame,
  GameFields,
  missingParts,
  NEW_GAME,
  onlyChanges,
  toSlug,
} from "@/lib/game-sheet";
import { getGames, getTags, saveGame } from "@/lib/store/platform-store";
import { findUnityBuild, readGamePack, UnityBuildFile } from "@/lib/unity-zip";
import { newVersion, shrinkImage, uploadGameFile, uploadImage } from "@/lib/upload";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { ChatRule, Game, GameTag } from "@/types/database";

const FIELD_NAMES: Record<keyof GameFields, string> = {
  slug: "Address on the site",
  title: "Name",
  tagline: "One line about it",
  description: "Description",
  how_to_play: "How to play",
  translations: "Spanish texts",
  accent_color: "Colour",
  thumbnail_url: "Cover",
  screenshots: "Pictures",
  min_players: "Fewest players",
  max_players: "Most players",
  even_players: "Even number of players",
  ideal_duration_mins: "Minutes",
  min_age: "Youngest age allowed",
  experience: "Experience needed",
  play_style: "Against or together",
  best_age_from: "Best from this age",
  best_age_to: "Best up to this age",
  needs_mute: "Mute the call",
  chat_rules: "Chat rules",
  tags: "Tags",
  sync_type: "How people play",
  ads_mode: "Ads",
  r2_base_url: "Unity build",
  build_file_prefix: "Build file name",
  coming_soon: "Coming soon",
  sort_order: "Place in the list",
};

const EXPERIENCE = { "1": "Never played games before", "2": "Played a few games", "3": "Play often" };
const PLAY_STYLES = {
  competitive: "Everyone for themselves",
  cooperative: "All together against the game",
  teams: "In teams",
};
const SYNC_TYPES = {
  multiplayer_ngo: "All in the same match",
  synced_singleplayer: "Each on their own, at the same time",
};
const ADS_MODES = {
  inherit: "Follow the site and the host's pass",
  force_off: "Never",
  force_on: "Always, even with a pass",
};

const showRule = (rule: ChatRule) =>
  `${rule.moment === "event" ? `When the game announces ${rule.event}` : CHAT_MOMENTS[rule.moment]}: ${
    rule.limit === "words" ? `${rule.words} words each` : CHAT_LIMITS[rule.limit]
  }${rule.note ? ` (${rule.note})` : ""}`;

function showValue(key: keyof GameFields, game: GameFields, tags: GameTag[]): string {
  if (key === "experience") return EXPERIENCE[String(game.experience) as "1" | "2" | "3"];
  if (key === "play_style") return PLAY_STYLES[game.play_style];
  if (key === "sync_type") return SYNC_TYPES[game.sync_type];
  if (key === "ads_mode") return ADS_MODES[game.ads_mode];
  if (key === "tags") {
    return game.tags.map((slug) => tags.find((tag) => tag.slug === slug)?.name ?? slug).join("\n") || "None";
  }
  if (key === "chat_rules") return game.chat_rules.map(showRule).join("\n") || "None";
  if (key === "translations") return Object.values(game.translations.es ?? {}).filter(Boolean).join("\n") || "None";
  const value = game[key];
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join("\n") || "None";
  return String(value) || "None";
}

/** Pictures are compared by looking at them, not by their address. */
function Value({ field, game, tags }: { field: keyof GameFields; game: GameFields; tags: GameTag[] }) {
  const pictures = field === "thumbnail_url" ? [game.thumbnail_url].filter(Boolean) : field === "screenshots" ? game.screenshots : [];
  if (!pictures.length) return showValue(field, game, tags);
  return (
    <span className="flex flex-wrap gap-2">
      {pictures.map((src, i) => (
        <GamePicture key={src} src={src} accent={game.accent_color} alt={`${FIELD_NAMES[field]} ${i + 1}`} className="h-20 w-36 rounded-xl border border-line" />
      ))}
    </span>
  );
}

export interface OpenGame {
  /** The game as it is on the site, or null for a new one. */
  live: Game | null;
  fields: GameFields;
  build: UnityBuildFile[];
  /** Says where the values came from. Shows what they change. */
  source?: string;
  /** These values are nowhere else yet, so closing the form loses them. */
  isUnsaved?: boolean;
}

/** Whether the page of the game will find a build there. */
const hasBuild = (game: GameFields) =>
  fetch(`${game.r2_base_url.replace(/\/$/, "")}/${game.build_file_prefix}.loader.js`, { cache: "no-store" }).then(
    (response) => response.ok && !response.headers.get("content-type")?.startsWith("text/html"),
    () => false
  );

const isUnknownNumber = (value: unknown) => typeof value === "number" && Number.isNaN(value);

/** Everything about a game: texts in both languages, tags, rules, pictures and the Unity build. */
export function GameForm({
  game,
  tags,
  onTags,
  onClose,
  onSaved,
}: {
  game: OpenGame;
  tags: GameTag[];
  onTags: (tags: GameTag[]) => void;
  onClose: () => void;
  onSaved: (title: string) => Promise<void>;
}) {
  const { live } = game;
  const [draft, setDraft] = useState(game.fields);
  const [isPublished, setIsPublished] = useState(live?.is_published ?? false);
  const [build, setBuild] = useState(game.build);
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const isDirty =
    game.isUnsaved ||
    build !== game.build ||
    changedFields(game.fields, draft).length > 0 ||
    isPublished !== (live?.is_published ?? false);
  useUnsavedGuard(
    isBusy
      ? "This game is still being saved, and leaving does not stop it. Leave anyway?"
      : isDirty
        ? "Leave without saving? What you changed here will be lost."
        : null
  );

  const change = (update: Partial<GameFields>) => setDraft((prev) => ({ ...prev, ...update }));
  const spanish = draft.translations.es ?? {};
  const changeSpanish = (update: typeof spanish) =>
    setDraft((prev) => ({ ...prev, translations: { es: { ...prev.translations.es, ...update } } }));

  const say = (text: string, list: string[] = []) => {
    setMessage(text);
    setProblems(list);
  };
  const run = async (action: () => Promise<void>, failure: string) => {
    setIsBusy(true);
    try {
      await action();
    } catch (err) {
      console.error("[admin]", err);
      say(`${failure}: ${(err as Error).message}`);
    }
    setIsBusy(false);
  };

  const handleZip = ([file]: File[]) =>
    void run(async () => {
      const pack = await readGamePack(file);
      const mistakes = findUnityBuild(pack.build.map((f) => f.targetFileName)).problems;
      if (!pack.build.length || mistakes.length) return say("This zip has no complete Unity web build.", mistakes);
      setBuild(pack.build);
      say(`Found ${pack.build.length} game files. Save the game to upload them.`);
    }, "Could not read the zip");

  const handleImages = (files: File[], isCover: boolean) => {
    if (!draft.slug) return say("Write the game's name first.");
    void run(async () => {
      const urls: string[] = [];
      for (const file of files) urls.push(await uploadImage(draft.slug, await shrinkImage(file)));
      if (isCover) change({ thumbnail_url: urls[0] });
      else setDraft((prev) => ({ ...prev, screenshots: [...prev.screenshots, ...urls].slice(0, 12) }));
      say("Picture uploaded. Save the game to keep it.");
    }, "The picture was not uploaded");
  };

  const missing = missingParts({ ...draft, r2_base_url: draft.r2_base_url || (build.length ? "waiting" : "") });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const next: GameFields = { ...draft, title: draft.title.trim() };
    if (isPublished && missing.needed.length) {
      return say("A published game cannot miss anything it needs. Add this, or turn off Published:", missing.needed);
    }
    void run(async () => {
      // Tags may have changed in another tab
      const tagsNow = await getTags();
      onTags(tagsNow);
      const mistakes = checkGame(next, tagsNow.map((tag) => tag.slug));
      if (mistakes.length) return say("The game was not saved. It has mistakes:", mistakes);
      const isPlayable =
        live?.is_published &&
        !live.coming_soon &&
        live.r2_base_url === next.r2_base_url &&
        live.build_file_prefix === next.build_file_prefix;
      if (isPublished && !next.coming_soon && !isPlayable && !build.length && !(await hasBuild(next))) {
        return say("The game was not saved: there is no Unity build at the address below. Choose the zip instead.");
      }
      if (build.length) {
        const version = newVersion();
        for (const [i, file] of build.entries()) {
          say(`Uploading ${i + 1} of ${build.length}: ${file.targetFileName}`);
          next.r2_base_url = await uploadGameFile(next.slug, version, file);
        }
        next.build_file_prefix = "Build";
      }
      // Only what changed is sent, so nothing else on the site can be undone by this form
      const changes: Partial<GameFields> = Object.fromEntries(
        (live ? changedFields(live, next) : (Object.keys(NEW_GAME) as Array<keyof GameFields>))
          .filter((key) => live || key !== "tags" || next.tags.length)
          .map((key) => [key, next[key]])
      );
      if (live && changes.translations) {
        // All Spanish texts share one column: keep those that changed elsewhere meanwhile
        const now = (await getGames(true)).find((g) => g.id === live.id) ?? live;
        const mine = onlyChanges(live, { translations: next.translations });
        changes.translations = applyFields<GameFields>(now, mine).translations;
      }
      await saveGame({
        ...changes,
        ...(live && { id: live.id }),
        ...(live?.is_published !== isPublished && { is_published: isPublished }),
        ...(!live && { title: next.title, slug: next.slug }),
      } as Parameters<typeof saveGame>[0]);
      await onSaved(next.title);
    }, "The game was not saved");
  };

  const before = live ?? NEW_GAME;
  const changes = game.source ? changedFields(before, draft) : [];
  const status = <Status message={message} problems={problems} />;
  const count = (key: { [K in keyof GameFields]: GameFields[K] extends number ? K : never }[keyof GameFields]) => ({
    value: draft[key],
    onChange: (value: number) => change({ [key]: value }),
  });

  return (
    <form
      onSubmit={handleSave}
      // Enter in a text would save a published game half written
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "file") e.preventDefault();
      }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl">{live ? `Edit ${live.title}` : "New game"}</h2>
        <button type="button" data-leaves onClick={onClose} className="btn btn-small">
          Back to the list
        </button>
      </div>

      {game.source && (
        <section aria-labelledby="changes-title" className="card">
          <h3 id="changes-title" className="text-xl">
            {live ? "What would change" : "What it fills in"}
          </h3>
          <p className="mt-1 break-words">{game.source}</p>
          <p className="text-ink-soft">Nothing is saved yet.</p>
          {changes.length === 0 && build.length === 0 && <p className="mt-3 font-semibold">Nothing changes.</p>}
          {build.length > 0 && <p className="mt-3 font-semibold">A new Unity build, uploaded when you save.</p>}
          {live && changes.length > 0 && (
            <div className="mt-3 max-h-96 overflow-auto" tabIndex={0} role="region" aria-labelledby="changes-title">
              <table className="w-full min-w-xl text-left align-top">
                <thead>
                  <tr>
                    <th scope="col" className="p-2">Part</th>
                    <th scope="col" className="p-2">Now</th>
                    <th scope="col" className="p-2">After saving</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((key) => (
                    <tr key={key} className="border-t border-line align-top">
                      <th scope="row" className="p-2 font-semibold">{FIELD_NAMES[key]}</th>
                      <td className="whitespace-pre-line break-words p-2 text-ink-soft"><Value field={key} game={before} tags={tags} /></td>
                      <td className="whitespace-pre-line break-words p-2"><Value field={key} game={draft} tags={tags} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!live && changes.length > 0 && (
            <p className="mt-3">{changes.map((key) => FIELD_NAMES[key]).join(", ")}</p>
          )}
        </section>
      )}

      <section className="card grid gap-4 sm:grid-cols-2">
        <Text
          label="Name"
          required
          maxLength={80}
          value={draft.title}
          onChange={(title) => change(live ? { title } : { title, slug: toSlug(title).slice(0, 64) })}
        />
        <Text
          label="Address on the site"
          required
          pattern="[a-z0-9\-]{1,64}"
          title="Small letters, numbers and hyphens"
          value={draft.slug}
          onChange={(slug) => change({ slug })}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4">
          <h3 className="text-xl">English</h3>
          <Text label="One line about it" maxLength={160} value={draft.tagline} onChange={(tagline) => change({ tagline })} />
          <Text label="Description" rows={4} maxLength={2000} value={draft.description} onChange={(description) => change({ description })} />
          <Text label="How to play, one step per line" rows={5} maxLength={3000} value={draft.how_to_play} onChange={(how_to_play) => change({ how_to_play })} />
        </section>
        <section className="card space-y-4">
          <h3 className="text-xl">Spanish</h3>
          <Text label="One line about it (Spanish)" maxLength={160} value={spanish.tagline ?? ""} onChange={(tagline) => changeSpanish({ tagline })} />
          <Text label="Description (Spanish)" rows={4} maxLength={2000} value={spanish.description ?? ""} onChange={(description) => changeSpanish({ description })} />
          <Text label="How to play, one step per line (Spanish)" rows={5} maxLength={3000} value={spanish.how_to_play ?? ""} onChange={(how_to_play) => changeSpanish({ how_to_play })} />
        </section>
      </div>

      <TagPicker tags={tags} chosen={draft.tags} onChange={(next) => change({ tags: next })} />

      <section className="card space-y-4">
        <h3 className="text-xl">Pictures</h3>
        <div className="flex flex-wrap items-end gap-4">
          <GamePicture src={draft.thumbnail_url} accent={draft.accent_color} className="h-28 w-48 rounded-xl" />
          <FileButton label="Choose the cover" accept="image/*" disabled={isBusy} onFiles={(files) => handleImages(files, true)} />
          <label className="field-label mb-0">
            Colour
            <input
              type="color"
              value={draft.accent_color}
              onChange={(e) => change({ accent_color: e.target.value })}
              className="mt-1 block h-11 w-20"
            />
          </label>
        </div>
        <ul className="flex flex-wrap gap-3">
          {draft.screenshots.map((src, i) => (
            <li key={src}>
              <GamePicture src={src} accent={draft.accent_color} className="h-20 w-36 rounded-xl" />
              <button
                type="button"
                onClick={() => change({ screenshots: draft.screenshots.filter((s) => s !== src) })}
                className="min-h-11 text-sm font-semibold text-alert underline"
              >
                Remove<span className="sr-only"> picture {i + 1}</span>
              </button>
            </li>
          ))}
        </ul>
        <FileButton
          label="Add pictures for its page"
          accept="image/*"
          multiple
          disabled={isBusy || draft.screenshots.length >= 12}
          onFiles={(files) => handleImages(files, false)}
        />
      </section>

      <section className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <h3 className="text-xl sm:col-span-2 lg:col-span-4">Who it is for</h3>
        <Count label="Fewest players" min={2} max={100} {...count("min_players")} />
        <Count label="Most players" min={isUnknownNumber(draft.min_players) ? 2 : draft.min_players} max={100} {...count("max_players")} />
        <Count label="Minutes" min={1} max={600} {...count("ideal_duration_mins")} />
        <Count label="Youngest age allowed" min={3} max={18} {...count("min_age")} />
        <Count label="Best from this age" min={3} max={99} {...count("best_age_from")} />
        <Count label="Best up to this age (99 for everyone)" min={3} max={99} {...count("best_age_to")} />
        <Choice
          label="Needs players who"
          value={String(draft.experience) as "1" | "2" | "3"}
          options={EXPERIENCE}
          onChange={(experience) => change({ experience: Number(experience) })}
        />
        <Choice
          label="Against or together"
          value={draft.play_style}
          options={PLAY_STYLES}
          onChange={(play_style) => change({ play_style })}
        />
        <div className="sm:col-span-2 lg:col-span-4">
          <Check
            label="Only for an even number of players (pairs or two equal teams)"
            checked={draft.even_players}
            onChange={(even_players) => change({ even_players })}
          />
        </div>
      </section>

      <ChatRulesEditor
        rules={draft.chat_rules}
        needsMute={draft.needs_mute}
        onRules={(chat_rules) => change({ chat_rules })}
        onMute={(needs_mute) => change({ needs_mute })}
      />

      <section className="card space-y-4">
        <h3 className="text-xl">Unity build and site</h3>
        <FileButton label="Choose the zip with the web build" accept=".zip" disabled={isBusy} onFiles={handleZip} />
        {build.length > 0 && (
          <ul>
            {build.map((f) => (
              <li key={f.targetFileName}>
                {f.targetFileName}, {(f.blob.size / 1024 / 1024).toFixed(1)} MB
              </li>
            ))}
          </ul>
        )}
        <Text
          label="Where the build is (filled in by the upload)"
          value={draft.r2_base_url}
          onChange={(r2_base_url) => change({ r2_base_url })}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Choice
            label="How people play"
            value={draft.sync_type}
            options={SYNC_TYPES}
            onChange={(sync_type) => change({ sync_type })}
          />
          <Choice
            label="Ads in this game"
            value={draft.ads_mode}
            options={ADS_MODES}
            onChange={(ads_mode) => change({ ads_mode })}
          />
          <Count label="Place in the list (low goes first)" min={0} max={100000} {...count("sort_order")} />
        </div>
      </section>

      <section className="card space-y-3">
        {missing.needed.length > 0 && (
          <p className="font-semibold">To be published it needs: {missing.needed.join(", ")}.</p>
        )}
        {missing.nice.length > 0 && <p className="text-ink-soft">Better with: {missing.nice.join(", ")}.</p>}
        {missing.needed.length + missing.nice.length === 0 && <p className="font-semibold">Nothing is missing.</p>}
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <Check label="Published" checked={isPublished} onChange={setIsPublished} />
          <Check
            label="Coming soon (listed, but nobody can start it)"
            checked={draft.coming_soon}
            onChange={(coming_soon) => change({ coming_soon })}
          />
          <button type="submit" disabled={isBusy} className="btn btn-play btn-big ml-auto">
            {isBusy ? "Working..." : "Save game"}
          </button>
        </div>
      </section>
      {status}
    </form>
  );
}
