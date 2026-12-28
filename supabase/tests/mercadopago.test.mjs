import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  isValidWebhookSignature,
  readOrderOutcome,
} from "../../src/lib/payments/mercadopago.ts";

const secret = "test-secret";
const sign = (id, request, ts) =>
  `ts=${ts},v1=${crypto.createHmac("sha256", secret).update(`id:${id};request-id:${request};ts:${ts};`).digest("hex")}`;

test("only messages signed by Mercado Pago are accepted", () => {
  const signature = sign("ORD01", "req-1", "1742505638683");
  const check = (over) =>
    isValidWebhookSignature({ signature, requestId: "req-1", dataId: "ORD01", secret, ...over });
  assert.equal(check({}), true);
  // Ids with letters arrive signed in lowercase
  assert.equal(check({ signature: sign("ord01", "req-1", "1742505638683") }), true);
  assert.equal(check({ dataId: "ORD02" }), false);
  assert.equal(check({ requestId: "req-2" }), false);
  assert.equal(check({ secret: "other" }), false);
  assert.equal(check({ signature: null }), false);
  assert.equal(check({ signature: "ts=1,v1=" }), false);
});

test("an order gives a pass only when it is fully paid in pesos", () => {
  const paid = { status: "processed", status_detail: "accredited", total_amount: "9900.00", currency: "ARS" };
  assert.equal(readOrderOutcome(paid, 9900), "paid");
  assert.equal(readOrderOutcome({ ...paid, total_amount: "1.00" }, 9900), "mismatch");
  assert.equal(readOrderOutcome({ ...paid, currency: "CLP" }, 9900), "mismatch");
  assert.equal(readOrderOutcome({ ...paid, currency: undefined }, 9900), "mismatch");
  assert.equal(readOrderOutcome({ ...paid, status_detail: "partially_refunded" }, 9900), "paid");
  assert.equal(readOrderOutcome({ ...paid, status: "processing" }, 9900), "waiting");
  assert.equal(readOrderOutcome({ ...paid, status: "refunded", status_detail: "refunded" }, 9900), "refunded");
  assert.equal(readOrderOutcome({ ...paid, transactions: { chargebacks: [{}] } }, 9900), "refunded");
});
