"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { EventPacket, OrderedEvents } from "@/lib/realtime/ordered-events";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { notifyBroadcast } from "@/lib/store/platform-store";

export interface PartyRealtimeHandlers {
  onPartyChanged?: () => void;
  onMembersChanged?: (onlineUserIds: string[]) => void;
  onScoresChanged?: () => void;
  onMessagesChanged?: () => void;
  onUnityEvent?: (payload: unknown) => void;
  onAdBreakTriggered?: (placement: string) => void;
  onReconnected?: () => void;
}

const activeParties = new Map<
  string,
  { channel: RealtimeChannel; events: OrderedEvents }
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
 * Subscribes a user to a single private Supabase Realtime channel per party:
 * - Broadcast (self: false) for low-latency Unity gameplay events and ad breaks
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

  activeParties.set(partyId, { channel, events });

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
    .on("presence", { event: "sync" }, () => {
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
    )
    .subscribe(async (status) => {
      if (status !== "SUBSCRIBED") {
        events.disconnected();
      } else {
        events.connected();
        await channel.track({
          userId: user.id,
          username: user.username,
          onlineAt: new Date().toISOString(),
        });
        if (hasSubscribedOnce) {
          handlers.onReconnected?.();
        }
        hasSubscribedOnce = true;
      }
    });

  return () => {
    events.stop();
    if (activeParties.get(partyId)?.channel === channel) {
      activeParties.delete(partyId);
    }
    void supabase.removeChannel(channel);
  };
}
