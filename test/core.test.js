import { test } from "node:test";
import assert from "node:assert/strict";
import {
  slipMinutes, isOnTime, updateFactor, honestMinutes, schedule, nextRung, isLockedDown, weeklyReport, atTime, addDays, MIN, countdown,
  leaveSession, returnToSession, awayMs, focusEnd, focusStats, awayByTag, lapseInterval, lapseFps, AWAY_GRACE_SEC,
} from "../js/core.js";
import { demoState } from "../js/demo.js";

const now = new Date(2027, 1, 9, 17, 55).getTime(); // Tuesday Feb 9 2027, 5:55 PM
const window = { startH: 15, startM: 30, endH: 22, endM: 0 };

test("slip minutes", () => {
  assert.equal(slipMinutes(now, now + 12 * MIN), 12);
  assert.equal(slipMinutes(now, now - 5 * MIN), 0); // early is not a slip
  assert.ok(isOnTime(2));
  assert.ok(!isOnTime(3));
});

test("honest estimates learn: chapter 7 took 65, not 50", () => {
  const f = updateFactor(1, 50, 65); // observed 1.3, move halfway
  assert.equal(f, 1.15);
  assert.equal(updateFactor(1.15, 50, 65), 1.23);
  assert.equal(updateFactor(1, 50, 500), 2); // clamped
  assert.equal(honestMinutes(50, 1.3), 65);
});

test("scheduler: earliest deadline first, blocks of 50, before the deadline", () => {
  const tasks = [
    { id: "a", title: "History essay", subject: "History", estimateMin: 90, due: atTime(addDays(now, 2), 23, 59) },
    { id: "b", title: "Bio chapter 8", subject: "Bio", estimateMin: 50, due: atTime(addDays(now, 1), 23, 59) },
  ];
  const { blocks, unscheduled } = schedule(tasks, { now, window, factors: { Bio: 1.3 } });
  assert.equal(unscheduled.length, 0);
  assert.equal(blocks[0].taskId, "b"); // due first, scheduled first
  assert.equal(blocks.filter((b) => b.taskId === "b").reduce((s, b) => s + b.plannedMin, 0), 65); // honest estimate applied
  assert.ok(blocks.every((b) => b.plannedMin <= 50));
  for (const b of blocks) assert.ok(b.start >= now && b.start + b.plannedMin * MIN <= tasks.find((t) => t.id === b.taskId).due);
});

test("scheduler never overlaps busy time and reports what doesn't fit", () => {
  const busy = [{ start: atTime(now, 18, 0), plannedMin: 50 }];
  const tasks = [{ id: "x", title: "Huge project", subject: "Calc", estimateMin: 600, due: atTime(now, 21, 0) }];
  const { blocks, unscheduled } = schedule(tasks, { now, window, busy });
  for (const b of blocks) {
    const s = b.start, e = b.start + b.plannedMin * MIN;
    assert.ok(e <= busy[0].start || s >= busy[0].start + 50 * MIN);
  }
  assert.equal(unscheduled.length, 1);
});

test("scheduler spreads work instead of cramming one night", () => {
  const tasks = [{ id: "p", title: "Research paper", subject: "English", estimateMin: 300, due: atTime(addDays(now, 5), 23, 59) }];
  const { blocks } = schedule(tasks, { now: atTime(now, 15, 0), window, maxPerDay: 120 });
  const perDay = {};
  for (const b of blocks) perDay[new Date(b.start).getDate()] = (perDay[new Date(b.start).getDate()] || 0) + b.plannedMin;
  assert.ok(Object.values(perDay).every((m) => m <= 120));
  assert.ok(Object.keys(perDay).length >= 3);
  assert.equal(blocks.reduce((s, b) => s + b.plannedMin, 0), 300);
});

test("escalation ladder climbs to lockdown", () => {
  assert.equal(nextRung(0).key, "nudge");
  assert.equal(nextRung(1).key, "friction");
  assert.equal(nextRung(2).key, "squad");
  assert.equal(nextRung(3).key, "lockdown");
  assert.equal(nextRung(9).key, "lockdown");
  assert.ok(isLockedDown({ lockdownUntil: now + MIN }, now));
  assert.ok(!isLockedDown({ lockdownUntil: now - MIN }, now));
});

test("weekly report", () => {
  const h = (dayOffset, slipMin, tag) => ({ plannedStart: atTime(addDays(now, dayOffset), 16), slipMin, tag });
  const r = weeklyReport([h(0, 0), h(0, 12, "YouTube"), h(-1, 6, "Phone"), h(-9, 50, "Old")], now);
  assert.equal(r.sessions, 3); // the 9-day-old one is outside the week
  assert.equal(r.avgStartGap, 6);
  assert.equal(r.onTimeRate, 33);
  assert.deepEqual(r.topPulls[0], { tag: "YouTube", min: 12 });
  assert.equal(r.days.length, 7);
});

test("countdown format", () => {
  assert.equal(countdown(299000), "04:59");
  assert.equal(countdown(3723000), "1:02:03");
});

test("demo day matches the pitch script", () => {
  const s = demoState(now);
  const today = s.sessions.filter((x) => new Date(x.start).getDate() === new Date(now).getDate());
  const by = (t) => today.find((x) => x.subject === t);
  assert.equal(by("Chem").slipMin, 0); // 3:30 Chem lab, on time
  assert.equal(by("History").slipMin, 12); // 4:45 History, 12 min slip
  assert.equal(by("Calc").status, "upcoming"); // 6:00 Calc counting down
  assert.equal(countdown(by("Calc").start - now), "05:00");
  assert.equal(weeklyReport(s.history, now).avgStartGap, 6); // Slip Report: 6 min average start gap
  assert.equal(s.factors.Bio, 1.3); // chapter 7 took 65 minutes, not 50
});

test("focus guard: leaving logs a lapse, a quick swipe doesn't", () => {
  let away = leaveSession([], now);
  assert.equal(leaveSession(away, now + 1000), away); // already away: no second interval
  let r = returnToSession(away, now + (AWAY_GRACE_SEC - 1) * 1000);
  assert.equal(r.lapse, null);
  assert.deepEqual(r.away, []);
  away = leaveSession([], now);
  r = returnToSession(away, now + 3 * MIN);
  assert.equal(r.lapse.to - r.lapse.from, 3 * MIN);
  assert.equal(awayMs(r.away, now + 10 * MIN), 3 * MIN);
  assert.equal(awayMs(leaveSession(r.away, now + 5 * MIN), now + 6 * MIN), 4 * MIN); // open interval counts up to now
  assert.equal(returnToSession([], now).lapse, null);
});

test("focus guard: away time is added back onto the session", () => {
  const s = { actualStart: now, plannedMin: 50, away: [{ from: now + 10 * MIN, to: now + 14 * MIN, tag: "Phone" }] };
  assert.equal(focusEnd(s, now + 20 * MIN), now + 54 * MIN);
  const f = focusStats(s, now + 20 * MIN);
  assert.equal(f.focusedMs, 16 * MIN);
  assert.equal(f.awayMs, 4 * MIN);
  assert.equal(f.leaves, 1);
  assert.equal(f.focusPct, 80);
  assert.deepEqual(awayByTag(s.away, now), { Phone: 4 });
  assert.equal(focusStats({ actualStart: null }, now), null);
});

test("weekly report counts focus and away pulls", () => {
  const h = (slipMin, tag, focusMin, awayMin, leaves, by) => ({ plannedStart: atTime(now, 16), slipMin, tag, focusMin, awayMin, leaves, awayByTag: by });
  const r = weeklyReport([h(0, null, 45, 5, 1, { YouTube: 5 }), h(12, "Phone", 50, 0, 0, {}), { plannedStart: atTime(now, 15), slipMin: 0 }], now);
  assert.deepEqual(r.focus, { sessions: 2, focusRate: 95, awayMin: 5, leaves: 1 });
  assert.deepEqual(r.topPulls, [{ tag: "Phone", min: 12 }, { tag: "YouTube", min: 5 }]);
  assert.equal(weeklyReport([{ plannedStart: atTime(now, 15), slipMin: 0 }], now).focus, null);
});

test("time-lapse pacing", () => {
  assert.equal(lapseInterval(50), 6); // a frame every 6 s, ~500 frames, ~20 s of video
  assert.equal(lapseInterval(5), 1);
  assert.equal(lapseInterval(600), 10);
  assert.equal(lapseFps(500), 30);
  assert.equal(lapseFps(20), 4);
});

test("demo focus numbers don't change the pitch numbers", () => {
  const r = weeklyReport(demoState(now).history, now);
  assert.equal(r.avgStartGap, 6);
  assert.equal(r.focus.focusRate, 96);
  assert.equal(r.topPulls[0].tag, "YouTube");
});
