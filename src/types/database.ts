export type UserRole = "user" | "admin";
export type GameSyncType = "multiplayer_ngo" | "synced_singleplayer";
/** Who you play against. */
export type PlayStyle = "competitive" | "cooperative" | "teams";
export type AdsMode = "inherit" | "force_on" | "force_off";
export type PartyStatus = "lobby" | "in_game" | "leaderboard" | "ended";
export type PartyMemberRole = "host" | "player";
export type PaymentProvider = "mercadopago" | "promo_code" | "admin_manual";
export type PlanType = "party_pass_24h" | "pro_monthly" | "lifetime";
export type VoiceProviderType = "none" | "external_link" | "livekit" | "daily";

export interface Profile {
  id: string;
  is_anonymous: boolean;
  username: string;
  avatar_url: string;
  role: UserRole;
  ad_free_until: string | null;
  active_plan_type?: PlanType | null;
  rewarded_ad_free_until?: string | null;
  email?: string | null;
  created_at: string;
}

/** The start of each pass's columns in the settings. */
export type PassColumn = "party_pass" | "pro_monthly" | "lifetime";
/** No price means no sale. Days are like 2026-12-28. All missing without migration 009. */
type PassSales = {
  [K in `${PassColumn}_sale_price_ars`]?: number | null;
} & {
  [K in `${PassColumn}_sale_${"starts" | "ends"}_on`]?: string | null;
} & {
  [K in `${PassColumn}_sale_shows_percent`]?: boolean;
};

export interface MonetizationSettings extends PassSales {
  id: number;
  ads_enabled_globally: boolean;
  enable_web_banners: boolean;
  enable_preroll_ads: boolean;
  enable_midgame_ads: boolean;
  enable_rewarded_ads: boolean;
  midgame_ad_cooldown_seconds: number;
  plan_party_pass_enabled: boolean;
  plan_pro_monthly_enabled: boolean;
  plan_lifetime_enabled: boolean;
  plan_party_pass_grants_rewarded_free: boolean;
  plan_pro_monthly_grants_rewarded_free: boolean;
  plan_lifetime_grants_rewarded_free: boolean;
  party_pass_price_usd: number;
  party_pass_price_ars: number;
  pro_monthly_price_usd: number;
  pro_monthly_price_ars: number;
  lifetime_price_usd: number;
  lifetime_price_ars: number;
  updated_at: string;
}

export interface GameTranslation {
  tagline?: string;
  description?: string;
  how_to_play?: string;
}

export type TagCategory = "type" | "mood" | "activity" | "occasion";
export interface GameTag {
  id: string;
  slug: string;
  name: string;
  name_es: string;
  category: TagCategory;
  sort_order: number;
}

/** How much players may talk, from one moment of a game until the next rule. */
export interface ChatRule {
  moment: "game" | "tutorial" | "after_tutorial" | "event";
  /** The name the game announces, when the moment is an event. */
  event?: string;
  limit: "free" | "words" | "silent" | "custom";
  /** Words per person, when the limit is words. */
  words?: number;
  note?: string;
  note_es?: string;
}

/** What an agent prepared for a game. An admin saves it or discards it. */
export interface GameDraft {
  /** Changes when an agent replaces the draft. */
  id: string;
  slug: string;
  fields: Partial<Game>;
  note: string;
  author: string;
  created_at: string;
}

export interface Game {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnail_url: string;
  min_players: number;
  max_players: number;
  /** Played in pairs or two equal teams. False in a database without migration 008. */
  even_players: boolean;
  ideal_duration_mins: number;
  /** Youngest age it suits. */
  min_age: number;
  /** 1: anyone, 2: has played a few games, 3: plays often. */
  experience: number;
  play_style: PlayStyle;
  /** The ages that feel most at home with it. */
  best_age_from: number;
  best_age_to: number;
  /** Players are asked to mute their call. */
  needs_mute: boolean;
  /** Empty when the game has no talking rules. */
  chat_rules: ChatRule[];
  /** Slugs of its tags. Empty in a database without migration 007. */
  tags: string[];
  sync_type: GameSyncType;
  r2_base_url: string;
  build_file_prefix: string;
  ads_mode: AdsMode;
  is_published: boolean;
  /** Listed, but nobody can start it yet. */
  coming_soon: boolean;
  /** Given to this visitor, who can host it before everyone else. Not a column. */
  early_access?: boolean;
  sort_order: number;
  tagline: string;
  /** One step per line. */
  how_to_play: string;
  accent_color: string;
  screenshots: string[];
  translations: { es?: GameTranslation };
  created_at: string;
}

export interface Party {
  id: string;
  invite_code: string;
  host_id: string;
  target_players: number;
  target_duration_mins: number;
  status: PartyStatus;
  current_game_id: string | null;
  /** Games to play, in order. Missing in a database without migration 006. */
  game_queue?: string[];
  timer_started_at?: string;
  current_round: number;
  network_room_code: string | null;
  ad_free_override: boolean;
  rewarded_ad_free_override?: boolean;
  voice_provider_type: VoiceProviderType;
  voice_room_url: string | null;
  created_at: string;
  /** Last time the party was updated, joined, chatted in, or scored. Added in migration 010. */
  last_activity_at?: string;
}

export interface PartyMember {
  party_id: string;
  user_id: string;
  role: PartyMemberRole;
  is_connected: boolean;
  joined_at: string;
  profile?: Profile;
}

export interface ScoreEntry {
  id: string;
  party_id: string;
  game_id: string;
  user_id: string;
  round_number: number;
  score_value: number;
  party_points: number;
  metadata: Record<string, unknown> | null;
  recorded_at: string;
  profile?: Profile;
  game?: Game;
}

export interface PartyMessage {
  id: string;
  party_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: Profile;
}

export interface EntitlementLog {
  id: string;
  user_id: string;
  provider: PaymentProvider;
  plan_type: PlanType;
  external_reference: string;
  granted_until: string;
  revoked_at?: string | null;
  created_at: string;
}

export interface PassQuote {
  plan_type: PlanType;
  /** People can buy it. A lower price for a while is `sale_applies`. */
  on_sale: boolean;
  list_price_ars: number;
  /** The price is the sale's, also when a code lowers it further. */
  sale_applies?: boolean;
  /** False when no code was given, or when another discount is at least as good. */
  code_applies?: boolean;
  percent_off: number;
  amount_ars: number;
  code_plan_type: PlanType | null;
  code_error:
    | "not_found"
    | "expired"
    | "other_pass"
    | "already_used"
    | "used_up"
    | null;
}

export interface PassOrder {
  id: string;
  plan_type: PlanType;
  amount_ars: number;
  status: "pending" | "paid" | "refund_requested" | "refunded";
  created_at: string;
  paid_at: string | null;
  /** Null while the pass waits for its owner to start it. */
  started_at: string | null;
}

/** A row in the admin list of purchases. */
export interface AdminOrder extends PassOrder {
  email: string | null;
  username: string;
  percent_off: number;
}

export interface CancellationRequest {
  id: string;
  code: string;
  kind: "withdrawal" | "service_end";
  email: string;
  order_id: string | null;
  message: string;
  status: "new" | "done" | "refused";
  answer: string;
  created_at: string;
}

export interface PromoCode {
  id: string;
  code: string;
  percent_off: number;
  plan_type: PlanType | null;
  max_uses: number | null;
  expires_at: string | null;
  is_active: boolean;
  /** Also lowers a sale price. Missing without migration 009. */
  stacks_with_sale?: boolean;
  note: string;
  uses: number;
}

/** A row in the admin people search. */
/** A game that an admin gave to someone. */
export interface GameAccess {
  game_id: string;
  /** Null while the game waits for that email to sign in. */
  user_id: string | null;
  username: string | null;
  email: string | null;
}

export interface Person {
  id: string;
  username: string;
  avatar_url: string;
  email: string | null;
  is_anonymous: boolean;
  ad_free_until: string | null;
  active_plan_type: PlanType | null;
  percent_off: number | null;
}

// =============================================================================
// Web <-> Unity Bridge Contract (TailoredSDK)
// =============================================================================

export interface TailoredBridgeUser {
  id: string;
  username: string;
  avatarUrl: string;
  isHost: boolean;
}

export interface TailoredInitializeSessionPayload {
  partyId: string;
  inviteCode: string;
  networkRoomCode: string;
  syncType: GameSyncType;
  isAdFree: boolean;
  isRewardedAdFree: boolean;
  adCooldownSeconds: number;
  roundNumber: number;
  currentUser: TailoredBridgeUser;
  partyMembers: TailoredBridgeUser[];
  /** This site has the ready step, so the game waits for StartMatch. */
  readyOnWeb: boolean;
}

export interface TailoredAdStatusPayload {
  isAdFree: boolean;
  isRewardedAdFree: boolean;
  adCooldownSeconds: number;
}

export type TailoredUnityEventType =
  | "OnUnityReady"
  | "PublishRelayCode"
  | "SubmitScore"
  | "RequestCommercialBreak"
  | "RequestRewardedAd"
  | "NotifyGameEnded"
  | "BroadcastPartyEvent"
  | "SetChatRule"
  | "MatchPhase";

export interface TailoredUnityEventDetail {
  type: TailoredUnityEventType;
  payload: {
    joinCode?: string;
    score?: number;
    metadata?: Record<string, unknown>;
    placement?: string;
    rewarded?: boolean;
    vipInstantGrant?: boolean;
    summaryJson?: string;
    eventName?: string;
    data?: string;
    /** The talking rule: "free" or "muted". More may come later. */
    rule?: string;
    /** What the game is doing: "waiting", "tutorial", "countdown", "playing" or "ended". */
    phase?: string;
  };
}
