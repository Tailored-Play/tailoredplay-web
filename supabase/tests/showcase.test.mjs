// The showcase: favorites stay private, and the shelf counts what it says.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const ANA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CLEO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RELICS = "11111111-1111-4111-8111-111111111101";
const OTHER = "11111111-1111-4111-8111-111111111102";
const HIDDEN = "11111111-1111-4111-8111-111111111103";
const PARTY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ALONE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

let db, as;
const shelf = async (user) => (await as(user, "select game_shelf() s"))[0].s;

before(async () => {
  ({ db, as } = await createTestDatabase([ANA, BEN, CLEO]));
  await db.exec(`
    insert into games (id, slug, title, is_published) values
      ('${RELICS}', 'abyssal-relics', 'Relics', true),
      ('${OTHER}', 'other', 'Other', true), ('${HIDDEN}', 'hidden', 'Hidden', false)
      on conflict do nothing;
    insert into parties (id, invite_code, host_id) values
      ('${PARTY}', 'AAA111', '${ANA}'), ('${ALONE}', 'BBB222', '${ANA}');
    insert into party_members (party_id, user_id, role) values
      ('${PARTY}', '${ANA}', 'host'), ('${PARTY}', '${BEN}', 'player'), ('${ALONE}', '${ANA}', 'host');
    insert into scores (party_id, game_id, user_id, round_number, recorded_at) values
      ('${PARTY}', '${RELICS}', '${ANA}', 1, now()), ('${PARTY}', '${RELICS}', '${BEN}', 1, now()),
      ('${PARTY}', '${OTHER}', '${ANA}', 2, now()), ('${PARTY}', '${OTHER}', '${ANA}', 3, now()),
      ('${PARTY}', '${HIDDEN}', '${ANA}', 4, now()),
      ('${ALONE}', '${RELICS}', '${ANA}', 1, now() - interval '100 days'),
      ('${ALONE}', '${RELICS}', '${ANA}', 2, now() - interval '100 days');
  `);
});

test("top games count rounds, not players, and skip hidden games and old rounds", async () => {
  assert.deepEqual((await shelf(CLEO)).top, [OTHER, RELICS]);
});

test("your own games come from your own rounds", async () => {
  assert.equal((await shelf(ANA)).mine[0], RELICS);
  assert.deepEqual((await shelf(BEN)).mine, [RELICS]);
  assert.deepEqual((await shelf(CLEO)).mine, []);
});

test("the usual group skips parties without company", async () => {
  assert.equal((await shelf(ANA)).usual_players, 2);
  assert.equal((await shelf(CLEO)).usual_players, null);
});

test("favorites belong to one person", async () => {
  await as(ANA, `insert into game_favorites (game_id) values ('${RELICS}')`);
  assert.deepEqual((await shelf(ANA)).favorites, [RELICS]);
  assert.deepEqual((await shelf(BEN)).favorites, []);
  assert.deepEqual(await as(BEN, "select * from game_favorites"), []);
  await as(BEN, `delete from game_favorites where user_id = '${ANA}'`);
  assert.deepEqual((await shelf(ANA)).favorites, [RELICS]);
  await assert.rejects(
    as(BEN, `insert into game_favorites (user_id, game_id) values ('${ANA}', '${OTHER}')`),
    /row-level security/
  );
});

test("only the host sets the queue, and it has a limit", async () => {
  await as(ANA, `update parties set game_queue = array['${RELICS}','${OTHER}']::uuid[] where id = '${PARTY}'`);
  await as(BEN, `update parties set game_queue = '{}' where id = '${PARTY}'`);
  const { rows } = await db.query(`select cardinality(game_queue) n from parties where id = '${PARTY}'`);
  assert.equal(rows[0].n, 2);
  await assert.rejects(
    as(ANA, `update parties set game_queue = array_fill('${RELICS}'::uuid, array[31]) where id = '${PARTY}'`)
  );
});

test("no game starts with one player, and a running game can go on", async () => {
  const start = (id) => as(ANA, `update parties set status = 'in_game' where id = '${id}'`);
  await assert.rejects(start(ALONE), /at least two players/);
  await assert.rejects(
    as(ANA, `insert into parties (invite_code, host_id, status) values ('CCC333', '${ANA}', 'in_game')`),
    /at least two players/
  );
  await start(PARTY);
  await db.query(`delete from party_members where party_id = '${PARTY}' and user_id = '${BEN}'`);
  await as(ANA, `update parties set network_room_code = 'X' where id = '${PARTY}'`);
  await assert.rejects(
    as(ANA, `update parties set current_round = current_round + 1 where id = '${PARTY}'`),
    /at least two players/
  );
  await assert.rejects(db.query("update games set min_players = 1"));
});

test("a saved search belongs to one person", async () => {
  await as(ANA, `insert into user_preferences (party_group) values ('{"players":5}')`);
  await as(ANA, `update user_preferences set party_group = '{"players":6}'`);
  assert.equal((await as(ANA, "select party_group g from user_preferences"))[0].g.players, 6);
  assert.deepEqual(await as(BEN, "select * from user_preferences"), []);
  await assert.rejects(
    as(BEN, `insert into user_preferences (user_id, party_group) values ('${ANA}', '{}')`),
    /row-level security/
  );
  await assert.rejects(
    as(BEN, `insert into user_preferences (party_group) values (jsonb_build_object('x', (select string_agg(md5(n::text), '') from generate_series(1, 200) n)))`)
  );
});

test("players cannot change who a game is for", async () => {
  await as(ANA, "update games set min_age = 3");
  const { rows } = await db.query("select distinct min_age from games");
  assert.deepEqual(rows, [{ min_age: 10 }]);
});

test("a game for even numbers has even limits", async () => {
  await assert.rejects(
    db.query(`update games set even_players = true, min_players = 3 where id = '${RELICS}'`),
    /games_even_players_check/
  );
  await assert.rejects(
    db.query(`update games set even_players = true, max_players = 7 where id = '${RELICS}'`),
    /games_even_players_check/
  );
  await db.query(`update games set even_players = true, min_players = 4, max_players = 8 where id = '${RELICS}'`);
});
