"use client";

import React, { useEffect, useState } from "react";
import { useDialog } from "@/lib/use-dialog";
import Link from "next/link";
import { EmailSignIn } from "@/components/account/EmailSignIn";
import { useAuth } from "@/providers/AuthProvider";
import { getUserScoreHistory } from "@/lib/store/platform-store";
import { ScoreEntry } from "@/types/database";
import {
  Crown,
  Dices,
  Gamepad2,
  History,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";

const IS_DEV = process.env.NODE_ENV === "development";

export function Navbar() {
  const {
    profile,
    isLoading,
    isLiveSupabase,
    randomizeIdentity,
    updateUsername,
    signOut,
    toggleAdminRole,
  } = useAuth();

  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [scoreHistory, setScoreHistory] = useState<ScoreEntry[]>([]);
  const [nowMs, setNowMs] = useState<number>(0);

  const profileDialogRef = useDialog<HTMLDivElement>(
    isUpgradeModalOpen && Boolean(profile),
    () => setIsUpgradeModalOpen(false)
  );

  const usernameInput = usernameDraft ?? profile?.username ?? "";

  useEffect(() => {
    const t = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(t);
  }, [profile?.ad_free_until]);

  useEffect(() => {
    if (isUpgradeModalOpen && profile) {
      getUserScoreHistory(profile.id).then(setScoreHistory);
    }
  }, [isUpgradeModalOpen, profile]);

  const hasActiveAdFree = Boolean(
    profile?.ad_free_until &&
      nowMs > 0 &&
      new Date(profile.ad_free_until).getTime() > nowMs
  );

  const handleSaveUsernameOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    await updateUsername(usernameInput);
    setUsernameDraft(null);
    setStatusMessage("Display name & avatar updated!");
    setTimeout(() => setStatusMessage(null), 2500);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-white transition hover:opacity-90"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
                <Gamepad2 className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="text-lg font-bold tracking-tight">
                  Tailored<span className="text-indigo-400">Play</span>
                </span>
                <span className="ml-2 hidden rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300 sm:inline-block">
                  Team Hub
                </span>
              </div>
            </Link>

            {IS_DEV && (
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium md:inline-flex ${
                isLiveSupabase
                  ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
              title={
                isLiveSupabase
                  ? "Connected to Supabase PostgreSQL & Realtime"
                  : "Running in Multi-Tab Local Sync Mode (configure .env.local for live Supabase)"
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLiveSupabase ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {isLiveSupabase ? "Supabase Live" : "Local Multi-Tab Sync"}
            </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {profile?.role === "admin" && (
              <Link
                href="/admin"
                className="flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25"
              >
                <ShieldCheck className="h-4 w-4 text-violet-400" />
                <span className="sr-only sm:not-sr-only">Admin CMS</span>
              </Link>
            )}

            {IS_DEV && !isLiveSupabase && profile && (
              <button
                onClick={toggleAdminRole}
                className="hidden rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-200 lg:inline-block"
                title="Dev helper: Toggle between Admin and Regular User role"
              >
                Role: <strong className="text-slate-200">{profile.role}</strong>
              </button>
            )}

            {hasActiveAdFree && (
              <div className="hidden items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300 sm:flex">
                <Crown className="h-3.5 w-3.5 text-amber-400" />
                <span>Ad-Free Host</span>
              </div>
            )}

            {isLoading || !profile ? (
              <div className="h-9 w-40 animate-pulse rounded-xl bg-slate-800" />
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsUpgradeModalOpen(true)}
                  className="group flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 py-1.5 pl-2 pr-3 text-left transition hover:border-indigo-500/50 hover:bg-slate-900"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.avatar_url}
                    alt=""
                    className="h-7 w-7 rounded-lg bg-slate-800 object-cover"
                  />
                  <div className="leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-100 group-hover:text-indigo-300">
                        {profile.username}
                      </span>
                      <span
                        className={`hidden rounded px-1 py-0.2 sm:inline text-[9px] font-bold uppercase ${
                          profile.is_anonymous
                            ? "bg-slate-800 text-slate-400"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {profile.is_anonymous ? "Temp Guest" : "Verified"}
                      </span>
                    </div>
                    <span className="hidden text-[10px] text-indigo-400 sm:block">
                      {profile.is_anonymous
                        ? isLiveSupabase
                        ? "Sign in / Edit profile"
                        : "Edit profile"
                        : profile.email || "Account Linked"}
                    </span>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Account Upgrade & History Modal */}
      {isUpgradeModalOpen && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div
            ref={profileDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Your profile"
            tabIndex={-1}
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl outline-none"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={() => setIsUpgradeModalOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.avatar_url}
                alt={profile.username}
                className="h-14 w-14 rounded-2xl border border-indigo-500/40 bg-slate-800 p-1"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">
                    {profile.username}
                  </h2>
                  <button
                    type="button"
                    onClick={randomizeIdentity}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-300 hover:border-indigo-500 hover:text-white"
                    title="Roll a new random corporate alias"
                  >
                    <Dices className="h-3.5 w-3.5 text-indigo-400" />
                    <span>Reroll</span>
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  {profile.is_anonymous ? "Guest" : "Your account"}
                </p>
              </div>
            </div>

            {statusMessage && (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300">
                {statusMessage}
              </div>
            )}

            {/* Quick Username Edit */}
            <form onSubmit={handleSaveUsernameOnly} className="mt-5">
              <label
                htmlFor="display-name"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Display Name
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="display-name"
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameDraft(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  placeholder="e.g. AgileCapybara42"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  Update Name
                </button>
              </div>
            </form>

            {/* Sign-in */}
            {!profile.is_anonymous ? (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                <span className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Signed in as <strong>{profile.email || "you"}</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={signOut}
                  className="min-h-11 shrink-0 px-2 font-semibold underline hover:text-white"
                >
                  Sign out
                </button>
              </div>
            ) : (
              isLiveSupabase && (
                <div className="mt-6">
                  <EmailSignIn reason="Keep your name, scores and passes, and use them on other devices." />
                </div>
              )
            )}

            {/* Recent Score History */}
            <div className="mt-6">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-indigo-400" />
                  Your Recent Game History ({scoreHistory.length})
                </span>
              </div>
              <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {scoreHistory.length === 0 ? (
                  <p className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3 text-center text-xs text-slate-400">
                    No scores recorded yet. Join a party and play a mini-game!
                  </p>
                ) : (
                  scoreHistory.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-200">
                          {s.game?.title || "Mini-Game"}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400">
                          Round {s.round_number}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-400">
                          Raw: <strong className="text-white">{s.score_value}</strong>
                        </span>
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-bold text-indigo-300">
                          +{s.party_points} pts
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
