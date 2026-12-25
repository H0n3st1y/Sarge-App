import { test } from "node:test";
import assert from "node:assert/strict";
import { slipMinutes, isOnTime, updateFactor, honestMinutes, schedule, nextRung, isLockedDown, weeklyReport, atTime, addDays, MIN, countdown } from "../js/core.js";
import { demoStart, demoState, tonight } from "../js/demo.js";
import { daily, settleStreak } from "../js/study.js";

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

test("the first screen shows the receipt Jordan ends the demo with", () => {
  const st = demoState(now);
  const calc = st.sessions.find((s) => s.subject === "Calc");
  Object.assign(calc, { status: "done", slipMin: 0, actualStart: calc.start, actualEnd: calc.start + 50 * MIN });
  st.focus.log.push({ start: calc.actualStart, end: calc.actualEnd, focusMin: 50, subject: "Calc", sessionId: calc.id });
  assert.deepEqual({ ...daily(st, atTime(now, 21, 0)), date: "Tuesday" }, tonight);
});

test("demo always opens on this week's Tuesday at 5:55 PM", () => {
  const days = [new Date(2027, 1, 7, 9), new Date(2027, 1, 9, 23, 30), new Date(2027, 1, 13, 1), new Date(2026, 11, 31, 22),
    new Date(2027, 2, 14, 12), new Date(2027, 10, 7, 12)]; // the last two are the days the clocks change
  for (const day of days) {
    const d = new Date(demoStart(day.getTime()));
    assert.deepEqual([d.getDay(), d.getHours(), d.getMinutes()], [2, 17, 55], day.toString());
    assert.ok(Math.abs(d - day) < 6 * 24 * 60 * MIN);
  }
});

/* ---------------- focus timer + time-lapse ---------------- */
import { fmtMinutes, focusStats, frameInterval, thinFrames, speedLabel, videoSeconds, TL_MAX_FRAMES, dayKey } from "../js/core.js";

test("fmtMinutes", () => {
  assert.equal(fmtMinutes(0), "0m");
  assert.equal(fmtMinutes(45), "45m");
  assert.equal(fmtMinutes(60), "1h");
  assert.equal(fmtMinutes(85), "1h 25m");
});

test("focus stats: today, week bars, subjects, streak", () => {
  const log = [
    { start: atTime(now, 15, 30), focusMin: 50, subject: "Chem" },
    { start: atTime(now, 16, 45), focusMin: 40, subject: "History" },
    { start: atTime(addDays(now, -1), 16, 0), focusMin: 25, subject: "Chem" },
    { start: atTime(addDays(now, -2), 16, 0), focusMin: 20, subject: "Bio" },
    // gap on day -3 breaks the streak
    { start: atTime(addDays(now, -4), 16, 0), focusMin: 60, subject: "Bio" },
    { start: atTime(addDays(now, -20), 16, 0), focusMin: 99, subject: "Calc" }, // outside the week
  ];
  const f = focusStats(log, now);
  assert.equal(f.todayMin, 90);
  assert.equal(f.streak, 3);
  assert.equal(f.weekMin, 195);
  assert.equal(f.blocks, 5);
  assert.equal(f.days.length, 7);
  assert.equal(f.days[6].key, dayKey(now));
  assert.equal(f.days[6].min, 90);
  assert.deepEqual(f.bySubject[0], { subject: "Bio", min: 80 });
});

test("streak still counts through yesterday before you study today", () => {
  const log = [1, 2, 3].map((d) => ({ start: atTime(addDays(now, -d), 16, 0), focusMin: 25, subject: "Calc" }));
  assert.equal(focusStats(log, now).streak, 3);
  assert.equal(focusStats([], now).streak, 0);
});

test("demo week has a 7-day focus streak", () => {
  const st = demoState(now);
  const f = focusStats(st.focus.log, now);
  assert.equal(f.streak, 7);
  assert.equal(f.todayMin, 95); // Chem 50 + History 45, already done today
  assert.equal(settleStreak(st, now).days, 7); // the streak on Today says the same
  assert.deepEqual(st.timelapses, []);
});

test("time-lapse frame interval fits the block into about 30 seconds of video", () => {
  assert.equal(frameInterval(25), 1.5); // 1500s / 900 = 1.67 -> 1.5
  assert.equal(frameInterval(50), 3.5); // 3000s / 900 = 3.33 -> 3.5
  assert.equal(frameInterval(90), 6);
  assert.equal(frameInterval(0), 1); // open-ended
  assert.equal(frameInterval(5), 1); // never faster than 1 a second
  assert.equal(frameInterval(1000), 30); // never slower than 30 s
  for (const m of [25, 50, 90]) {
    const frames = (m * 60) / frameInterval(m);
    assert.ok(frames > TL_MAX_FRAMES * 0.85 && frames < TL_MAX_FRAMES * 1.15, `${m} min -> ${frames} frames`);
  }
});

test("thinning keeps every other frame and doubles the interval", () => {
  const frames = Array.from({ length: 10 }, (_, i) => `f${i}`);
  const times = frames.map((_, i) => i * 1000);
  const t = thinFrames(frames, times, 2);
  assert.deepEqual(t.frames, ["f0", "f2", "f4", "f6", "f8"]);
  assert.deepEqual(t.times, [0, 2000, 4000, 6000, 8000]);
  assert.equal(t.interval, 4);
});

test("speed and length labels", () => {
  assert.equal(speedLabel(3.5), "105x");
  assert.equal(speedLabel(1), "30x");
  assert.equal(videoSeconds(900), 30);
  assert.equal(videoSeconds(857), 28.6);
});

/* ---------------- pairing + flex ---------------- */
import { flexScore, studyRanks } from "../js/core.js";

test("FLEX counts solo and paired minutes equally over seven days", () => {
  const log = [
    { start: atTime(now, 15, 0), focusMin: 50, subject: "Calc", partner: "Maya" },
    { start: atTime(now, 16, 0), focusMin: 40, subject: "Bio" },
    { start: atTime(addDays(now, -2), 16, 0), focusMin: 30, subject: "Chem", partner: "Ethan" },
    { start: atTime(addDays(now, -10), 16, 0), focusMin: 500, subject: "Calc", partner: "Maya" }, // last week
  ];
  const f = flexScore(log, now);
  assert.equal(f.pairedMin, 80);
  assert.equal(f.soloMin, 40);
  assert.equal(f.totalMin, 120);
  assert.equal(f.score, 120);
  assert.equal(f.pairShare, 67);
  assert.deepEqual(f.partners, ["Maya", "Ethan"]);
  assert.equal(flexScore([], now).score, 0);
});

test("demo has some paired focus to flex", () => {
  const f = flexScore(demoState(now).focus.log, now);
  assert.ok(f.pairedMin > 0 && f.soloMin > 0);
});

test("demo squad: Jordan sits right behind Maya on both boards", () => {
  const st = demoState(now);
  const byTime = studyRanks(st.squad, flexScore(st.focus.log, now).totalMin);
  assert.deepEqual(byTime.map(m => m.name), ["Maya", "Jordan", "Ethan", "Priya"]);
  const mine = weeklyReport(st.history, now).avgStartGap;
  const byGap = st.squad.members.map(m => ({ name: m.name, gap: m.you ? mine : m.avgGap })).sort((a, b) => a.gap - b.gap);
  assert.deepEqual(byGap.map(m => m.name), ["Maya", "Jordan", "Ethan", "Priya"]);
});

test("Top Studier shares ties and requires positive minutes", () => {
  const squad = { members: [{ you: true }, { weekMin: 60 }, { weekMin: 30 }] };
  const ranks = studyRanks(squad, 60);
  assert.deepEqual(ranks.map(m => m.rank), [1, 1, 3]);
  assert.deepEqual(ranks.map(m => m.top), [true, true, false]);
  assert.equal(studyRanks({ members: [{ you: true }] }, 0)[0].top, false);
  assert.equal(studyRanks(squad, 61)[0].you, true);
});
