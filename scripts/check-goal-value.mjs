import assert from "node:assert/strict";
import "../dist/goal-value.js";

const future = globalThis.goalFutureValue;
assert.equal(typeof future, "function");
assert.equal(future(1000, "2026-11", "2027-11"), 1000);
assert.equal(future(1000, "2026-11", "2026-11", 2), 1000);
assert.ok(Math.abs(future(1000, "2026-11", "2027-11", 2) - 1020) < 1e-9);
assert.ok(Math.abs(future(1000, "2026-11", "2027-05", 2) - 1000 * Math.sqrt(1.02)) < 1e-9);
assert.ok(Math.abs(future(1000, "2026-11", "2028-11", 2) - 1040.4) < 1e-9);
assert.ok(future(1000, "2026-11", "2027-11", -2) < 1000);
assert.throws(() => future(1000, "2027-11", "2026-11", 2), RangeError);
assert.throws(() => future(1000, "2026-13", "2027-11", 2), RangeError);
assert.throws(() => future(1000, "2026-11", "2027-11", -100), RangeError);
assert.throws(() => future(Infinity, "2026-11", "2027-11", 2), RangeError);
console.log("목표액 현재가치·미래가치 환산 검증 완료");
