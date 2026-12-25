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

test("replan respects working hours, occupied slots, deadlines and tier", () => {
  const t = atTime(Date.now(), 8);
  const hours = { startH: 9, startM: 0, endH: 11, endM: 0 };
  const busy = [{ start: atTime(t, 9, 15), plannedMin: 60 }];
  assert.equal(study.findSlot(t, 30, hours, busy), atTime(t, 10, 15));
  assert.equal(study.findSlot(t, 50, hours, busy), atTime(addDays(t, 1), 9));
  assert.equal(study.findSlot(t, 50, hours, busy, atTime(t, 11)), null);
  const st = { window: hours, tasks: [], sessions: busy };
  const missed = { plannedMin: 30, status: "skipped" };
  assert.equal(study.moveMissed(st, missed, t), null);
  st.entitlement = { pro: true };
  assert.equal(study.moveMissed(st, missed, t), atTime(t, 10, 15));
  assert.equal(st.sessions.length, 2);
});

for (const [paid, cap] of [[false, 1], [true, 2]]) {
  test("freeze cap " + cap + ", missed days and idempotent settlement", () => {
    const t = atTime(Date.now(), 10);
    const st = { study: {}, entitlement: { pro: paid },
      sessions: Array.from({ length: 21 }, (_, i) => ({ start: addDays(t, i), status: "done" })) };
    const run = d => study.settleStreak(st, addDays(t, d));
    assert.equal(run(5).bank, 0);
    assert.equal(run(6).bank, 1);
    assert.equal(run(21).bank, cap);
    assert.equal(run(22).bank, cap - 1);
    assert.equal(run(22).days, 21);
    assert.equal(run(22 + cap).days, 0);
  });
}

test("bear mood uses daily slip rate including threshold boundaries", () => {
  assert.equal(study.bearMood(0, 0), "okay");
  assert.deepEqual([0, 1, 2, 3, 6].map(n => study.bearMood(n, 4)), ["proud", "okay", "worried", "disappointed", "disappointed"]);
});

test("reminders pick the current ritual once per local day", () => {
  const p = { reminders: true, morning: "08:30", shutdown: "21:00", seen: {} };
  const t = Date.now();
  assert.equal(study.dueRitual(p, atTime(t, 8, 29)), null);
  assert.equal(study.dueRitual(p, atTime(t, 8, 30)), "morning");
  p.seen.morning = dayKey(t);
  assert.equal(study.dueRitual(p, atTime(t, 9)), null);
  assert.equal(study.dueRitual(p, atTime(t, 21)), "shutdown");
});

test("shared failure reaches every member and cannot be overwritten", () => {
  const st = { profile: { name: "Jo" } };
  const block = {};
  const api = study.squadNetwork;
  for (const n of ["A", "B"]) assert.ok(api.join(st, block, n));
  assert.equal(api.join(st, block, "C"), false);
  st.entitlement = { pro: true };
  for (let i = 0; i < 9; i++) assert.ok(api.join(st, block, "member" + i));
  assert.equal(api.join(st, block, "extra"), false);
  assert.ok(api.end(block, 42, "B"));
  assert.equal(api.end(block, 50), false);
  for (const n of block.group.members) assert.deepEqual(api.result(block, n), { status: "failed", actor: "B" });
});

test("unestimated open sessions do not distort the multiplier", () => {
  const t = Date.now();
  const st = { study: { checks: [{ taskTag: "Lab", estimatedMin: null, actualMin: 20, date: t }] } };
  assert.equal(study.estimates(st, t, false)[0].multiplier, null);
  st.study.checks.push({ taskTag: "Lab", estimatedMin: 20, actualMin: 30, date: t });
  assert.equal(study.estimates(st, t, false)[0].multiplier, 1.5);
});

test("morning edits protect signed days, deadlines and adjacent blocks", () => {
  const t = atTime(Date.now(), 8);
  const block = { start: atTime(t, 9), status: "upcoming", plannedMin: 30, taskId: "x" };
  const st = { sessions: [block, { ...block, start: atTime(t, 11) }], tasks: [{ id: "x", due: atTime(t, 12) }],
    window: { startH: 9, startM: 0, endH: 15, endM: 0 }, study: {} };
  assert.equal(study.editBlock(st, block, atTime(t, 10, 45), t), false);
  assert.equal(study.editBlock(st, block, atTime(t, 12), t), false);
  assert.equal(study.editBlock(st, block, atTime(t, 10, 30), t), true);
  st.commitment = { day: new Date(t).toDateString() };
  assert.equal(study.editBlock(st, block, atTime(t, 10), t), false);
});

test("daily receipt counts late starts and site slips and splits interrupted focus", () => {
  const t = atTime(Date.now(), 10);
  const st = { sessions: [{ id: "a", status: "done", start: t, actualStart: t + 3 * MIN, slipMin: 3 }],
    focus: { log: [{ start: t + 3 * MIN, end: t + 43 * MIN, focusMin: 40, sessionId: "a" },
      { start: t, focusMin: 50, longestMin: 25 }] } };
  study.initialize(st);
  study.logSlip(st, st.sessions[0], t + 13 * MIN, "Reddit", "Opened");
  study.initialize(st);
  assert.deepEqual(study.daily(st, t), { date: dayKey(t), planned: 1, finished: 1, slips: 2,
    longest: 30, mood: "disappointed" });
  assert.equal(study.daily(st, addDays(t, 1)).slips, 0);
});
