"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/providers/AuthProvider";
import {
  getGames,
  getPartyByInviteCode,
  getPartyMembersWithProfiles,
  getPartyMessages,
  getPartyScores,
  getProfileById,
  joinPartyByInviteCode,
  markMemberDisconnected,
  sendPartyMessage,
  submitPlayerScore,
  subscribeToPlatformEvents,
  updateMonetizationSettings,
  updatePartyState,
} from "@/lib/store/platform-store";
import {
  broadcastPartyChatMessage,
  broadcastPartyRosterChanged,
  subscribeToPartyRealtime,
} from "@/lib/realtime/party-channel";
import { resolvePartyAdFreeStatus } from "@/lib/identity";
import {
  Game,
  Party,
  PartyMember,
  PartyMessage,
  Profile,
  ScoreEntry,
} from "@/types/database";
import { InvitePanel } from "@/components/party/InvitePanel";
import { PartyChatDrawer } from "@/components/party/PartyChatDrawer";
import { PartyLobby } from "@/components/party/PartyLobby";
import { PartyTimer } from "@/components/party/PartyTimer";
import { PlayerList } from "@/components/party/PlayerList";
import { Standings } from "@/components/party/Standings";
import { VoiceVideoBar } from "@/components/party/VoiceVideoBar";
import { UnityGameCanvas } from "@/components/unity/UnityGameCanvas";
import { WebBannerAdSlot } from "@/components/ads/AdOverlayController";
import { HostUpgradeModal } from "@/components/ads/HostUpgradeModal";
import { useLang } from "@/lib/i18n";
import { isGameOpen, MIN_PLAYERS, sizeProblem } from "@/lib/games";
import { ANY_GROUP, gamesForGroup, nextInQueue, pickRandom } from "@/lib/showcase";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { type Match, matchKey, useMatch } from "@/lib/use-match";
import { useTalkRule } from "@/lib/use-talk-rule";

export default function PartyRoomPage() {
  const params = useParams<{ invite_code: string }>();
  const inviteCode = (params?.invite_code || "").toUpperCase();

  const { profile, monetization, refreshState } = useAuth();
  const { t } = useLang();

  const [party, setParty] = useState<Party | null>(null);
  const [hostProfile, setHostProfile] = useState<Profile | null>(null);
  const [members, setMembers] = useState<PartyMember[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [messages, setMessages] = useState<PartyMessage[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string> | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);

  const [isStarting, setIsStarting] = useState(false);
  const shelf = useShelf();
  const { group, setGroup } = useGroup();
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  const profileId = profile?.id ?? null;
  const loadPartyData = useCallback(async () => {
    if (!inviteCode) return;
    try {
      setLoadError(null);
      const foundParty = await getPartyByInviteCode(inviteCode);
      if (!foundParty) {
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setParty(foundParty);

      const [allGames, partyScores, partyMsgs, hostProf, roster] =
        await Promise.all([
          getGames(false, {
            userId: profileId ?? undefined,
            partyGameIds: [foundParty.current_game_id, ...(foundParty.game_queue ?? [])].filter((id) => id !== null),
          }),
          getPartyScores(foundParty.id),
          getPartyMessages(foundParty.id),
          getProfileById(foundParty.host_id),
          getPartyMembersWithProfiles(foundParty.id),
        ]);

      setGames(allGames);
      setScores(partyScores);
      setMessages(partyMsgs);
      setHostProfile(hostProf);
      setMembers(roster);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to sync party state"
      );
    }
  }, [inviteCode, profileId]);

  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const joinedPartyIdRef = useRef<string | null>(null);

  // Automatically join party roster once per (profileId, party.id)
  useEffect(() => {
    if (!profileId || !inviteCode) return;
    let cancelled = false;

    (async () => {
      try {
        setLoadError(null);
        const found = profileRef.current
          ? await joinPartyByInviteCode(inviteCode, profileRef.current)
          : await getPartyByInviteCode(inviteCode);
        if (cancelled) return;
        if (!found) {
          setNotFound(true);
          return;
        }
        joinedPartyIdRef.current = found.id;
        await loadPartyData();
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Unable to join party"
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profileId, inviteCode, loadPartyData]);

  // Mark disconnected when leaving the party page
  useEffect(() => {
    if (!party?.id || !profileId) return;
    const activePartyId = party.id;
    const handlePageHide = () => {
      if (joinedPartyIdRef.current === activePartyId) {
        void markMemberDisconnected(activePartyId, profileId);
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      if (joinedPartyIdRef.current === activePartyId) {
        void markMemberDisconnected(activePartyId, profileId);
      }
    };
  }, [party?.id, profileId]);

  // Subscribe to Supabase Realtime private channel (cross-device Broadcast + Presence + Postgres Changes)
  useEffect(() => {
    if (!party?.id || !profileId) return;
    const currentUsername = profileRef.current?.username || "Guest";
    const unsubscribe = subscribeToPartyRealtime(
      party.id,
      { id: profileId, username: currentUsername },
      {
        onPartyChanged: () => {
          void loadPartyData();
        },
        onMembersChanged: (ids) => {
          setOnlineUserIds(new Set(ids));
          void getPartyMembersWithProfiles(party.id)
            .then(setMembers)
            .catch(() => {});
        },
        onScoresChanged: () => {
          void getPartyScores(party.id)
            .then(setScores)
            .catch(() => {});
        },
        onMessagesChanged: () => {
          void getPartyMessages(party.id)
            .then(setMessages)
            .catch(() => {});
        },
        onChatMessage: (incoming) => {
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
        },
        onConnectionChange: (connected) => {
          setIsRealtimeConnected(connected);
        },
        onUnityEvent: (payload) => {
          window.dispatchEvent(
            new CustomEvent("TailoredRealtimePartyEvent", {
              detail: { type: "UNITY_CUSTOM_EVENT", partyId: party.id, payload },
            })
          );
        },
        onAdBreakTriggered: (placement) => {
          window.dispatchEvent(
            new CustomEvent("TailoredRealtimePartyEvent", {
              detail: {
                type: "PARTY_AD_BREAK_TRIGGERED",
                partyId: party.id,
                payload: { placement },
              },
            })
          );
        },
        onConnected: () => {
          void loadPartyData();
        },
      }
    );

    return () => {
      setIsRealtimeConnected(false);
      unsubscribe?.();
    };
  }, [party?.id, profileId, loadPartyData]);

  // Fallback sync when Realtime is unavailable (e.g. corporate firewall) or when tab returns to foreground
  useEffect(() => {
    if (!party?.id || !profileId) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadPartyData();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    let timer: ReturnType<typeof setInterval> | undefined;
    if (!isRealtimeConnected) {
      timer = setInterval(() => {
        if (document.visibilityState === "visible") {
          void Promise.all([
            getPartyMembersWithProfiles(party.id).then(setMembers),
            getPartyMessages(party.id).then(setMessages),
          ]).catch(() => {});
        }
      }, 6000);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (timer) clearInterval(timer);
    };
  }, [party?.id, profileId, isRealtimeConnected, loadPartyData]);

  // Subscribe to Realtime updates — ignore gameplay events (routed directly to Unity)
  useEffect(() => {
    const unsub = subscribeToPlatformEvents((packet) => {
      // Never query private party tables before the user session has joined
      if (!profileRef.current || !joinedPartyIdRef.current) {
        return;
      }
      if (
        packet.type === "UNITY_CUSTOM_EVENT" ||
        packet.type === "START_STATE" ||
        packet.type === "PARTY_AD_BREAK_TRIGGERED"
      ) {
        return;
      }
      if (
        packet.type === "STORE_UPDATED" &&
        packet.key &&
        ![
          "tp_parties_v1",
          "tp_party_members_v1",
          "tp_scores_v1",
          "tp_messages_v1",
          "tp_games_v1",
        ].includes(packet.key)
      ) {
        return;
      }
      void loadPartyData();
    });
    return unsub;
  }, [loadPartyData]);

  // Include anyone marked connected in the DB OR actively present in Realtime so a
  // single-client Presence state never hides other connected members.
  const activeMembers = useMemo(() => {
    return members.filter(
      (m) => m.is_connected !== false || Boolean(onlineUserIds?.has(m.user_id))
    );
  }, [members, onlineUserIds]);

  const isHost = Boolean(party && profile && party.host_id === profile.id);

  const currentGame = useMemo(() => {
    const gameId = party?.current_game_id;
    if (!gameId) return null;
    return games.find((g) => g.id === gameId) || null;
  }, [party, games]);

  const isPlaying = party?.status === "in_game" && currentGame !== null;
  const match = useMatch(party, currentGame);
  const talk = useTalkRule(match && !match.isOver ? matchKey(match) : null);
  const lastScoreRef = useRef<Promise<unknown>>(Promise.resolve());

  const adFreeResolution = useMemo(() => {
    return resolvePartyAdFreeStatus({
      party,
      hostProfile,
      currentGame,
      monetization,
    });
  }, [party, hostProfile, currentGame, monetization]);

  const playableGames = useMemo(
    () =>
      games.filter(
        (g) =>
          isGameOpen(g) ||
          // A guest plays what the host brings
          (!isHost && (g.id === party?.current_game_id || party?.game_queue?.includes(g.id)))
      ),
    [games, isHost, party?.current_game_id, party?.game_queue]
  );

  const queue = useMemo(
    () =>
      (party?.game_queue ?? []).flatMap(
        (id) => playableGames.find((g) => g.id === id) ?? []
      ),
    [party?.game_queue, playableGames]
  );
  const playedIds = useMemo(() => new Set(scores.map((s) => s.game_id)), [scores]);

  const changeParty = async (updates: Partial<Party>) => {
    if (!party) return;
    try {
      await updatePartyState(party.id, updates);
      await loadPartyData();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Not saved");
    }
  };

  // Joining again tells the others to read the new name
  const handleNameSaved = async () => {
    if (!profileRef.current) return;
    await joinPartyByInviteCode(inviteCode, profileRef.current).catch(() => {});
    if (party) broadcastPartyRosterChanged(party.id);
    await loadPartyData();
  };

  const playerCount = activeMembers.length;
  /** Never a game for one, never more people than it takes, never a pair without its half. */
  const hasRightSize = (game: Game | null) =>
    game !== null && sizeProblem(game, playerCount) === null;
  // A new party has room for eight because nobody has said how many are coming. The size
  // counts once the host chooses it, here or in the finder, which remember the same number.
  const partySize = isHost && group.players === party?.target_players ? group.players : null;

  const handleRandomGame = async () => {
    // Someone alone in the lobby is still waiting for the others
    const players = partySize ?? Math.max(MIN_PLAYERS, playerCount);
    const fitting = gamesForGroup(playableGames, { ...ANY_GROUP, players });
    const game = pickRandom(fitting, shelf, [party?.current_game_id ?? playableGames[0]?.id]);
    if (game) await changeParty({ current_game_id: game.id });
  };

  const handleStartGame = async (game: Game) => {
    if (!isHost || !hasRightSize(game)) return;
    setIsStarting(true);
    await changeParty({
      status: "in_game",
      current_game_id: game.id,
      network_room_code: null,
    });
    setIsStarting(false);
  };

  const handlePublishRelayCode = async (joinCode: string) => {
    if (party?.status !== "in_game") return;
    await changeParty({ network_room_code: joinCode });
  };

  /** Scores count for the match they were played in, and leave one by one, so the newest stays. */
  const handleSubmitScore = async (
    { party: played, game }: Match,
    scoreValue: number,
    metadata?: Record<string, unknown>
  ) => {
    if (!profile) return;
    const send = () =>
      submitPlayerScore({
        partyId: played.id,
        gameId: game.id,
        userId: profile.id,
        roundNumber: played.current_round || 1,
        scoreValue,
        metadata,
      });
    const sent = lastScoreRef.current.then(send, send);
    lastScoreRef.current = sent;
    await sent;
    await loadPartyData();
  };

  const handleNotifyGameEnded = async () => {
    if (!party || !isHost || party.status !== "in_game") return;
    await changeParty({
      status: "leaderboard",
    });
  };

  const handleReturnToLobby = async (nextGame?: Game) => {
    if (!party || !isHost) return;
    await changeParty({
      status: "lobby",
      ...(nextGame && { current_game_id: nextGame.id }),
      current_round: (party.current_round || 1) + 1,
      network_room_code: null,
    });
  };

  const handleReplayNextRound = async () => {
    if (!party || !isHost || !hasRightSize(currentGame)) return;
    await changeParty({
      status: "in_game",
      current_round: (party.current_round || 1) + 1,
      network_room_code: null,
    });
  };

  const handleToggleAdFree = async () => {
    if (!party || !isHost) return;
    await changeParty({
      ad_free_override: !party.ad_free_override,
    });
  };

  const handleToggleRewardedAdFree = async () => {
    if (!party || !isHost) return;
    await changeParty({
      rewarded_ad_free_override: !party.rewarded_ad_free_override,
    });
  };

  const handleUpdateAdCooldown = async (seconds: number) => {
    if (!isHost) return;
    await updateMonetizationSettings({
      midgame_ad_cooldown_seconds: seconds,
    });
    await loadPartyData();
  };

  const handleSendMessage = async (content: string) => {
    if (!party || !profile || talk.rule === "muted") return;
    const saved = await sendPartyMessage({
      partyId: party.id,
      userId: profile.id,
      content,
    });
    const withProfile: PartyMessage = { ...saved, profile };
    setMessages((prev) =>
      prev.some((m) => m.id === withProfile.id) ? prev : [...prev, withProfile]
    );
    broadcastPartyChatMessage(party.id, withProfile);
  };

  if (notFound || (loadError && !party)) {
    const isFull = loadError?.toLowerCase().includes("full");
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-4xl">
          {notFound
            ? t("There is no party with this code", "No hay una fiesta con este código")
            : isFull
              ? t("This party is full", "Esta fiesta está llena")
              : t("We could not open the party", "No pudimos abrir la fiesta")}
        </h1>
        <p className="mt-4 text-lg text-ink-soft">
          {notFound
            ? t(`Check the code with your host: ${inviteCode}`, `Revisá el código con quien organiza: ${inviteCode}`)
            : isFull
              ? t(
                  "Ask the host to make room for more players, then try again.",
                  "Pedile a quien organiza que haga más lugar y probá de nuevo."
                )
              : t("Check your connection and try again.", "Revisá tu conexión y probá de nuevo.")}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          {!notFound && (
            <button type="button" onClick={() => window.location.reload()} className="btn btn-play">
              {t("Try again", "Probar de nuevo")}
            </button>
          )}
          <Link href="/" className="btn">
            {t("Home", "Inicio")}
          </Link>
        </div>
      </div>
    );
  }

  if (!party || !profile) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <h1 className="sr-only"><span role="status">{t("Opening the party", "Abriendo la fiesta")}</span></h1>
        <div className="h-32 animate-pulse rounded-3xl bg-sun/50" />
        <div className="mt-6 h-96 animate-pulse rounded-3xl bg-surface" />
      </div>
    );
  }

  return (
    <div>
      <div className="bg-stage">
        <div
          className={`mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 ${
            isPlaying ? "py-3" : "py-6"
          }`}
        >
          <InvitePanel code={party.invite_code} isLarge={!isPlaying} />
          <div className="flex flex-wrap items-center gap-3">
            {isHost && (
              <PartyTimer
                party={party}
                onRestart={() => changeParty({ timer_started_at: new Date().toISOString() })}
              />
            )}
            {monetization.ads_enabled_globally &&
              (adFreeResolution.isAdFree ? (
                <p className="font-semibold">
                  {t("No ads in this party", "Fiesta sin publicidad")}
                </p>
              ) : (
                isHost && (
                  <button
                    type="button"
                    onClick={() => setIsUpgradeModalOpen(true)}
                    className="btn"
                  >
                    {t("Remove ads", "Quitar publicidad")}
                  </button>
                )
              ))}
            {isHost && party.status === "lobby" && scores.length > 0 && (
              <button
                type="button"
                onClick={() => changeParty({ status: "leaderboard" })}
                className="btn"
              >
                {t("Standings", "Posiciones")}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loadError && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface p-4">
            <p className="error-text">
              {t("We lost touch with the party for a moment.", "Perdimos contacto con la fiesta por un momento.")}
            </p>
            <button type="button" onClick={() => void loadPartyData()} className="btn btn-sun btn-small">
              {t("Try again", "Probar de nuevo")}
            </button>
          </div>
        )}
        <WebBannerAdSlot
          isAdFree={adFreeResolution.isAdFree}
          enableWebBanners={monetization.enable_web_banners}
        />

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            {match && (
              <div
                key={matchKey(match)}
                inert={match.isOver}
                className={match.isOver ? "invisible fixed left-0 top-0 w-[960px]" : undefined}
              >
                <UnityGameCanvas
                  party={match.party}
                  game={match.game}
                  isOver={match.isOver}
                  currentUser={profile}
                  members={activeMembers}
                  talk={talk}
                  isAdFree={adFreeResolution.isAdFree || match.isOver}
                  isRewardedAdFree={adFreeResolution.isRewardedAdFree}
                  monetization={monetization}
                  onPublishRelayCode={handlePublishRelayCode}
                  onSubmitScore={(score, metadata) => handleSubmitScore(match, score, metadata)}
                  onNotifyGameEnded={handleNotifyGameEnded}
                  onReturnToLobby={() => handleReturnToLobby()}
                  onOpenHostUpgrade={() => setIsUpgradeModalOpen(true)}
                  onToggleAdFree={handleToggleAdFree}
                  onToggleRewardedAdFree={handleToggleRewardedAdFree}
                  onUpdateAdCooldown={handleUpdateAdCooldown}
                />
              </div>
            )}
            {isPlaying ? (
              <p className="mt-3 text-right">
                <Link href={`/credits#${currentGame.slug}`} target="_blank" className="link">
                  {t("Credits of this game", "Créditos de este juego")}
                </Link>
              </p>
            ) : party.status === "leaderboard" ? (
              <Standings
                members={members}
                scores={scores}
                currentUserId={profile.id}
                game={currentGame}
                isHost={isHost}
                canReplay={hasRightSize(currentGame)}
                onPlayAgain={handleReplayNextRound}
                onChooseGame={() => handleReturnToLobby()}
                nextGame={nextInQueue(queue, playedIds, party.current_game_id)}
                onNextGame={handleReturnToLobby}
              />
            ) : (
              <PartyLobby
                games={playableGames}
                chosen={playableGames.find((g) => g.id === party.current_game_id) ?? null}
                queue={queue}
                playedIds={playedIds}
                onChangeQueue={(next) => changeParty({ game_queue: next.map((g) => g.id) })}
                onRandom={handleRandomGame}
                isHost={isHost}
                playerCount={playerCount}
                partySize={partySize}
                isStarting={isStarting}
                onChoose={(game) => changeParty({ current_game_id: game.id })}
                onStart={handleStartGame}
              />
            )}
          </div>

          <div className="flex w-full flex-col gap-4 lg:w-80">
            <PlayerList
              party={party}
              members={activeMembers}
              onlineUserIds={onlineUserIds}
              currentUserId={profile.id}
              isHost={isHost}
              onNameSaved={handleNameSaved}
              onChangeSize={(size) => {
                setGroup({ ...group, players: size });
                return changeParty({ target_players: size });
              }}
            />
            <VoiceVideoBar
              party={party}
              isHost={isHost}
              onUpdateVoiceConfig={changeParty}
            />
            <PartyChatDrawer
              messages={messages}
              currentUser={profile}
              closedBy={talk.rule === "muted" ? currentGame?.title ?? null : null}
              onSendMessage={handleSendMessage}
            />
          </div>
        </div>
      </div>

      <HostUpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        inviteCode={party.invite_code}
        onChanged={async () => {
          await refreshState();
          await loadPartyData();
        }}
      />
    </div>
  );
}
