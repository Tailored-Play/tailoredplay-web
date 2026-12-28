"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatDate } from "@/lib/i18n";
import { getAllParties, updatePartyState } from "@/lib/store/platform-store";
import { Party } from "@/types/database";

const SHOWN = 50;
const STATUS: Record<string, string> = {
  lobby: "In the lobby",
  in_game: "Playing",
  leaderboard: "Seeing the standings",
};

/** Recent parties, and a way to give one of them no ads. */
export function PartiesPanel() {
  const [parties, setParties] = useState<Party[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => setParties(await getAllParties()), []);
  useEffect(() => {
    const timer = setTimeout(() => {
      load().catch((e: Error) => setError(e.message));
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const change = async (party: Party, updates: Partial<Party>) => {
    try {
      setError(null);
      await updatePartyState(party.id, updates);
      await load();
    } catch (err) {
      setError(`Not saved: ${(err as Error).message}`);
    }
  };

  return (
    <section aria-labelledby="parties-title">
      <h2 id="parties-title" className="text-3xl">Parties</h2>
      {error && <p role="alert" className="error-text mt-2">{error}</p>}
      {parties?.length === 0 && <p className="card mt-4">Nobody has hosted a party yet.</p>}
      <ul className="mt-4 divide-y-2 divide-line rounded-3xl bg-surface px-5">
        {parties?.slice(0, SHOWN).map((party) => (
          <li key={party.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
            <span className="min-w-56 flex-1">
              <Link href={`/party/${party.invite_code}`} className="link text-lg">
                {party.invite_code}
              </Link>
              <span className="block text-ink-soft">
                {STATUS[party.status] ?? party.status}, {formatDate(party.created_at, "en")}
              </span>
            </span>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(party.ad_free_override)}
                onChange={(e) => change(party, { ad_free_override: e.target.checked })}
                className="h-6 w-6 accent-play"
              />
              No ads
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(party.rewarded_ad_free_override)}
                onChange={(e) => change(party, { rewarded_ad_free_override: e.target.checked })}
                className="h-6 w-6 accent-play"
              />
              Rewards without ads
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
