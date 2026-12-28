# Putting the site online for free

The site runs on Cloudflare Workers and the game files on Cloudflare R2.
`next dev` and `next build` still work as before; the Cloudflare build uses
vinext, which runs the same Next.js code (`vite.config.mts`, `cloudflare.config.ts`).

| Command | Does |
|---|---|
| `npm run build:cloudflare` | builds for Cloudflare, without local game builds |
| `npm run preview:cloudflare` | runs that build on this computer in Cloudflare's own runtime |
| `npm run deploy:cloudflare` | builds and **publishes**. Only with Ale's go-ahead |

## Free limits that matter
- 100,000 server requests a day. Pages and `/api` count; scripts, styles and fonts do not.
- 10 ms of processor time per request. Measured locally on 2026-12-28, after taking
  off the 7.5 ms that even an empty answer costs here: home about 2 ms, party
  page and admin about 6 to 7 ms. Check again on Cloudflare after the first upload.
- Site files over 25 MiB are refused, so games always go to R2.

## Order
1. **Database.** The real project has `001` to `004` since 2026-12-28 (a copy from
   before is in `supabase/backups/`, only on Ale's laptop). `005_site_makeover.sql`
   is still to be applied, with Ale's go-ahead. Until then the site works, but passes
   cannot be started or cancelled and the new game fields cannot be saved.
   `006_game_showcase.sql` (who a game is for, favorites, queues, the two-player minimum, saved searches) goes right after it.
   Until then favorites are hidden and the admin page cannot save games.
   `007_game_loader.sql` (tags, chat rules and drafts from agents) goes last. Without it tags and drafts cannot be saved.
   The older site stopped working after `002`: it read parties in a way that is now closed.
2. **R2.** Create the bucket `tailoredplay-builds`, connect a public address
   (a custom domain: the free `r2.dev` address is limited and only for tests), and
   put the rules of `r2-cors.json` on the bucket. Its address is
   `https://builds.tailoredplay.net`, and the site is `https://tailoredplay.net`.
3. **Build settings.** In `.env.local`, or in the build service: the two public Supabase
   values, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_R2_PUBLIC_URL` and the three
   `NEXT_PUBLIC_SELLER_*` values. They are fixed when
   building, so change them and build again.
4. **Secrets.** Typed into Cloudflare, never into this repository. `cloudflare.config.ts`
   lists them. The payment ones are asked for only when `PAYMENTS_ENABLED=true` is set
   in the shell that builds and publishes.
5. **Publish**, then sign in, and make that account admin in Supabase.
6. **Games.** In `/admin`, edit the game and upload its Brotli `.zip`. Every upload gets
   its own folder, so players never mix old and new files. Publish a game only after this.

7. **Agents (optional).** To let agents send drafts to the published site, set
   `AGENT_DRAFTS_ENABLED=true` in the shell that builds and publishes. Cloudflare then asks for
   `GAME_LOADER_KEY` (32 random characters or more) and `SUPABASE_SERVICE_ROLE_KEY`. Drafts only wait in
   `/admin`: agents cannot publish. Change the key if it was ever shared.

## Before selling passes
The refund terms, both legal buttons and the notice next to the pay button are on the
site. Still needed: the seller's legal name, CUIT and address (real payments are refused
without them), a consumer-law check of the texts, and one test purchase and refund with
Mercado Pago test accounts.
