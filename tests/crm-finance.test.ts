import { strict as assert } from "node:assert";
import { test } from "node:test";
import { paymentSummary, quoteSummary } from "../src/utils/crm-finance.js";
import { businessDayKey, quoteExpired } from "../src/utils/business-date.js";
import {
  paymentBody,
  quoteBody,
  notificationBody,
  customerMergeBody,
} from "../src/validations/crm-workspace.js";
test("payment balances, deposits and overpayment use rounded currency amounts", () => {
  assert.deepEqual(paymentSummary(100, 20, [{ amount: 10 }, { amount: 10 }]), {
    total: 100,
    paid: 20,
    balance: 80,
    depositDue: 0,
    overpaid: 0,
    status: "deposit_paid",
  });
  assert.equal(paymentSummary(100, 20, [{ amount: 110 }]).overpaid, 10);
  assert.equal(
    paymentSummary(1, 0, [{ amount: 0.1 }, { amount: 0.2 }]).paid,
    0.3,
  );
  assert.equal(paymentSummary(100, 20, []).status, "unpaid");
});
test("quote totals cannot go negative and respect fractional quantities", () => {
  assert.equal(
    quoteSummary(
      [
        { quantity: 2, unitPrice: 100 },
        { quantity: 1.5, unitPrice: 20 },
      ],
      30,
    ).total,
    200,
  );
  assert.throws(() => quoteSummary([{ quantity: 1, unitPrice: 10 }], 11));
});
test("mutations reject malformed or unsafe data", () => {
  assert.equal(
    paymentBody.safeParse({
      key: "bad",
      date: "invalid",
      amount: -1,
      method: "crypto",
    }).success,
    false,
  );
  assert.equal(
    quoteBody.safeParse({
      currency: "USD",
      items: [{ description: "Trip", quantity: 0, unitPrice: 2 }],
      discount: 0,
      validUntil: new Date(),
    }).success,
    false,
  );
  assert.equal(
    notificationBody.safeParse({ keys: ["users:admin"], read: true }).success,
    false,
  );
  assert.equal(
    customerMergeBody.safeParse({
      source: "111111111111111111111111",
      target: "111111111111111111111111",
    }).success,
    false,
  );
});
test("quote validity includes the whole Sri Lanka date and respects midnight boundaries", () => {
  assert.equal(businessDayKey(new Date("2026-11-28T19:00:00Z")), "2026-11-29");
  assert.equal(quoteExpired(new Date("2026-11-29T00:00:00Z"), new Date("2026-11-29T18:00:00Z")), false);
  assert.equal(quoteExpired(new Date("2026-11-29T00:00:00Z"), new Date("2026-11-29T19:00:00Z")), true);
});
