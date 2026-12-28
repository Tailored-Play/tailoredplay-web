"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileButton, Status } from "@/components/admin/fields";
import { GameForm, OpenGame } from "@/components/admin/GameForm";
import { GamePicture } from "@/components/games/GameCard";
import { discardDraft, getDrafts } from "@/lib/game-admin";
import { applyFields, checkGame, GameFields, missingParts, NEW_GAME, readSheet, toSheet } from "@/lib/game-sheet";
import { deleteGame, getGames, getTags } from "@/lib/store/platform-store";
import { readGamePack } from "@/lib/unity-zip";
import { shrinkImage, uploadImage } from "@/lib/upload";
import { Game, GameDraft, GameTag } from "@/types/database";

type State = "published" | "coming_soon" | "hidden";
const STATES: Record<State, string> = { published: "Published", coming_soon: "Coming soon", hidden: "Hidden" };
const stateOf = (game: Game): State =>
  !game.is_published ? "hidden" : game.coming_soon ? "coming_soon" : "published";

/** Accents and capitals do not matter in a search. */
const simple = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function download(game: Game) {
  const file = new Blob([JSON.stringify(toSheet(game), null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `${game.slug}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** The list of games, the drafts of agents and the way in for new packs. */
export function GamesPanel() {
  const [games, setGames] = useState<Game[]>([]);
  const [tags, setTags] = useState<GameTag[]>([]);
  const [drafts, setDrafts] = useState<GameDraft[]>([]);
  const [open, setOpen] = useState<(OpenGame & { from?: GameDraft }) | null>(null);
  const [search, setSearch] = useState("");
  const [state, setState] = useState<State | "all">("all");
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextGames, nextTags, nextDrafts] = await Promise.all([getGames(true), getTags(), getDrafts()]);
    setGames(nextGames);
    setTags(nextTags);
    setDrafts(nextDrafts);
    return { games: nextGames, tags: nextTags };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      load().catch((e: Error) => setMessage(e.message));
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const say = (text: string | null, list: string[] = []) => {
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
  const show = (next: OpenGame & { from?: GameDraft }) => {
    say(null);
    setOpen(next);
    window.scrollTo(0, 0);
  };

  const handlePack = ([file]: File[]) =>
    void run(async () => {
      say("Reading the pack...");
      const pack = await readGamePack(file);
      // The newest games and tags, in case another tab or an agent changed them
      const now = await load();
      if (pack.sheet === undefined && !pack.problems.length) {
        return say("This pack has no game.json. To change only the Unity build, edit the game and choose the zip there.");
      }
      const { fields, files, problems: mistakes } = pack.sheet !== undefined
        ? readSheet(pack.sheet, now.tags.map((tag) => tag.slug))
        : { fields: {}, files: {}, problems: [] };
      const all = [...pack.problems, ...mistakes];

      const pictures = new Map<string, Blob>();
      for (const name of [files.cover, ...(files.pictures ?? [])]) {
        if (!name || /^(https:\/)?\//.test(name)) continue;
        const picture = await pack.picture(name);
        if (!picture) all.push(`${name} is not in the pack`);
        else {
          await shrinkImage(picture).then(
            (blob) => pictures.set(name, blob),
            (err: Error) => all.push(err.message)
          );
        }
      }
      const live = now.games.find((g) => g.slug === fields.slug) ?? null;
      if (!all.length) all.push(...checkGame(applyFields<GameFields>(live ?? NEW_GAME, fields)));
      if (all.length) return say(`${file.name} has mistakes, so nothing was loaded:`, all);

      const slug = fields.slug!;
      const addresses = new Map<string, string>();
      for (const [name, picture] of pictures) {
        say(`Uploading ${name}`);
        addresses.set(name, await uploadImage(slug, picture));
      }
      const addressOf = (name: string) => addresses.get(name) ?? name;
      if (files.cover) fields.thumbnail_url = addressOf(files.cover);
      if (files.pictures) fields.screenshots = files.pictures.map(addressOf);
      show({
        live,
        fields: applyFields<GameFields>(live ?? NEW_GAME, fields),
        build: pack.build,
        source: `Loaded from ${file.name}.`,
        isUnsaved: true,
      });
    }, "Could not load the pack");

  const handleReview = (draft: GameDraft) =>
    void run(async () => {
      const now = await load();
      const live = now.games.find((g) => g.slug === draft.slug) ?? null;
      show({
        live,
        fields: applyFields<GameFields>(live ?? NEW_GAME, draft.fields),
        build: [],
        source: `Prepared by ${draft.author || "an agent"}: ${draft.note || "no note."}`,
        from: draft,
      });
    }, "Could not open the draft");

  const handleDiscard = (draft: GameDraft) => {
    if (!window.confirm(`Discard the draft of ${draft.slug}? The game itself does not change.`)) return;
    void run(async () => {
      await discardDraft(draft);
      await load();
      say("The draft was discarded.");
    }, "The draft was not discarded");
  };

  const handleSaved = async (title: string) => {
    if (open?.from) await discardDraft(open.from);
    await load();
    setOpen(null);
    say(`${title} is saved.`);
    window.scrollTo(0, 0);
  };

  const handleDelete = (game: Game) => {
    if (!window.confirm(`Delete ${game.title} and its scores? This cannot be undone. To hide it, edit it and turn off Published.`)) {
      return;
    }
    void run(async () => {
      await deleteGame(game.id);
      await load();
      say(`${game.title} was deleted.`);
    }, "The game was not deleted");
  };

  if (open) {
    return <GameForm game={open} tags={tags} onTags={setTags} onClose={() => setOpen(null)} onSaved={handleSaved} />;
  }

  const tagName = new Map(tags.map((tag) => [tag.slug, `${tag.name} ${tag.name_es}`]));
  const shown = games.filter(
    (game) =>
      (state === "all" || stateOf(game) === state) &&
      simple(`${game.title} ${game.slug} ${game.tags.map((slug) => tagName.get(slug)).join(" ")}`).includes(
        simple(search.trim())
      )
  );

  return (
    <div className="space-y-5">
      <Status message={message} problems={problems} />

      <div className="flex flex-wrap items-center gap-4">
        <FileButton label="Load a game pack" accept=".zip,.json" disabled={isBusy} className="btn-play" onFiles={handlePack} />
        <button type="button" onClick={() => show({ live: null, fields: NEW_GAME, build: [] })} className="btn">
          Add a game by hand
        </button>
        <p className="min-w-60 flex-1 text-ink-soft">
          A pack is a zip with a game.json, its pictures and the Unity build. A game.json alone also works.
        </p>
      </div>

      {drafts.length > 0 && (
        <section aria-labelledby="drafts-title" className="card">
          <h2 id="drafts-title" className="text-xl">
            Prepared by agents, waiting for you
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {drafts.map((draft) => (
              <li key={draft.slug} className="flex flex-wrap items-center gap-x-4 py-2">
                <div className="min-w-60 flex-1">
                  <p className="font-semibold">
                    {draft.fields.title ?? games.find((g) => g.slug === draft.slug)?.title ?? draft.slug}
                    {games.some((g) => g.slug === draft.slug) ? ", changes" : ", new game"}
                  </p>
                  <p className="break-words text-ink-soft">
                    {draft.author || "An agent"}, {new Date(draft.created_at).toLocaleString("en-GB")}. {draft.note}
                  </p>
                </div>
                <button type="button" onClick={() => handleReview(draft)} className="btn btn-sun btn-small">
                  Review<span className="sr-only"> {draft.slug}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDiscard(draft)}
                  className="min-h-11 px-2 font-semibold text-alert underline"
                >
                  Discard<span className="sr-only"> the draft of {draft.slug}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="field-label mb-0 min-w-60 flex-1">
          Search by name or tag
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field mt-1 font-normal"
          />
        </label>
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {(["all", ...Object.keys(STATES)] as Array<State | "all">).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={state === id}
              onClick={() => setState(id)}
              className={`btn btn-small ${state === id ? "btn-ink" : ""}`}
            >
              {id === "all" ? "All" : STATES[id]}{" "}
              {id === "all" ? games.length : games.filter((g) => stateOf(g) === id).length}
            </button>
          ))}
        </div>
      </div>

      <ul className="space-y-3">
        {shown.map((game) => {
          const missing = missingParts(game);
          return (
            <li key={game.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-surface p-3">
              <GamePicture src={game.thumbnail_url} accent={game.accent_color} className="h-16 w-28 rounded-xl" />
              <div className="min-w-60 flex-1">
                <h2 className="text-xl">{game.title}</h2>
                <p className="text-ink-soft">
                  {STATES[stateOf(game)]}, {game.min_players} to {game.max_players} players
                </p>
                {missing.needed.length > 0 && (
                  <p className="font-semibold text-alert">Needs {missing.needed.join(", ")}</p>
                )}
                {missing.nice.length > 0 && <p className="text-ink-soft">Better with {missing.nice.join(", ")}</p>}
              </div>
              {game.is_published && (
                <Link href={`/games/${game.slug}`} className="link inline-flex min-h-11 items-center">
                  See its page
                </Link>
              )}
              <button type="button" onClick={() => download(game)} className="link min-h-11">
                Download its sheet<span className="sr-only">: {game.title}</span>
              </button>
              <button
                type="button"
                onClick={() => show({ live: game, fields: game, build: [] })}
                className="btn btn-sun btn-small"
              >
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
          );
        })}
      </ul>
      {shown.length === 0 && <p className="card">{games.length ? "No game matches." : "No games yet."}</p>}
    </div>
  );
}
