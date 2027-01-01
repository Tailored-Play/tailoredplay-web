---
name: web-launch-checks
description: Run the TailoredPlay website's launch checks (idle request loop, host and guest party flow, full Unity game run, API security probes, mobile and accessibility). Use before and after changing anything in web/, and to confirm a finding from the launch review.
---

# Web launch checks

Other agents share this checkout, so test a private copy, not `web/` itself.

1. Copy `web/` (with `node_modules`, without `.next`) to a temporary folder outside the repo.
2. In the copy: `npx next build`, then `npx next start -p 3055`. On affected Next versions the first build stops at a security notice after compiling; the second completes.
3. In another temporary folder: `npm i playwright-core axe-core`. Copy `scripts/` there and run them from that folder. The scripts drive installed Chrome.

`THEME=dark` runs `ui-a11y.js`, `showcase.js` and `passes-flow.js` in the dark theme.

| Script | Shows |
|---|---|
| `party-loop.js` | storage writes per second in an idle party (should be 0), that a guest cannot end the game, page errors |
| `game-run.js` | host and guest load Abyssal Relics, session handshake, return to podium. Needs `public/builds/abyssal-relics` |
| `ui-a11y.js` | axe violations on every page in English and Spanish, on a computer and a phone, that windows keep focus and close with Escape, and saves `ui-*.png` pictures to look at |
| `phone-landscape.js` | the game fills a phone held sideways, asks to turn an upright one, and survives turning. Needs the Abyssal Relics build |
| `api-probes.sh` | unauthenticated upload, path traversal, forged webhooks, headers. Writes a probe file: private copy only |
| `fake-supabase.js` | fake backend on port 3056 that counts requests (`GET /count`). Applies no RLS, so it proves nothing about security |
| `highlight.js` | the highlighted game moves through the tabs, waits after a click, can be stopped, and the dark theme follows the device or the visitor. Sample games on port 3001 |
| `showcase.js` | tabs, favorites, the finder, queues, random games, the two-player minimum, the mute reminder and a party that plays a queue. Local build with `NEXT_PUBLIC_SAMPLE_GAMES=true` on port 3001, or with `SUPA=http://localhost:3056 BASE=http://localhost:3068` against `test-supabase.mjs` (it adds ten games there) |
| `party-size.js` | the host's party size slider: games it hides, games for an even number of players, and what is remembered. Sample games on port 3001 |
| `ads.js` | with a fake Google script: no contact while ads are off, one request per break, the game always continues. Build with `NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID=ca-pub-test` |
| `test-realtime.mjs` | live-channel part of `test-supabase.mjs`; `POST /net` loses messages or cuts a player off |
| `two-devices.js` | host and guest in separate browsers: lost messages, dropped connection, reload, full round. Same setup as `passes-flow.js`, plus the Abyssal Relics build |
| `game-upload.js` | the admin page uploads a Unity `.zip`; a refused upload keeps the old version. Same setup as `passes-flow.js`, plus the two notes at the top of the file |
| `game-loader.js` | the private game loader: packs, limits, publishing, tags, chat rules, agent drafts and who is kept out. Its setup is at the top of the file |
| `google-sign-in.js` | Google sign-in against a stand-in Google: a guest keeps their account, known accounts, same email, cancel, errors, Google off. Same setup as `passes-flow.js`, without the payment values |
| `human-check.js` | the bot check on guest sign-in and emailed codes, with Cloudflare's real script and test keys (needs internet). Same setup as `google-sign-in.js`, built with `NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000BB` |
| `fake-r2.mjs` | stand-in for the game file storage, port 3058 |
| `pass-sale.js` | sale prices of passes: the admin fields, the shop in both languages, codes against a sale, the charged price. Same setup as `passes-flow.js`; run it after that one, or on a fresh database |
| `talk-rule.js` | a game that asks for silence: lobby reminder, closed chat, notices in both languages, and every way the chat opens again. Same setup as `passes-flow.js` |
| `late-score.js` | scores that arrive late, twice or out of order count for their own round, with a real Unity build. Same setup as `passes-flow.js` |
| `ready-step.js` | the waiting screen: everyone ready, the timer, late players, reloads, starting without someone, and builds from before the ready step. Same setup as `passes-flow.js`, with the Abyssal Relics build |
| `game-memory.js` | finished games leave the memory of the tab. Run it after every Unity update, because the fix in `src/lib/game-cleanup.ts` depends on names inside Unity |
| `game-access.js` | a game given to one person: admin page, host, guest, and everyone else, for "Coming soon" and hidden games. Same setup as `passes-flow.js` |
| `real-game.js` | a real Unity build with the site and several players. For every new build, before it is uploaded: it prints and takes pictures, a person or Claude judges |
| `credits.js` | the credits page and its links, in both languages |
| `passes-flow.js` | sign-in, promo codes, payment, starting and returning a pass, cancellation requests, refunds and the admin page, end to end against stand-ins |

For `passes-flow.js`, run from the copy (it must contain `.claude` and `supabase`):
1. `node .claude/skills/web-launch-checks/scripts/test-supabase.mjs` (real migrations and access rules, port 3056)
2. Build with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:3056 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub` and any test values for the three `NEXT_PUBLIC_SELLER_*`.
3. Start with those plus `SUPABASE_SERVICE_ROLE_KEY=service-key PAYMENTS_ENABLED=true NEXT_PUBLIC_APP_URL=<address> MERCADOPAGO_ACCESS_TOKEN=stub MERCADOPAGO_WEBHOOK_SECRET=stub` and `NODE_OPTIONS=--require=<path to fake-mercadopago.cjs>`.
4. Run the script with `BASE` and `WEBHOOK_SECRET=stub`. Restart `test-supabase.mjs` before repeating it.
Do not run `game-upload.js` beside `two-devices.js`: it replaces the game that the other one plays.
To check the Cloudflare build instead, use `npm run build:cloudflare` and `preview:cloudflare` with the same values in the copy's `.env.local`. It cannot preload `fake-mercadopago.cjs`, so point the address in `src/lib/payments/mercadopago.ts` of the copy at a local server.
`web/.env.local` holds the real database: never copy it into a test copy. `CHANNEL=msedge` uses Edge where Chrome is missing.
Stand-ins cannot prove real emails or real Mercado Pago answers. Repeat with test accounts before launch.

For database mode, start the fake backend, then run
`NEXT_PUBLIC_SUPABASE_URL=http://localhost:3056 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub npx next dev -p 3057` in the copy.
Database rules: `npm run test:db` in `web/` runs every migration on a throwaway Postgres and tries forbidden actions. Confirm the result on a real disposable Supabase project.

`BASE` overrides the site address. While the idle loop exists, normal Playwright clicks can time out because the page never settles; the scripts dispatch clicks instead.
Always also run `npx tsc --noEmit`, `npx eslint src` and `npm audit --omit=dev`.
