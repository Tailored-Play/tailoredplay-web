// The loader: who can change tags and drafts, and that tag changes never break games.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";
import { STARTER_TAGS } from "../../src/lib/game-sheet.ts";

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LIVE = "11111111-1111-4111-8111-111111111171";
const HIDDEN = "11111111-1111-4111-8111-111111111172";
let db, as, asServer;

const tagsOf = async (game) =>
  (
    await db.query(
      `select t.slug from game_tag_links l join game_tags t on t.id = l.tag_id where game_id = '${game}' order by 1`
    )
  ).rows.map((r) => r.slug);
const idOf = async (slug) => (await db.query(`select id from game_tags where slug = '${slug}'`)).rows[0]?.id;

before(async () => {
  ({ db, as, asServer } = await createTestDatabase([ADMIN, BEN]));
  await db.exec(`
    update profiles set role = 'admin' where id = '${ADMIN}';
    insert into games (id, slug, title, is_published) values
      ('${LIVE}', 'live', 'Live', true), ('${HIDDEN}', 'hidden-one', 'Hidden', false);
  `);
});

test("the starter tags are the same in the code and the database", async () => {
  const { rows } = await db.query("select slug, name, name_es, category, sort_order from game_tags order by slug");
  assert.deepEqual(rows, [...STARTER_TAGS].sort((a, b) => (a.slug < b.slug ? -1 : 1)));
});

test("an admin replaces the tags of a game, all or nothing", async () => {
  await as(ADMIN, `select set_game_tags('${LIVE}', array['cards', 'tense'])`);
  await as(ADMIN, `select set_game_tags('${HIDDEN}', array['cards'])`);
  assert.deepEqual(await tagsOf(LIVE), ["cards", "tense"]);
  await assert.rejects(as(ADMIN, `select set_game_tags('${LIVE}', array['cards', 'nope'])`), /Unknown tags: nope/);
  assert.deepEqual(await tagsOf(LIVE), ["cards", "tense"]);
});

test("players see the tags of published games only, and change nothing", async () => {
  const seen = await as(BEN, "select game_id from game_tag_links");
  assert.ok(seen.length > 0 && seen.every((r) => r.game_id === LIVE));
  await assert.rejects(as(BEN, `select set_game_tags('${LIVE}', '{}')`), /Only admins/);
  await assert.rejects(as(BEN, `select merge_game_tags('${await idOf("cards")}', '${await idOf("tense")}')`), /Only admins/);
  await assert.rejects(as(BEN, "insert into game_tags (slug, name, category) values ('x', 'X', 'type')"), /row-level security/);
  await assert.rejects(
    as(BEN, `insert into game_tag_links values ('${LIVE}', '${await idOf("funny")}')`),
    /row-level security/
  );
  await as(BEN, "delete from game_tags");
  await as(BEN, "delete from game_tag_links");
  await as(BEN, "update game_tags set name = 'Hacked'");
  await as(BEN, `update games set chat_rules = '[{"moment":"game","limit":"silent"}]'`);
  assert.deepEqual(await tagsOf(LIVE), ["cards", "tense"]);
  const { rows } = await db.query(
    "select (select count(*)::int from game_tags where name = 'Hacked') h, (select count(*)::int from games where chat_rules <> '[]') r"
  );
  assert.deepEqual(rows[0], { h: 0, r: 0 });
});

test("renaming, merging and deleting tags keeps the games", async () => {
  await as(ADMIN, "update game_tags set name = 'Card games' where slug = 'cards'");
  assert.deepEqual(await tagsOf(LIVE), ["cards", "tense"]);
  // LIVE has both, HIDDEN only the first
  await as(ADMIN, `select merge_game_tags('${await idOf("cards")}', '${await idOf("tense")}')`);
  assert.deepEqual(await tagsOf(LIVE), ["tense"]);
  assert.deepEqual(await tagsOf(HIDDEN), ["tense"]);
  assert.equal(await idOf("cards"), undefined);
  await assert.rejects(as(ADMIN, `select merge_game_tags('${await idOf("tense")}', '${await idOf("tense")}')`));
  await as(ADMIN, "delete from game_tags where slug = 'tense'");
  assert.deepEqual(await tagsOf(LIVE), []);
  assert.equal((await db.query("select count(*)::int n from games where slug in ('live', 'hidden-one')")).rows[0].n, 2);
});

test("drafts come from the server, and only admins read or discard them", async () => {
  await asServer(`insert into game_drafts (slug, fields) values ('live', '{"title":"New"}')`);
  assert.deepEqual(await as(BEN, "select * from game_drafts"), []);
  await as(BEN, "delete from game_drafts");
  for (const user of [BEN, ADMIN]) {
    await assert.rejects(as(user, "insert into game_drafts (slug, fields) values ('x', '{}')"), /permission denied/);
  }
  assert.equal((await as(ADMIN, "select * from game_drafts")).length, 1);
  assert.equal((await db.query(`select title from games where id = '${LIVE}'`)).rows[0].title, "Live");
  await as(ADMIN, "delete from game_drafts where slug = 'live'");
  assert.deepEqual(await as(ADMIN, "select * from game_drafts"), []);
});

test("the update can run twice and does not bring deleted tags back", async () => {
  const { readFileSync } = await import("node:fs");
  await db.exec(readFileSync(new URL("../migrations/007_game_loader.sql", import.meta.url), "utf8"));
  assert.equal(await idOf("cards"), undefined);
});
