# Website launch review, 2026-12-27

Scope: `web/` only, plus the Unity bridge files it depends on. The findings below describe the site **before** the second agent changed it. **Read "Update after the counter review" first: it has the current state.**
This builds on the quick check in the main repo, `.agents/reviews/2026-12-27/web.md`. Items marked **new** were not in it.

**Verdict: not ready to launch.** The biggest problems are a party page that reloads itself without stopping, no play between devices, and open payment, admin and upload routes. The structure is sound and the fixes are contained, but B1 to B9 all need to land first.

Labels: **[seen]** reproduced today. **[code]** read in the code, not reproduced.

## Update after the counter review (2026-12-27, evening)

The [counter review](2026-12-27-counter-review-and-changes.md) agrees with every finding, corrects one, adds six, and has already changed the site (uncommitted). I checked its points in the code, ran the changed site as a production build in a private copy, and ran both migrations on a throwaway Postgres (PGlite with stand-ins for Supabase's `auth` and `realtime` parts). I changed no site code.

**Verdict: much closer, still not ready. Do not apply `002_launch_hardening.sql` as written (N1, N2).**

### Its points
- Its six new issues are right about the old code. Its B8 correction is right too: the builder now uses the `games/<slug>` folder name. That change is still uncommitted in `unity-framework`.
- Its type check, lint and build results hold: all three pass here, and `npm audit --omit=dev` finds 0 problems.

### State of each finding
| State | Findings |
|---|---|
| Fixed, confirmed by running it (local mode) | B1 (0 writes and reads per second when idle, rosters match), B6, B7 (all probes refused), B9 (guest has no "Standings"), H11, catalog shows Abyssal Relics (B8), H4 leaving and rejoining, P5 |
| Changed, checked in code only | B2, H5, H8, H10, H13, P1, P4, P10, most of P6 |
| Written but broken or incomplete | B3 (N3, N4), B4 (N2, N5), B5 (N1), H7 (N6), D1 "hide plans" (N7) |
| Works on the throwaway database | H6 ranking and one score per player and round; outsiders read no party, roster or chat |
| Still open | H12 tests, CI and error reporting, P2 (unnamed close button and filter menus, contrast, Escape, dialog role), P3, P7, P8, rest of P9, sitemap |
| Needed for launch with passes and ads (see the change of plan) | H1, H2, H3 |

### New problems found in the changes
- **N1 (blocker) [seen]. The new guards do not guard.** A guest could still make themselves admin, give themselves a lifetime pass and take the host role, and a host could still set `ad_free_override`. The three trigger functions are `security definer`, so `current_user` is always the owner (`postgres`) and the first check lets everyone through. Making them `security invoker` blocked all of these in the same test.
- **N2 (blocker) [seen]. No party can be created in database mode.** The site inserts a party and reads it back, and the new read rule rejects that: "new row violates row-level security policy". Adding `host_id = auth.uid()` to the read rule fixed it in the same test.
- **N3 (blocker for Sands) [code].** Game messages have no order number, delivery check or replay, and a reconnect reloads page data but not the game's current state.
- **N4 [code].** In database mode the relay code is saved but never sent: `sendRelayCode` has no caller, so guests already in the game do not get `ReceiveRelayCode`.
- **N5 [seen].** Someone who knows a party's id can add themselves directly, skipping the invite code and the size limit. Allow joining only through the join function.
- **N6 [code].** R2 files are cached for a year, and the server accepts a version folder, but the admin page never sends one. An updated game could mix old and new files.
- **N7 [seen].** Plans are still advertised: the home page shows "Only the Host Pays" and "View Entitlement Plans".
- **N8 [seen].** After a game ends, the host's page keeps one hidden game canvas (3 of 3 runs, still there 15 seconds later; 0 in the run before the changes). Check whether it adds up over rounds.
- **N9 [code].** The migration hides any error while creating the Realtime rules (`when others then null`), so multiplayer could be silently off. It should fail loudly.

### Agreed order from here (waits for Ale's OK)
1. **Repair the database step:** N1, N2, N5, N9, with these access tests kept in the repo.
2. **Finish the switch-offs:** N7, N8, P2, and the launch check scripts updated to the new page texts.
   - **Landscape play page (Ale, 2026-12-28):** games are played mainly on a computer, and in landscape on phones. The play page should give the game the whole screen in landscape, keep chat and controls off it, respect safe areas, and ask players to turn an upright phone. Use full screen and orientation lock only where the browser supports them, never as the only way. Today the game box is always full width at 16:9 (`UnityGameCanvas.tsx:993`) with no height limit, so on a wide, short phone screen it should come out taller than the screen [code].
3. **Real multiplayer (needs Supabase):** N3, N4, then B3's two-device test. Message order and replay are agreed with the framework and Sands threads.
4. **Game delivery (needs R2):** N6, Brotli builds, upload test.
5. **Safety net:** H12, sitemap, P3, P7, P8.
6. **Final check:** two devices on different networks, a phone in landscape (and turned mid-game), a slow network, full script set.

### Change of plan: passes, ads and promo codes (Ale, 2026-12-28)
Ale's answer to D1: do not launch free; launch with passes and ads, plus promo codes and discounts or free access for chosen users. This replaces the "no" on D1 and D2 above and the approval noted in the counter review. H1, H2 and H3 are no longer parked, and N7 becomes "show plans only when they can be bought".

**Facts that shape the plan (looked up 2026-12-28)**
- Lemon Squeezy, which the site offers for USD, [closed to new stores on 2026-11-16 and stops processing payments on 2027-03-31](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy). Remove it.
- Possible USD replacement: Polar, a merchant of record whose [docs list Argentina for payouts](https://polar.sh/docs/merchant-of-record/supported-countries). Not tried yet.
- Ads in games need [an approved AdSense account](https://support.google.com/adsense/answer/1705831?hl=en) plus a separate H5 Games Ads application, which can be refused. AdSense site review [usually takes a few days, sometimes 2 to 4 weeks](https://support.google.com/adsense/answer/7584263).
- Personalised ads in the EEA, UK and Switzerland need a [certified consent tool](https://support.google.com/adsense/answer/13554116).
- A pass only removes ads. Until real ads run, it removes nothing but the site's own 15 second notice.

**Work**
1. Sign-in by email (H2), required only to buy a pass or use a code, so a pass is not lost with the browser. Needs an email sending service.
2. Mercado Pago (H1): price from the database, signature check, payment confirmed through their API, one grant per payment, a longer pass never shortened, refunds remove the pass.
3. Promo codes: percent off, fixed amount off, or free; optional expiry, total uses, plan, and once per person. Checked and priced only on the server, and used up in the same step as the grant. A free code never goes to the payment provider.
4. Chosen users: an admin picks a person by email and gives a free pass or a personal discount, with an end date and a record of who granted it.
5. Ads (H3): load Google's script, pause the game during the opening ad, reward only on `adViewed`, consent tool, content rules for ads in the security headers, `ads.txt`. If no ad is available, the game continues; no fake ad.
6. "Monthly" is sold as a one-time 30-day pass until real renewals exist.

Done when: a test payment grants exactly one pass, a repeated or forged message grants none, a refund removes it, a used-up or expired code is refused, a chosen user gets their price or free pass, and all of this is covered by automated tests.

### Ale's answers (2026-12-28)
D1 passes and ads with promo codes and chosen-user access (see above). D3 agreed: only games that pass their review, starting with Abyssal Relics. D4 hosting must stay free. Privacy contact: the address Ale gave in chat. Committing the second agent's changes and these fixes to a new branch in the web repo: yes; merging waits for Ale.

**Free hosting:** Vercel's free plan is non-commercial. Recommended: Cloudflare Workers Free through [OpenNext, which supports Next.js 16](https://opennext.js.org/cloudflare). No ban on commercial sites was found in [its terms](https://www.cloudflare.com/terms/). To check or respect:
- [100,000 requests a day and 10 ms of processing per request](https://developers.cloudflare.com/workers/platform/limits/); static files are free. Measure this before relying on it.
- Free sites may not process or collect card details, so payment must always happen on the provider's own page.
- `proxy.ts` support is experimental there, and Windows builds are not fully supported: build in CI, and limit the proxy to admin and API routes if needed.
- Netlify Free is the fallback, but its limits are small and its terms could not be read.

### Progress (2026-12-28, branch `web-launch-fixes`, local commits only)
- **Done:** N1, N2, N5 and N9, with 23 access tests (`npm run test:db`); the same tests fail on the old migration. N7 (plans hidden while ads or plans are off). N8: the host quit the game twice; now it quits once, no canvas stays, and a second round loads.
- **Done:** P2 on the pages and windows checked, the mobile header, landscape play page (fills an 812 x 375 screen, asks to turn an upright phone, survives turning), privacy contact.
- **Seen once, not explained:** after a game closed, Unity logged one late error (`GLctx`) on the host. It did not appear in later runs, and the next round loaded.
- **Done:** passes, promo codes and chosen people (`003_passes_and_codes.sql`, 48 tests; browser run `passes-flow.js` against stand-ins). Email-code sign-in. Mercado Pago Orders API, off until `PAYMENTS_ENABLED=true`. Lemon Squeezy removed (B7). Admin prices save with a button; before, each keystroke changed the live price.
- **Done:** ads are off by default (Ale, 2026-12-28). With ads on and no AdSense client id, our placeholder shows. Google's script loads only with both. Found on the way: a rewarded ad paid out even when closed early, and a break could restart on every redraw.
- **To confirm with real accounts:** email codes (the Supabase email templates must contain `{{ .Token }}`, and Supabase's own mail service sends only to team members, so real players need another mail service), Mercado Pago answers and signatures, chargebacks (a separate Mercado Pago notice that is not handled; remove the pass in the admin page), and the security policy with real Google ads.
- **Known limit:** a game set to "force ads on" shows ads even to people with a pass. Do not use that setting while passes are sold.
- **Cross-device play (N3, N4) is written.** Game messages are numbered, kept and sent again when lost, in `src/lib/realtime/ordered-events.ts`. A guest who drops out gets the missed moves in order. The room code reaches guests through the party record. `two-devices.js` passes with two separate browsers, 30% of messages lost and a cut connection, against a local stand-in for Supabase. B3 stays open until it works on a real Supabase project with two real devices.
- **Next:** that real test, then N6 (versioned uploads), Brotli builds, a hosting measurement, CI and error reporting.
- **Rerun first:** `passes-flow.js` was last complete before the cross-device change. The rerun after it stopped at the payment step because `WEBHOOK_SECRET` was not set for the script; the nine checks before that passed. `ads.js` has not been rerun in full since its waiting time was raised.
- **Not in git:** the Abyssal Relics build in `public/builds/abyssal-relics/` (144 MB). Export it again from the game project before running the game checks.

### Progress (2026-12-28, desktop)
- **Payment check:** `passes-flow.js` passes in full, 16 of 16, both on `next start` and on the Cloudflare build.
- **Hosting:** the site builds and runs in Cloudflare's local runtime with vinext, which replaced OpenNext as Cloudflare's own recommendation. Steps and limits: `DEPLOY.md`.
- **N6 done:** every upload gets its own folder (`game-upload.js`).
- **Found and fixed:** uploads to R2 would have been refused (the checksum of an empty file was signed), the security policy would have blocked games served from R2, and a failed upload was reported as saved.
- **Live database:** made by the older site, with 20 anonymous users, 7 parties and 2 scores from 2 to 4 November. `004_update_older_database.sql` brings it in line; not applied, waits for Ale.
- **Two-browser check:** `two-devices.js` passes in full after the reconnect fix, with the Unity 6.7 Brotli build of Sands (18 MB) served from a separate address, on the Cloudflare build. Abyssal Relics and Housemates still need their new builds and the same check.
- **Still open:** the same check on the real database with two real devices, and a measurement on real Cloudflare.

**Remote `main` is a different line of work.** Ale confirmed on 2026-12-28 that the local version is the real site. It shares no history with the local `main`, and serves the older JavaScript versions of Sands and Housemates with its own Realtime code and a Vercel hosting guide. This review and these fixes use the local `main`, which the main repo points to. Its commit `531a135` is not on the remote. Nothing has been pushed; Ale decides what happens to the remote version.

### Still not tested
Real Supabase (including Realtime), R2, phones, Safari, Firefox, slow networks, more than two players, a full match.

## For the agent double checking this
- Challenge the evidence, not only the wording. Try to disprove each blocker.
- Skills to load are in `web/.claude/skills/`: start with `web-platform-guide`, then `web-launch-checks`, which has the scripts used here.
- Please add for each ID: agree, disagree or unsure, with a reason, plus anything missed.
- Least certain: B4 and B5 (the access rules were read, not run on a real database), H4, H5, and H10.

## Decisions for Ale
| # | Question | Recommendation |
|---|---|---|
| D1 | Sell passes at launch? | No. Launch free with plans hidden. Checkout, webhook, account recovery and refunds all need work (B7, H1, H2). |
| D2 | Show ads at launch? | No. No ad network is connected, so today's "ads" are a 15 second notice that earns nothing (H3). |
| D3 | Which games are listed? | Only games that pass their own review and have a real web build. Today that build exists only for Abyssal Relics. |
| D4 | Where is it hosted? | A paid plan if it earns money: Vercel's Hobby plan is [for non-commercial use](https://vercel.com/docs/limits/fair-use-guidelines). Game files on R2, as the code already plans. |

If D1 and D2 are "no", B7, H1, H2 and H3 shrink to "switch it off on the server and hide it".

## Launch blockers

### B1. The party page reloads itself without stopping **new** [seen]
With one host sitting idle in a lobby, the page made about 880 storage writes and 31,000 reads per second. With a guest, both tabs did it. In database mode, against a fake Supabase, one idle player made about 70 requests per second, not counting profile inserts caused by the fake server (measured in development mode).
- Cause: the join effect in `src/app/party/[invite_code]/page.tsx:100` depends on the whole `profile` object. Joining writes the roster (`platform-store.ts:753`), the write notifies the same tab, `AuthProvider.tsx:60` reloads and creates a new `profile` object, and the effect runs again.
- Also seen: in three out of three runs the guest's roster showed 2 players while the host's stayed at 1 for the 3 seconds measured. The tabs probably overwrite each other's roster; the quick check did not report this.
- Impact: heavy CPU use during games, and Supabase limits reached with very few players. It may explain the one minute freeze in the quick check; that link is not proven.
- Fix: depend on `profile.id` and the party id, join once, skip writes that change nothing, and refresh only the data that an event concerns.
- Done when: an idle party makes about 0 writes per second and no repeated requests, and host and guest show the same roster.

### B2. Every game event reloads the whole page's data **new** [code]
`party/[invite_code]/page.tsx:114` and `AuthProvider.tsx:60` ignore the event type. A `UNITY_CUSTOM_EVENT` therefore reloads party, games, scores, chat, host, roster, profile and settings. The Unity host sends a heartbeat every second plus every move, so fixing B1 alone is not enough.
- Fix: route game events straight to Unity, and handle each other event type separately.
- Done when: a 60 second match causes no page data requests except scores and phase changes.

### B3. Players on different devices cannot play together [code]
There is no Supabase Realtime subscription in `src`. Lobby changes, chat and game events use `BroadcastChannel`, which stays inside one browser. The roster still shows a green "Realtime Sync" label.
- Fix: one private Realtime channel per party. Broadcast for game events, Presence for who is online, and database changes or broadcasts for party state, chat and scores. Do not return events to their sender. On reconnect, reload the current state.
- Check the message limits for the chosen plan: Supabase lists [100 per second on Free and 500 on Pro](https://supabase.com/docs/guides/realtime/reports).
- **Sands depends on this.** Ale decided in the Sands thread (2026-12-27) that Sands launches with real turn-based multiplayer, so it cannot launch until B3 is done. Turns also need messages to arrive once and in order, and a player who reconnects must get the current turn back.
- Done when: two physical devices on different networks finish a match with matching scores, including one player reconnecting mid-match.

### B4. Private party data is readable by anyone **partly new** [code]
In `001_initial_schema.sql`, the read rules for `parties`, `party_members`, `party_messages`, `scores` and `profiles` are `using (true)` (lines 231, 255, 265, 279, 290). Anyone with the public key can list every party, invite code, meeting link and chat message. For company customers this is the most serious privacy problem.
- Posting a message only checks the author, so a non-member can write into any party's chat.
- Fix: limit reads to party members. Join by code through a server function that returns one party. Require membership to post.
- Done when: a test user outside the party reads zero rows from each table.

### B5. Users can give themselves admin, passes and host status **partly new** [code]
- `handle_new_user` copies `role` from data the user controls (line 56).
- The profile update rule covers every column, including `role`, `ad_free_until` and `active_plan_type` (line 237).
- **New:** a host can set `ad_free_override` on their own party (line 261), which removes ads for free.
- **New:** a player can join with `role = 'host'` (line 268). The site tells Unity who is host from that field.
- `is_admin()` is `security definer` without a fixed `search_path` (line 218).
- Fix: never read role from user data, allow updates only to name and avatar, move paid and admin fields behind server code, and derive host from `parties.host_id`.
- Done when: automated tests as an anonymous user fail to change each of these fields.

### B6. Admin tools are open to everyone [seen]
- A first-time visitor to `/admin` got the full admin form. A guest used "Promote Current Session to Admin" and got in too (local mode, `admin/page.tsx:394`).
- `/api/admin/local-upload` saved a file sent with no session. `/api/admin/r2-presign` accepted `../../other` as a game name. With R2 keys set, a stranger could replace game code that runs in players' browsers.
- Fix: check the signed-in user and admin role on the server in both routes, allow only `^[a-z0-9-]+$` slugs and the known build file names, disable local upload in production, remove the self-promotion buttons, and gate `/admin` on the server.
- Done when: all four probes return 401, 403 or 404 in a production build.

### B7. Payments can be faked [seen]
- The webhook accepted an unsigned Mercado Pago message, a Lemon Squeezy message with no signature, and a plan called "nonsense".
- In a production build without payment keys, choosing "Lifetime" gave a pass until 2126 with no payment (`HostUpgradeModal.tsx:112`).
- With Lemon Squeezy configured, `/api/checkout` still always returns `sandbox: true`.
- Fix now if D1 is "no": make both routes return 404 unless payments are enabled, and remove the browser-side grant.
- Fix before selling: see H1.

### B8. No working games in the catalog [seen]
- A new visitor sees "Showing 0 of 0", because `ensureLocalSeed` stores an empty list (`platform-store.ts:189`). A new Supabase database has no games either, and the seed ids are not valid UUIDs.
- `public/builds/housemates` and `sands` hold old JavaScript versions, not Unity builds, so launching them shows a developer panel. Abyssal Relics works but is not listed.
- **New, found by the Sands review and confirmed here [code]:** new builds would land in folders the site does not read. `TailoredWebGLBuilder.cs:132` names the folder from Unity's product name, so Sands goes to `sands-of-time` (the site reads `/builds/sands`) and Housemates goes to `unity-framework` (the site reads `/builds/housemates`). The old JavaScript files would stay in place. The builder belongs to the framework thread: one fixed slug per game should be used by both sides.
- Fix: seed the catalog by migration with real UUIDs, list only games that have a build, and correct player limits with each game's thread. The quick check found Housemates listed for 8 while its controller allows 4.
- Done when: a new visitor sees only playable games and every one launches.

### B9. Players see and can use developer tools [seen]
During a game everyone gets "Developer Pipeline & Ad Controls", a live event log, a button to submit any score, a build upload, and "Dev Test: Skip". Empty screens tell customers to upload Unity builds.
- **New:** any guest can end the game for everyone with "Standings" (`party/[invite_code]/page.tsx:432`), confirmed with two tabs. `handleNotifyGameEnded` also has no host check.
- Fix: move these tools to a development-only component that is not in the production bundle. Make round changes host only, in the UI and in the database rules.

## High priority

**H1. Payments are incomplete even with real keys [code].** Needed before selling.
- [Mercado Pago's signature](https://www.mercadopago.com/developers/en/docs/your-integrations/notifications/webhooks) (`x-signature`) is never checked, and the payment is never fetched from their API to confirm status, amount and buyer.
- **New:** `/api/checkout` has fixed ARS prices, so prices changed in the admin page are shown but not charged. It also trusts any `userId` and the request's `Origin` header.
- **New:** the webhook ignores database errors and still answers OK, does not save the plan type or rewarded-ad perk, has no duplicate protection, and can shorten a longer pass. A Lifetime buyer who later gets a 24 hour pass keeps only 24 hours.
- **New:** "Monthly" is a one-time payment that lasts 30 days. There is no renewal, cancellation or refund handling.

**H2. Nobody can sign back in new [code].** The site has no sign-in page. "Claim Permanent Account" saves an email and optional password, but clearing the browser loses the account and any paid pass. It also marks the user as permanent before the email is confirmed, while [Supabase requires a verified email before a password is set](https://supabase.com/docs/guides/auth/auth-anonymous/convert).

**H3. No ads are connected new [code].** The Google script is never loaded and the ad client id is never used. If it were connected, rewarded ads would pay out even when skipped: the code uses `adBreakDone`, which [Google always calls](https://developers.google.com/ad-placement/apis), instead of `adViewed`. The game is also not told to pause during the opening ad.

**H4. Players who leave stay in the party new [code].** Nothing marks members as disconnected, and the site never calls `ReceivePartyMembers`, so games do not learn about late joiners or leavers. The party size limit is not enforced. Fix together with B3.

**H5. Database errors are hidden [code].** When a Supabase call fails, most store functions quietly use local data. **New:** if creating a party fails, the host gets a room that nobody else can open. In Supabase mode, never fall back; show an error with a retry.

**H6. Scores can be wrong or duplicated [code].** Ranking uses only the scores in the player's own browser, so in database mode each player can rank first. Scores are inserted, not updated, and there is no unique rule per player and round. `/api/scores` is unused and always gives 100 points. Rank on the server and add a unique constraint.

**H7. Game downloads are too big, and updates can be stale.**
- Abyssal Relics is 73.7 MB uncompressed. A fast Brotli test brought it to about 23.6 MB [seen]. Export with Brotli for launch.
- `.wasm` files are cached for a year under a fixed name [seen], while `.data` and `.framework.js` are not. After an update, players could mix old code with new data. Put a version in the build path.
- **New:** if an old `.br` file remains next to a new uncompressed build, `probeBinary` picks the old one [code].
- The local build folder is 144 MB because each file is stored twice (`WebGL_Temp.*`). Do not commit it to git.

**H8. Failed game loads spin forever new [code].** `initialisationError` from the Unity library is never read. Add an error message, a retry, and a message for unsupported browsers.

**H9. The plans window is cut off on phones new [seen].** At 375 x 812 its bottom buttons start at y = 806 and it cannot scroll, so "Continue with Ads" and "Unlock" are out of reach.

**H10. Uploads to R2 are untested [code].** The site needs R2 CORS rules for uploads and for the `HEAD` checks that detect a build. Also confirm the signed upload works, since the signature includes a cache setting the browser does not send. Test with a real bucket.

**H11. Update Next.js [seen].** 16.4.2 has seven published advisories, all rated moderate as a group. `npm audit` suggests 16.5.3, and the first production build stops with a security notice because of this. `semver` under `sharp` also has a moderate one. Update, then rerun every check.

**H12. No automated tests, CI or error reporting [seen].** Type check passes. Lint fails with 14 errors and 5 warnings. Minimum for launch: the party flow in Playwright, access rule tests, a CI run of types, lint, build and tests, and error reporting.

**H13. Legal and privacy basics are missing [seen].** There are no privacy or terms pages. Usernames are sent to `api.dicebear.com` for avatars, and some company networks may block it. Generate avatars locally, and prepare a privacy page before collecting emails.

## Polish
- **P1.** Mic and camera buttons say "Mic On" and "Cam On" but do nothing, and LiveKit and Daily are labelled "Ready" without being built. Remove them and keep the meeting link. **new** [code]
- **P2.** Accessibility [seen]: critical axe issues for a missing slider label, unnamed close button and unnamed filter menus, plus low contrast text. Windows have no dialog role and Escape does not close them.
- **P3.** On desktop 18 of 20 home buttons and links are under 44 px tall; on mobile 15 of 19. The quick check also saw the mobile header cut off.
- **P4.** Internal wording: "Bridge Simulator", "Host Anti-Throttle Active", "Multiplayer NGO", "Session UUID", `Time.timeScale = 0`. Rewrite for players.
- **P5.** No security headers (CSP, frame, nosniff, referrer), and `X-Powered-By` is exposed [seen].
- **P6.** No `robots.txt`, sitemap, share image, or custom 404 and error pages [seen]. Invite links get shared in chats, so the share preview matters.
- **P7.** Admin price and cooldown fields save on every key press, so typing "29" briefly publishes "2". Deleting a game has no confirmation. **new** [code]
- **P8.** The home page loads about 258 KB of compressed JavaScript [seen]. Load `jszip` and the admin tools only where needed.
- **P9.** `public/games/` duplicates `public/builds/` and is not referenced. Template SVGs and the default README remain. `UnityGameCanvas.tsx` and `admin/page.tsx` are about 1,400 lines each.
- **P10.** First visits can start several anonymous sign-ins at once: four in development mode, where React runs effects twice. Production was not measured. Make it a single shared request. **new**

## Proposed order after the double check (replaced by the order in the update above)
1. **Stop the harm:** B1, B2, B6, B7, B9, H11.
2. **Database:** B4, B5, H6 and the catalog in B8, as new migrations with access tests.
3. **Real multiplayer:** B3, H4, H5. Sands waits for this step, so get the Supabase project early and start it as soon as step 2 allows. Needs a Supabase project and agreement with the framework thread on returned events.
4. **Game delivery:** H7, H8, H10, with real builds from each game thread.
5. **Launch quality:** H9, H12, H13, P1 to P6. The rest can follow the launch.
6. **Final check:** two physical devices, one phone, a slow network, and the full script set.

Needed from Ale: a Supabase project and an R2 bucket for testing, the hosting choice, and answers to D1 to D4. Steps 1 and part of 4 and 5 need none of these.

## How this was tested
- All source in `web/src` and the migration were read, except the admin page's styling. Bridge, web multiplayer and build scripts in `unity-framework` were read only as needed.
- A private copy was built and run in production mode, with headless Chrome as host and guest. The probe files and forged calls touched only that copy.
- One Abyssal Relics session loaded for host and guest and returned both to the podium. The guest's session handshake worked. No full match was played today by this review, and headless loading times are not representative.
- **Not tested:** real Supabase, access rules on a real database, R2, payments, ads, phones, Safari, Firefox, screen readers, slow networks, or more than two players.
- Working tree before this review: `globals.css` and `platform-store.ts` had uncommitted changes, and `public/builds/abyssal-relics/` was untracked. None were touched.

## Update, 2026-12-28: makeover (branch `web-makeover`)
Every page was rebuilt in English and Spanish, with game pages, account, cancellation
pages, refunds and a simpler admin. All checks in `web-launch-checks` pass in a private
copy, the 67 database tests pass, `npm audit` finds nothing and the Cloudflare build
completes. On the real database (at `004`) a host and a guest joined, chatted, opened
Abyssal Relics and reached the standings.

Not proven yet: real sign-in emails, real Mercado Pago, two devices on different
networks, Cloudflare itself. Waiting for Ale: migration `005`, the R2 bucket and key,
a domain, an email service, Mercado Pago, AdSense, and the seller's legal details.
