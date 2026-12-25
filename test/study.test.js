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
