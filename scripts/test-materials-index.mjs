// Building Materials Price Index: own prices only, a basket only with all six, and no false 0%.
import assert from "node:assert/strict";
import fs from "node:fs";
import { snapshotIssue, changes, MATERIALS } from "./materials-index-lib.mjs";

const data = JSON.parse(fs.readFileSync(new URL("../data/build-costs.json", import.meta.url), "utf8"));
const rates = { USD: 1, KES: 130, NGN: 1450, GHS: 12, UGX: 3700, ZAR: 18, TZS: 2800, EGP: 50, MAD: 10, XOF: 610, XAF: 610, ETB: 160, ZMW: 23, CDF: 2300, RWF: 1450 };
const a = snapshotIssue({ buildCosts: data, rates, fxAt: "2026-12-25", month: "2026-12", published: "2026-12-25" });
// Every line is the country's own item (nothing borrowed through guideFrom).
for (const [id, c] of Object.entries(a.countries)) for (const k of Object.keys(c.lines)) assert.ok(data.countries[id].items[k], `${id} ${k} is not its own price`);
for (const c of Object.values(a.countries)) assert.equal(c.complete, MATERIALS.every((m) => c.lines[m.key]));
const ke = a.countries.kenya;
assert.ok(ke.complete && ke.basketLocal > 0 && Math.abs(ke.basketUsd - ke.basketLocal / 130) < 1);
// A month later with nothing rechecked: no change is claimed.
const b = JSON.parse(JSON.stringify(a)); b.month = "2027-01";
const same = changes(b, a);
assert.equal(same.kenya.basketPct, null);
assert.equal(same.kenya.lines.cement.rechecked, false);
// Cement rechecked and up 10%: that line shows +10%, the basket still waits for all six.
b.countries.kenya.lines.cement = { ...b.countries.kenya.lines.cement, price: ke.lines.cement.price * 1.1, checked: "2027-01-15" };
const ch = changes(b, a);
assert.ok(Math.abs(ch.kenya.lines.cement.pct - 0.1) < 1e-9);
assert.equal(ch.kenya.basketPct, null);
console.log("materials index: all tests passed");
