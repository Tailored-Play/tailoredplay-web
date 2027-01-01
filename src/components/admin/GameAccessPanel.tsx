"use client";

import { useEffect, useState } from "react";
import { giveGame, listGameAccess, takeGameBack } from "@/lib/game-access";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { getGames } from "@/lib/store/platform-store";
import type { Game, GameAccess } from "@/types/database";

const gameState = (game: Game) =>
  !game.is_published ? "hidden" : game.coming_soon ? "coming soon" : "open to everyone";

const personName = ({ username, email }: GameAccess) =>
  username && email ? `${username}, ${email}` : (username ?? email ?? "");

/** Links a game to a person, who can then host it before it opens. */
export function GameAccessPanel() {
  const isOnline = isSupabaseConfigured();
  const [games, setGames] = useState<Game[]>([]);
  const [access, setAccess] = useState<GameAccess[] | null>(null);
  const [who, setWho] = useState("");
  const [gameId, setGameId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = () =>
    Promise.all([getGames(true), listGameAccess()]).then(([nextGames, nextAccess]) => {
      setGames(nextGames);
      setAccess(nextAccess);
    });

  useEffect(() => {
    if (isOnline) load().catch((e: Error) => setMessage(e.message));
  }, [isOnline]);

  // A game that waits to open is the one to give
  const game = games.find((g) => g.id === gameId) ?? games.find((g) => gameState(g) !== "open to everyone") ?? games[0];

  const act = async (action: () => Promise<string>) => {
    setIsBusy(true);
    try {
      const done = await action();
      await load();
      setMessage(done);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setIsBusy(false);
    }
  };

  if (!isOnline) {
    return <p className="card">Giving games needs the online database. Connect Supabase to use it.</p>;
  }

  return (
    <div className="space-y-6">
      {message && (
        <p role="status" className="rounded-2xl bg-sun px-4 py-3 font-semibold">
          {message}
        </p>
      )}

      <section className="card">
        <h2 className="text-2xl">Give a game to someone</h2>
        <p className="mt-2 text-ink-soft">
          They can host it while it is hidden or coming soon, and everyone in their party plays along.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!game) return;
            void act(async () => {
              const name = await giveGame(who, game.id);
              setWho("");
              return name
                ? `${name} can now host ${game.title}.`
                : `Nobody has signed in as ${who.trim()} yet. ${game.title} will be there when they do.`;
            });
          }}
          className="mt-4 flex flex-wrap items-end gap-4 font-semibold"
        >
          <label className="min-w-60 flex-1">
            Email or username
            <input required value={who} onChange={(e) => setWho(e.target.value)} autoComplete="off" spellCheck={false} className="field mt-1 font-normal" />
          </label>
          <label className="min-w-60 flex-1">
            Game
            <select required value={game?.id ?? ""} onChange={(e) => setGameId(e.target.value)} className="field mt-1 font-normal">
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({gameState(g)})
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={isBusy || !game} className="btn btn-play">
            Give game
          </button>
        </form>
      </section>

      <section className="card">
        <h2 className="text-2xl">Who has which game</h2>
        {access?.length === 0 && <p className="mt-2 text-ink-soft">Nobody has been given a game yet.</p>}
        {games.map((g) => {
          const people = (access ?? []).filter((a) => a.game_id === g.id);
          return people.length ? (
            <div key={g.id} className="mt-5">
              <h3 className="text-xl">
                {g.title} <span className="text-base font-semibold text-ink-soft">({gameState(g)})</span>
              </h3>
              <ul className="mt-2 space-y-2">
                {people.map((a) => (
                  <li key={a.user_id ?? a.email} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-mist px-4 py-3">
                    <span className="min-w-0 break-words">
                      <strong>{personName(a)}</strong>
                      {!a.user_id && <span className="block text-ink-soft">Waiting for their first sign-in</span>}
                      {a.user_id && !a.email && <span className="block text-ink-soft">Guest, only in that browser</span>}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Take back ${g.title} from ${personName(a)}`}
                      onClick={() =>
                        act(async () => {
                          await takeGameBack(a);
                          return `${personName(a)} can no longer host ${g.title}.`;
                        })
                      }
                      className="btn btn-small"
                    >
                      Take back
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null;
        })}
      </section>
    </div>
  );
}
