---
name: game-loader
description: Prepare a new game, or changes to an existing one, for the TailoredPlay website (texts, tags, players, ages, chat rules, pictures, Unity web build) and send it as a draft that Ale reviews. Use whenever a game's page, tags, rules or build on the site must be added or changed.
---

# Game loader

You prepare, Ale publishes. A draft waits in `/admin` under "Prepared by agents" and changes nothing until an
admin saves it. There is no way to publish, delete or change a live game from here: do not look for one, and
do not write to the `games` table directly.

## Steps
1. `node scripts/game.mjs list`, then `tags`.
2. For a game that exists: `node scripts/game.mjs pull <game> <folder>` and edit `<folder>/game.json`.
   Keep the hidden `.pulled.json` beside it: with it, only what you changed is sent.
   For a new one: copy the closest sheet of `game-packs/`.
3. Put the pictures next to `game.json`, and the Unity web build if it changed (or point `--build` at it).
4. `node scripts/game.mjs check <folder>` until it finds nothing wrong.
5. `node scripts/game.mjs send <folder> --note "what changed and why" --author "who you are"`.
6. Tell Ale that the draft is waiting. A second draft for the same game replaces the first.
   Pull again for the next task: `send` stops when the site changed the same fields meanwhile.

Needs `GAME_LOADER_KEY` in the website's `.env.local`, the same value as on the site. Ale puts it there: never ask
for it in a message, print it or commit it. Without a key, `check` still works, and Ale can load the pack by hand:
zip the folder and choose "Load a game pack" in `/admin`.

## The sheet
A sheet can be short: `slug` plus what changes. What it leaves out stays as it is.

| Field | Value |
|---|---|
| `slug` | the address on the site: small letters, numbers, hyphens. Never change it for an existing game |
| `title`, `tagline`, `description` | up to 80, 160 and 2000 letters |
| `how_to_play` | a list, one short step each |
| `es` | `tagline`, `description` and `how_to_play` in Spanish, with "vos" |
| `tags` | slugs from the `tags` command. New tags are made by an admin |
| `min_players`, `max_players` | the minimum is never below 2 |
| `even_players` | true when 3 or 5 people cannot play it (pairs, two equal teams). Then the two numbers above are even |
| `ideal_duration_mins` | a normal match, 1 to 600 |
| `min_age` | youngest age it suits, 3 to 18 |
| `best_age_from`, `best_age_to` | the generation that feels at home with it, 3 to 99 |
| `experience` | 1 never played games, 2 played a few, 3 plays often |
| `play_style` | `competitive`, `cooperative` or `teams` |
| `needs_mute` | true when players must mute their call |
| `chat_rules` | see below |
| `accent_color` | like `#ff5c7a` |
| `cover`, `pictures` | file names in the pack (png, jpg, webp), or addresses already on the site |
| `sync_type` | `multiplayer_ngo` (same match) or `synced_singleplayer` (each on their own) |
| `ads_mode` | `inherit`, `force_off` or `force_on` |
| `coming_soon`, `sort_order` | listed but not playable; low numbers go first |

Take facts from the game's code and its newest decisions, not from old briefs. Say in the note what you guessed.

## Chat rules
A list. Each rule holds until the next moment that has one.

- `moment`: `game` (all of it), `tutorial`, `after_tutorial`, or `event` with `event: "vote"`, a name the game announces.
- `limit`: `free`, `silent`, `words` with `words: 1`, or `custom` with a `note`.
- `note`, `note_es`: a short text for players.

Example: `[{"moment":"tutorial","limit":"free"},{"moment":"after_tutorial","limit":"words","words":1}]`

They describe the game for admins. During a match the game itself decides: it sends its page the browser event
`TailoredUnityEvent` with `{ type: "SetChatRule", payload: { rule: "muted" } }` (or `"free"`), again every few seconds.
While it is `muted`, the party chat is closed and the page says so. Unknown rules count as free. The site cannot mute an
outside call, so a game that sends `muted` also needs `needs_mute: true`: that warns players in the lobby and before the game.

## Changing the loader
The rules for a sheet live once, in `src/lib/game-sheet.ts`: the admin page, the agent route and the command use it.
Test with `node --test supabase/tests/game-sheet.test.mjs` and `web-launch-checks/scripts/game-loader.js`.
