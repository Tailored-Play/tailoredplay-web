// Games for chosen people: who sees them, who can start them, and who can give them.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOST = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OPEN = "11111111-1111-4111-8111-111111111201";
const SOON = "11111111-1111-4111-8111-111111111202";
const HIDDEN = "11111111-1111-4111-8111-111111111203";
const PARTY = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const OTHER_PARTY = "ffffffff-ffff-4fff-8fff-ffffffffffff";

let db, as;
const give = (who, game, user) => as(who, `insert into game_access (game_id, user_id) values ('${game}', '${user}')`);
const sees = async (user, game) => (await as(user, `select id from games where id = '${game}'`)).length === 1;
const start = (host, party, game) =>
  as(host, `update parties set status = 'in_game', current_game_id = '${game}' where id = '${party}' returning id`);
const stop = (party) => db.query(`update parties set status = 'lobby', current_game_id = null, game_queue = '{}' where id = '${party}'`);

before(async () => {
  ({ db, as } = await createTestDatabase([ADMIN, HOST, GUEST, OTHER]));
  await db.exec(`
    update profiles set role = 'admin' where id = '${ADMIN}';
    insert into games (id, slug, title, is_published, coming_soon) values
      ('${OPEN}', 'open', 'Open', true, false), ('${SOON}', 'soon', 'Soon', true, true),
      ('${HIDDEN}', 'hidden', 'Hidden', false, false);
    insert into parties (id, invite_code, host_id) values ('${PARTY}', 'AAA111', '${HOST}'), ('${OTHER_PARTY}', 'BBB222', '${OTHER}');
    insert into party_members (party_id, user_id, role) values
      ('${PARTY}', '${HOST}', 'host'), ('${PARTY}', '${GUEST}', 'player'),
      ('${OTHER_PARTY}', '${OTHER}', 'host'), ('${OTHER_PARTY}', '${HOST}', 'player');
  `);
});

test("only open games start without access", async () => {
  await assert.rejects(start(HOST, PARTY, SOON), /not open yet/);
  await assert.rejects(start(HOST, PARTY, HIDDEN), /not open yet/);
  assert.equal((await start(HOST, PARTY, OPEN)).length, 1);
  await assert.rejects(start(HOST, PARTY, SOON), /not open yet/, "also not in the middle of another game");
  await stop(PARTY);
});

test("only admins give games and take them back", async () => {
  await assert.rejects(give(HOST, SOON, HOST), /row-level security/);
  await give(ADMIN, SOON, HOST);
  await give(ADMIN, HIDDEN, HOST);
  await as(HOST, `delete from game_access where game_id = '${SOON}'`);
  assert.equal((await as(HOST, "select * from game_access")).length, 2);
  assert.equal((await as(GUEST, "select * from game_access")).length, 0);
  assert.equal((await as(ADMIN, `select given_by from game_access where game_id = '${SOON}'`))[0].given_by, ADMIN);
  await assert.rejects(as(HOST, `select has_game_access('${OTHER}', '${SOON}')`), /permission denied/);
});

test("the host starts it, and the party sees a hidden game only then", async () => {
  assert.equal(await sees(HOST, HIDDEN), true);
  assert.equal(await sees(GUEST, HIDDEN), false);
  assert.equal((await start(HOST, PARTY, HIDDEN)).length, 1);
  assert.equal(await sees(GUEST, HIDDEN), true);
  assert.equal(await sees(OTHER, HIDDEN), false);
  await stop(PARTY);
  assert.equal(await sees(GUEST, HIDDEN), false);
  await as(HOST, `update parties set game_queue = '{${HIDDEN}}' where id = '${PARTY}'`);
  assert.equal(await sees(GUEST, HIDDEN), true);
  await stop(PARTY);
  assert.equal((await start(HOST, PARTY, SOON)).length, 1);
  await stop(PARTY);
});

test("a guest's game does not open in someone else's party", async () => {
  await assert.rejects(start(OTHER, OTHER_PARTY, SOON), /not open yet/);
  await as(OTHER, `update parties set current_game_id = '${HIDDEN}' where id = '${OTHER_PARTY}'`);
  assert.equal(await sees(OTHER, HIDDEN), false, "naming a hidden game does not show it");
});

test("after taking it back the running match goes on, and no new one starts", async () => {
  await start(HOST, PARTY, SOON);
  await as(ADMIN, `delete from game_access where user_id = '${HOST}'`);
  await as(HOST, `update parties set network_room_code = 'x' where id = '${PARTY}'`);
  await assert.rejects(as(HOST, `update parties set current_round = 2 where id = '${PARTY}'`), /not open yet/);
  assert.equal(await sees(HOST, HIDDEN), false);
});
