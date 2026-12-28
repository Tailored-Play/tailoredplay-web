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
1. **Database.** The Supabase project was made by the older site, so `001` must not
   run again. Mark it as done, then apply the rest:
   `npx supabase migration repair --status applied 001`, then `npx supabase db push`.
   `supabase/tests/older-database.test.mjs` proves the update keeps every row.
   The older site stops working after this: it reads parties in a way that is now closed.
2. **R2.** Create the bucket `tailoredplay-builds`, connect a public address
   (a custom domain: the free `r2.dev` address is limited and only for tests), and
   set `r2-cors.json` with the real site address.
3. **Build settings.** In `.env.local`, or in the build service: the two public Supabase
   values, `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_R2_PUBLIC_URL`. They are fixed when
   building, so change them and build again.
4. **Secrets.** Typed into Cloudflare, never into this repository. `cloudflare.config.ts`
   lists them. The payment ones are asked for only when `PAYMENTS_ENABLED=true` is set
   in the shell that builds and publishes.
5. **Publish**, then sign in, and make that account admin in Supabase.
6. **Games.** In `/admin`, edit the game and upload its Brotli `.zip`. Every upload gets
   its own folder, so players never mix old and new files. Publish a game only after this.

## Before selling passes
The refund terms, the "Botón de arrepentimiento" and "Botón de baja de servicio"
links, and the notice next to the pay button must be on the site first.
