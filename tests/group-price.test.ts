import { strict as assert } from "node:assert";
import { test } from "node:test";
import { groupPriceFor } from "../src/utils/group-price.js";

test("matches the vehicle and group size without guessing ambiguous prices", () => {
  const rows = [{ persons: 2, price: 500, vehicle: "Car" }, { persons: 2, price: 700, vehicle: "Van" }];
  assert.equal(groupPriceFor(rows, 2, "Van")?.price, 700);
  assert.equal(groupPriceFor(rows, 2), undefined);
  assert.equal(groupPriceFor(rows, 3, "Car"), undefined);
  assert.equal(groupPriceFor(rows, 2, "Bus"), undefined);
  assert.equal(groupPriceFor([rows[0]], 2)?.price, 500);
});
