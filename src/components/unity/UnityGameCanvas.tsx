"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Unity, useUnityContext } from "react-unity-webgl";
import {
  Game,
  MonetizationSettings,
  Party,
  PartyMember,
  Profile,
  TailoredInitializeSessionPayload,
  TailoredUnityEventDetail,
} from "@/types/database";
import { AdOverlayController } from "@/components/ads/AdOverlayController";
import {
  notifyBroadcast,
  subscribeToPlatformEvents,
} from "@/lib/store/platform-store";
import {
  Activity,
  Cpu,
  Keyboard,
  LogOut,
  Megaphone,
  Play,
  Radio,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  Wifi,
} from "lucide-react";

/**
 * Critical WebGL Browser Safeguard #2:
 * Prevents Chrome/Edge from throttling the Host's Unity NGO loop when they
 * alt-tab to Zoom, Google Meet, or Microsoft Teams by running both:
 * 1) A silent Web Audio API Oscillator (gain = 0.00001)
 * 2) A dedicated background Web Worker heartbeat timer
 */
function useHostAntiThrottle(enabled: boolean) {
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setIsActive(false);
      return;
    }

    let audioCtx: AudioContext | null = null;
    let oscillator: OscillatorNode | null = null;
    let worker: Worker | null = null;
    let workerUrl: string | null = null;

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        gainNode.gain.value = 0.00001; // inaudible silent lock
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.start();
      }
    } catch (e) {
      console.warn("[HostAntiThrottle] Web Audio init skipped:", e);
    }

    try {
      const workerCode = `
        let timer = setInterval(() => {
          postMessage({ tick: Date.now() });
        }, 500);
        onmessage = (e) => {
          if (e.data === 'stop') clearInterval(timer);
        };
      `;
      const blob = new Blob([workerCode], { type: "application/javascript" });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      setIsActive(true);
    } catch (e) {
      console.warn("[HostAntiThrottle] Web Worker init skipped:", e);
    }

    return () => {
      setIsActive(false);
      try {
        oscillator?.stop();
        audioCtx?.close();
      } catch {
        // ignore
      }
      try {
        worker?.postMessage("stop");
        worker?.terminate();
        if (workerUrl) URL.revokeObjectURL(workerUrl);
      } catch {
        // ignore
      }
    };
  }, [enabled]);

  return isActive;
}

interface RealUnityBinaryMountProps {
  baseUrl: string;
  prefix: string;
  onSendMessageReady: (
    sendFn: (go: string, method: string, param?: string) => void,
    unloadFn: () => Promise<void>
  ) => void;
}

/**
 * Inner component that mounts `useUnityContext` from `react-unity-webgl` only when
 * a real compiled WebGL build exists at `baseUrl`.
 */
function RealUnityBinaryMount({
  baseUrl,
  prefix,
  onSendMessageReady,
}: RealUnityBinaryMountProps) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const { unityProvider, sendMessage, isLoaded, loadingProgression, unload } =
    useUnityContext({
      loaderUrl: `${cleanBase}/${prefix}.loader.js`,
      dataUrl: `${cleanBase}/${prefix}.data.br`,
      frameworkUrl: `${cleanBase}/${prefix}.framework.js.br`,
      codeUrl: `${cleanBase}/${prefix}.wasm.br`,
    });

  useEffect(() => {
    onSendMessageReady(
      (go, method, param) => {
        if (isLoaded) {
          sendMessage(go, method, param);
        }
      },
      async () => {
        if (isLoaded) {
          await unload();
        }
      }
    );
  }, [isLoaded, sendMessage, unload, onSendMessageReady]);

  return (
    <div className="relative h-full w-full bg-slate-950">
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950 p-6 text-center">
          <div className="mb-3 h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
          <p className="text-sm font-bold text-white">
            Loading Unity WebGL Runtime ({Math.round(loadingProgression * 100)}
            %)
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Streaming Brotli-compressed `.wasm.br` & `.data.br` assets...
          </p>
        </div>
      )}
      <Unity
        unityProvider={unityProvider}
        className="h-full w-full"
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}

interface UnityGameCanvasProps {
  party: Party;
  game: Game;
  currentUser: Profile;
  members: PartyMember[];
  isAdFree: boolean;
  isRewardedAdFree: boolean;
  monetization: MonetizationSettings;
  onPublishRelayCode: (joinCode: string) => Promise<void>;
  onSubmitScore: (
    score: number,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
  onNotifyGameEnded: () => Promise<void>;
  onReturnToLobby: () => Promise<void>;
  onOpenHostUpgrade: () => void;
}

export function UnityGameCanvas({
  party,
  game,
  currentUser,
  members,
  isAdFree,
  isRewardedAdFree,
  monetization,
  onPublishRelayCode,
  onSubmitScore,
  onNotifyGameEnded,
  onReturnToLobby,
  onOpenHostUpgrade,
}: UnityGameCanvasProps) {
  const isHost = party.host_id === currentUser.id;
  const antiThrottleActive = useHostAntiThrottle(isHost);

  const [hasRealBinary, setHasRealBinary] = useState<boolean | null>(null);
  const [keyboardCaptured, setKeyboardCaptured] = useState(true);
  const [adBreakState, setAdBreakState] = useState<{
    isOpen: boolean;
    placement: string;
    adKind: "commercial" | "rewarded";
  }>({
    isOpen: !isAdFree && monetization.enable_preroll_ads,
    placement: "preroll",
    adKind: "commercial",
  });
  const lastCommercialAdTimestampRef = useRef<number>(0);

  // Bridge Simulator State & Console Logs
  const [bridgeLogs, setBridgeLogs] = useState<
    Array<{ id: string; direction: "WEB->UNITY" | "UNITY->WEB"; text: string }>
  >([]);
  const [simScore, setSimScore] = useState<number>(
    Math.floor(450 + Math.random() * 500)
  );
  const [simRelayCode, setSimRelayCode] = useState<string>(
    party.network_room_code ||
      `NGO-${party.invite_code}-${Math.floor(10 + Math.random() * 89)}`
  );
  const [simCustomEventText, setSimCustomEventText] = useState<string>(
    '{"questionIndex": 1, "answer": "B"}'
  );
  const [receivedSession, setReceivedSession] =
    useState<TailoredInitializeSessionPayload | null>(null);
  const [isUnloading, setIsUnloading] = useState(false);

  const sendMessageRef = useRef<
    (go: string, method: string, param?: string) => void
  >(() => {});
  const unloadRef = useRef<() => Promise<void>>(async () => {});

  const appendLog = useCallback(
    (direction: "WEB->UNITY" | "UNITY->WEB", text: string) => {
      setBridgeLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          direction,
          text,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  // Unified sendMessage dispatcher (calls real react-unity-webgl + updates simulator inspector)
  const dispatchToUnity = useCallback(
    (gameObject: string, methodName: string, parameter?: string) => {
      appendLog(
        "WEB->UNITY",
        `sendMessage('${gameObject}', '${methodName}', ${
          parameter ? parameter.slice(0, 90) + (parameter.length > 90 ? "..." : "") : "''"
        })`
      );

      if (methodName === "InitializeSession" && parameter) {
        try {
          setReceivedSession(
            JSON.parse(parameter) as TailoredInitializeSessionPayload
          );
        } catch {
          // ignore
        }
      } else if (methodName === "SetKeyboardCapture") {
        setKeyboardCaptured(parameter !== "false");
      } else if (methodName === "ReceiveRelayCode" && parameter) {
        setSimRelayCode(parameter);
      }

      sendMessageRef.current(gameObject, methodName, parameter);
    },
    [appendLog]
  );

  // Build the InitializeSession payload matching Section 4C contract
  const buildSessionPayload = useCallback((): TailoredInitializeSessionPayload => {
    return {
      partyId: party.id,
      inviteCode: party.invite_code,
      networkRoomCode: party.network_room_code || "",
      syncType: game.sync_type,
      isAdFree,
      isRewardedAdFree,
      adCooldownSeconds: monetization.midgame_ad_cooldown_seconds ?? 120,
      roundNumber: party.current_round || 1,
      currentUser: {
        id: currentUser.id,
        username: currentUser.username,
        avatarUrl: currentUser.avatar_url,
        isHost,
      },
      partyMembers: members.map((m) => ({
        id: m.user_id,
        username: m.profile?.username || "Guest",
        avatarUrl:
          m.profile?.avatar_url ||
          `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${m.user_id}`,
        isHost: m.role === "host",
      })),
    };
  }, [party, game.sync_type, isAdFree, isRewardedAdFree, monetization.midgame_ad_cooldown_seconds, currentUser, isHost, members]);

  // Sync ad status updates live to Unity (e.g. if Host buys an Ad-Free pass during game)
  useEffect(() => {
    dispatchToUnity(
      "TailoredManager",
      "UpdateAdStatus",
      JSON.stringify({
        isAdFree,
        isRewardedAdFree,
        adCooldownSeconds: monetization.midgame_ad_cooldown_seconds ?? 120,
      })
    );
  }, [isAdFree, isRewardedAdFree, monetization.midgame_ad_cooldown_seconds, dispatchToUnity]);

  // Check if a real Unity WebGL build exists at game.r2_base_url
  useEffect(() => {
    let cancelled = false;
    const cleanBase = game.r2_base_url.replace(/\/$/, "");
    const loaderUrl = `${cleanBase}/${game.build_file_prefix || "Build"}.loader.js`;

    fetch(loaderUrl, { method: "HEAD" })
      .then((res) => {
        if (!cancelled) {
          setHasRealBinary(res.ok);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasRealBinary(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [game.r2_base_url, game.build_file_prefix]);

  // Listen for window 'TailoredUnityEvent' dispatched by TailoredWebBridge.jslib (or Simulator)
  useEffect(() => {
    const handleUnityEvent = async (e: Event) => {
      const customEvt = e as CustomEvent<TailoredUnityEventDetail>;
      const detail = customEvt.detail;
      if (!detail) return;

      appendLog(
        "UNITY->WEB",
        `${detail.type}(${JSON.stringify(detail.payload || {})})`
      );

      switch (detail.type) {
        case "OnUnityReady": {
          const payload = buildSessionPayload();
          dispatchToUnity(
            "TailoredManager",
            "InitializeSession",
            JSON.stringify(payload)
          );
          break;
        }
        case "PublishRelayCode": {
          const joinCode = detail.payload?.joinCode || "";
          if (joinCode) {
            await onPublishRelayCode(joinCode);
          }
          break;
        }
        case "SubmitScore": {
          const scoreVal = Number(detail.payload?.score ?? 0);
          await onSubmitScore(scoreVal, detail.payload?.metadata || {});
          break;
        }
        case "RequestCommercialBreak": {
          const placement = detail.payload?.placement || "midgame";
          const now = Date.now();
          const cooldownMs = (monetization.midgame_ad_cooldown_seconds ?? 120) * 1000;
          const onCooldown = now - lastCommercialAdTimestampRef.current < cooldownMs;

          if (isAdFree || !monetization.enable_midgame_ads || onCooldown) {
            dispatchToUnity(
              "TailoredManager",
              "ResumeFromAd",
              JSON.stringify({
                completed: false,
                skipped: true,
                reason: isAdFree ? "ad_free" : onCooldown ? "cooldown" : "disabled",
              })
            );
          } else {
            lastCommercialAdTimestampRef.current = now;
            setAdBreakState({ isOpen: true, placement, adKind: "commercial" });

            // Synchronize across whole party if Host
            if (isHost) {
              notifyBroadcast({
                type: "PARTY_AD_BREAK_TRIGGERED",
                partyId: party.id,
                payload: { placement },
              });
            }
          }
          break;
        }
        case "RequestRewardedAd": {
          const placement = detail.payload?.placement || "rewarded_bonus";
          if (isRewardedAdFree || !monetization.enable_rewarded_ads) {
            dispatchToUnity(
              "TailoredManager",
              "CompleteRewardedAd",
              JSON.stringify({ placement, rewarded: true, vipInstantGrant: true })
            );
          } else {
            setAdBreakState({ isOpen: true, placement, adKind: "rewarded" });
          }
          break;
        }
        case "NotifyGameEnded": {
          await onNotifyGameEnded();
          break;
        }
        case "BroadcastPartyEvent": {
          notifyBroadcast({
            type: "UNITY_CUSTOM_EVENT",
            partyId: party.id,
            payload: {
              senderId: currentUser.id,
              senderName: currentUser.username,
              eventName: detail.payload?.eventName || "custom",
              payloadJson: detail.payload?.data || "{}",
            },
          });
          break;
        }
      }
    };

    window.addEventListener("TailoredUnityEvent", handleUnityEvent);
    return () =>
      window.removeEventListener("TailoredUnityEvent", handleUnityEvent);
  }, [
    appendLog,
    buildSessionPayload,
    currentUser.id,
    currentUser.username,
    dispatchToUnity,
    isAdFree,
    monetization.enable_midgame_ads,
    onNotifyGameEnded,
    onPublishRelayCode,
    onSubmitScore,
    party.id,
  ]);

  // Forward incoming Realtime Relay Codes & Custom Party Events to Unity
  useEffect(() => {
    const unsub = subscribeToPlatformEvents((packet) => {
      if (packet.partyId && packet.partyId !== party.id) return;

      if (packet.type === "RELAY_CODE_PUBLISHED") {
        const data = packet.payload as { joinCode?: string };
        if (data?.joinCode) {
          dispatchToUnity("TailoredManager", "ReceiveRelayCode", data.joinCode);
        }
      } else if (packet.type === "PARTY_AD_BREAK_TRIGGERED" && !isHost) {
        const data = packet.payload as { placement?: string };
        const plc = data?.placement || "midgame";
        if (!isAdFree && monetization.enable_midgame_ads) {
          dispatchToUnity("TailoredManager", "PauseForExternalAd", plc);
          setAdBreakState({ isOpen: true, placement: plc, adKind: "commercial" });
        }
      } else if (packet.type === "UNITY_CUSTOM_EVENT") {
        dispatchToUnity(
          "TailoredManager",
          "ReceivePartyEvent",
          JSON.stringify(packet.payload)
        );
      }
    });
    return unsub;
  }, [party.id, dispatchToUnity]);

  // Auto-emit OnUnityReady when in simulator mode
  useEffect(() => {
    if (hasRealBinary === false) {
      const timer = setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("TailoredUnityEvent", {
            detail: { type: "OnUnityReady", payload: {} },
          })
        );
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [hasRealBinary]);

  // Critical WebGL Safeguard #1: Global HTML Input / Textarea Keyboard Capture Guard
  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target.isContentEditable
      ) {
        dispatchToUnity("TailoredManager", "SetKeyboardCapture", "false");
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target.isContentEditable
      ) {
        dispatchToUnity("TailoredManager", "SetKeyboardCapture", "true");
      }
    };

    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);
    return () => {
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, [dispatchToUnity]);

  // Critical WebGL Safeguard #3: Clean Memory Unloading (`await unload()`)
  const handleSafeExitOrEnd = async (action: "lobby" | "end_game") => {
    setIsUnloading(true);
    try {
      await unloadRef.current();
    } catch (e) {
      console.warn("[UnityGameCanvas] Safe unload warning:", e);
    } finally {
      setIsUnloading(false);
    }

    if (action === "lobby") {
      await onReturnToLobby();
    } else {
      window.dispatchEvent(
        new CustomEvent("TailoredUnityEvent", {
          detail: { type: "NotifyGameEnded", payload: {} },
        })
      );
    }
  };

  const handleAdCompleted = useCallback(() => {
    const wasRewarded = adBreakState.adKind === "rewarded";
    const placement = adBreakState.placement;
    setAdBreakState((prev) => ({ ...prev, isOpen: false }));
    if (wasRewarded) {
      dispatchToUnity(
        "TailoredManager",
        "CompleteRewardedAd",
        JSON.stringify({ placement, rewarded: true, vipInstantGrant: false })
      );
    } else {
      dispatchToUnity("TailoredManager", "ResumeFromAd", "true");
    }
  }, [adBreakState.adKind, adBreakState.placement, dispatchToUnity]);

  const handleAdDismissedEarly = useCallback(() => {
    const placement = adBreakState.placement;
    setAdBreakState((prev) => ({ ...prev, isOpen: false }));
    dispatchToUnity(
      "TailoredManager",
      "CompleteRewardedAd",
      JSON.stringify({ placement, rewarded: false, vipInstantGrant: false })
    );
  }, [adBreakState.placement, dispatchToUnity]);

  // Helper to simulate `.jslib` outbound events from the interactive test harness
  const emitSimulatedUnityEvent = (
    type: TailoredUnityEventDetail["type"],
    payload: TailoredUnityEventDetail["payload"] = {}
  ) => {
    window.dispatchEvent(
      new CustomEvent("TailoredUnityEvent", {
        detail: { type, payload },
      })
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Top Safeguards & Status Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-white">{game.title}</span>
          <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
            {game.sync_type === "multiplayer_ngo"
              ? "Unity NGO + Relay"
              : "Synced Single-Player"}
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
              keyboardCaptured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
            title="WebGLInput.captureAllKeyboardInput status"
          >
            <Keyboard className="h-3 w-3" />
            <span>
              Unity Keys: {keyboardCaptured ? "Captured" : "Released for Chat"}
            </span>
          </span>

          {isHost && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                antiThrottleActive
                  ? "bg-cyan-500/15 text-cyan-300"
                  : "bg-slate-800 text-slate-400"
              }`}
              title="Silent Web Audio Oscillator + Web Worker Heartbeat keeps Host NGO loop alive when alt-tabbed"
            >
              <Activity className="h-3 w-3" />
              <Volume2 className="h-3 w-3" />
              <span>Host Anti-Throttle Active</span>
            </span>
          )}

          {party.network_room_code && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              <Wifi className="h-3 w-3" />
              <span>Relay: {party.network_room_code}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isHost && (
            <>
              <button
                type="button"
                disabled={isUnloading}
                onClick={() => handleSafeExitOrEnd("end_game")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Finish Match & Show Podium</span>
              </button>
              <button
                type="button"
                disabled={isUnloading}
                onClick={() => handleSafeExitOrEnd("lobby")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isUnloading ? "Unloading WASM..." : "Switch Game"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main 16:9 Unity WebGL Canvas Container + Ad Overlay */}
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl">
        {/* Ad Overlay Controller wrapping the Unity Canvas */}
        <AdOverlayController
          isOpen={adBreakState.isOpen}
          placement={adBreakState.placement}
          isAdFree={isAdFree}
          isRewardedAdFree={isRewardedAdFree}
          adKind={adBreakState.adKind}
          isHost={isHost}
          onAdCompleted={handleAdCompleted}
          onAdDismissedEarly={handleAdDismissedEarly}
          onOpenHostUpgrade={onOpenHostUpgrade}
        />

        {hasRealBinary ? (
          <RealUnityBinaryMount
            baseUrl={game.r2_base_url}
            prefix={game.build_file_prefix || "Build"}
            onSendMessageReady={(sendFn, unloadFn) => {
              sendMessageRef.current = sendFn;
              unloadRef.current = unloadFn;
            }}
          />
        ) : (
          /* Interactive TailoredSDK WebGL Bridge Simulator for immediate testing */
          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/50 p-5 overflow-y-auto">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-bold text-indigo-300">
                    <Cpu className="h-3.5 w-3.5" />
                    TailoredSDK Interactive WebGL Bridge Runtime
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Round #{party.current_round || 1}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-white">
                  {game.title} — Live Bridge & Session Inspector
                </h3>
                <p className="text-xs text-slate-400">
                  No compiled `.wasm.br` found at{" "}
                  <code className="text-slate-300">{game.r2_base_url}</code> yet
                  — running interactive `.jslib` bridge harness so you can test
                  all Web ↔ Unity events right now!
                </p>
              </div>

              {receivedSession && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-[11px]">
                  <div className="font-semibold text-emerald-400">
                    ✓ InitializeSession Received
                  </div>
                  <div className="text-slate-400">
                    User:{" "}
                    <strong className="text-white">
                      {receivedSession.currentUser.username}
                    </strong>{" "}
                    ({receivedSession.currentUser.isHost ? "Host" : "Guest"})
                  </div>
                  <div className="text-slate-400">
                    Party Roster:{" "}
                    <strong className="text-white">
                      {receivedSession.partyMembers.length} players
                    </strong>{" "}
                    • AdFree:{" "}
                    <strong className="text-amber-300">
                      {String(receivedSession.isAdFree)}
                    </strong>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Controls Emulating Unity C# TailoredSDK Calls */}
            <div className="my-3 grid gap-3 md:grid-cols-2">
              {/* Left Column: Score & Ad Break Triggers */}
              <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  1. Gameplay, Scoring & Commercial Breaks
                </h4>

                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] font-semibold uppercase text-slate-400">
                      Your Score Value
                    </label>
                    <input
                      type="number"
                      value={simScore}
                      onChange={(e) => setSimScore(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      emitSimulatedUnityEvent("SubmitScore", {
                        score: simScore,
                        metadata: { round: party.current_round || 1 },
                      })
                    }
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>SubmitScore({simScore})</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      emitSimulatedUnityEvent("RequestCommercialBreak", {
                        placement: "midgame_level_complete",
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>RequestCommercialBreak()</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      emitSimulatedUnityEvent("RequestRewardedAd", {
                        placement: "bonus_hint_revealed",
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>RequestRewardedAd()</span>
                  </button>

                  {isHost && (
                    <button
                      type="button"
                      onClick={() =>
                        emitSimulatedUnityEvent("NotifyGameEnded", {
                          summaryJson: '{"winner":"party"}',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/20 px-3 py-2 text-xs font-bold text-indigo-200 hover:bg-indigo-500/30"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>NotifyGameEnded()</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Right Column: Networking (NGO Relay Join Code & Realtime Broadcast) */}
              <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  2. Multiplayer Relay & Realtime Broadcast
                </h4>

                {isHost ? (
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] font-semibold uppercase text-slate-400">
                        Unity Relay Join Code (Host NGO)
                      </label>
                      <input
                        type="text"
                        value={simRelayCode}
                        onChange={(e) => setSimRelayCode(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        emitSimulatedUnityEvent("PublishRelayCode", {
                          joinCode: simRelayCode,
                        })
                      }
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-500"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      <span>PublishRelayCode()</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs text-slate-300">
                    Guest Auto-Join Relay Code:{" "}
                    <strong className="font-mono text-cyan-300">
                      {party.network_room_code || "Waiting for Host..."}
                    </strong>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={simCustomEventText}
                    onChange={(e) => setSimCustomEventText(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      emitSimulatedUnityEvent("BroadcastPartyEvent", {
                        eventName: "PLAYER_ACTION",
                        data: simCustomEventText,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Broadcast Event</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live Two-Way Bridge Console */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Live TailoredWebBridge Event Log</span>
                <button
                  type="button"
                  onClick={() => emitSimulatedUnityEvent("OnUnityReady")}
                  className="text-indigo-400 hover:underline"
                >
                  Re-send OnUnityReady()
                </button>
              </div>
              <div className="max-h-24 space-y-1 overflow-y-auto font-mono text-[11px]">
                {bridgeLogs.length === 0 ? (
                  <p className="text-slate-600">
                    Waiting for bridge activity...
                  </p>
                ) : (
                  bridgeLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-2">
                      <span
                        className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                          log.direction === "WEB->UNITY"
                            ? "bg-indigo-500/20 text-indigo-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {log.direction}
                      </span>
                      <span className="truncate text-slate-300">{log.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Safeguard Info Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 text-indigo-400" />
          <span>
            Safeguards Active: Automatic{" "}
            <code className="text-slate-400">await unload()</code> on game
            switch • HTML Input Keyboard Capture Guard • Host Tab-Throttling
            Audio/Worker Lock
          </span>
        </span>
      </div>
    </div>
  );
}
