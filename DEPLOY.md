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
1. **Database.** The real project has `001` to `009` since 2026-12-28 (copies from
   before are in `supabase/backups/`, only on Ale's laptop). Ale's account is
   the admin. Another admin signs in once, and then gets the role `admin` in `profiles`.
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

8. **GIFs in the party chat (on since 2026-12-29).** Set `GIPHY_ENABLED=true` in the shell for **every**
   build and publish, or the next one turns GIF search off. The key `GIPHY_API_KEY` is already in
   Cloudflare and in `.env.local` on Ale's laptop. It allows 100 requests an hour for the whole site.

9. **The ready step and credits.** The site covers a game until it leaves the phase `waiting`
   (`MatchPhase`) and starts it with `StartMatch`. Builds from before this still open: with no phase
   4 seconds after loading, the art goes when the timer ends. Put a game's credits in `src/lib/credits.ts`
   before its build goes public, and its concept art in `WAITING_ART` in `src/lib/games.ts`.

10. **Games for chosen people.** Needs migrations `011` and `013` (not `010`). In `/admin`, "Give games" gives
    a "Coming soon" or hidden game to an email or a username. That person can then host it. The game files
    themselves stay readable for anyone who knows their address.

11. **Equal points for equal scores.** Needs migration `012`. Points already given do not change.

## Trying payments
`TEST_SITE=true` builds and publishes a second copy at `test.tailoredplay.net`, so a test card
can never pay on the real site. It uses the real database: turn a pass on in "Prices and ads" only
while testing, refund the test order in `/admin`, and delete the `tailoredplay-test` Worker at the end.
It needs `PAYMENTS_ENABLED=true`, `NEXT_PUBLIC_APP_URL=https://test.tailoredplay.net`, made-up
`NEXT_PUBLIC_SELLER_*` values and only Mercado Pago **test** keys. The address for Mercado Pago's
notices (event "Order") is `https://test.tailoredplay.net/api/webhooks/mercadopago`.

Publish a build with `npx cf deploy --prebuilt --secrets-file <file>`. Delete that file afterwards.

## Before selling passes
The refund terms, both legal buttons and the notice next to the pay button are on the
site. Still needed: the seller's legal name, CUIT and address (real payments are refused
without them), a consumer-law check of the texts, and one test purchase and refund with
Mercado Pago test accounts.
