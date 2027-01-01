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

test("an admin gives a game by email or username", async () => {
  const byName = (who, game) => as(ADMIN, `select admin_give_game('${who}', '${game}') as name`);
  const list = () => as(ADMIN, "select username, email, user_id from admin_list_game_access()");
  await db.exec(`
    delete from game_access;
    update profiles set username = 'TestHost' where id = '${HOST}';
    update profiles set username = 'Same' where id in ('${GUEST}', '${OTHER}');
    update auth.users set email = 'Other@Example.com', email_confirmed_at = now() where id = '${OTHER}';
  `);
  await assert.rejects(as(HOST, `select admin_give_game('TestHost', '${SOON}')`), /Admins only/);
  await assert.rejects(as(HOST, "select * from admin_list_game_access()"), /Admins only/);
  await assert.rejects(byName("nobody", SOON), /Nobody has this username/);
  await assert.rejects(byName("same", SOON), /Several people/);
  await assert.rejects(byName("not an@email", SOON), /check constraint/);
  assert.equal((await byName(" testhost ", SOON))[0].name, "TestHost");
  assert.equal((await byName("testhost", SOON))[0].name, "TestHost", "twice is fine");
  assert.equal((await byName("OTHER@example.com", SOON))[0].name, "Same");
  assert.equal((await list()).length, 2);
});

test("a game waits for an email until that person proves it is theirs", async () => {
  await db.exec("delete from game_access");
  const NEW = "99999999-9999-4999-8999-999999999999";
  assert.equal((await as(ADMIN, `select admin_give_game('New@Example.com', '${HIDDEN}') as name`))[0].name, null);
  assert.deepEqual(await as(ADMIN, "select email, user_id from admin_list_game_access()"), [{ email: "new@example.com", user_id: null }]);
  assert.equal((await as(HOST, "select * from game_access_waiting")).length, 0);
  await assert.rejects(as(HOST, `insert into game_access_waiting (email, game_id) values ('x@example.com', '${SOON}')`), /permission denied/);

  await db.exec(`insert into auth.users (id, email, is_anonymous) values ('${NEW}', 'new@example.com', false)`);
  assert.equal(await sees(NEW, HIDDEN), false, "an email that is not confirmed gets nothing");
  await db.exec(`update auth.users set email_confirmed_at = now() where id = '${NEW}'`);
  assert.equal(await sees(NEW, HIDDEN), true);
  assert.equal((await db.query("select * from game_access_waiting")).rows.length, 0);

  // Someone whose email is confirmed from the start, as with Google
  await as(ADMIN, `select admin_give_game('google@example.com', '${HIDDEN}')`);
  const G = "88888888-8888-4888-8888-888888888888";
  await db.exec(`insert into auth.users (id, email, email_confirmed_at, is_anonymous) values ('${G}', 'google@example.com', now(), false)`);
  assert.equal(await sees(G, HIDDEN), true);

  await as(ADMIN, `select admin_give_game('typo@example.com', '${HIDDEN}')`);
  await as(ADMIN, "delete from game_access_waiting where email = 'typo@example.com'");
  assert.equal((await as(ADMIN, "select * from admin_list_game_access() where user_id is null")).length, 0);
});
