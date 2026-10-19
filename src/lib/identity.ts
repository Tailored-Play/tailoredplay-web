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

export function generateAvatarUrl(seed: string): string {
  return `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(
    seed
  )}`;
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
 * Resolves whether a Party currently has Ad-Free status based on:
 * 1. Global Ads Master Switch (`!monetization.ads_enabled_globally`)
 * 2. Current Game override (`ads_mode === 'force_on'` vs `'force_off'`)
 * 3. Party manual override (`party.ad_free_override === true`)
 * 4. Host active entitlement (`hostProfile.ad_free_until > NOW()`)
 */
export function resolvePartyAdFreeStatus(params: {
  party: Party | null;
  hostProfile: Profile | null;
  currentGame: Game | null;
  monetization: MonetizationSettings;
}): {
  isAdFree: boolean;
  reason: string;
} {
  const { party, hostProfile, currentGame, monetization } = params;

  if (!monetization.ads_enabled_globally) {
    return { isAdFree: true, reason: "Global Ads Disabled by Admin" };
  }

  if (currentGame?.ads_mode === "force_on") {
    if (party?.ad_free_override) {
      return { isAdFree: true, reason: "Admin Party Override" };
    }
    return { isAdFree: false, reason: "Game Forces Ads On" };
  }

  if (currentGame?.ads_mode === "force_off") {
    return { isAdFree: true, reason: "Sponsor / Ad-Free Game" };
  }

  if (party?.ad_free_override) {
    return { isAdFree: true, reason: "Party Ad-Free Override Enabled" };
  }

  if (hostProfile?.ad_free_until) {
    const expiresAt = new Date(hostProfile.ad_free_until).getTime();
    if (expiresAt > Date.now()) {
      return { isAdFree: true, reason: "Host Ad-Free Pass Active" };
    }
  }

  return { isAdFree: false, reason: "Standard Ad-Supported Party" };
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
