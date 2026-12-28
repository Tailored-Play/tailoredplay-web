"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatDate } from "@/lib/i18n";
import {
  cleanupInactiveParties,
  getAllParties,
  updatePartyState,
} from "@/lib/store/platform-store";
import { Party } from "@/types/database";

const SHOWN = 50;
const STATUS: Record<string, string> = {
  lobby: "In the lobby",
  in_game: "Playing",
  leaderboard: "Seeing the standings",
};

/** Recent parties, ad overrides, and manual inactive-party cleanup. */
export function PartiesPanel() {
  const [parties, setParties] = useState<Party[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);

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

  const handleCleanup = async () => {
    setIsCleaning(true);
    setError(null);
    setCleanupNotice(null);
    try {
      const removed = await cleanupInactiveParties();
      setCleanupNotice(
        removed === 0
          ? "No inactive parties needed removal."
          : `Removed ${removed} inactive ${removed === 1 ? "party" : "parties"}.`
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsCleaning(false);
    }
  };

  return (
    <section aria-labelledby="parties-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="parties-title" className="text-3xl">Parties</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Inactive parties are deleted automatically after 1 month (2 months for monthly or frequent payers).
          </p>
        </div>
        <button
          type="button"
          disabled={isCleaning}
          onClick={() => void handleCleanup()}
          className="btn btn-small"
        >
          {isCleaning ? "Cleaning..." : "Delete inactive parties now"}
        </button>
      </div>
      {error && <p role="alert" className="error-text mt-2">{error}</p>}
      {cleanupNotice && <p role="status" className="mt-2 font-semibold text-leaf">{cleanupNotice}</p>}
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
                {party.last_activity_at && (
                  <> · last active {formatDate(party.last_activity_at, "en")}</>
                )}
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
