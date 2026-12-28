"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { GamePicture } from "@/components/games/GameCard";
import { deleteGame, getGames, saveGame } from "@/lib/store/platform-store";
import { readUnityZip, UnityBuildFile } from "@/lib/unity-zip";
import { newVersion, uploadGameFile, uploadImage } from "@/lib/upload";
import { AdsMode, Game, GameSyncType, PlayStyle } from "@/types/database";

const NEW_GAME = {
  title: "",
  slug: "",
  tagline: "",
  description: "",
  how_to_play: "",
  translations: {} as Game["translations"],
  accent_color: "#2450f0",
  thumbnail_url: "",
  screenshots: [] as string[],
  min_players: 2,
  max_players: 8,
  ideal_duration_mins: 15,
  min_age: 10,
  experience: 1,
  play_style: "competitive" as PlayStyle,
  best_age_from: 10,
  best_age_to: 99,
  needs_mute: false,
  sync_type: "multiplayer_ngo" as GameSyncType,
  ads_mode: "inherit" as AdsMode,
  r2_base_url: "",
  build_file_prefix: "Build",
  is_published: false,
  coming_soon: false,
  sort_order: 100,
};
type Draft = typeof NEW_GAME & { id?: string };

const toDraft = (game: Game): Draft => {
  // Keep only what the form edits, so saving never sends other columns
  const draft: Draft = { ...NEW_GAME, id: game.id };
  for (const key of Object.keys(NEW_GAME) as Array<keyof typeof NEW_GAME>) {
    Object.assign(draft, { [key]: game[key] });
  }
  return draft;
};

const toSlug = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Everything about a game: texts in both languages, pictures and the Unity build. */
export function GamesPanel() {
  const [games, setGames] = useState<Game[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [build, setBuild] = useState<UnityBuildFile[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => setGames(await getGames(true)), []);
  useEffect(() => {
    const timer = setTimeout(() => {
      load().catch((e: Error) => setMessage(e.message));
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const change = (update: Partial<Draft>) =>
    setDraft((prev) => (prev ? { ...prev, ...update } : prev));
  const changeSpanish = (update: Partial<NonNullable<Game["translations"]["es"]>>) =>
    setDraft((prev) =>
      prev
        ? { ...prev, translations: { ...prev.translations, es: { ...prev.translations.es, ...update } } }
        : prev
    );
  const open = (next: Draft | null) => {
    setDraft(next);
    setBuild([]);
    setMessage(null);
  };

  const run = async (action: () => Promise<string>, failure: string) => {
    setIsBusy(true);
    try {
      setMessage(await action());
    } catch (err) {
      console.error("[admin]", err);
      setMessage(`${failure}: ${(err as Error).message}`);
    }
    setIsBusy(false);
  };

  const handleZip = (file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      const files = await readUnityZip(file);
      setBuild(files);
      return files.length
        ? `Found ${files.length} game files. Save the game to upload them.`
        : "This zip has no Unity web build.";
    }, "Could not read the zip");
  };

  const handleImages = (files: FileList | null, isCover: boolean) => {
    if (!draft || !files?.length) return;
    if (!draft.slug) {
      setMessage("Write the game's name first.");
      return;
    }
    void run(async () => {
      const urls: string[] = [];
      for (const file of files) urls.push(await uploadImage(draft.slug, file));
      if (isCover) change({ thumbnail_url: urls[0] });
      else change({ screenshots: [...draft.screenshots, ...urls] });
      return "Picture uploaded. Save the game to keep it.";
    }, "The picture was not uploaded");
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    void run(async () => {
      let baseUrl = draft.r2_base_url.trim() || `/builds/${draft.slug}`;
      const version = newVersion();
      for (const [i, file] of build.entries()) {
        setMessage(`Uploading ${i + 1} of ${build.length}: ${file.targetFileName}`);
        baseUrl = await uploadGameFile(draft.slug, version, file);
      }
      await saveGame({
        ...draft,
        title: draft.title.trim(),
        r2_base_url: baseUrl,
        ...(build.length > 0 && { build_file_prefix: "Build" }),
      });
      await load();
      setDraft(null);
      setBuild([]);
      return `${draft.title.trim()} is saved.`;
    }, "The game was not saved");
  };

  const handleDelete = (game: Game) => {
    if (!window.confirm(`Delete ${game.title} and its scores? This cannot be undone. To hide it, edit it and turn off Published.`)) {
      return;
    }
    void run(async () => {
      await deleteGame(game.id);
      await load();
      return `${game.title} was deleted.`;
    }, "The game was not deleted");
  };

  const status = message && (
    <p role="status" className="rounded-2xl bg-sun px-4 py-3 font-semibold">
      {message}
    </p>
  );

  if (!draft) {
    return (
      <div className="space-y-5">
        {status}
        <button type="button" onClick={() => open(NEW_GAME)} className="btn btn-play">
          Add a game
        </button>
        <ul className="space-y-3">
          {games.map((game) => (
            <li key={game.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-3">
              <GamePicture
                src={game.thumbnail_url}
                accent={game.accent_color}
                className="h-16 w-28 rounded-xl"
              />
              <div className="min-w-48 flex-1">
                <h2 className="text-xl">{game.title}</h2>
                <p className="text-ink-soft">
                  {!game.is_published ? "Hidden" : game.coming_soon ? "Coming soon" : "Published"},{" "}
                  {game.min_players} to {game.max_players} players
                </p>
              </div>
              {game.is_published && (
                <Link href={`/games/${game.slug}`} className="link inline-flex min-h-11 items-center">
                  See its page
                </Link>
              )}
              <button type="button" onClick={() => open(toDraft(game))} className="btn btn-sun btn-small">
                Edit<span className="sr-only"> {game.title}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDelete(game)}
                className="min-h-11 px-2 font-semibold text-alert underline"
              >
                Delete<span className="sr-only"> {game.title}</span>
              </button>
            </li>
          ))}
        </ul>
        {games.length === 0 && <p className="card">No games yet.</p>}
      </div>
    );
  }

  const spanish = draft.translations.es ?? {};
  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl">{draft.id ? `Edit ${draft.title}` : "New game"}</h2>
        <button type="button" onClick={() => open(null)} className="btn btn-small">
          Back to the list
        </button>
      </div>

      <section className="card grid gap-4 sm:grid-cols-2">
        <Text
          label="Name"
          required
          value={draft.title}
          onChange={(title) =>
            change(draft.id ? { title } : { title, slug: toSlug(title) })
          }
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
          <Text label="One line about it" value={draft.tagline} onChange={(tagline) => change({ tagline })} />
          <Text label="Description" rows={4} value={draft.description} onChange={(description) => change({ description })} />
          <Text label="How to play, one step per line" rows={5} value={draft.how_to_play} onChange={(how_to_play) => change({ how_to_play })} />
        </section>
        <section className="card space-y-4">
          <h3 className="text-xl">Spanish</h3>
          <Text label="One line about it (Spanish)" value={spanish.tagline ?? ""} onChange={(tagline) => changeSpanish({ tagline })} />
          <Text label="Description (Spanish)" rows={4} value={spanish.description ?? ""} onChange={(description) => changeSpanish({ description })} />
          <Text label="How to play, one step per line (Spanish)" rows={5} value={spanish.how_to_play ?? ""} onChange={(how_to_play) => changeSpanish({ how_to_play })} />
        </section>
      </div>

      <section className="card space-y-4">
        <h3 className="text-xl">Pictures</h3>
        <div className="flex flex-wrap items-start gap-4">
          <GamePicture src={draft.thumbnail_url} accent={draft.accent_color} className="h-28 w-48 rounded-xl" />
          <label className="field-label">
            Cover
            <input
              type="file"
              accept="image/*"
              disabled={isBusy}
              onChange={(e) => handleImages(e.target.files, true)}
              className="mt-1 block min-h-11 font-normal"
            />
          </label>
          <label className="field-label">
            Colour
            <input
              type="color"
              value={draft.accent_color}
              onChange={(e) => change({ accent_color: e.target.value })}
              className="mt-1 block h-11 w-20"
            />
          </label>
        </div>
        <label className="field-label">
          Pictures for its page
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={isBusy}
            onChange={(e) => handleImages(e.target.files, false)}
            className="mt-1 block min-h-11 font-normal"
          />
        </label>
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
      </section>

      <section className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Count label="Fewest players" min={2} value={draft.min_players} onChange={(min_players) => change({ min_players })} />
        <Count label="Most players" min={draft.min_players} value={draft.max_players} onChange={(max_players) => change({ max_players })} />
        <Count label="Minutes" min={1} value={draft.ideal_duration_mins} onChange={(ideal_duration_mins) => change({ ideal_duration_mins })} />
        <Count label="Place in the list (low goes first)" min={0} value={draft.sort_order} onChange={(sort_order) => change({ sort_order })} />
        <Count label="Youngest age allowed" min={3} max={18} value={draft.min_age} onChange={(min_age) => change({ min_age })} />
        <Count label="Best from this age" min={3} max={draft.best_age_to} value={draft.best_age_from} onChange={(best_age_from) => change({ best_age_from })} />
        <Count label="Best up to this age (99 for everyone)" min={draft.best_age_from} max={99} value={draft.best_age_to} onChange={(best_age_to) => change({ best_age_to })} />
        <label className="field-label">
          Needs players who
          <select
            value={draft.experience}
            onChange={(e) => change({ experience: Number(e.target.value) })}
            className="field mt-1"
          >
            <option value={1}>Never played games before</option>
            <option value={2}>Played a few games</option>
            <option value={3}>Play often</option>
          </select>
        </label>
        <label className="field-label sm:col-span-2">
          Against or together
          <select
            value={draft.play_style}
            onChange={(e) => change({ play_style: e.target.value as PlayStyle })}
            className="field mt-1"
          >
            <option value="competitive">Everyone for themselves</option>
            <option value="cooperative">All together against the game</option>
            <option value="teams">In teams</option>
          </select>
        </label>
        <div className="sm:col-span-2">
          <Check
            label="Players must mute their call"
            checked={draft.needs_mute}
            onChange={(needs_mute) => change({ needs_mute })}
          />
        </div>
        <label className="field-label sm:col-span-2">
          How people play
          <select
            value={draft.sync_type}
            onChange={(e) => change({ sync_type: e.target.value as GameSyncType })}
            className="field mt-1"
          >
            <option value="multiplayer_ngo">All in the same match</option>
            <option value="synced_singleplayer">Each on their own, at the same time</option>
          </select>
        </label>
        <label className="field-label sm:col-span-2">
          Ads in this game
          <select
            value={draft.ads_mode}
            onChange={(e) => change({ ads_mode: e.target.value as AdsMode })}
            className="field mt-1"
          >
            <option value="inherit">Follow the site and the host&apos;s pass</option>
            <option value="force_off">Never</option>
            <option value="force_on">Always, even with a pass</option>
          </select>
        </label>
      </section>

      <section className="card space-y-3">
        <h3 className="text-xl">Unity build</h3>
        <label className="field-label">
          Zip with the web build
          <input
            type="file"
            accept=".zip"
            disabled={isBusy}
            onChange={(e) => handleZip(e.target.files?.[0])}
            className="mt-1 block min-h-11 font-normal"
          />
        </label>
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
      </section>

      <section className="card flex flex-wrap items-center gap-x-8 gap-y-3">
        <Check label="Published" checked={draft.is_published} onChange={(is_published) => change({ is_published })} />
        <Check label="Coming soon (listed, but nobody can start it)" checked={draft.coming_soon} onChange={(coming_soon) => change({ coming_soon })} />
        <button type="submit" disabled={isBusy} className="btn btn-play btn-big ml-auto">
          {isBusy ? "Working..." : "Save game"}
        </button>
      </section>
      {status}
    </form>
  );
}

function Text({
  label,
  value,
  onChange,
  rows,
  ...input
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  required?: boolean;
  pattern?: string;
  title?: string;
}) {
  return (
    <label className="field-label">
      {label}
      {rows ? (
        <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className="field mt-1 font-normal" />
      ) : (
        <input {...input} value={value} onChange={(e) => onChange(e.target.value)} className="field mt-1 font-normal" />
      )}
    </label>
  );
}

function Count({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        type="number"
        required
        min={min}
        max={max}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        className="field mt-1 font-normal"
      />
    </label>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2.5 font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-6 w-6 accent-play"
      />
      {label}
    </label>
  );
}
