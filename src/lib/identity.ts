import { Game, MonetizationSettings, Party, Profile } from "@/types/database";

const CORPORATE_ADJECTIVES = [
  "Agile",
  "Synergy",
  "Quantum",
  "Dynamic",
  "Nimble",
  "Pixel",
  "Cosmic",
  "Turbo",
  "Velvet",
  "Hyper",
  "Lean",
  "Stellar",
  "Cloud",
  "Bionic",
  "Apex",
];

const ANIMALS = [
  "Capybara",
  "Otter",
  "Falcon",
  "Penguin",
  "Fox",
  "Koala",
  "Dolphin",
  "Panda",
  "Lynx",
  "Toucan",
  "Quokka",
  "Narwhal",
  "Badger",
  "Gecko",
  "Alpaca",
];

export function generateCorporateUsername(): string {
  const adj =
    CORPORATE_ADJECTIVES[
      Math.floor(Math.random() * CORPORATE_ADJECTIVES.length)
    ];
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${adj}${animal}${num}`;
}

const AVATAR_PALETTES: Array<[string, string]> = [
  ["#4f46e5", "#7c3aed"],
  ["#0284c7", "#2563eb"],
  ["#059669", "#0d9488"],
  ["#d97706", "#ea580c"],
  ["#db2777", "#9333ea"],
  ["#0891b2", "#4f46e5"],
  ["#16a34a", "#0284c7"],
  ["#e11d48", "#f97316"],
];

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * Generates a deterministic, self-contained SVG data-URI avatar locally.
 * Avoids sending player usernames to third-party avatar APIs (corporate privacy).
 */
export function generateAvatarUrl(seed: string): string {
  const clean = (seed || "TP").trim();
  const [c1, c2] = AVATAR_PALETTES[hashSeed(clean) % AVATAR_PALETTES.length];
  const caps = clean.match(/[A-Z]/g);
  const initials =
    caps && caps.length >= 2
      ? `${caps[0]}${caps[1]}`
      : clean.slice(0, 2).toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="24" font-weight="700">${initials.replace(/[<>&"']/g, "")}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function generateInviteCode(length = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // excludes ambiguous 0/O/1/I
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Resolves whether a Party currently has Ad-Free and Rewarded-Ad-Free status based on:
 * 1. Global Ads Master Switch (`!monetization.ads_enabled_globally`) & `enable_rewarded_ads`
 * 2. Current Game override (`ads_mode === 'force_on'` vs `'force_off'`)
 * 3. Party manual overrides (`party.ad_free_override`, `party.rewarded_ad_free_override`)
 * 4. Host active entitlement (`hostProfile.ad_free_until`, `hostProfile.rewarded_ad_free_until`)
 */
export function resolvePartyAdFreeStatus(params: {
  party: Party | null;
  hostProfile: Profile | null;
  currentGame: Game | null;
  monetization: MonetizationSettings;
}): {
  isAdFree: boolean;
  isRewardedAdFree: boolean;
  reason: string;
  rewardedReason: string;
} {
  const { party, hostProfile, currentGame, monetization } = params;

  let isAdFree = false;
  let reason = "Standard Ad-Supported Party";
  let isRewardedAdFree = false;
  let rewardedReason = "Standard Rewarded Ads Active";

  // 1. Global master switches
  if (!monetization.ads_enabled_globally) {
    return {
      isAdFree: true,
      isRewardedAdFree: true,
      reason: "Global Ads Disabled by Admin",
      rewardedReason: "Global Ads Disabled by Admin",
    };
  }

  if (!monetization.enable_rewarded_ads) {
    isRewardedAdFree = true;
    rewardedReason = "Rewarded Ads Disabled by Admin";
  }

  // 2. Commercial / Interstitial Break resolution
  if (currentGame?.ads_mode === "force_on") {
    if (party?.ad_free_override) {
      isAdFree = true;
      reason = "Admin Party Override";
    } else {
      isAdFree = false;
      reason = "Game Forces Ads On";
    }
  } else if (currentGame?.ads_mode === "force_off") {
    isAdFree = true;
    reason = "Sponsor / Ad-Free Game";
    isRewardedAdFree = true;
    rewardedReason = "Sponsor / Ad-Free Game";
  } else if (party?.ad_free_override) {
    isAdFree = true;
    reason = "Party Ad-Free Override Enabled";
  } else if (hostProfile?.ad_free_until) {
    const expiresAt = new Date(hostProfile.ad_free_until).getTime();
    if (expiresAt > Date.now()) {
      isAdFree = true;
      reason = "Host Ad-Free Pass Active";
    }
  }

  // 3. Rewarded Ad Free resolution (Tiered / Separate perk)
  if (!isRewardedAdFree) {
    if (party?.rewarded_ad_free_override) {
      isRewardedAdFree = true;
      rewardedReason = "Party Rewarded Ad-Free Override Enabled";
    } else if (hostProfile?.rewarded_ad_free_until) {
      const rewExpiresAt = new Date(hostProfile.rewarded_ad_free_until).getTime();
      if (rewExpiresAt > Date.now()) {
        isRewardedAdFree = true;
        rewardedReason = "Host Rewarded VIP Perk Active";
      }
    } else if (hostProfile?.ad_free_until && new Date(hostProfile.ad_free_until).getTime() > Date.now()) {
      const plan = hostProfile.active_plan_type;
      if (
        (plan === "party_pass_24h" && monetization.plan_party_pass_grants_rewarded_free) ||
        (plan === "pro_monthly" && monetization.plan_pro_monthly_grants_rewarded_free) ||
        (plan === "lifetime" && monetization.plan_lifetime_grants_rewarded_free)
      ) {
        isRewardedAdFree = true;
        rewardedReason = `Host Tier (${plan}) Grants Instant Rewards`;
      }
    }
  }

  return { isAdFree, isRewardedAdFree, reason, rewardedReason };
}

/**
 * Calculates normalized Party Points (for the multi-game Party Podium) based on
 * placement rank in a round:
 * 1st = 100 pts, 2nd = 80 pts, 3rd = 65 pts, 4th = 50 pts, 5th = 40 pts, etc.
 */
export function calculateNormalizedPartyPoints(rankZeroIndexed: number): number {
  const table = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10];
  if (rankZeroIndexed < 0) return 50;
  if (rankZeroIndexed < table.length) return table[rankZeroIndexed];
  return 10;
}
