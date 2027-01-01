"use client";

import { getHumanToken } from "@/lib/human-check";
import { STARTER_TAGS } from "@/lib/game-sheet";
import { completeGame, SEED_GAMES, sortGames } from "@/lib/games";
import { HAS_SAMPLE_GAMES, SAMPLE_GAMES, SAMPLE_SHELF } from "@/lib/sample-games";
import { EMPTY_SHELF, Group, Shelf } from "@/lib/showcase";
import {
  EntitlementLog,
  Game,
  GameTag,
  MonetizationSettings,
  Party,
  PartyMember,
  PartyMessage,
  Profile,
  ScoreEntry,
} from "@/types/database";
import {
  calculateNormalizedPartyPoints,
  generateAvatarUrl,
  generateCorporateUsername,
  generateInviteCode,
} from "@/lib/identity";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

const STORAGE_KEYS = {
  CURRENT_USER_ID: "tp_current_user_id_v1",
  PROFILES: "tp_profiles_v1",
  GAMES: "tp_games_v1",
  PARTIES: "tp_parties_v1",
  PARTY_MEMBERS: "tp_party_members_v1",
  SCORES: "tp_scores_v1",
  MESSAGES: "tp_messages_v1",
  ENTITLEMENTS: "tp_entitlements_v1",
  MONETIZATION: "tp_monetization_v1",
  FAVORITES: "tp_favorites_v1",
  TAGS: "tp_game_tags_v1",
};

const BROADCAST_CHANNEL_NAME = "tailoredplay_realtime_sync_v1";

export const DEFAULT_MONETIZATION_SETTINGS: MonetizationSettings = {
  id: 1,
  ads_enabled_globally: false,
  enable_web_banners: false,
  enable_preroll_ads: false,
  enable_midgame_ads: false,
  enable_rewarded_ads: false,
  midgame_ad_cooldown_seconds: 120,
  plan_party_pass_enabled: false,
  plan_pro_monthly_enabled: false,
  plan_lifetime_enabled: false,
  plan_party_pass_grants_rewarded_free: false,
  plan_pro_monthly_grants_rewarded_free: true,
  plan_lifetime_grants_rewarded_free: true,
  party_pass_price_usd: 9.99,
  party_pass_price_ars: 9900,
  pro_monthly_price_usd: 29.0,
  pro_monthly_price_ars: 29000,
  lifetime_price_usd: 149.0,
  lifetime_price_ars: 149000,
  updated_at: "2026-12-27T00:00:00.000Z",
};

// =============================================================================
// Local Storage + BroadcastChannel Helpers (Multi-Tab Local Sync)
// =============================================================================

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    notifyBroadcast({ type: "STORE_UPDATED", key });
  } catch (e) {
    console.warn("[PlatformStore] Failed writing local storage:", e);
  }
}

export interface BroadcastEventPacket {
  type:
    | "STORE_UPDATED"
    | "UNITY_CUSTOM_EVENT"
    | "PARTY_STATE_CHANGED"
    | "PARTY_AD_BREAK_TRIGGERED"
    | "PARTY_AD_STATUS_UPDATED"
    | "START_STATE";
  key?: string;
  partyId?: string;
  payload?: unknown;
}

let broadcastChannel: BroadcastChannel | null = null;
const listeners = new Set<(packet: BroadcastEventPacket) => void>();

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      const packet = event.data as BroadcastEventPacket;
      listeners.forEach((cb) => cb(packet));
    };
  }
  return broadcastChannel;
}

export function notifyBroadcast(packet: BroadcastEventPacket) {
  const ch = getBroadcastChannel();
  ch?.postMessage(packet);
  // Never echo gameplay custom events back to the sender tab (Unity filters actions by sender,
  // but ready/score/state events would be double-processed if echoed).
  if (packet.type === "UNITY_CUSTOM_EVENT") {
    return;
  }
  listeners.forEach((cb) => cb(packet));
}

export function subscribeToPlatformEvents(
  callback: (packet: BroadcastEventPacket) => void
): () => void {
  getBroadcastChannel();
  listeners.add(callback);

  const storageHandler = (e: StorageEvent) => {
    if (e.key && e.key.startsWith("tp_")) {
      callback({ type: "STORE_UPDATED", key: e.key });
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", storageHandler);
  }

  return () => {
    listeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", storageHandler);
    }
  };
}

// Ensure initial seed data exists in local store
function ensureLocalSeed() {
  if (typeof window === "undefined") return;
  const existingGames = readLocal<Game[] | null>(STORAGE_KEYS.GAMES, null);
  if (existingGames && existingGames.some((g) => g.id.startsWith("game-uuid-"))) {
    const cleaned = existingGames.filter((g) => !g.id.startsWith("game-uuid-"));
    writeLocal(STORAGE_KEYS.GAMES, cleaned.length > 0 ? cleaned : SEED_GAMES);
  } else if (!existingGames || existingGames.length === 0) {
    writeLocal(STORAGE_KEYS.GAMES, SEED_GAMES);
  }
  const existingMonetization = readLocal<MonetizationSettings | null>(
    STORAGE_KEYS.MONETIZATION,
    null
  );
  if (!existingMonetization) {
    writeLocal(STORAGE_KEYS.MONETIZATION, DEFAULT_MONETIZATION_SETTINGS);
  }
}

// =============================================================================
// 1. AUTH & PROFILE API
// =============================================================================

let inFlightProfilePromise: Promise<Profile> | null = null;

export async function ensureAnonymousOrCurrentProfile(): Promise<Profile> {
  if (inFlightProfilePromise) {
    return inFlightProfilePromise;
  }
  inFlightProfilePromise = ensureAnonymousOrCurrentProfileImpl().finally(() => {
    inFlightProfilePromise = null;
  });
  return inFlightProfilePromise;
}

async function ensureAnonymousOrCurrentProfileImpl(): Promise<Profile> {
  ensureLocalSeed();
  const supabase = getSupabaseBrowserClient();

  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    let userId = session?.user?.id;
    let isAnon = session?.user?.is_anonymous ?? true;
    let email = session?.user?.email ?? null;

    if (!userId) {
      const { data: anonData, error: anonError } =
        await supabase.auth.signInAnonymously({
          options: { captchaToken: await getHumanToken() },
        });
      if (anonError) throw anonError;
      userId = anonData.user?.id;
      isAnon = anonData.user?.is_anonymous ?? true;
      email = anonData.user?.email ?? null;
    }
    if (!userId) throw new Error("No guest account");

    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (existingProfile) {
      // The database creates new profiles without a picture
      if (!existingProfile.avatar_url) {
        existingProfile.avatar_url = generateAvatarUrl(
          existingProfile.username
        );
        await supabase
          .from("profiles")
          .update({ avatar_url: existingProfile.avatar_url })
          .eq("id", userId);
      }
      return { ...existingProfile, email } as Profile;
    }

    const username = generateCorporateUsername();
    const dbProfileRow = {
      id: userId,
      is_anonymous: isAnon,
      username,
      avatar_url: generateAvatarUrl(username),
      role: "user" as const,
      ad_free_until: null,
      created_at: new Date().toISOString(),
    };

    await supabase.from("profiles").upsert(dbProfileRow);
    return { ...dbProfileRow, email };
  }

  // Local / Demo session (stored per tab via sessionStorage so opening 2 tabs creates Host + Guest!)
  const sessionUserId =
    typeof window !== "undefined"
      ? window.sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID)
      : null;

  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);

  if (sessionUserId) {
    const found = profiles.find((p) => p.id === sessionUserId);
    if (found) return found;
  }

  const newId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `guest-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const username = generateCorporateUsername();
  const isFirstUser = profiles.length === 0;

  const created: Profile = {
    id: newId,
    is_anonymous: true,
    username,
    avatar_url: generateAvatarUrl(username),
    // Make first local user admin by default so /admin works out-of-the-box, plus a quick toggle in Navbar
    role: isFirstUser ? "admin" : "user",
    ad_free_until: null,
    email: null,
    created_at: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, newId);
  }
  writeLocal(STORAGE_KEYS.PROFILES, [...profiles, created]);
  return created;
}

export async function updateProfileIdentity(
  userId: string,
  updates: Partial<Pick<Profile, "username" | "avatar_url" | "role" | "ad_free_until" | "active_plan_type" | "rewarded_ad_free_until">>
): Promise<Profile | null> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", userId)
      .select("*")
      .single();
    if (!error && data) return data as Profile;
  }

  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);
  let updatedProfile: Profile | null = null;
  const next = profiles.map((p) => {
    if (p.id === userId) {
      updatedProfile = { ...p, ...updates };
      return updatedProfile;
    }
    return p;
  });
  writeLocal(STORAGE_KEYS.PROFILES, next);
  return updatedProfile;
}

/**
 * Sends a sign-in code. A new address is linked to the current guest, so scores
 * are kept; a known address signs in to the account it belongs to.
 */
export async function sendEmailCode(
  email: string
): Promise<{ kind: "email_change" | "email"; error?: string }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { kind: "email", error: "Sign-in needs the online version." };
  }

  const linked = await supabase.auth.updateUser({ email });
  if (!linked.error) return { kind: "email_change" };
  if (linked.error.code !== "email_exists") {
    return { kind: "email_change", error: linked.error.message };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, captchaToken: await getHumanToken() },
    });
    return { kind: "email", error: error?.message };
  } catch (error) {
    return { kind: "email", error: String(error) };
  }
}

export async function verifyEmailCode(
  email: string,
  token: string,
  type: "email_change" | "email"
): Promise<{ error?: string }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { error: "Sign-in needs the online version." };

  const { error } = await supabase.auth.verifyOtp({ email, token, type });
  if (error) return { error: error.message };
  // The new session must say that this is no longer a guest
  await supabase.auth.refreshSession();
  return {};
}

export async function signOut(): Promise<void> {
  await getSupabaseBrowserClient()?.auth.signOut({ scope: "local" });
}

export async function getProfileById(userId: string): Promise<Profile | null> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (data) return data as Profile;
  }
  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);
  return profiles.find((p) => p.id === userId) || null;
}

// =============================================================================
// 2. MONETIZATION SETTINGS & ENTITLEMENTS API
// =============================================================================

export async function getMonetizationSettings(): Promise<MonetizationSettings> {
  ensureLocalSeed();
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase
      .from("monetization_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (data) return data as MonetizationSettings;
  }
  return readLocal<MonetizationSettings>(
    STORAGE_KEYS.MONETIZATION,
    DEFAULT_MONETIZATION_SETTINGS
  );
}

export async function updateMonetizationSettings(
  updates: Partial<MonetizationSettings>
): Promise<MonetizationSettings> {
  const current = await getMonetizationSettings();
  const merged: MonetizationSettings = {
    ...current,
    ...updates,
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { error } = await supabase
      .from("monetization_settings")
      .update({ ...updates, updated_at: merged.updated_at })
      .eq("id", 1)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
  }
  writeLocal(STORAGE_KEYS.MONETIZATION, merged);
  return merged;
}

export async function getEntitlementLogs(): Promise<EntitlementLog[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase
      .from("entitlement_logs")
      .select("*")
      .order("created_at", { ascending: false });
    if (data && data.length > 0) return data as EntitlementLog[];
  }
  return readLocal<EntitlementLog[]>(STORAGE_KEYS.ENTITLEMENTS, []);
}

// =============================================================================
// 3. GAMES CATALOG API
// =============================================================================

/** The games an admin gave to this person. Empty in a database without migration 011. */
async function getEarlyGameIds(userId: string): Promise<string[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  const { data } = await supabase.from("game_access").select("game_id").eq("user_id", userId);
  return (data ?? []).map((row) => row.game_id as string);
}

/**
 * Published games, or all of them for the admin page. With a visitor, also the games they
 * were given, and the ones in `partyGameIds`, which their party's host may have brought.
 */
export async function getGames(
  includeUnpublished = false,
  { userId, partyGameIds = [] }: { userId?: string; partyGameIds?: string[] } = {}
): Promise<Game[]> {
  ensureLocalSeed();
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    type Row = Game & { game_tag_links?: Array<{ game_tags: { slug: string } | null }> };
    const load = async (ids?: string[]): Promise<Row[]> => {
      const read = (columns: string) => {
        const query = supabase
          .from("games")
          .select(columns)
          .order("created_at", { ascending: false });
        if (ids) return query.in("id", ids);
        return includeUnpublished ? query : query.eq("is_published", true);
      };
      let { data, error } = await read("*, game_tag_links(game_tags(slug))");
      // A database without migration 007 has no tags
      if (error?.code === "PGRST200") ({ data, error } = await read("*"));
      if (error) {
        throw new Error(`Failed to load games: ${error.message}`);
      }
      return (data ?? []) as unknown as Row[];
    };
    const [rows, early] = await Promise.all([load(), userId ? getEarlyGameIds(userId) : ([] as string[])]);
    const hidden = [...early, ...partyGameIds].filter((id) => !rows.some((row) => row.id === id));
    if (hidden.length) rows.push(...(await load([...new Set(hidden)])));
    return sortGames(
      rows.map(({ game_tag_links: links, ...game }) => ({
        ...game,
        ...(early.includes(game.id) && { early_access: true }),
        tags: (links ?? []).flatMap((link) => link.game_tags?.slug ?? []).sort(),
      }))
    );
  }

  const games = sortGames(readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES));
  if (includeUnpublished) return games;
  const published = games.filter((g) => g.is_published);
  return HAS_SAMPLE_GAMES ? [...published, ...SAMPLE_GAMES] : published;
}

/** Every tag, in the order people see them. Empty in a database without migration 007. */
export async function getTags(): Promise<GameTag[]> {
  const supabase = getSupabaseBrowserClient();
  let tags: GameTag[];
  if (supabase) {
    const { data, error } = await supabase.from("game_tags").select("*");
    if (error) console.warn("[tags]", error.message);
    tags = data ?? [];
  } else {
    tags = readLocal<GameTag[]>(
      STORAGE_KEYS.TAGS,
      STARTER_TAGS.map((tag) => ({ ...tag, id: tag.slug }))
    );
  }
  const order = ["type", "mood", "activity", "occasion"];
  return [...tags].sort(
    (a, b) =>
      order.indexOf(a.category) - order.indexOf(b.category) ||
      a.sort_order - b.sort_order ||
      a.name.localeCompare(b.name)
  );
}

/** The tags of a site without a database. `change` gives the tags and the games to keep. */
export function changeLocalTags(
  change: (tags: GameTag[], games: Game[]) => { tags: GameTag[]; games: Game[] },
  current: GameTag[]
): void {
  const next = change(current, readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES).map(completeGame));
  writeLocal(STORAGE_KEYS.TAGS, next.tags);
  writeLocal(STORAGE_KEYS.GAMES, next.games);
}

/** What this visitor and everyone else play. Never throws: the showcase can do without. */
export async function getShelf(userId: string): Promise<Shelf> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase.rpc("game_shelf");
    return error || !data ? EMPTY_SHELF : (data as Shelf);
  }

  const scores = readLocal<ScoreEntry[]>(STORAGE_KEYS.SCORES, []);
  const byRounds = (rows: ScoreEntry[]) => {
    const rounds = new Map<string, Set<string>>();
    for (const s of rows) {
      const seen = rounds.get(s.game_id) ?? new Set<string>();
      rounds.set(s.game_id, seen.add(`${s.party_id} ${s.round_number}`));
    }
    return [...rounds].sort((a, b) => b[1].size - a[1].size).map(([id]) => id);
  };
  const members = readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []);
  const sizes = members
    .filter((m) => m.user_id === userId)
    .map((m) => members.filter((other) => other.party_id === m.party_id).length)
    .filter((size) => size >= 2)
    .slice(-10)
    .sort((a, b) => a - b);
  const shelf: Shelf = {
    top: byRounds(scores),
    mine: byRounds(scores.filter((s) => s.user_id === userId)),
    favorites: readLocal<string[]>(STORAGE_KEYS.FAVORITES, []),
    usual_players: sizes[Math.floor((sizes.length - 1) / 2)] ?? null,
  };
  if (!HAS_SAMPLE_GAMES) return shelf;
  return {
    top: SAMPLE_SHELF.top,
    mine: [...new Set([...shelf.mine, ...SAMPLE_SHELF.mine])],
    favorites: shelf.favorites,
    usual_players: shelf.usual_players ?? SAMPLE_SHELF.usual_players,
  };
}

/** The last search of an account. Null for a guest, or when nothing was saved. */
export async function getSavedGroup(userId: string): Promise<unknown> {
  const { data } =
    (await getSupabaseBrowserClient()
      ?.from("user_preferences")
      .select("party_group")
      .eq("user_id", userId)
      .maybeSingle()) ?? {};
  return data?.party_group ?? null;
}

export async function saveGroup(userId: string, group: Group): Promise<void> {
  const result = await getSupabaseBrowserClient()
    ?.from("user_preferences")
    .upsert(
      { user_id: userId, party_group: group, updated_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );
  if (result?.error) console.warn("[group]", result.error.message);
}

export async function setFavorite(
  userId: string,
  gameId: string,
  isFavorite: boolean
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const table = supabase.from("game_favorites");
    const { error } = isFavorite
      ? await table.insert({ user_id: userId, game_id: gameId })
      : await table.delete().eq("user_id", userId).eq("game_id", gameId);
    // Already saved from another tab
    if (error && error.code !== "23505") throw new Error(error.message);
    return;
  }
  const others = readLocal<string[]>(STORAGE_KEYS.FAVORITES, []).filter((id) => id !== gameId);
  writeLocal(STORAGE_KEYS.FAVORITES, isFavorite ? [gameId, ...others] : others);
}

/** Adds a game, or changes the one with the same id. Fields that are left out keep their value. */
export async function saveGame(
  game: Partial<Game> & ({ id: string } | { title: string; slug: string })
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    // Tags live in their own table
    const { tags, ...columns } = game;
    // A database update must name something, also when only the tags change
    // A database without migration 008 lacks this column, and "no" is its default
    if (!game.id && !columns.even_players) delete columns.even_players;
    const table = supabase.from("games");
    const hasColumns = Object.keys(columns).some((key) => key !== "id");
    const { data, error } = !game.id
      ? await table.insert(columns as { title: string; slug: string }).select("id")
      : hasColumns
        ? await table.update(columns).eq("id", game.id).select("id")
        : await table.select("id").eq("id", game.id);
    if (error?.code === "23505") throw new Error("Another game already uses this address name");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("This game no longer exists, or your account is not an admin");
    if (tags) {
      const result = await supabase.rpc("set_game_tags", { p_game: data[0].id, p_tags: tags });
      if (result.error) {
        // Half a new game would block its own address when saving again
        if (!game.id) await supabase.from("games").delete().eq("id", data[0].id);
        throw new Error(`${game.id ? "Everything is saved except the tags. " : ""}${result.error.message}`);
      }
    }
    return;
  }

  const games = readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES);
  if (games.some((g) => g.slug === game.slug && g.id !== game.id)) {
    throw new Error("Another game already uses this address name");
  }
  const created = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };
  writeLocal(
    STORAGE_KEYS.GAMES,
    game.id
      ? games.map((g) => (g.id === game.id ? { ...g, ...game } : g))
      : [completeGame({ ...created, slug: "", ...game }), ...games]
  );
}

export async function deleteGame(gameId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { error } = await supabase.from("games").delete().eq("id", gameId);
    if (error) throw new Error(error.message);
    return;
  }
  const games = readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES);
  writeLocal(
    STORAGE_KEYS.GAMES,
    games.filter((g) => g.id !== gameId)
  );
}

// =============================================================================
// 4. PARTIES, ROSTER & REALTIME SYNC API
// =============================================================================

export async function createParty(params: {
  hostProfile: Profile;
  targetPlayers: number;
  targetDurationMins: number;
  gameId?: string;
  /** Games to play, in order. */
  gameQueue?: string[];
  voiceProviderType?: Party["voice_provider_type"];
  voiceRoomUrl?: string;
}): Promise<Party> {
  const inviteCode = generateInviteCode(6);
  const newParty: Party = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `party-${Date.now()}`,
    invite_code: inviteCode,
    host_id: params.hostProfile.id,
    target_players: params.targetPlayers,
    target_duration_mins: params.targetDurationMins,
    status: "lobby",
    current_game_id: params.gameId ?? null,
    ...(params.gameQueue?.length && { game_queue: params.gameQueue }),
    current_round: 1,
    network_room_code: null,
    ad_free_override: false,
    voice_provider_type: params.voiceProviderType || "external_link",
    voice_room_url: params.voiceRoomUrl || null,
    created_at: new Date().toISOString(),
  };

  const hostMember: PartyMember = {
    party_id: newParty.id,
    user_id: params.hostProfile.id,
    role: "host",
    is_connected: true,
    joined_at: new Date().toISOString(),
  };

  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data: insertedParty, error: partyError } = await supabase
      .from("parties")
      .insert(newParty)
      .select("*")
      .single();
    if (partyError || !insertedParty) {
      throw new Error(
        `Failed to create party: ${partyError?.message || "Unknown error"}`
      );
    }
    const { error: memberError } = await supabase
      .from("party_members")
      .upsert({
        party_id: insertedParty.id,
        user_id: params.hostProfile.id,
        role: "host",
        is_connected: true,
      });
    if (memberError) {
      throw new Error(`Failed to add host to party: ${memberError.message}`);
    }
    return insertedParty as Party;
  }

  const parties = readLocal<Party[]>(STORAGE_KEYS.PARTIES, []);
  // The database fills this in by itself
  const localParty = { ...newParty, timer_started_at: newParty.created_at };
  writeLocal(STORAGE_KEYS.PARTIES, [localParty, ...parties]);

  const members = readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []);
  writeLocal(STORAGE_KEYS.PARTY_MEMBERS, [...members, hostMember]);

  return newParty;
}

export async function getPartyByInviteCode(
  inviteCode: string
): Promise<Party | null> {
  const normalized = inviteCode.trim().toUpperCase();
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("parties")
      .select("*")
      .eq("invite_code", normalized)
      .maybeSingle();
    if (error) {
      throw new Error(`Failed to load party: ${error.message}`);
    }
    return (data as Party) || null;
  }

  const parties = readLocal<Party[]>(STORAGE_KEYS.PARTIES, []);
  return (
    parties.find((p) => p.invite_code.toUpperCase() === normalized) || null
  );
}

/**
 * Joins a party by its 6-character invite code.
 * - In Supabase mode: uses the SECURITY DEFINER RPC `join_party_by_invite_code`
 *   so private parties cannot be listed, capacity is enforced, and host role is derived on the server.
 * - In local demo mode: looks up localStorage and adds the member if needed.
 */
export async function joinPartyByInviteCode(
  inviteCode: string,
  profile: Profile
): Promise<Party | null> {
  const normalized = inviteCode.trim().toUpperCase();
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase.rpc("join_party_by_invite_code", {
      p_invite_code: normalized,
    });
    if (error) {
      throw new Error(error.message);
    }
    if (!data || !(data as Party).id) {
      return null;
    }
    return data as Party;
  }

  const found = await getPartyByInviteCode(normalized);
  if (!found) return null;
  await joinPartyAsMember(found, profile);
  return found;
}

export async function markMemberDisconnected(
  partyId: string,
  userId: string
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    await supabase
      .from("party_members")
      .update({ is_connected: false })
      .eq("party_id", partyId)
      .eq("user_id", userId);
    return;
  }

  const members = readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []);
  const target = members.find(
    (m) => m.party_id === partyId && m.user_id === userId && m.is_connected
  );
  if (!target) return;
  writeLocal(
    STORAGE_KEYS.PARTY_MEMBERS,
    members.map((m) =>
      m.party_id === partyId && m.user_id === userId
        ? { ...m, is_connected: false }
        : m
    )
  );
}

export async function getAllParties(): Promise<Party[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase
      .from("parties")
      .select("*")
      .order("created_at", { ascending: false });
    if (data && data.length > 0) return data as Party[];
  }
  return readLocal<Party[]>(STORAGE_KEYS.PARTIES, []);
}

export async function cleanupInactiveParties(): Promise<number> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase.rpc("admin_cleanup_inactive_parties");
    if (error) {
      throw new Error(`Failed to clean up inactive parties: ${error.message}`);
    }
    return typeof data === "number" ? data : 0;
  }

  const parties = readLocal<Party[]>(STORAGE_KEYS.PARTIES, []);
  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const kept = parties.filter((p) => {
    const ts = new Date(p.last_activity_at || p.created_at).getTime();
    return Number.isNaN(ts) || ts >= cutoffMs;
  });
  const deleted = parties.length - kept.length;
  if (deleted > 0) {
    const keptIds = new Set(kept.map((p) => p.id));
    writeLocal(STORAGE_KEYS.PARTIES, kept);
    writeLocal(
      STORAGE_KEYS.PARTY_MEMBERS,
      readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []).filter((m) =>
        keptIds.has(m.party_id)
      )
    );
    writeLocal(
      STORAGE_KEYS.MESSAGES,
      readLocal<PartyMessage[]>(STORAGE_KEYS.MESSAGES, []).filter((m) =>
        keptIds.has(m.party_id)
      )
    );
    writeLocal(
      STORAGE_KEYS.SCORES,
      readLocal<ScoreEntry[]>(STORAGE_KEYS.SCORES, []).filter((s) =>
        keptIds.has(s.party_id)
      )
    );
  }
  return deleted;
}

export async function joinPartyAsMember(
  party: Party,
  profile: Profile
): Promise<PartyMember[]> {
  const role = party.host_id === profile.id ? "host" : "player";
  const supabase = getSupabaseBrowserClient();

  if (supabase) {
    await supabase.from("party_members").upsert({
      party_id: party.id,
      user_id: profile.id,
      role,
      is_connected: true,
    });
  }

  const members = readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []);
  const exists = members.find(
    (m) => m.party_id === party.id && m.user_id === profile.id
  );

  // Skip no-op writes so idle tabs do not trigger storage/broadcast churn.
  if (exists && exists.is_connected && exists.role === role) {
    return getPartyMembersWithProfiles(party.id);
  }

  let nextMembers: PartyMember[];
  if (exists) {
    nextMembers = members.map((m) =>
      m.party_id === party.id && m.user_id === profile.id
        ? { ...m, is_connected: true, role }
        : m
    );
  } else {
    nextMembers = [
      ...members,
      {
        party_id: party.id,
        user_id: profile.id,
        role,
        is_connected: true,
        joined_at: new Date().toISOString(),
      },
    ];
  }
  writeLocal(STORAGE_KEYS.PARTY_MEMBERS, nextMembers);
  return getPartyMembersWithProfiles(party.id);
}

export async function getPartyMembersWithProfiles(
  partyId: string
): Promise<PartyMember[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("party_members")
      .select("*, profile:profiles(*)")
      .eq("party_id", partyId)
      .order("joined_at", { ascending: true });
    if (error) {
      throw new Error(`Failed to load party roster: ${error.message}`);
    }
    return (data || []) as PartyMember[];
  }

  const members = readLocal<PartyMember[]>(STORAGE_KEYS.PARTY_MEMBERS, []);
  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);
  return members
    .filter((m) => m.party_id === partyId)
    .map((m) => ({
      ...m,
      profile: profiles.find((p) => p.id === m.user_id),
    }));
}

export async function updatePartyState(
  partyId: string,
  updates: Partial<Party>
): Promise<Party | null> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("parties")
      .update(updates)
      .eq("id", partyId)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Failed to update party: ${error.message}`);
    }
    return data as Party;
  }

  const parties = readLocal<Party[]>(STORAGE_KEYS.PARTIES, []);
  let updated: Party | null = null;
  const next = parties.map((p) => {
    if (p.id === partyId) {
      updated = { ...p, ...updates };
      return updated;
    }
    return p;
  });
  writeLocal(STORAGE_KEYS.PARTIES, next);

  return updated;
}

// =============================================================================
// 5. SCORES & DUAL LEADERBOARD API
// =============================================================================

interface SubmitScoreParams {
  partyId: string;
  gameId: string;
  userId: string;
  roundNumber: number;
  scoreValue: number;
  metadata?: Record<string, unknown>;
}

/** A player whose connection drops right at the end still gets their points. */
const SCORE_RETRY_MS = 3000;
const SCORE_TRIES = 60;

export async function submitPlayerScore(
  params: SubmitScoreParams
): Promise<ScoreEntry> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const send = () =>
      supabase.rpc("submit_party_score", {
        p_party_id: params.partyId,
        p_game_id: params.gameId,
        p_round_number: params.roundNumber,
        p_score_value: params.scoreValue,
        p_metadata: params.metadata || {},
      });
    let { data, error, status } = await send();
    // Status 0: it never reached the server. A refusal is final.
    for (let tries = 1; status === 0 && tries < SCORE_TRIES; tries++) {
      await new Promise((resolve) => setTimeout(resolve, SCORE_RETRY_MS));
      ({ data, error, status } = await send());
    }
    if (error || !data) {
      throw new Error(
        `Failed to submit score: ${error?.message || "Unknown error"}`
      );
    }
    return data as ScoreEntry;
  }

  // Local multi-tab mode: tabs take turns so simultaneous end-of-match writes don't clobber each other.
  return typeof navigator !== "undefined" && navigator.locks
    ? await navigator.locks.request("tp_scores_write", async () => {
        const saved = saveScoreLocally(params);
        await new Promise((resolve) => setTimeout(resolve, 50));
        return saved;
      })
    : saveScoreLocally(params);
}

function saveScoreLocally(params: SubmitScoreParams): ScoreEntry {
  const allScores = readLocal<ScoreEntry[]>(STORAGE_KEYS.SCORES, []);

  // Upsert score for this (partyId, gameId, roundNumber, userId) and recompute normalized party points
  const existingIdx = allScores.findIndex(
    (s) =>
      s.party_id === params.partyId &&
      s.game_id === params.gameId &&
      s.round_number === params.roundNumber &&
      s.user_id === params.userId
  );

  const entry: ScoreEntry = {
    id:
      existingIdx >= 0
        ? allScores[existingIdx].id
        : typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `score-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    party_id: params.partyId,
    game_id: params.gameId,
    user_id: params.userId,
    round_number: params.roundNumber,
    score_value: params.scoreValue,
    party_points: 100,
    metadata: params.metadata || {},
    recorded_at: new Date().toISOString(),
  };

  const nextScores =
    existingIdx >= 0
      ? allScores.map((s, i) => (i === existingIdx ? entry : s))
      : [...allScores, entry];

  // Re-rank all scores in the same (partyId, roundNumber) to assign normalized Party Points
  const roundScores = nextScores.filter(
    (s) => s.party_id === params.partyId && s.round_number === params.roundNumber
  );

  const rankMap = new Map<string, number>();
  roundScores.forEach((s) => {
    // Equal scores share a place and its points
    const better = roundScores.filter((other) => other.score_value > s.score_value).length;
    rankMap.set(s.id, calculateNormalizedPartyPoints(better));
  });

  const normalizedScores = nextScores.map((s) =>
    rankMap.has(s.id) ? { ...s, party_points: rankMap.get(s.id)! } : s
  );

  writeLocal(STORAGE_KEYS.SCORES, normalizedScores);

  return normalizedScores.find((s) => s.id === entry.id) || entry;
}

export async function getPartyScores(partyId: string): Promise<ScoreEntry[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("scores")
      .select("*, profile:profiles(*), game:games(*)")
      .eq("party_id", partyId)
      .order("score_value", { ascending: false });
    if (error) {
      throw new Error(`Failed to load scores: ${error.message}`);
    }
    return (data || []) as ScoreEntry[];
  }

  const scores = readLocal<ScoreEntry[]>(STORAGE_KEYS.SCORES, []);
  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);
  const games = [...readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES), ...SAMPLE_GAMES];

  return scores
    .filter((s) => s.party_id === partyId)
    .map((s) => ({
      ...s,
      profile: profiles.find((p) => p.id === s.user_id),
      game: games.find((g) => g.id === s.game_id),
    }))
    .sort((a, b) => b.score_value - a.score_value);
}

export async function getUserScoreHistory(
  userId: string
): Promise<ScoreEntry[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase
      .from("scores")
      .select("*, game:games(*)")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: false });
    if (data && data.length > 0) return data as ScoreEntry[];
  }

  const scores = readLocal<ScoreEntry[]>(STORAGE_KEYS.SCORES, []);
  const games = [...readLocal<Game[]>(STORAGE_KEYS.GAMES, SEED_GAMES), ...SAMPLE_GAMES];

  return scores
    .filter((s) => s.user_id === userId)
    .map((s) => ({
      ...s,
      game: games.find((g) => g.id === s.game_id),
    }))
    .sort(
      (a, b) =>
        new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime()
    );
}

// =============================================================================
// 6. PARTY TEXT CHAT API
// =============================================================================

export async function getPartyMessages(
  partyId: string
): Promise<PartyMessage[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("party_messages")
      .select("*, profile:profiles(*)")
      .eq("party_id", partyId)
      .order("created_at", { ascending: true });
    if (error) {
      throw new Error(`Failed to load messages: ${error.message}`);
    }
    return (data || []) as PartyMessage[];
  }

  const messages = readLocal<PartyMessage[]>(STORAGE_KEYS.MESSAGES, []);
  const profiles = readLocal<Profile[]>(STORAGE_KEYS.PROFILES, []);
  return messages
    .filter((m) => m.party_id === partyId)
    .map((m) => ({
      ...m,
      profile: profiles.find((p) => p.id === m.user_id),
    }));
}

export async function sendPartyMessage(params: {
  partyId: string;
  userId: string;
  content: string;
}): Promise<PartyMessage> {
  const msg: PartyMessage = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `msg-${Date.now()}`,
    party_id: params.partyId,
    user_id: params.userId,
    content: params.content.trim(),
    created_at: new Date().toISOString(),
  };

  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("party_messages")
      .insert(msg)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Failed to send message: ${error.message}`);
    }
    return data as PartyMessage;
  }

  const messages = readLocal<PartyMessage[]>(STORAGE_KEYS.MESSAGES, []);
  writeLocal(STORAGE_KEYS.MESSAGES, [...messages, msg]);
  return msg;
}

export { isSupabaseConfigured };
