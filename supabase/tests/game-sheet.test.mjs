// What the loader accepts, refuses and reports, for the admin page and for agents alike.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFields, changedFields, checkChatRules, checkFields, checkGame, conflicts, missingParts, NEW_GAME, onlyChanges, readSheet, toSheet,
} from "../../src/lib/game-sheet.ts";
import { findUnityBuild } from "../../src/lib/unity-zip.ts";

import { readFileSync, readdirSync } from "node:fs";
import { STARTER_TAGS } from "../../src/lib/game-sheet.ts";

const TAGS = ["cards", "tense"];
const FULL = {
  slug: "deep-cards", title: "Deep Cards", tagline: "Go deep.", description: "A dive.",
  how_to_play: ["Play a card.", "Come back."],
  es: { tagline: "Bien hondo.", description: "Un buceo.", how_to_play: ["Jugá una carta.", "Volvé."] },
  tags: ["cards"], min_players: 4, max_players: 6, even_players: true, ideal_duration_mins: 20, min_age: 12,
  best_age_from: 25, best_age_to: 60, experience: 2, play_style: "teams", needs_mute: true,
  chat_rules: [{ moment: "tutorial", limit: "free" }, { moment: "after_tutorial", limit: "words", words: 1 }],
  accent_color: "#123abc", cover: "cover.png", pictures: ["a.jpg", "b.webp"],
  sync_type: "synced_singleplayer", ads_mode: "force_off", coming_soon: true, sort_order: 5,
};

test("a full sheet fills in every field that is not a file", () => {
  const { fields, files, problems } = readSheet(FULL, TAGS);
  assert.deepEqual(problems, []);
  assert.deepEqual(files, { cover: "cover.png", pictures: ["a.jpg", "b.webp"] });
  assert.equal(fields.how_to_play, "Play a card.\nCome back.");
  assert.equal(fields.translations.es.how_to_play, "Jugá una carta.\nVolvé.");
  const untouched = Object.keys(NEW_GAME).filter((key) => !(key in fields));
  assert.deepEqual(untouched.sort(), ["build_file_prefix", "r2_base_url", "screenshots", "thumbnail_url"]);
  assert.deepEqual(checkGame(applyFields(NEW_GAME, fields), TAGS), []);
});

test("a downloaded sheet loads back without changes", () => {
  const game = applyFields(NEW_GAME, {
    ...readSheet(FULL, TAGS).fields, thumbnail_url: "/art/x.webp", screenshots: ["https://files.example/a.webp"],
  });
  const again = readSheet(JSON.parse(JSON.stringify(toSheet(game))), TAGS);
  assert.deepEqual(again.problems, []);
  assert.deepEqual(changedFields(game, applyFields(game, again.fields)), []);
});

test("a short sheet changes only what it names", () => {
  const game = applyFields(NEW_GAME, readSheet(FULL, TAGS).fields);
  const { fields } = readSheet({ slug: "deep-cards", es: { tagline: "Otra." } }, TAGS);
  const after = applyFields(game, fields);
  assert.deepEqual(changedFields(game, after), ["translations"]);
  assert.equal(after.translations.es.description, "Un buceo.");
});

test("a draft keeps only what it changes", () => {
  const game = applyFields(NEW_GAME, readSheet(FULL, TAGS).fields);
  const { fields } = readSheet({ ...FULL, max_players: 7, es: { ...FULL.es, tagline: "Otra." } }, TAGS);
  assert.deepEqual(onlyChanges(game, fields), {
    slug: "deep-cards", max_players: 7, translations: { es: { tagline: "Otra." } },
  });
  assert.equal(checkFields({ title: "Emoji 🎲 and\nlines" }).length, 0);
});

test("a change that somebody else also made is noticed", () => {
  const base = applyFields(NEW_GAME, readSheet(FULL, TAGS).fields);
  const theirs = applyFields(base, { max_players: 9, tagline: "Same", translations: { es: { tagline: "Suya" } } });
  assert.deepEqual(conflicts(base, { max_players: 5, tagline: "Same", title: "New" }, theirs), ["max_players"]);
  assert.deepEqual(conflicts(base, { translations: { es: { tagline: "Mía" } } }, theirs), ["es.tagline"]);
  assert.deepEqual(conflicts(base, { translations: { es: { description: "Mía" } } }, theirs), []);
});

test("mistakes are named", () => {
  const wrong = [
    [{}, /slug is missing/], [{ slug: "Bad Slug" }, /slug must/], [{ slug: "x", titel: "Typo" }, /titel is not a field/],
    [{ slug: "x", min_players: 1 }, /min_players must be a whole number from 2/], [{ slug: "x", min_players: "3" }, /min_players/],
    [{ slug: "x", tags: ["nope"] }, /unknown tags: nope/], [{ slug: "x", is_published: true }, /an admin publishes/],
    [{ slug: "x", cover: "cover.svg" }, /cover must/], [{ slug: "x", cover: "../../secret.png" }, /cover must/],
    [{ slug: "x", cover: "javascript:alert(1)" }, /cover must/], [{ slug: "x", r2_base_url: "https://evil.example" }, /not part of a sheet/],
    [{ slug: "x", es: { title: "No" } }, /es.title is not a known text/], [{ slug: "x", accent_color: "red" }, /colour/],
    [{ slug: "x", cover: "/art/%2E%2e/x.webp" }, /cover must/], [{ slug: "x", title: "a\u0000b" }, /hidden characters/],
    [{ slug: "x", tagline: "\ud83d" }, /hidden characters/], [JSON.parse('{"slug":"x","__proto__":{}}'), /__proto__ is not/],
    [{ slug: "x", constructor: 1 }, /constructor is not a field/], [[], /JSON object/], [null, /JSON object/],
  ];
  for (const [sheet, problem] of wrong) assert.match(readSheet(sheet, TAGS).problems.join("\n"), problem);
  assert.match(checkFields({ r2_base_url: "//evil.example/x" }).join(), /r2_base_url must be a plain address/);
  assert.match(checkGame({ ...NEW_GAME, slug: "x", title: "X", min_players: 5, max_players: 4 }).join(), /max_players must be/);
  assert.match(checkGame(NEW_GAME).join(), /title is missing/);
});

test("chat rules need a moment, a limit and only what belongs to them", () => {
  assert.deepEqual(checkChatRules([
    { moment: "game", limit: "silent" }, { moment: "event", event: "vote", limit: "free" },
    { moment: "event", event: "final-round", limit: "custom", note: "Only questions", note_es: "Solo preguntas" },
  ]), []);
  const wrong = [
    [{ moment: "later", limit: "free" }], [{ moment: "game", limit: "shout" }], [{ moment: "event", limit: "free" }],
    [{ moment: "game", limit: "words" }], [{ moment: "game", limit: "words", words: 0 }], [{ moment: "game", limit: "free", words: 2 }],
    [{ moment: "game", limit: "custom" }], [{ moment: "game", limit: "free", extra: 1 }],
    [{ moment: "game", limit: "free" }, { moment: "game", limit: "silent" }], ["silent"], "silent",
  ];
  for (const rules of wrong) assert.ok(checkChatRules(rules).length > 0, JSON.stringify(rules));
});

test("a game says what it lacks before it can be published", () => {
  const ready = { ...NEW_GAME, title: "X", description: "Y", thumbnail_url: "/c.webp", r2_base_url: "/builds/x" };
  assert.deepEqual(missingParts(ready).needed, []);
  assert.ok(missingParts(ready).nice.includes("tags") && missingParts(ready).nice.includes("Spanish texts"));
  assert.equal(missingParts(NEW_GAME).needed.length, 4);
  assert.deepEqual(missingParts({ ...ready, r2_base_url: "" }).needed, ["a Unity build"]);
  assert.deepEqual(missingParts({ ...ready, r2_base_url: "", coming_soon: true }).needed, []);
});

test("a pack needs one complete Unity build", () => {
  const all = ["B/x.loader.js", "B/x.framework.js.br", "B/x.wasm.br", "B/x.data.br"];
  assert.deepEqual(findUnityBuild([...all, "game.json", "__MACOSX/B/x.wasm.br"]).problems, []);
  assert.equal(findUnityBuild(all).files.length, 4);
  assert.deepEqual(findUnityBuild(["game.json"]).problems, []);
  assert.match(findUnityBuild(all.slice(1)).problems.join(), /no loader.js/);
  assert.match(findUnityBuild([...all, "B/x.wasm"]).problems.join(), /2 wasm files/);
});

test("the sheets of our own games are complete", () => {
  const packs = new URL("../../game-packs/", import.meta.url);
  for (const slug of readdirSync(packs)) {
    const sheet = JSON.parse(readFileSync(new URL(`${slug}/game.json`, packs), "utf8"));
    const { fields, problems } = readSheet(sheet, STARTER_TAGS.map((tag) => tag.slug));
    assert.deepEqual(problems, [], slug);
    assert.equal(fields.slug, slug);
    assert.deepEqual(checkGame(applyFields(NEW_GAME, fields)), [], slug);
    for (const picture of [sheet.cover, ...sheet.pictures]) {
      if (picture.startsWith("/")) assert.ok(readFileSync(new URL(`../../public${picture}`, import.meta.url)).length, picture);
    }
  }
});
