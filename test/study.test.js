import test from "node:test";
import assert from "node:assert/strict";
import * as study from "../js/study.js";
import { MIN, addDays, atTime, dayKey } from "../js/core.js";

const free = study.entitlement({});
const pro = study.entitlement({ entitlement: { pro: true } });
for (const key of ["hard", "unlock", "auto", "draft", "freezes", "squad", "history", "outfit", "design"]) {
  test(key + " requires Pro", () => {
    assert.equal(free.has(key), false);
    assert.equal(pro.has(key), true);
  });
}
test("tier limits", () => {
  assert.deepEqual(Object.keys(study.limits).map(free.limit), [3, 1, 1]);
  assert.deepEqual(Object.keys(study.limits).map(pro.limit), [12, 2, Infinity]);
});

test("history limits apply before averaging per tag", () => {
  const t = Date.now();
  const st = { study: { checks: [t, addDays(t, -1)].map((date, i) =>
    ({ date, taskTag: "Calc", estimatedMin: 10, actualMin: 10 + i * 20 })) } };
  assert.equal(study.estimates(st, t, true)[0].multiplier, 1);
  st.entitlement = { pro: true };
  assert.equal(study.estimates(st, t, true)[0].multiplier, 2);
});

test("Hard Mode takes a full 24 hours to disable and repeated requests do not restart it", () => {
  const st = { study: {} };
  const t = Date.now();
  study.toggleHard(st, t);
  assert.equal(study.hardEnabled(st, t), false);
  st.entitlement = { pro: true };
  study.toggleHard(st, t);
  study.toggleHard(st, t + MIN);
  study.toggleHard(st, t + 2 * MIN);
  assert.equal(study.hardEnabled(st, t + 1441 * MIN - 1), true);
  assert.equal(study.hardEnabled(st, t + 1441 * MIN), false);
});
