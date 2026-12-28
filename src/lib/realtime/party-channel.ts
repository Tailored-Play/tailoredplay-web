"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  BroadcastEventPacket,
  notifyBroadcast,
} from "@/lib/store/platform-store";

export interface PartyRealtimeHandlers {
  onPartyChanged?: () => void;
  onMembersChanged?: (onlineUserIds: string[]) => void;
  onScoresChanged?: () => void;
  onMessagesChanged?: () => void;
  onUnityEvent?: (payload: unknown) => void;
  onRelayCodePublished?: (joinCode: string) => void;
  onAdBreakTriggered?: (placement: string) => void;
  onReconnected?: () => void;
}

export interface PartyRealtimeHandle {
  sendUnityEvent: (payload: unknown) => void;
  sendRelayCode: (joinCode: string) => void;
  sendAdBreak: (placement: string) => void;
  unsubscribe: () => void;
}

const activePartyChannels = new Map<string, RealtimeChannel>();

/**
 * Broadcasts a gameplay event to all OTHER devices in the party.
 * - In Supabase mode: sends on the private party Realtime channel (self: false).
 * - In local demo mode: sends via BroadcastChannel (which also skips self-echo).
 */
export function broadcastPartyUnityEvent(
  partyId: string,
  payload: unknown
): void {
  const channel = activePartyChannels.get(partyId);
  if (channel) {
    void channel.send({
      type: "broadcast",
      event: "unity_event",
      payload,
    });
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
  const channel = activePartyChannels.get(partyId);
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
 * - Broadcast (self: false) for low-latency Unity gameplay events, relay codes, and ad breaks
 * - Presence for live online/offline roster tracking
 * - Postgres Changes for party state, members, scores, and chat
 *
 * Returns null if Supabase is not configured (local demo mode uses BroadcastChannel).
 */
export function subscribeToPartyRealtime(
  partyId: string,
  user: { id: string; username: string },
  handlers: PartyRealtimeHandlers
): PartyRealtimeHandle | null {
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

  activePartyChannels.set(partyId, channel);

  const extractOnlineIds = (): string[] => {
    const state = channel.presenceState();
    return Object.keys(state);
  };

  channel
    .on("broadcast", { event: "unity_event" }, ({ payload }) => {
      handlers.onUnityEvent?.(payload);
    })
    .on("broadcast", { event: "relay_code" }, ({ payload }) => {
      const code = (payload as { joinCode?: string })?.joinCode;
      if (code) handlers.onRelayCodePublished?.(code);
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
      if (status === "SUBSCRIBED") {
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

  return {
    sendUnityEvent(payload: unknown) {
      void channel.send({
        type: "broadcast",
        event: "unity_event",
        payload,
      });
    },
    sendRelayCode(joinCode: string) {
      void channel.send({
        type: "broadcast",
        event: "relay_code",
        payload: { joinCode },
      });
    },
    sendAdBreak(placement: string) {
      void channel.send({
        type: "broadcast",
        event: "ad_break",
        payload: { placement },
      });
    },
    unsubscribe() {
      if (activePartyChannels.get(partyId) === channel) {
        activePartyChannels.delete(partyId);
      }
      void supabase.removeChannel(channel);
    },
  };
}

export type { BroadcastEventPacket };
