// Prices, promo codes, chosen people, payments and refunds.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "./test-database.mjs";

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BUYER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FRIEND = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const GUEST = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const DAY = 24 * 60 * 60 * 1000;

let db, as, asServer, one;
const quote = async (user, plan, code) =>
  (await as(user, `select quote_pass('${plan}', ${code ? `'${code}'` : "null"}) q`))[0].q;
const order = async (user, plan, code) =>
  (await as(user, `select * from create_pass_order('${plan}', ${code ? `'${code}'` : "null"})`))[0];
const start = async (user, id) => (await as(user, `select * from start_pass('${id}')`))[0];
const daysLeft = async (user) => {
  const { ad_free_until } = await one(`select ad_free_until from profiles where id = '${user}'`);
  return ad_free_until ? Math.round((new Date(ad_free_until) - Date.now()) / DAY) : 0;
};

before(async () => {
  ({ db, as, asServer, one } = await createTestDatabase([ADMIN, BUYER, FRIEND, GUEST]));
  await db.exec(`
    update profiles set role = 'admin' where id = '${ADMIN}';
    update auth.users set is_anonymous = false, email = 'buyer@example.com' where id = '${BUYER}';
    update auth.users set is_anonymous = false, email = 'friend@example.com' where id = '${FRIEND}';
    update monetization_settings set plan_party_pass_enabled = true, plan_pro_monthly_enabled = true;
  `);
  await as(ADMIN, `insert into promo_codes (code, percent_off, plan_type, max_uses, expires_at, is_active) values
    ('HALF', 50, null, null, null, true),
    ('FREEDAY', 100, 'party_pass_24h', 1, null, true),
    ('OLDCODE', 50, null, null, '2020-01-01', true),
    ('STOPPED', 50, null, null, null, false),
    ('ONLYONE', 20, null, 1, null, true)`);
});

test("signing in with an email turns the guest into an account", async () => {
  assert.equal((await one(`select is_anonymous from profiles where id = '${BUYER}'`)).is_anonymous, false);
});

test("the price comes from the settings", async () => {
  const q = await quote(BUYER, "party_pass_24h");
  assert.equal(q.amount_ars, 9900);
  assert.equal(q.on_sale, true);
});

test("a code lowers the price, whatever its letter case", async () => {
  assert.equal((await quote(BUYER, "party_pass_24h", " half ")).amount_ars, 4950);
});

for (const [code, plan, reason] of [
  ["NOPE", "party_pass_24h", "not_found"],
  ["STOPPED", "party_pass_24h", "not_found"],
  ["OLDCODE", "party_pass_24h", "expired"],
  ["FREEDAY", "pro_monthly", "other_pass"],
]) {
  test(`code ${code} is refused: ${reason}`, async () => {
    const q = await quote(BUYER, plan, code);
    assert.equal(q.code_error, reason);
    assert.equal(q.percent_off, 0);
    await assert.rejects(order(BUYER, plan, code), /cannot be used/);
  });
}

test("a chosen person gets their discount, and only the best one counts", async () => {
  await as(ADMIN, `insert into user_discounts (user_id, percent_off) values ('${FRIEND}', 30)`);
  assert.equal((await quote(FRIEND, "party_pass_24h")).amount_ars, 6930);
  assert.equal((await quote(FRIEND, "party_pass_24h", "HALF")).amount_ars, 4950);
  assert.equal((await quote(BUYER, "party_pass_24h")).percent_off, 0);
});

test("a guest without an email cannot buy or use a code", async () => {
  await assert.rejects(order(GUEST, "party_pass_24h"), /Sign in/);
  await assert.rejects(order(GUEST, "party_pass_24h", "FREEDAY"), /Sign in/);
});

test("a pass that is not on sale cannot be bought", async () => {
  await assert.rejects(order(BUYER, "lifetime"), /not on sale/);
});

test("a free code gives a pass that waits for its owner, one time", async () => {
  const o = await order(FRIEND, "party_pass_24h", "FREEDAY");
  assert.equal(o.status, "paid");
  assert.equal(Number(o.amount_ars), 0);
  assert.equal(await daysLeft(FRIEND), 0);
  await start(FRIEND, o.id);
  await start(FRIEND, o.id);
  assert.equal(await daysLeft(FRIEND), 1, "starting twice must not add time");
  assert.equal((await quote(FRIEND, "party_pass_24h", "FREEDAY")).code_error, "already_used");
  assert.equal((await quote(BUYER, "party_pass_24h", "FREEDAY")).code_error, "used_up");
});

test("an unfinished checkout holds the last use of a code", async () => {
  await order(BUYER, "party_pass_24h", "ONLYONE");
  assert.equal((await quote(FRIEND, "party_pass_24h", "ONLYONE")).code_error, "used_up");
  assert.equal((await quote(BUYER, "party_pass_24h", "ONLYONE")).code_error, null);
  await db.exec("update pass_orders set created_at = now() - interval '2 hours' where status = 'pending'");
  assert.equal((await quote(FRIEND, "party_pass_24h", "ONLYONE")).code_error, null);
});

test("payment gives the pass once, stacks, and a refund removes only that part", async () => {
  const first = await order(BUYER, "party_pass_24h");
  assert.equal(first.status, "pending");
  assert.equal(await daysLeft(BUYER), 0);
  const pay = (id, ref) => asServer(`select complete_pass_order('${id}', '${ref}') r`);
  await assert.rejects(start(BUYER, first.id), /cannot be started/);
  await pay(first.id, "MP1");
  await pay(first.id, "MP1");
  assert.equal(await daysLeft(BUYER), 0, "a paid pass waits");
  await assert.rejects(start(FRIEND, first.id), /Unknown pass/);
  await start(BUYER, first.id);
  assert.equal(await daysLeft(BUYER), 1);

  const second = await order(BUYER, "pro_monthly", "HALF");
  await pay(second.id, "MP2");
  await start(BUYER, second.id);
  assert.equal(await daysLeft(BUYER), 31);

  await asServer(`select refund_pass_order('${second.id}')`);
  assert.equal(await daysLeft(BUYER), 1);
  await pay(second.id, "MP2");
  assert.equal(await daysLeft(BUYER), 1, "a late payment notice must not undo a refund");
});

const withdraw = async (user, id) => (await as(user, `select withdraw_pass('${id}') c`))[0].c;
const paidOrder = async (ref) => {
  const o = await order(BUYER, "party_pass_24h");
  await asServer(`select complete_pass_order('${o.id}', '${ref}')`);
  return o.id;
};

test("a pass that was not started can be returned, and then not started", async () => {
  const id = await paidOrder("MP3");
  await assert.rejects(withdraw(FRIEND, id), /Unknown pass/);
  const code = await withdraw(BUYER, id);
  assert.match(code, /^TP-[0-9A-F]{8}$/);
  assert.equal(await withdraw(BUYER, id), code, "asking again gives the same code");
  await assert.rejects(start(BUYER, id), /cannot be started/);
  await asServer(`select refund_pass_order('${id}')`);
  assert.equal((await one(`select status from cancellation_requests where code = '${code}'`)).status, "done");
});

test("a started or old pass cannot be returned", async () => {
  const id = await paidOrder("MP4");
  const old = await paidOrder("MP5");
  await start(BUYER, id);
  await assert.rejects(withdraw(BUYER, id), /already started/);
  await db.exec(`update pass_orders set paid_at = now() - interval '15 days' where id = '${old}'`);
  await assert.rejects(withdraw(BUYER, old), /time to return/);
});

test("anyone can ask to cancel, and only they and admins can read it", async () => {
  const [{ c }] = await as(GUEST, "select submit_cancellation('service_end', 'someone@example.com', 'bye') c");
  assert.match(c, /^TP-/);
  assert.equal((await as(GUEST, `select * from cancellation_requests where code = '${c}'`)).length, 1);
  assert.equal((await as(FRIEND, "select * from cancellation_requests")).length, 0);
  await assert.rejects(as(GUEST, "select submit_cancellation('service_end', 'no-email', '')"), /email/);
  for (let i = 0; i < 4; i++) await as(GUEST, "select submit_cancellation('withdrawal', 'someone@example.com', '')");
  await assert.rejects(as(GUEST, "select submit_cancellation('withdrawal', 'someone@example.com', '')"), /Too many/);
  const [r] = await as(ADMIN, `select id from cancellation_requests where code = '${c}'`);
  await as(ADMIN, `select admin_answer_request('${r.id}', 'done', 'ok')`);
  assert.ok((await as(ADMIN, "select * from admin_list_orders()")).length > 0);
});

test("admins can grant and remove passes, and find people by email", async () => {
  await as(ADMIN, `select admin_grant_pass('${FRIEND}', 'lifetime')`);
  assert.ok((await daysLeft(FRIEND)) > 36000);
  const found = await as(ADMIN, "select * from admin_find_people('friend@')");
  assert.equal(found.length, 1);
  assert.equal(found[0].active_plan_type, "lifetime");
  assert.equal(found[0].percent_off, 30);
  await as(ADMIN, `select admin_revoke_passes('${FRIEND}')`);
  assert.equal(await daysLeft(FRIEND), 0);
});

const forbidden = {
  "grant themselves a pass": `select admin_grant_pass('${BUYER}', 'lifetime')`,
  "call the inner grant": `select grant_pass('${BUYER}', 'lifetime', 'admin_manual', 'x')`,
  "confirm their own payment": `select complete_pass_order(gen_random_uuid(), 'x')`,
  "look up emails": "select * from admin_find_people('')",
  "price for someone else": `select price_pass('${FRIEND}', 'lifetime', null)`,
  "create a code": "insert into promo_codes (code, percent_off) values ('MINE', 90)",
  "give themselves a discount": `insert into user_discounts (user_id, percent_off) values ('${BUYER}', 99)`,
  "list everyone's orders": "select * from admin_list_orders()",
  "refund themselves": "select refund_pass_order(gen_random_uuid())",
  "mark a used pass as unused": "select admin_answer_request(gen_random_uuid(), 'done', '')",
  "write a request directly": "insert into cancellation_requests (code, kind, email) values ('X', 'withdrawal', 'a@b.c')",
  "write an order": `insert into pass_orders (user_id, plan_type, list_price_ars, amount_ars, status) values ('${BUYER}', 'lifetime', 1, 0, 'paid')`,
};
for (const [name, sql] of Object.entries(forbidden)) {
  test(`players cannot ${name}`, async () => {
    await assert.rejects(as(BUYER, sql));
  });
}

test("players cannot list codes, change orders or see other people's", async () => {
  assert.equal((await as(BUYER, "select * from promo_codes")).length, 0);
  await as(BUYER, "update pass_orders set status = 'paid'");
  assert.equal((await one("select count(*)::int n from pass_orders where status = 'pending' and provider_order_id is null")).n, 1);
  assert.equal((await as(GUEST, "select * from pass_orders")).length, 0);
});

const TODAY = "(now() at time zone 'America/Argentina/Buenos_Aires')::date";
/** Puts the 30-day pass (29000) on sale, by default around today. */
const setSale = (price, from = `${TODAY} - 1`, to = `${TODAY} + 1`) =>
  as(ADMIN, `update monetization_settings set pro_monthly_sale_price_ars = ${price},
    pro_monthly_sale_starts_on = ${from}, pro_monthly_sale_ends_on = ${to} where id = 1`);

test("the lowest price applies: sale, code or personal discount", async () => {
  await setSale(20000);
  await as(ADMIN, `insert into promo_codes (code, percent_off, plan_type) values ('SMALL', 10, null), ('BETTER', 60, null), ('GIFT', 100, 'pro_monthly')`);
  await db.exec(`delete from user_discounts; insert into user_discounts (user_id, percent_off) values ('${FRIEND}', 40)`);

  const plain = await quote(BUYER, "pro_monthly");
  assert.deepEqual([plain.list_price_ars, plain.sale_applies, plain.amount_ars, plain.percent_off], [29000, true, 20000, 31]);

  const small = await quote(BUYER, "pro_monthly", "SMALL");
  assert.deepEqual([small.amount_ars, small.code_applies, small.code_error], [20000, false, null], "a worse code stays unused");
  const better = await quote(BUYER, "pro_monthly", "BETTER");
  assert.deepEqual([better.amount_ars, better.code_applies, better.sale_applies, better.percent_off], [11600, true, false, 60]);
  assert.equal((await quote(BUYER, "pro_monthly", "GIFT")).amount_ars, 0);
  assert.equal((await quote(FRIEND, "pro_monthly")).amount_ars, 17400);
  assert.equal((await quote(BUYER, "pro_monthly", "NOPE")).code_error, "not_found");
  assert.equal((await quote(BUYER, "party_pass_24h")).sale_applies, false);

  await db.exec(`delete from pass_orders where user_id = '${BUYER}' and status = 'pending'`);
  const o = await order(BUYER, "pro_monthly");
  assert.deepEqual([Number(o.list_price_ars), Number(o.amount_ars), o.percent_off, o.promo_code_id], [29000, 20000, 31, null]);
});

test("a code that stacks lowers the sale price further, the others do not", async () => {
  await as(ADMIN, "update promo_codes set stacks_with_sale = true where code in ('SMALL', 'GIFT')");
  const both = await quote(BUYER, "pro_monthly", "SMALL");
  assert.deepEqual([both.amount_ars, both.code_applies, both.sale_applies, both.percent_off], [18000, true, true, 37]);
  // A personal discount never adds up, and wins when it is better than sale and code together
  const friend = await quote(FRIEND, "pro_monthly", "SMALL");
  assert.deepEqual([friend.amount_ars, friend.code_applies, friend.sale_applies], [17400, false, false]);
  const gift = await quote(BUYER, "pro_monthly", "GIFT");
  assert.deepEqual([gift.amount_ars, gift.code_applies], [0, true]);

  const o = await order(BUYER, "pro_monthly", "SMALL");
  assert.equal(Number(o.amount_ars), 18000);
  assert.ok(o.promo_code_id, "the use of the code counts");
  // Without a sale it is a normal code
  assert.equal((await quote(BUYER, "party_pass_24h", "SMALL")).amount_ars, 8910);
});

test("a sale runs from its first day to the end of its last day", async () => {
  const price = async () => (await quote(BUYER, "pro_monthly")).amount_ars;
  for (const [from, to, expected] of [
    [`${TODAY}`, `${TODAY}`, 20000],
    [`${TODAY} + 1`, `${TODAY} + 5`, 29000],
    [`${TODAY} - 5`, `${TODAY} - 1`, 29000],
  ]) {
    await setSale(20000, from, to);
    assert.equal(await price(), expected, `${from} to ${to}`);
  }
  assert.equal((await quote(BUYER, "pro_monthly", "SMALL")).amount_ars, 26100, "a stacking code after the sale");
});

test("a sale needs a lower price and both days, and only admins set it", async () => {
  await setSale(20000);
  const broken = /monetization_sales_check/;
  for (const price of [29000, 30000, 0]) await assert.rejects(setSale(price), broken);
  await assert.rejects(setSale(20000, "null"), broken);
  await assert.rejects(setSale(20000, TODAY, "null"), broken);
  await assert.rejects(setSale(20000, TODAY, `${TODAY} - 1`), broken);
  await as(BUYER, "update monetization_settings set pro_monthly_sale_price_ars = 1").catch(() => {});
  assert.equal(Number((await one("select pro_monthly_sale_price_ars p from monetization_settings")).p), 20000);
});
