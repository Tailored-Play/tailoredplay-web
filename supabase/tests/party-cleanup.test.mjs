// Verifies inactive party cleanup (1 month standard, 2 months for monthly/frequent payers),
// activity bumping triggers, and hardened realtime.messages policies.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const FREE_HOST = "11111111-1111-4111-8111-111111111001";
const MONTHLY_HOST = "22222222-2222-4222-8222-222222222002";
const FREQUENT_HOST = "33333333-3333-4333-8333-333333333003";
const ADMIN = "44444444-4444-4444-8444-444444444004";

let db, as, asServer, one;

before(async () => {
  ({ db, as, asServer, one } = await createTestDatabase([
    FREE_HOST,
    MONTHLY_HOST,
    FREQUENT_HOST,
    ADMIN,
  ]));
  await asServer(`update profiles set role = 'admin' where id = '${ADMIN}'`);
  // Make MONTHLY_HOST a monthly payer
  await asServer(`select grant_pass('${MONTHLY_HOST}', 'pro_monthly', 'mercadopago', 'order-monthly-1')`);
  // Make FREQUENT_HOST a frequent payer (3 paid 24h party pass orders)
  for (let i = 1; i <= 3; i++) {
    await asServer(`
      insert into pass_orders (user_id, plan_type, list_price_ars, percent_off, amount_ars, status, paid_at)
      values ('${FREQUENT_HOST}', 'party_pass_24h', 9900, 0, 9900, 'paid', now() - interval '${i * 10} days')
    `);
  }
});

test("chat messages bump party last_activity_at", async () => {
  const partyId = "aaaa1111-1111-4111-8111-111111111111";
  await asServer(`
    insert into parties (id, invite_code, host_id, created_at, last_activity_at)
    values ('${partyId}', 'ACT001', '${FREE_HOST}', now() - interval '40 days', now() - interval '40 days')
  `);
  await asServer(`insert into party_members (party_id, user_id, role) values ('${partyId}', '${FREE_HOST}', 'host')`);
  // Posting a message should refresh last_activity_at to now()
  await as(FREE_HOST, `insert into party_messages (party_id, user_id, content) values ('${partyId}', '${FREE_HOST}', 'still here!')`);
  const row = await one(`select last_activity_at > now() - interval '1 minute' as fresh from parties where id = '${partyId}'`);
  assert.equal(row.fresh, true);
  // Cleanup should keep this active party
  const [res] = await asServer("select cleanup_inactive_parties() as n");
  assert.equal(res.n, 0);
});

test("inactive parties are deleted after 1 month for free hosts, 2 months for monthly and frequent payers", async () => {
  const pFreeOld = "bbbb1111-1111-4111-8111-111111111111";      // 35 days old -> DELETE
  const pFreeRecent = "bbbb2222-2222-4222-8222-222222222222";   // 20 days old -> KEEP
  const pMonthlyMid = "bbbb3333-3333-4333-8333-333333333333";   // 45 days old -> KEEP (< 2 months)
  const pMonthlyOld = "bbbb4444-4444-4444-8444-444444444444";   // 65 days old -> DELETE (> 2 months)
  const pFreqMid = "bbbb5555-5555-4555-8555-555555555555";      // 45 days old -> KEEP (< 2 months)
  const pFreqOld = "bbbb6666-6666-4666-8666-666666666666";      // 65 days old -> DELETE (> 2 months)

  await asServer(`
    insert into parties (id, invite_code, host_id, created_at, last_activity_at) values
      ('${pFreeOld}',    'OLD001', '${FREE_HOST}',     now() - interval '35 days', now() - interval '35 days'),
      ('${pFreeRecent}', 'REC002', '${FREE_HOST}',     now() - interval '20 days', now() - interval '20 days'),
      ('${pMonthlyMid}', 'MON003', '${MONTHLY_HOST}',  now() - interval '45 days', now() - interval '45 days'),
      ('${pMonthlyOld}', 'MON004', '${MONTHLY_HOST}',  now() - interval '65 days', now() - interval '65 days'),
      ('${pFreqMid}',    'FRQ005', '${FREQUENT_HOST}', now() - interval '45 days', now() - interval '45 days'),
      ('${pFreqOld}',    'FRQ006', '${FREQUENT_HOST}', now() - interval '65 days', now() - interval '65 days')
  `);

  // Non-admin cannot invoke admin_cleanup_inactive_parties
  await assert.rejects(as(FREE_HOST, "select admin_cleanup_inactive_parties()"), /Admins only/);

  // Admin can trigger cleanup and removes exactly the 3 expired parties
  const [res] = await as(ADMIN, "select admin_cleanup_inactive_parties() as n");
  assert.equal(res.n, 3);

  const { rows: remaining } = await db.query(
    `select id from parties where id in (
      '${pFreeOld}', '${pFreeRecent}', '${pMonthlyMid}', '${pMonthlyOld}', '${pFreqMid}', '${pFreqOld}'
    ) order by id`
  );
  assert.deepEqual(
    remaining.map((r) => r.id),
    [pFreeRecent, pMonthlyMid, pFreqMid]
  );
});

test("realtime.messages policy handles non-UUID topics safely without throwing cast errors", async () => {
  await db.query(`insert into realtime.messages (topic) values ('other:not-a-uuid')`);
  const seen = await as(FREE_HOST, "select topic from realtime.messages where topic = 'other:not-a-uuid'");
  assert.equal(seen.length, 0);
});

test("party_messages rejects empty or oversized messages", async () => {
  const partyId = "aaaa1111-1111-4111-8111-111111111111";
  await assert.rejects(
    as(FREE_HOST, `insert into party_messages (party_id, user_id, content) values ('${partyId}', '${FREE_HOST}', '   ')`)
  );
  await assert.rejects(
    as(FREE_HOST, `insert into party_messages (party_id, user_id, content) values ('${partyId}', '${FREE_HOST}', repeat('a', 501))`)
  );
});
