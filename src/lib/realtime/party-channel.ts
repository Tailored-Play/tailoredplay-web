"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { EventPacket, OrderedEvents } from "@/lib/realtime/ordered-events";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { notifyBroadcast, subscribeToPlatformEvents } from "@/lib/store/platform-store";
import type { PartyMessage } from "@/types/database";

export interface PartyRealtimeHandlers {
  onPartyChanged?: () => void;
  onMembersChanged?: (onlineUserIds: string[]) => void;
  onScoresChanged?: () => void;
  onMessagesChanged?: () => void;
  onChatMessage?: (message: PartyMessage) => void;
  onUnityEvent?: (payload: unknown) => void;
  onAdBreakTriggered?: (placement: string) => void;
  onReconnected?: () => void;
  onConnectionChange?: (isConnected: boolean) => void;
}

const activeParties = new Map<
  string,
  {
    channel: RealtimeChannel;
    events: OrderedEvents;
    /** Sends this player's presence, with how far they are before a match. */
    track: () => void;
    tellStartStates: () => void;
  }
>();

/** The host sends the full match state every second, so only the newest matters. */
const SNAPSHOT_EVENT = "__tp_mp_snapshot";

/**
 * Broadcasts a gameplay event to all OTHER devices in the party.
 * - In Supabase mode: sends on the private party channel, in order and with resends.
 * - In local demo mode: sends via BroadcastChannel (which also skips self-echo).
 */
export function broadcastPartyUnityEvent(
  partyId: string,
  payload: unknown
): void {
  const active = activeParties.get(partyId);
  if (active) {
    active.events.publish(payload);
    return;
  }

  notifyBroadcast({
    type: "UNITY_CUSTOM_EVENT",
    partyId,
    payload,
  });
}

export function broadcastPartyAdBreak(
  partyId: string,
  placement: string
): void {
  const channel = activeParties.get(partyId)?.channel;
  if (channel) {
    void channel.send({
      type: "broadcast",
      event: "ad_break",
      payload: { placement },
    });
    return;
  }

  notifyBroadcast({
    type: "PARTY_AD_BREAK_TRIGGERED",
    partyId,
    payload: { placement },
  });
}

/**
 * Broadcasts a newly persisted chat message to all OTHER devices in the party.
 * Complements `postgres_changes` so messages arrive immediately without waiting on WAL.
 */
export function broadcastPartyChatMessage(
  partyId: string,
  message: PartyMessage
): void {
  const channel = activeParties.get(partyId)?.channel;
  if (channel) {
    void channel.send({
      type: "broadcast",
      event: "chat_message",
      payload: message,
    });
  }
}

/**
 * Notifies other devices in the party that the roster changed (join or rename).
 */
export function broadcastPartyRosterChanged(partyId: string): void {
  const channel = activeParties.get(partyId)?.channel;
  if (channel) {
    void channel.send({
      type: "broadcast",
      event: "roster_changed",
      payload: { partyId },
    });
  }
}

// -----------------------------------------------------------------------------
// The ready step before a match
// -----------------------------------------------------------------------------

/** What one player's page tells the others before a match. */
export interface StartState {
  /** The match it is about. Anything else is from an earlier round. */
  match: string;
  loaded: boolean;
  ready: boolean;
  /** 0 before, 1 while the timer runs, 2 once the match may start. */
  go: 0 | 1 | 2;
}

type StartWatcher = (partyId: string, states: Record<string, StartState>) => void;
const startWatchers = new Set<StartWatcher>();
/** This player's own state, told again whenever the channel connects. */
let myStart: { partyId: string; userId: string; state: StartState } | null = null;

/** Tells the party how far this player is. Presence keeps it for whoever joins later. */
export function shareStartState(partyId: string, userId: string, state: StartState): void {
  myStart = { partyId, userId, state };
  if (getSupabaseBrowserClient()) activeParties.get(partyId)?.track();
  else notifyBroadcast({ type: "START_STATE", partyId, payload: { [userId]: state } });
}

/** Two tabs of one player count as the one that is further. */
function furthest(states: StartState[]): StartState {
  const last = states[states.length - 1];
  return states
    .filter((s) => s.match === last.match)
    .reduce((a, b) => ({
      match: a.match,
      loaded: a.loaded || b.loaded,
      ready: a.ready || b.ready,
      go: Math.max(a.go, b.go) as StartState["go"],
    }));
}

/** Calls back with everyone's state, now and on every change. */
export function watchStartStates(
  partyId: string,
  onChange: (states: Record<string, StartState>) => void
): () => void {
  if (getSupabaseBrowserClient()) {
    const watcher: StartWatcher = (id, states) => {
      if (id === partyId) onChange(states);
    };
    startWatchers.add(watcher);
    activeParties.get(partyId)?.tellStartStates();
    return () => {
      startWatchers.delete(watcher);
    };
  }
  // Without a database the tabs of one browser tell each other, and greet whoever is new
  let known: Record<string, StartState> = {};
  return subscribeToPlatformEvents((packet) => {
    if (packet.type !== "START_STATE" || packet.partyId !== partyId) return;
    const news = packet.payload as Record<string, StartState>;
    const isNew = Object.keys(news).some((id) => known[id]?.match !== news[id].match);
    known = { ...known, ...news };
    onChange(known);
    if (isNew && myStart?.partyId === partyId && !(myStart.userId in news)) {
      shareStartState(partyId, myStart.userId, myStart.state);
    }
  });
}

/**
 * Subscribes a user to a single private Supabase Realtime channel per party:
 * - Explicitly sets the Realtime JWT via `setAuth()` before subscribing (required for `private: true`)
 * - Broadcast (self: false) for low-latency Unity gameplay events, ad breaks, chat, and roster updates
 * - Presence for live online/offline roster tracking
 * - Postgres Changes for party state, members, scores, and chat
 *
 * Returns the unsubscribe function, or null if Supabase is not configured
 * (local demo mode uses BroadcastChannel).
 */
export function subscribeToPartyRealtime(
  partyId: string,
  user: { id: string; username: string },
  handlers: PartyRealtimeHandlers
): (() => void) | null {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return null;
  }

  const topic = `party:${partyId}`;
  let hasSubscribedOnce = false;
  let disposed = false;

  const channel = supabase.channel(topic, {
    config: {
      private: true,
      broadcast: { self: false, ack: false },
      presence: { key: user.id },
    },
  });

  const events = new OrderedEvents({
    send: (packet) => {
      void channel.send({
        type: "broadcast",
        event: "unity_event",
        payload: packet,
      });
    },
    deliver: (payload) => handlers.onUnityEvent?.(payload),
    replaceKey: (payload) =>
      (payload as { eventName?: string }).eventName === SNAPSHOT_EVENT
        ? SNAPSHOT_EVENT
        : null,
  });

  let isJoined = false;
  const onlineAt = new Date().toISOString();
  const track = () => {
    if (!isJoined) return;
    const start = myStart?.partyId === partyId && myStart.userId === user.id ? myStart.state : undefined;
    void channel.track({ userId: user.id, username: user.username, onlineAt, start });
  };
  const tellStartStates = () => {
    const states = Object.entries(channel.presenceState<{ start?: StartState }>()).flatMap(
      ([id, metas]): Array<[string, StartState]> => {
        const starts = metas.flatMap((meta) => meta.start ?? []);
        return starts.length ? [[id, furthest(starts)]] : [];
      }
    );
    startWatchers.forEach((tell) => tell(partyId, Object.fromEntries(states)));
  };
  activeParties.set(partyId, { channel, events, track, tellStartStates });

  const extractOnlineIds = (): string[] => {
    const state = channel.presenceState();
    return Object.keys(state);
  };

  channel
    .on("broadcast", { event: "unity_event" }, ({ payload }) => {
      events.receive(payload as EventPacket);
    })
    .on("broadcast", { event: "ad_break" }, ({ payload }) => {
      const placement = (payload as { placement?: string })?.placement || "midgame";
      handlers.onAdBreakTriggered?.(placement);
    })
    .on("broadcast", { event: "chat_message" }, ({ payload }) => {
      const msg = payload as PartyMessage | undefined;
      if (msg && msg.id && msg.party_id === partyId) {
        handlers.onChatMessage?.(msg);
      } else {
        handlers.onMessagesChanged?.();
      }
    })
    .on("broadcast", { event: "roster_changed" }, () => {
      handlers.onMembersChanged?.(extractOnlineIds());
    })
    .on("presence", { event: "sync" }, () => {
      tellStartStates();
      handlers.onMembersChanged?.(extractOnlineIds());
    })
    .on("presence", { event: "join" }, () => {
      handlers.onMembersChanged?.(extractOnlineIds());
    })
    .on("presence", { event: "leave" }, () => {
      handlers.onMembersChanged?.(extractOnlineIds());
    })
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "parties",
        filter: `id=eq.${partyId}`,
      },
      () => {
        handlers.onPartyChanged?.();
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "party_members",
        filter: `party_id=eq.${partyId}`,
      },
      () => {
        handlers.onMembersChanged?.(extractOnlineIds());
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "scores",
        filter: `party_id=eq.${partyId}`,
      },
      () => {
        handlers.onScoresChanged?.();
      }
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "party_messages",
        filter: `party_id=eq.${partyId}`,
      },
      () => {
        handlers.onMessagesChanged?.();
      }
    );

  // Keep Realtime's JWT in sync with auth token refreshes
  const {
    data: { subscription: authSubscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.access_token) {
      void supabase.realtime.setAuth(session.access_token);
    }
  });

  // Private channels require Realtime auth to be set BEFORE subscribing
  void (async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (disposed) return;
      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }
    } catch (err) {
      console.warn("[realtime] Failed to set auth token:", err);
    }

    if (disposed) return;

    channel.subscribe(async (status, err) => {
      if (disposed) return;
      isJoined = status === "SUBSCRIBED";
      if (status !== "SUBSCRIBED") {
        events.disconnected();
        handlers.onConnectionChange?.(false);
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn(`[realtime] Channel ${topic} status=${status}`, err ?? "");
        }
      } else {
        events.connected();
        handlers.onConnectionChange?.(true);
        track();
        // Announce our presence to peers already in the room
        void channel.send({
          type: "broadcast",
          event: "roster_changed",
          payload: { partyId },
        });
        if (hasSubscribedOnce) {
          handlers.onReconnected?.();
        }
        hasSubscribedOnce = true;
      }
    });
  })();

  return () => {
    disposed = true;
    authSubscription.unsubscribe();
    events.stop();
    if (activeParties.get(partyId)?.channel === channel) {
      activeParties.delete(partyId);
    }
    void supabase.removeChannel(channel);
  };
}
