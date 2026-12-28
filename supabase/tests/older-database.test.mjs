// The live database was made by the older site. Updating it must keep its rows
// and end with the same access rules as a new database.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PARTY = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SANDS = "00000000-0000-0000-0000-000000000001";

let older, fresh;

before(async () => {
  [older, fresh] = await Promise.all([
    createTestDatabase([], {
      olderSite: `
        insert into auth.users (id, is_anonymous) values ('${USER}', true);
        insert into parties (id, invite_code, host_id) values ('${PARTY}', 'ABC123', '${USER}');
        insert into party_members (party_id, user_id, role) values ('${PARTY}', '${USER}', 'host');
        insert into scores (party_id, game_id, user_id, score_value) values ('${PARTY}', '${SANDS}', '${USER}', 7);
      `,
    }),
    createTestDatabase([]),
  ]);
});

const list = async ({ db }, sql) => (await db.query(sql)).rows;

test("access rules, protections and functions match a new database", async () => {
  for (const sql of [
    "select tablename, policyname, cmd, qual, with_check from pg_policies order by 1, 2",
    "select event_object_table, trigger_name, action_statement from information_schema.triggers order by 1, 2",
    "select proname, prosrc, prosecdef from pg_proc where pronamespace = 'public'::regnamespace order by 1",
  ]) {
    assert.deepEqual(await list(older, sql), await list(fresh, sql));
  }
});

test("existing players, parties and scores stay", async () => {
  const counts = await older.one(`select
    (select count(*)::int from profiles) profiles, (select count(*)::int from parties) parties,
    (select count(*)::int from party_members) members, (select count(*)::int from scores) scores`);
  assert.deepEqual(counts, { profiles: 1, parties: 1, members: 1, scores: 1 });
});

test("the older games are kept but not listed", async () => {
  const listed = await older.as(USER, "select slug from games");
  assert.deepEqual(listed, [{ slug: "abyssal-relics" }]);
  assert.equal((await list(older, "select 1 from games")).length, 3);
});
