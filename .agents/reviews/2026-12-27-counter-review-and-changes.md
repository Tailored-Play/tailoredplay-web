# Web Platform Counter-Review & Implementation Report, 2026-12-27

Companion to `web/.agents/reviews/2026-12-27-launch-review.md`.
- **Part 1** answers the original review's double-check request (agree / disagree / nuance per ID, plus 6 issues missed in the first pass).
- **Part 2** documents all changes implemented across Steps 1–4 after Ale approved launching free & ad-free with verified builds only (D1 = No, D2 = No, D3 = Abyssal Relics only).
- **Part 3** lists verification results and what remains for live Supabase, R2, and two-device testing.

---

## Part 1: Counter-Review of `2026-12-27-launch-review.md`

### Decisions (D1–D4)
| ID | Verdict | Note |
|---|---|---|
| D1 | **Agree (No)** | Launch free with plans hidden; neutralizes H1 and turns B7 into a server-side kill switch. |
| D2 | **Agree (No)** | Hide ads at launch; removes the 15s house timer that earns \$0. |
| D3 | **Agree** | List only games with a verified Unity WebGL build (currently Abyssal Relics once its own review clears). |
| D4 | **Agree** | Paid hosting plan when monetized; Unity WebGL builds on R2. |

### Launch Blockers (B1–B9)
| ID | Verdict | Reason / Evidence |
|---|---|---|
| **B1** | **Agree** | Confirmed in `src/app/party/[invite_code]/page.tsx:100` (`[profile, ...]` dep), `platform-store.ts:753` (`writeLocal` notifying same-tab listeners), and `AuthProvider.tsx:60` (creating a new `profile` object on every event). |
| **B2** | **Agree** | Confirmed in `party/[invite_code]/page.tsx:114` and `AuthProvider.tsx:60`. Both ignored `packet.type`, causing every 1Hz Unity heartbeat to reload all party/profile/settings state. |
| **B3** | **Agree** | Confirmed zero `.channel(` usage in `web/src/`; everything used `BroadcastChannel` (same browser only). Note: private Supabase Realtime channels also require RLS policies on `realtime.messages`. |
| **B4** | **Agree** *(least-certain check)* | Confirmed in `001_initial_schema.sql` lines 231, 255, 265, 279, 290 (`using (true)` on all `SELECT` policies) and line 293 (`party_messages` `INSERT` only checks `auth.uid() = user_id`). |
| **B5** | **Agree + Expanded** *(least-certain check)* | Confirmed all 5 items in `001_initial_schema.sql`, plus **4 additional RLS holes** missed by the first review (see "New issues found" below). |
| **B6** | **Agree** | Confirmed unauthenticated `local-upload`, path traversal + no auth in `r2-presign`, open `/admin`, and self-promote buttons in `/admin` and `Navbar`. |
| **B7** | **Agree** | Confirmed unsigned webhooks, `sandbox: true` fallback, and browser-side `grantHostEntitlement` in `HostUpgradeModal.tsx:112`. |
| **B8** | **Agree (with 1 correction)** | Empty catalog (`writeLocal(STORAGE_KEYS.GAMES, [])`) and legacy JS bundles in `public/builds/{housemates,sands}` confirmed. **Correction:** `TailoredWebGLBuilder.cs:133-140` has *already* been updated in `unity-framework` to derive the slug from `games/<slug>` (`projectFolder.Name`) rather than `Application.productName`. (However, `TailoredWebGLBuilder.cs:186` still copies both `WebGL_Temp.*` and `Build.*`, causing the 144 MB duplication noted in H7.) |
| **B9** | **Agree** | Confirmed dev toolbar, hot `.zip` uploader, bridge log, and `Dev Test: Skip` were in production; `Standings` button and `handleNotifyGameEnded` had no `isHost` check. |

### High Priority (H1–H13) & Polish (P1–P10)
- **H1, H2, H3**: **Agree** — deferred by D1 = No / D2 = No. (Note: even with H1 deferred, we also found a Mercado Pago `x-signature` header collision in `webhooks/payment/route.ts` and fixed it in code.)
- **H4** *(least-certain check)*: **Agree.** Verified `ReceivePartyMembers` was absent from `web/src/` and `is_connected` was never set to `false`.
- **H5** *(least-certain check)*: **Agree.** Confirmed `createParty`, `getGames`, `getPartyScores`, `getPartyMessages`, `getPartyMembersWithProfiles`, `updatePartyState`, and `sendPartyMessage` all silently fell back to localStorage on Supabase errors.
- **H6**: **Agree.** Confirmed local-only ranking and non-unique `scores.insert`.
- **H7**: **Agree.** Confirmed uncompressed 73.7 MB build, 1-year `immutable` cache on fixed `.wasm` names, and `WebGL_Temp.*` duplication.
- **H8**: **Agree.** Confirmed `useUnityContext` ignored `initialisationError`.
- **H9**: **Agree.** Added `max-h-[90vh] overflow-y-auto` to `HostUpgradeModal`.
- **H10** *(least-certain check)*: **Agree & 100% confirmed in code.** `r2-presign/route.ts:94` signed `CacheControl: "public, max-age=31536000, immutable"` into `PutObjectCommand`, while `admin/page.tsx:318-330` omitted `Cache-Control` from the `PUT` headers — guaranteed `403 SignatureDoesNotMatch` against a real R2 bucket.
- **H11**: **Agree.** Confirmed via `npm audit --omit=dev` (7 advisories affecting `next <= 16.4.4`).
- **H12**: **Agree.** `tsc --noEmit` passed; `eslint src` had 14 errors and 5 warnings.
- **H13**: **Agree.** Confirmed `api.dicebear.com` calls and missing `/privacy` and `/terms`.
- **P1–P10**: **Agree on all.**

### Six New Issues Found During Counter-Review
1. **4 additional RLS holes in `001_initial_schema.sql` (extends B5):**
   - `parties` `INSERT` (line 258) allowed setting `ad_free_override = true` and `rewarded_ad_free_override = true` at creation time.
   - `profiles` `INSERT` (line 234) allowed inserting `role = 'admin'` or future `ad_free_until`.
   - `party_members` `UPDATE` (line 270) allowed a guest to promote themselves to `role = 'host'` after joining.
   - `scores` `INSERT` (line 282) had no party-membership check and allowed arbitrary `party_points`.
2. **`profiles.upsert` included a non-existent `email` column (`platform-store.ts:238-249`):** `public.profiles` has no `email` column; whenever the signup trigger hadn't run yet, the upsert would fail with a PostgREST schema error.
3. **Missing Next.js 16 `proxy.ts` for Supabase SSR cookie refresh:** Without `src/proxy.ts` calling `supabase.auth.getUser()`, server-gated routes (`/admin`, `/api/*`) could hit intermittent `401`s on expired access tokens.
4. **Mercado Pago `x-signature` collision (`webhooks/payment/route.ts:27-31`):** Both Lemon Squeezy and Mercado Pago send `x-signature`; the old ternary misclassified signed MP webhooks as Lemon Squeezy. Also replaced `!==` with `crypto.timingSafeEqual`.
5. **Unvalidated `voice_room_url` XSS risk (`VoiceVideoBar.tsx:76`):** `party.voice_room_url` was passed straight into `<a href={...}>` with no `https://` scheme check.
6. **Inline `onSendMessageReady` callback (`UnityGameCanvas.tsx:920-923`):** Recreated on every render while in `RealUnityBinaryMount`'s `useEffect` deps.

---

## Part 2: Changes Implemented (Steps 1–4)

### Step 1 — Stop the bleeding & lock down
- **Next.js upgrade (`package.json`, `package-lock.json`)**: Upgraded `next` and `eslint-config-next` from `16.4.2` → `16.5.3` (**H11**).
- **Server auth guards & proxy**:
  - Added `src/lib/supabase/auth-guards.ts` (`requireAdminUser`, `isValidGameSlug`, `isAllowedBuildFileName`).
  - Added `src/proxy.ts` (Next.js 16 Proxy) to refresh Supabase SSR auth cookies.
- **API routes locked down (B6, B7)**:
  - `src/app/api/admin/local-upload/route.ts`: returns `404` in production; requires admin + strict slug/build-file validation + path containment check.
  - `src/app/api/admin/r2-presign/route.ts`: requires admin + strict slug/build-file validation + optional `version` path segment + returns `headers.cacheControl` to match the signed `PutObjectCommand`.
  - `src/app/api/checkout/route.ts` & `src/app/api/webhooks/payment/route.ts`: return `404` unless `PAYMENTS_ENABLED=true`; removed `sandbox: true` fallback; fixed MP/LS provider routing and `timingSafeEqual`.
  - `src/app/api/scores/route.ts`: requires authenticated Supabase session and delegates to `submit_party_score` RPC.
- **Admin server gate & client cleanup (B6, H10, H12)**:
  - Converted `src/app/admin/page.tsx` to a dynamic Server Component checking `requireAdminUser()`.
  - Extracted `src/app/admin/AdminDashboardClient.tsx`, removed self-promotion button, added `Cache-Control` to R2 `PUT` headers matching `r2-presign`, and fixed ESLint errors.
- **Reload loop, event filtering & dev-tool stripping (B1, B2, B7, B9, P10)**:
  - `src/providers/AuthProvider.tsx`: only refreshes on `tp_profiles_v1` / `tp_monetization_v1` updates; preserves object identity when unchanged.
  - `src/app/party/[invite_code]/page.tsx`: joins once per `(profileId, party.id)`, ignores `UNITY_CUSTOM_EVENT` / `RELAY_CODE_PUBLISHED` / `PARTY_AD_BREAK_TRIGGERED` in page-level listener, and gates `Standings`, `handleNotifyGameEnded`, `handleReturnToLobby`, and `handleReplayNextRound` to `isHost`.
  - `src/components/unity/UnityGameCanvas.tsx`: gated dev toolbar, hot `.zip` uploader, bridge event stream, and simulator behind `process.env.NODE_ENV === "development"`; gated `NotifyGameEnded` to `isHost`; stabilized `onSendMessageReady` with `useCallback`; added `initialisationError` UI + retry (**H8**).
  - `src/components/ads/HostUpgradeModal.tsx`: removed browser-side `grantHostEntitlement` fallback; added `max-h-[90vh] overflow-y-auto` (**H9**).
  - `src/components/ads/AdOverlayController.tsx`: gated dev skip/grant buttons behind `IS_DEV`.
  - `src/components/layout/Navbar.tsx`: gated local role toggle behind `IS_DEV && !isLiveSupabase`.

### Step 2 — Database hardening & Realtime multiplayer
- **Added `supabase/migrations/002_launch_hardening.sql`**:
  - Fixed `is_admin()` with `set search_path = public` and added `is_party_member(uuid)`.
  - Hardened `handle_new_user()` (always inserts `role = 'user'`, no DiceBear URL).
  - Added `BEFORE UPDATE` triggers protecting privileged columns on `profiles`, `parties`, and `party_members`.
  - Replaced `using (true)` `SELECT` policies with member-scoped RLS on `profiles`, `parties`, `party_members`, `party_messages`, and `scores`; locked `INSERT` policies on `profiles`, `parties`, `party_members`, `party_messages`, and `scores`.
  - Added `uq_scores_party_game_round_user` unique constraint and `SECURITY DEFINER` RPCs `join_party_by_invite_code(text)` (enforces capacity & derived role) and `submit_party_score(...)` (upserts & re-ranks `party_points` server-side).
  - Set free & ad-free defaults in `monetization_settings` (D1/D2) and seeded `Abyssal Relics` with UUID `11111111-1111-4111-8111-111111111101` (B8).
  - Added `realtime.messages` RLS policies for private `party:<uuid>` channels.
- **Added `src/lib/realtime/party-channel.ts`** (**B3, H4**):
  - One private Supabase Realtime channel per party (`party:<id>`): Broadcast (`self: false`) for Unity gameplay events, relay codes, and ad breaks; Presence for live online/offline roster; Postgres Changes for `parties`, `party_members`, `scores`, `party_messages`; reconnect callback.
- **Updated `src/lib/store/platform-store.ts`** (**B1, B8, H4, H5, H6, P10**):
  - Defaulted `DEFAULT_MONETIZATION_SETTINGS` to free & ad-free; seeded `SEED_GAMES` with `Abyssal Relics` (UUID) and fixed `ensureLocalSeed()` writing `[]`.
  - Deduplicated `ensureAnonymousOrCurrentProfile()` with an in-flight promise and stripped `email` before `profiles.upsert`.
  - Removed silent localStorage fallbacks in Supabase mode (errors now throw and surface retry UI in `page.tsx` and `party/[invite_code]/page.tsx`).
  - Wired `joinPartyByInviteCode` and `submitPlayerScore` to the new RPCs in Supabase mode; added `markMemberDisconnected`.
- **Wired `ReceivePartyMembers`** in `UnityGameCanvas.tsx` whenever `activeMembers` changes (**H4**).

### Step 3 — Asset delivery & polish
- **Local SVG avatars (`src/lib/identity.ts`)** (**H13**): replaced `api.dicebear.com` with deterministic inline SVG data-URIs across `identity.ts`, `party/[invite_code]/page.tsx`, `PartyChatDrawer.tsx`, and `UnityGameCanvas.tsx`; added `isSafeHttpUrl`.
- **Voice/Video bar (`src/components/party/VoiceVideoBar.tsx`)** (**P1**): removed fake Mic/Cam toggles and fake "Ready" LiveKit/Daily options; kept external meeting link with `https://` validation on save and render.
- **Security headers & caching (`next.config.ts`)** (**P5, H7**): set `poweredByHeader: false`; added `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`; changed uncompressed `.wasm`/`.data`/`.framework.js` cache to `max-age=0, must-revalidate`.
- **Metadata, legal & error routes** (**P6, H13**): updated `src/app/layout.tsx` (OG/Twitter cards + footer links), added `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/robots.ts`, `src/app/privacy/page.tsx`, and `src/app/terms/page.tsx`.
- **Accessibility & copy cleanup** (**P2, P4**): added `htmlFor`/`id` labels on home slider, meeting link, and invite code input (`src/app/page.tsx`); replaced internal dev jargon (`Multiplayer NGO`, `Host Anti-Throttle Active`, `Session UUID`, `Time.timeScale = 0`, empty-catalog upload prompt).
- **Removed duplicate unused folder** (**P9**): deleted `web/public/games/`.

---

## Part 3: Verification & Remaining Live Checks

### Verified Locally
- `npx tsc --noEmit`: **PASS** (0 errors)
- `npx eslint src`: **PASS** (0 errors, 0 warnings)
- `npx next build` (Next.js 16.5.3 Turbopack): **PASS** (`Compiled successfully`, `ƒ /admin`, `ƒ Proxy (Middleware)`, `/privacy`, `/terms`, `/robots.txt`, `/_not-found` all built cleanly)

### Remaining Checks (Need Live Credentials / Devices or Follow-Up)
1. **Run `web-launch-checks` scripts** against a private production build copy (`party-loop.js`, `api-probes.sh`, `ui-a11y.js`, `game-run.js`) to confirm ~0 writes/s idle, 401/403/404 on all 4 security probes, and clean a11y.
2. **Apply `001_initial_schema.sql` + `002_launch_hardening.sql` on a real Supabase project** and run anonymous-user RLS tests (read other party → 0 rows; escalate `role` / `ad_free_until` / `ad_free_override` / `party_members.role` → rejected; `submit_party_score` → ranked server-side).
3. **Export Abyssal Relics with Brotli** and upload to Cloudflare R2 (configure CORS for `HEAD`/`GET`/`PUT`), update the catalog's `r2_base_url` to a versioned R2 path, and delete the untracked 144 MB `web/public/builds/abyssal-relics/` before committing.
4. **Two-device + mobile live test** across two networks (lobby → Abyssal Relics → matching podium scores).
5. **Optional post-launch polish still open**: P3 (44 px touch targets audit across home/mobile header), P7 (debounced/Save-button admin monetization form + delete confirmation), P8 (lazy-load `jszip` only in admin), and Playwright CI workflow (H12).
