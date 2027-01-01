// Tries things players must not be able to do.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUEST = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OUTSIDER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PARTY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER_PARTY = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const GAME = "11111111-1111-4111-8111-111111111101";

let db, as, asServer, one;
const rows = (userId, sql) => as(userId, sql);

before(async () => {
  ({ db, as, asServer, one } = await createTestDatabase([HOST, GUEST, OUTSIDER]));
});

test("sign-up data cannot set the admin role", async () => {
  const { rows: roles } = await db.query("select distinct role from profiles");
  assert.deepEqual(roles, [{ role: "user" }]);
});

test("a host can create a party, read it back and add themselves", async () => {
  const created = await rows(
    HOST,
    `insert into parties (id, invite_code, host_id, target_players)
     values ('${PARTY}', 'ABC123', '${HOST}', 2) returning *`
  );
  assert.equal(created.length, 1);
  await as(
    HOST,
    `insert into party_members (party_id, user_id, role) values ('${PARTY}', '${HOST}', 'host')
     on conflict (party_id, user_id) do update set role = 'host' returning *`
  );
});

test("a party cannot be created with ads already removed", async () => {
  await assert.rejects(
    as(HOST, `insert into parties (invite_code, host_id, ad_free_override) values ('FREE00', '${HOST}', true)`)
  );
});

test("a guest joins by code, as a player", async () => {
  await as(GUEST, "select join_party_by_invite_code('abc123')");
  const roster = await rows(GUEST, "select user_id, role from party_members order by user_id");
  assert.deepEqual(roster, [
    { user_id: HOST, role: "host" },
    { user_id: GUEST, role: "player" },
  ]);
});

test("a full party refuses new players", async () => {
  await assert.rejects(
    as(OUTSIDER, "select join_party_by_invite_code('ABC123')"),
    /Party is full/
  );
});

test("nobody can add themselves without the invite code", async () => {
  await assert.rejects(
    as(OUTSIDER, `insert into party_members (party_id, user_id, role) values ('${PARTY}', '${OUTSIDER}', 'player')`)
  );
});

test("a member cannot move their membership to another party", async () => {
  await db.query(
    `insert into parties (id, invite_code, host_id) values ('${OTHER_PARTY}', 'OTHER1', '${OUTSIDER}')`
  );
  await assert.rejects(
    as(GUEST, `update party_members set party_id = '${OTHER_PARTY}' where user_id = '${GUEST}'`)
  );
});

test("outsiders read nothing about the party", async () => {
  await as(GUEST, `insert into party_messages (party_id, user_id, content) values ('${PARTY}', '${GUEST}', 'hi') returning *`);
  await as(GUEST, `select submit_party_score('${PARTY}', '${GAME}', 1, 20)`);
  for (const table of ["party_members", "party_messages", "scores"]) {
    const seen = await rows(OUTSIDER, `select * from ${table} where party_id = '${PARTY}'`);
    assert.equal(seen.length, 0, table);
  }
  assert.equal((await rows(OUTSIDER, `select * from parties where id = '${PARTY}'`)).length, 0);
  assert.deepEqual(await rows(OUTSIDER, "select id from profiles"), [{ id: OUTSIDER }]);
});

test("outsiders cannot post chat or scores", async () => {
  await assert.rejects(
    as(OUTSIDER, `insert into party_messages (party_id, user_id, content) values ('${PARTY}', '${OUTSIDER}', 'x')`)
  );
  await assert.rejects(as(OUTSIDER, `select submit_party_score('${PARTY}', '${GAME}', 1, 99)`));
});

const forbidden = {
  "become admin": [GUEST, `update profiles set role = 'admin' where id = '${GUEST}'`],
  "take a pass": [GUEST, `update profiles set ad_free_until = '2126-01-01', active_plan_type = 'lifetime' where id = '${GUEST}'`],
  "take rewarded-ad perks": [GUEST, `update profiles set rewarded_ad_free_until = '2126-01-01' where id = '${GUEST}'`],
  "take the host role": [GUEST, `update party_members set role = 'host' where user_id = '${GUEST}'`],
  "remove ads from a party": [HOST, `update parties set ad_free_override = true where id = '${PARTY}'`],
  "hand a party to someone else": [HOST, `update parties set host_id = '${GUEST}' where id = '${PARTY}'`],
  "insert a score directly": [GUEST, `insert into scores (party_id, game_id, user_id, score_value) values ('${PARTY}', '${GAME}', '${GUEST}', 999)`],
  "write a payment record": [GUEST, `insert into entitlement_logs (user_id, provider, plan_type, granted_until) values ('${GUEST}', 'admin_manual', 'lifetime', '2126-01-01')`],
};
for (const [name, [user, sql]] of Object.entries(forbidden)) {
  test(`players cannot ${name}`, async () => {
    await assert.rejects(as(user, sql));
  });
}

test("a guest cannot change the party's phase", async () => {
  await as(GUEST, `update parties set status = 'ended' where id = '${PARTY}'`);
  assert.equal((await one(`select status from parties where id = '${PARTY}'`)).status, "lobby");
});

test("a player can still rename themselves and go offline", async () => {
  await as(GUEST, `update profiles set username = 'NewName' where id = '${GUEST}'`);
  await as(GUEST, `update party_members set is_connected = false where user_id = '${GUEST}'`);
  assert.equal((await one(`select username from profiles where id = '${GUEST}'`)).username, "NewName");
});

test("a returning guest can rejoin", async () => {
  await as(GUEST, "select join_party_by_invite_code('ABC123')");
  assert.equal(
    (await one(`select is_connected from party_members where user_id = '${GUEST}'`)).is_connected,
    true
  );
});

test("the server can grant a pass", async () => {
  await asServer(`update profiles set ad_free_until = '2027-02-01' where id = '${HOST}'`);
  assert.ok((await one(`select ad_free_until from profiles where id = '${HOST}'`)).ad_free_until);
});

test("scores keep one row per player and round, ranked by the server", async () => {
  await as(HOST, `select submit_party_score('${PARTY}', '${GAME}', 1, 10)`);
  await as(HOST, `select submit_party_score('${PARTY}', '${GAME}', 1, 30)`);
  const { rows: ranked } = await db.query(
    `select user_id, party_points from scores where party_id = '${PARTY}' order by score_value desc`
  );
  assert.deepEqual(ranked, [
    { user_id: HOST, party_points: 100 },
    { user_id: GUEST, party_points: 80 },
  ]);
});

test("equal scores get equal points, and the next place is skipped", async () => {
  await db.query(`insert into party_members (party_id, user_id, role) values ('${PARTY}', '${OUTSIDER}', 'player')`);
  const points = async (round) =>
    (await db.query(`select party_points from scores where party_id = '${PARTY}' and round_number = ${round} order by 1 desc`)).rows.map((r) => r.party_points);
  const send = (user, round, score) => as(user, `select submit_party_score('${PARTY}', '${GAME}', ${round}, ${score})`);
  for (const user of [HOST, GUEST, OUTSIDER]) await send(user, 8, 20);
  assert.deepEqual(await points(8), [100, 100, 100]);
  await send(HOST, 9, 5);
  await send(GUEST, 9, 20);
  await send(OUTSIDER, 9, 20);
  assert.deepEqual(await points(9), [100, 100, 65]);
  await db.query(`delete from scores where party_id = '${PARTY}' and round_number > 7`);
  await db.query(`delete from party_members where party_id = '${PARTY}' and user_id = '${OUTSIDER}'`);
});

test("only members can use the party's realtime channel", async () => {
  const send = `insert into realtime.messages (topic) values ('party:${PARTY}')`;
  await as(GUEST, send);
  await assert.rejects(as(OUTSIDER, send));
  assert.equal((await rows(GUEST, "select topic from realtime.messages")).length, 1);
  assert.equal((await rows(OUTSIDER, "select topic from realtime.messages")).length, 0);
});
