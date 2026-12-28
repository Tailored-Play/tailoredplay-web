"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Unity, useUnityContext } from "react-unity-webgl";
import JSZip from "jszip";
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
import { subscribeToPlatformEvents } from "@/lib/store/platform-store";
import { generateAvatarUrl } from "@/lib/identity";
import {
  broadcastPartyAdBreak,
  broadcastPartyUnityEvent,
} from "@/lib/realtime/party-channel";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileArchive,
  Keyboard,
  LogOut,
  Play,
  Radio,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  Send,
  ShieldAlert,
  Sliders,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  Wifi,
} from "lucide-react";

const IS_DEV = process.env.NODE_ENV === "development";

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
      return;
    }

    let audioCtx: AudioContext | null = null;
    let oscillator: OscillatorNode | null = null;
    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let activeTimer: ReturnType<typeof setTimeout> | null = null;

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
      activeTimer = setTimeout(() => setIsActive(true), 0);
    } catch (e) {
      console.warn("[HostAntiThrottle] Web Worker init skipped:", e);
    }

    return () => {
      if (activeTimer) clearTimeout(activeTimer);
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

  return enabled && isActive;
}

function classifyUnityZipEntry(entryName: string): {
  targetFileName: string;
  contentType: string;
  contentEncoding?: string;
} | null {
  const lower = entryName.toLowerCase();
  if (lower.endsWith(".loader.js")) {
    return {
      targetFileName: "Build.loader.js",
      contentType: "application/javascript",
    };
  }
  if (lower.endsWith(".framework.js.br")) {
    return {
      targetFileName: "Build.framework.js.br",
      contentType: "application/javascript",
      contentEncoding: "br",
    };
  }
  if (lower.endsWith(".wasm.br")) {
    return {
      targetFileName: "Build.wasm.br",
      contentType: "application/wasm",
      contentEncoding: "br",
    };
  }
  if (lower.endsWith(".data.br")) {
    return {
      targetFileName: "Build.data.br",
      contentType: "application/octet-stream",
      contentEncoding: "br",
    };
  }
  if (lower.endsWith(".framework.js.gz")) {
    return {
      targetFileName: "Build.framework.js.gz",
      contentType: "application/javascript",
      contentEncoding: "gzip",
    };
  }
  if (lower.endsWith(".wasm.gz")) {
    return {
      targetFileName: "Build.wasm.gz",
      contentType: "application/wasm",
      contentEncoding: "gzip",
    };
  }
  if (lower.endsWith(".data.gz")) {
    return {
      targetFileName: "Build.data.gz",
      contentType: "application/octet-stream",
      contentEncoding: "gzip",
    };
  }
  if (lower.endsWith(".framework.js")) {
    return {
      targetFileName: "Build.framework.js",
      contentType: "application/javascript",
    };
  }
  if (lower.endsWith(".wasm")) {
    return {
      targetFileName: "Build.wasm",
      contentType: "application/wasm",
    };
  }
  if (lower.endsWith(".data")) {
    return {
      targetFileName: "Build.data",
      contentType: "application/octet-stream",
    };
  }
  return null;
}

interface RealUnityBinaryMountProps {
  baseUrl: string;
  prefix: string;
  compressionType: "br" | "gz" | "none";
  onSendMessageReady: (
    sendFn: (go: string, method: string, param?: string) => void,
  ) => void;
}

/**
 * Inner component that mounts `useUnityContext` from `react-unity-webgl`
 * adapting cleanly to Brotli (.br), Gzip (.gz), or uncompressed WebGL builds.
 */
function RealUnityBinaryMount({
  baseUrl,
  prefix,
  compressionType,
  onSendMessageReady,
}: RealUnityBinaryMountProps) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const suffix =
    compressionType === "br" ? ".br" : compressionType === "gz" ? ".gz" : "";

  const {
    unityProvider,
    sendMessage,
    isLoaded,
    loadingProgression,
    initialisationError,
  } = useUnityContext({
    loaderUrl: `${cleanBase}/${prefix}.loader.js`,
    dataUrl: `${cleanBase}/${prefix}.data${suffix}`,
    frameworkUrl: `${cleanBase}/${prefix}.framework.js${suffix}`,
    codeUrl: `${cleanBase}/${prefix}.wasm${suffix}`,
  });

  useEffect(() => {
    onSendMessageReady(
      (go, method, param) => {
        if (isLoaded) {
          sendMessage(go, method, param);
        }
      }
    );
  }, [isLoaded, sendMessage, onSendMessageReady]);

  if (initialisationError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-6 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h4 className="text-base font-bold text-white">
          Unable to start game
        </h4>
        <p className="mt-1.5 max-w-md text-xs text-slate-400">
          Your browser could not initialize WebGL for this game. Make sure
          hardware acceleration is enabled or try refreshing the page.
        </p>
        <p className="mt-2 max-w-md rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-[11px] text-rose-300">
          {String(initialisationError)}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-slate-950">
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950 p-6 text-center">
          <div className="mb-3 h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
          <p className="text-sm font-bold text-white">
            Loading Game ({Math.round(loadingProgression * 100)}%)
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Preparing your session...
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
  onToggleAdFree?: () => Promise<void>;
  onToggleRewardedAdFree?: () => Promise<void>;
  onUpdateAdCooldown?: (seconds: number) => Promise<void>;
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
  onToggleAdFree,
  onToggleRewardedAdFree,
  onUpdateAdCooldown,
}: UnityGameCanvasProps) {
  const isHost = party.host_id === currentUser.id;
  const matchId = `${game.id}:${party.current_round}`;
  const antiThrottleActive = useHostAntiThrottle(isHost);

  const [hasRealBinary, setHasRealBinary] = useState<boolean | null>(null);
  const [compressionType, setCompressionType] = useState<"br" | "gz" | "none">("br");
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

  // Inspector & Dev Controls State
  const [showConsole, setShowConsole] = useState(true);
  const [hotZipStatus, setHotZipStatus] = useState<string | null>(null);
  const [isUploadingHotZip, setIsUploadingHotZip] = useState(false);
  const hotZipInputRef = useRef<HTMLInputElement | null>(null);

  // Bridge Simulator State & Console Logs
  const [bridgeLogs, setBridgeLogs] = useState<
    Array<{ id: string; timestamp: string; direction: "WEB->UNITY" | "UNITY->WEB"; text: string }>
  >([]);
  const [isPhoneFullView, setIsPhoneFullView] = useState(true);
  const [rotatePromptDismissed, setRotatePromptDismissed] = useState(false);
  const [simScore, setSimScore] = useState<number>(() =>
    Math.floor(450 + Math.random() * 500)
  );
  const [simRelayCode, setSimRelayCode] = useState<string>(
    () =>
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

  const appendLog = useCallback(
    (direction: "WEB->UNITY" | "UNITY->WEB", text: string) => {
      const now = new Date();
      const timeStr = `${now.toTimeString().split(" ")[0]}.${String(now.getMilliseconds()).padStart(3, "0")}`;
      setBridgeLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          timestamp: timeStr,
          direction,
          text,
        },
        ...prev.slice(0, 39),
      ]);
    },
    []
  );

  // Unified sendMessage dispatcher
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

  // Build the InitializeSession payload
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
          generateAvatarUrl(m.profile?.username || m.user_id),
        isHost: m.user_id === party.host_id,
      })),
    };
  }, [
    party,
    game.sync_type,
    isAdFree,
    isRewardedAdFree,
    monetization.midgame_ad_cooldown_seconds,
    currentUser,
    isHost,
    members,
  ]);

  // Push updated party roster to Unity whenever members join or leave (H4)
  useEffect(() => {
    const bridgeMembers = members.map((m) => ({
      id: m.user_id,
      username: m.profile?.username || "Guest",
      avatarUrl: m.profile?.avatar_url || "",
      isHost: m.user_id === party.host_id,
    }));
    sendMessageRef.current(
      "TailoredManager",
      "ReceivePartyMembers",
      JSON.stringify({ partyMembers: bridgeMembers })
    );
  }, [members, party.host_id]);

  // Sync ad status updates live to Unity
  useEffect(() => {
    sendMessageRef.current(
      "TailoredManager",
      "UpdateAdStatus",
      JSON.stringify({
        isAdFree,
        isRewardedAdFree,
        adCooldownSeconds: monetization.midgame_ad_cooldown_seconds ?? 120,
      })
    );
  }, [isAdFree, isRewardedAdFree, monetization.midgame_ad_cooldown_seconds]);

  // Probe whether real Unity WebGL build exists and detect compression format
  const probeBinary = useCallback(async () => {
    const cleanBase = game.r2_base_url.replace(/\/$/, "");
    const prefix = game.build_file_prefix || "Build";
    const loaderUrl = `${cleanBase}/${prefix}.loader.js`;

    try {
      const loaderRes = await fetch(loaderUrl, { method: "HEAD" });
      if (!loaderRes.ok) {
        setHasRealBinary(false);
        return;
      }

      // Check compression format: Brotli -> Gzip -> None
      let comp: "br" | "gz" | "none" = "none";
      try {
        const brRes = await fetch(`${cleanBase}/${prefix}.wasm.br`, { method: "HEAD" });
        if (brRes.ok) {
          comp = "br";
        } else {
          const gzRes = await fetch(`${cleanBase}/${prefix}.wasm.gz`, { method: "HEAD" });
          if (gzRes.ok) {
            comp = "gz";
          } else {
            comp = "none";
          }
        }
      } catch {
        comp = "none";
      }

      setCompressionType(comp);
      setHasRealBinary(true);
    } catch {
      setHasRealBinary(false);
    }
  }, [game.r2_base_url, game.build_file_prefix]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void probeBinary();
    }, 0);
    return () => clearTimeout(timer);
  }, [probeBinary]);

  const handleSendMessageReady = useCallback(
    (
      sendFn: (go: string, method: string, param?: string) => void,
    ) => {
      sendMessageRef.current = sendFn;
    },
    []
  );

  // Client-side Hot .zip Drop & Extractor
  const handleHotZipUpload = async (file: File) => {
    if (!file) return;
    setIsUploadingHotZip(true);
    setHotZipStatus("Inspecting .zip archive in browser...");

    try {
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter((f) => !f.dir);
      const discovered: Array<{
        targetFileName: string;
        contentType: string;
        blob: Blob;
      }> = [];

      for (const entry of entries) {
        const classification = classifyUnityZipEntry(entry.name);
        if (classification) {
          const blob = await entry.async("blob");
          discovered.push({
            targetFileName: classification.targetFileName,
            contentType: classification.contentType,
            blob,
          });
        }
      }

      if (discovered.length === 0) {
        setHotZipStatus("No Unity WebGL artifacts found in .zip (.loader.js, .wasm, etc.)");
        setIsUploadingHotZip(false);
        return;
      }

      for (let i = 0; i < discovered.length; i++) {
        const item = discovered[i];
        setHotZipStatus(`Uploading ${item.targetFileName} (${i + 1}/${discovered.length})...`);

        const formData = new FormData();
        formData.append("slug", game.slug);
        formData.append("fileName", item.targetFileName);
        formData.append(
          "file",
          new File([item.blob], item.targetFileName, {
            type: item.contentType,
          })
        );

        const res = await fetch("/api/admin/local-upload", {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          throw new Error(`Failed uploading ${item.targetFileName}`);
        }
      }

      setHotZipStatus(`Build hot-deployed to /builds/${game.slug}! Reloading canvas...`);
      await probeBinary();
      setTimeout(() => setHotZipStatus(null), 3500);
    } catch (err) {
      console.error("[UnityGameCanvas] Hot .zip upload failed:", err);
      setHotZipStatus("Hot .zip deploy failed. Check console.");
    } finally {
      setIsUploadingHotZip(false);
    }
  };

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

            if (isHost) {
              broadcastPartyAdBreak(party.id, placement);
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
          if (isHost) {
            await onNotifyGameEnded();
          }
          break;
        }
        case "BroadcastPartyEvent": {
          broadcastPartyUnityEvent(party.id, {
            senderId: currentUser.id,
            senderName: currentUser.username,
            matchId,
            eventName: detail.payload?.eventName || "custom",
            payloadJson: detail.payload?.data || "{}",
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
    isRewardedAdFree,
    isHost,
    monetization.enable_midgame_ads,
    monetization.enable_rewarded_ads,
    monetization.midgame_ad_cooldown_seconds,
    onNotifyGameEnded,
    onPublishRelayCode,
    onSubmitScore,
    party.id,
    matchId,
  ]);

  // Hand the room code to a guest whose game loaded before the host's room existed
  const roomCode = party.network_room_code;
  useEffect(() => {
    if (!isHost && roomCode) {
      sendMessageRef.current("TailoredManager", "ReceiveRelayCode", roomCode);
    }
  }, [isHost, roomCode]);

  // Forward incoming party events to Unity
  useEffect(() => {
    const handlePacket = (packet: {
      type: string;
      partyId?: string;
      payload?: unknown;
    }) => {
      if (packet.partyId && packet.partyId !== party.id) return;

      if (packet.type === "PARTY_AD_BREAK_TRIGGERED" && !isHost) {
        const data = packet.payload as { placement?: string };
        const plc = data?.placement || "midgame";
        if (!isAdFree && monetization.enable_midgame_ads) {
          dispatchToUnity("TailoredManager", "PauseForExternalAd", plc);
          setAdBreakState({ isOpen: true, placement: plc, adKind: "commercial" });
        }
      } else if (packet.type === "UNITY_CUSTOM_EVENT") {
        const data = packet.payload as
          | { senderId?: string; matchId?: string }
          | undefined;
        if (data?.senderId && data.senderId === currentUser.id) return;
        // After a reconnect, moves from an earlier round can still arrive
        if (data?.matchId && data.matchId !== matchId) return;
        dispatchToUnity(
          "TailoredManager",
          "ReceivePartyEvent",
          JSON.stringify(packet.payload)
        );
      }
    };

    const unsub = subscribeToPlatformEvents(handlePacket);
    const onRealtimeWindowEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        type: string;
        partyId?: string;
        payload?: unknown;
      };
      if (detail) handlePacket(detail);
    };
    window.addEventListener("TailoredRealtimePartyEvent", onRealtimeWindowEvent);
    return () => {
      unsub();
      window.removeEventListener(
        "TailoredRealtimePartyEvent",
        onRealtimeWindowEvent
      );
    };
  }, [
    party.id,
    isHost,
    isAdFree,
    monetization.enable_midgame_ads,
    currentUser.id,
    dispatchToUnity,
    matchId,
  ]);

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

  // Critical WebGL Safeguard #1: Keyboard Capture Guard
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

  // Leaving the game view unmounts <Unity>, which quits the game itself.
  // Quitting here as well makes that second quit never finish, and the
  // library then leaves its hidden cleanup canvas on the page.
  const handleSafeExitOrEnd = async (action: "lobby" | "end_game") => {
    if (action === "lobby") {
      setIsUnloading(true);
      try {
        await onReturnToLobby();
      } finally {
        setIsUnloading(false);
      }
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
      {/* Top Status & Safeguards Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-white">{game.title}</span>
          <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
            {game.sync_type === "multiplayer_ngo"
              ? "Live Multiplayer"
              : "Synced Party"}
          </span>

          {IS_DEV && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                hasRealBinary
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}
            >
              <Cpu className="h-3 w-3" />
              <span>
                {hasRealBinary
                  ? `Real WebGL (${compressionType.toUpperCase()})`
                  : "Bridge Simulator"}
              </span>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
              keyboardCaptured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
          >
            <Keyboard className="h-3 w-3" />
            <span>
              Controls: {keyboardCaptured ? "In-Game" : "Paused for Chat"}
            </span>
          </span>

          {IS_DEV && isHost && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                antiThrottleActive
                  ? "bg-cyan-500/15 text-cyan-300"
                  : "bg-slate-800 text-slate-400"
              }`}
              title="Keeps Host connection active while switching browser tabs"
            >
              <Activity className="h-3 w-3" />
              <Volume2 className="h-3 w-3" />
              <span>Host Background Sync</span>
            </span>
          )}

          {IS_DEV && party.network_room_code && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              <Wifi className="h-3 w-3" />
              <span>Room: {party.network_room_code}</span>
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
                <span>Show Podium</span>
              </button>
              <button
                type="button"
                disabled={isUnloading}
                onClick={() => handleSafeExitOrEnd("lobby")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isUnloading ? "Unloading..." : "Switch Game"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main 16:9 Unity WebGL Canvas Container + Ad Overlay */}
      {/* On a phone held sideways the game takes the whole screen (landscape is the only phone layout). */}
      <div
        className={`relative aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl ${
          isPhoneFullView
            ? "phone-landscape:fixed phone-landscape:inset-0 phone-landscape:z-[45] phone-landscape:aspect-auto phone-landscape:overscroll-none phone-landscape:rounded-none phone-landscape:border-0 phone-landscape:pb-[var(--tp-safe-bottom)] phone-landscape:pl-[var(--tp-safe-left)] phone-landscape:pr-[var(--tp-safe-right)] phone-landscape:pt-[var(--tp-safe-top)]"
            : ""
        }`}
      >
        <button
          type="button"
          onClick={() => setIsPhoneFullView((v) => !v)}
          aria-label={isPhoneFullView ? "Show party page" : "Fill screen with game"}
          className="absolute left-[var(--tp-safe-left)] top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-r-xl bg-slate-950/60 text-white phone-landscape:flex"
        >
          {isPhoneFullView ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
        {!rotatePromptDismissed && (
          <div className="absolute inset-0 z-20 hidden flex-col items-center justify-center gap-2 bg-slate-950 p-4 text-center phone-portrait:flex">
            <RotateCw className="h-7 w-7 text-indigo-300" />
            <p className="text-sm font-bold text-white">
              Turn your phone sideways to play
            </p>
            <button
              type="button"
              onClick={() => setRotatePromptDismissed(true)}
              className="min-h-11 px-4 text-xs font-semibold text-slate-300 underline"
            >
              Play upright anyway
            </button>
          </div>
        )}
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
            compressionType={compressionType}
            onSendMessageReady={handleSendMessageReady}
          />
        ) : hasRealBinary === null ? (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-6 text-center">
            <div className="mb-3 h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
            <p className="text-sm font-bold text-white">Preparing {game.title}...</p>
          </div>
        ) : !IS_DEV ? (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h4 className="text-base font-bold text-white">
              {game.title} is temporarily unavailable
            </h4>
            <p className="mt-1.5 max-w-md text-xs text-slate-400">
              We couldn&apos;t reach the game files right now. Please try again in a moment or pick another game from the lobby.
            </p>
            <button
              type="button"
              onClick={probeBinary}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Try Again</span>
            </button>
          </div>
        ) : (
          /* High-End Interactive Standby & Warning Screen when no compiled WebGL binary is present */
          <div className="relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/20 p-6 overflow-y-auto">
            {/* Top Warning Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 backdrop-blur-md shadow-lg shadow-amber-500/5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/20 text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                    No Unity WebGL Binary Loaded for &ldquo;{game.title}&rdquo;
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Target build path <code className="font-mono text-amber-300">{game.r2_base_url}</code> does not have compiled WebGL files (<code className="font-mono text-slate-200">{game.build_file_prefix || "Build"}.loader.js</code>).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={probeBinary}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Re-check Binary</span>
                </button>
              </div>
            </div>

            {/* Center: Modern Drag & Drop Zone + Quick Unity Instructions */}
            <div className="my-auto py-3 grid gap-4 md:grid-cols-2 max-w-4xl mx-auto w-full">
              {/* Option 1: Drop .zip directly */}
              <div
                onClick={() => hotZipInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.name.endsWith(".zip")) {
                    handleHotZipUpload(file);
                  }
                }}
                className="group cursor-pointer flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-500/40 bg-indigo-950/20 p-5 text-center transition hover:border-indigo-400 hover:bg-indigo-950/30 shadow-lg"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-400 transition group-hover:scale-110">
                  <FileArchive className="h-6 w-6" />
                </div>
                <h5 className="mt-3 text-sm font-bold text-white">
                  Drop Unity WebGL <span className="text-indigo-400">.zip</span> Here
                </h5>
                <p className="mt-1 text-xs text-slate-400 max-w-xs">
                  Click or drag your exported WebGL archive to hot-deploy immediately into <code className="text-slate-300">{game.r2_base_url}</code>.
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-indigo-600/25 group-hover:bg-indigo-500">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Select .zip Archive</span>
                </span>
              </div>

              {/* Option 2: 1-Click Unity Editor Export */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    <Cpu className="h-3.5 w-3.5 text-indigo-400" />
                    <span>Unity 6.6 Editor Exporter</span>
                  </div>
                  <h5 className="mt-2 text-sm font-bold text-white">
                    1-Click Direct Local Build
                  </h5>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    In your Unity project menu, run:
                  </p>
                  <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-indigo-300 break-all">
                    TailoredPlay &gt; Build &amp; Deploy Direct to Local Web (Fast Uncompressed)
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Outputs directly into <code className="text-slate-300">public{game.r2_base_url}</code>. Once the build finishes, click &ldquo;Re-check Binary&rdquo; above!
                  </p>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Compression formats:</span>
                  <span className="font-semibold text-emerald-400">Uncompressed, .br, .gz</span>
                </div>
              </div>
            </div>

            {/* Bottom Status / Simulator Note */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2 text-center text-xs text-slate-400">
              ⚡ Bridge Simulator is active: you can test party scoring, commercial breaks, rewarded ads, and relay networking in the toolbar below even before compiling the game.
            </div>
          </div>
        )}
      </div>

      {/* Hidden file input for Hot .zip upload */}
      <input
        type="file"
        ref={hotZipInputRef}
        accept=".zip"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleHotZipUpload(file);
        }}
        className="hidden"
      />

      {/* =====================================================================
          DEV DEBUG TOOLBAR (Development Only — stripped from production bundle)
         ===================================================================== */}
      {IS_DEV && (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-indigo-400" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-white">
              Developer Pipeline & Ad Controls
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => hotZipInputRef.current?.click()}
              disabled={isUploadingHotZip}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50"
            >
              <FileArchive className="h-3.5 w-3.5" />
              <span>{isUploadingHotZip ? "Uploading..." : "Hot .zip Upload"}</span>
            </button>

            <button
              type="button"
              onClick={probeBinary}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
              title="Re-check if Build.loader.js exists"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Build</span>
            </button>

            <button
              type="button"
              onClick={() => setShowConsole((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
            >
              {showConsole ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide Inspector</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Show Bridge Logs ({bridgeLogs.length})</span>
                </>
              )}
            </button>
          </div>
        </div>

        {hotZipStatus && (
          <div className="mt-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
            {hotZipStatus}
          </div>
        )}

        {/* Ad-Free & Cooldown Controls Row */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Ad-Free Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-2.5">
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">
                Commercial Breaks
              </span>
              <span
                className={`text-xs font-extrabold ${
                  isAdFree ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {isAdFree ? "Ad-Free (Bypassed)" : "Ads Active"}
              </span>
            </div>
            {onToggleAdFree && (
              <button
                type="button"
                onClick={onToggleAdFree}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  isAdFree
                    ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    : "bg-emerald-600 text-white hover:bg-emerald-500"
                }`}
              >
                {isAdFree ? "Enable Ads" : "Disable Ads"}
              </button>
            )}
          </div>

          {/* Rewarded Ad-Free Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-2.5">
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">
                VIP Rewarded Perk
              </span>
              <span
                className={`text-xs font-extrabold ${
                  isRewardedAdFree ? "text-emerald-400" : "text-slate-300"
                }`}
              >
                {isRewardedAdFree ? "Instant VIP Grant" : "Show Video Overlay"}
              </span>
            </div>
            {onToggleRewardedAdFree && (
              <button
                type="button"
                onClick={onToggleRewardedAdFree}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  isRewardedAdFree
                    ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    : "bg-indigo-600 text-white hover:bg-indigo-500"
                }`}
              >
                {isRewardedAdFree ? "Turn Off VIP" : "Enable VIP Grant"}
              </button>
            )}
          </div>

          {/* Ad Cooldown Selector */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-2.5">
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">
                Midgame Cooldown
              </span>
              <span className="text-xs font-extrabold text-white">
                {monetization.midgame_ad_cooldown_seconds ?? 120}s
              </span>
            </div>
            {onUpdateAdCooldown && (
              <div className="flex gap-1">
                {[0, 15, 120].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onUpdateAdCooldown(s)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      (monetization.midgame_ad_cooldown_seconds ?? 120) === s
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    {s}s
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Ad Simulators */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-2">
            <button
              type="button"
              onClick={() =>
                emitSimulatedUnityEvent("RequestCommercialBreak", {
                  placement: "dev_manual_break",
                })
              }
              className="flex-1 rounded-lg border border-amber-500/40 bg-amber-500/15 py-1.5 text-center text-[10px] font-bold text-amber-300 hover:bg-amber-500/25"
            >
              Sim Break
            </button>
            <button
              type="button"
              onClick={() =>
                emitSimulatedUnityEvent("RequestRewardedAd", {
                  placement: "dev_manual_rewarded",
                })
              }
              className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-center text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
            >
              Sim Rewarded
            </button>
          </div>
        </div>

        {/* Action Controls: Score, Relay Code, Broadcast */}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {/* Left: Score Submission & Game End */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5">
            <div className="flex-1 min-w-[120px]">
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Score Value
              </label>
              <input
                type="number"
                value={simScore}
                onChange={(e) => setSimScore(Number(e.target.value))}
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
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
              className="mt-3.5 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>SubmitScore({simScore})</span>
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() =>
                  emitSimulatedUnityEvent("NotifyGameEnded", {
                    summaryJson: '{"winner":"party"}',
                  })
                }
                className="mt-3.5 inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-2.5 py-1.5 text-xs font-bold text-indigo-200 hover:bg-indigo-500/30"
              >
                <Play className="h-3 w-3" />
                <span>NotifyGameEnded()</span>
              </button>
            )}
          </div>

          {/* Right: Unity Relay & Custom Event Broadcast */}
          <div className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5">
            {isHost ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={simRelayCode}
                  onChange={(e) => setSimRelayCode(e.target.value)}
                  placeholder="Relay Join Code"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    emitSimulatedUnityEvent("PublishRelayCode", {
                      joinCode: simRelayCode,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-cyan-500"
                >
                  <Radio className="h-3 w-3" />
                  <span>Publish Relay Code</span>
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-300">
                Relay Auto-Join Code:{" "}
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
                placeholder='{"action":"move"}'
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={() =>
                  emitSimulatedUnityEvent("BroadcastPartyEvent", {
                    eventName: "PLAYER_ACTION",
                    data: simCustomEventText,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Send className="h-3 w-3" />
                <span>Broadcast Event</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* =====================================================================
          PERSISTENT LIVE TWO-WAY BRIDGE INSPECTOR & EVENT LOG (Development Only)
         ===================================================================== */}
      {IS_DEV && showConsole && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Live Web ↔ Unity Bridge Event Stream ({bridgeLogs.length})
              </span>
              {receivedSession && (
                <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  ✓ Session Initialized ({receivedSession.partyMembers.length}p)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => emitSimulatedUnityEvent("OnUnityReady")}
                className="text-xs text-indigo-400 hover:underline"
              >
                Re-send OnUnityReady()
              </button>
              <button
                type="button"
                onClick={() => setBridgeLogs([])}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11px]">
            {bridgeLogs.length === 0 ? (
              <p className="text-slate-400">
                Waiting for bridge activity... (Click &ldquo;Re-send OnUnityReady&rdquo; or start gameplay)
              </p>
            ) : (
              bridgeLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-2">
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {log.timestamp}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.2 text-[9px] font-bold ${
                      log.direction === "WEB->UNITY"
                        ? "bg-indigo-500/20 text-indigo-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {log.direction}
                  </span>
                  <span className="break-all text-slate-300">{log.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Safeguard Info Footer (Development Only) */}
      {IS_DEV && (
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 text-indigo-400" />
          <span>
            Safeguards Active: Automatic{" "}
            Game quits when its view closes • HTML Input Keyboard Capture Guard • Host Tab-Throttling Audio/Worker Lock
          </span>
        </span>
      </div>
      )}
    </div>
  );
}
