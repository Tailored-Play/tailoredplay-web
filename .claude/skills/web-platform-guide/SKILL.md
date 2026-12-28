---
name: web-platform-guide
description: Map of the TailoredPlay website (web/) - where things live, local versus Supabase mode, traps, and which shared skill to load for each kind of work. Use at the start of any task in web/.
---

# Web platform guide

Scope: only `web/`. Read `unity-framework/` or `games/` only for the bridge contract (skill `unity-web-bridge`). Never edit them from a web task.
Read `web/AGENTS.md` and the relevant page in `node_modules/next/dist/docs/` before writing Next.js code.

## Load for the task (from the main repo's `.agents/skills/`)
| Work | Skill |
|---|---|
| Database, sign-in, access rules, Realtime | `supabase`, `supabase-postgres-best-practices` |
| React and Next.js code | `vercel-react-best-practices` |
| UI, accessibility, mobile | `nexu-io-web-design-guidelines` |
| Browser tests | `web-launch-checks` (here), `anthropic-webapp-testing` |

## Map
- `src/lib/store/platform-store.ts`: all data access. Without Supabase keys it uses localStorage plus BroadcastChannel (same browser only). With keys it uses Supabase, but many calls fall back to local data on error.
- `src/providers/AuthProvider.tsx`: anonymous profile and monetization settings; reloads on every platform event.
- `src/app/party/[invite_code]/page.tsx`: lobby, game and podium. `src/components/unity/UnityGameCanvas.tsx`: game embed, bridge, ads and developer tools.
- `src/lib/i18n.ts`: `t("English", "Español")` for every text a player sees. Keep both languages.
- `src/app/globals.css`: colours and the shared classes (`btn`, `card`, `field`, `link`).
- `src/lib/google-sign-in.ts`, `/auth/callback`: Google sign-in. The button shows only while Google is on in Supabase, which also needs "Allow manual linking" and the exact return address of every host. Needs no key in this repository.
- `src/lib/passes.ts`, `src/components/account/`: passes. A bought pass waits until the host starts it; started passes are not refundable.
- `src/lib/showcase.ts`: rules of the showcase rows, the finder and queues. All of it stays hidden until 8 games can be played (`SHOWCASE_MIN_GAMES`). `parties.game_queue` holds a party's queue. No game starts with fewer than 2 players: the party page checks who is online, and a database trigger checks the roster.
- `src/lib/sample-games.ts`: made-up games for testing. Only with `NEXT_PUBLIC_SAMPLE_GAMES=true` and no Supabase address. Delete once the catalog is long enough.
- `src/components/admin/`: one panel per admin tab. Games come from the database, so a new game needs no code.
- `design-drafts/`: two other looks for the home page, only to compare.
- `src/app/api/`: checkout, admin refund, payment webhook, uploads, scores (the client does not call scores).
- `supabase/migrations/`: schema and access rules.

## Traps
- `writeLocal` notifies listeners in the same tab too, so writing from an effect that reacts to those events loops forever.
- The real database can be one migration behind the code; see `DEPLOY.md`.
- `profile` is a new object after each refresh. Depend on `profile.id`.
- UI checks such as `profile.role` are not security. Enforce in the API route or in RLS.
- `NEXT_PUBLIC_*` values are fixed at build time.
- Build files keep the same names between releases, so caching needs a version in the path.

Commits: `.agents/rules/git-commit.md`. Commit in `web/` first, then the pointer in the main repo.
