// Jordan's demo Tuesday, matching the ICDC pitch script word for word:
// 3:30 Chem lab started on time, 4:45 History logged as a 12 minute slip,
// 6:00 Calc counting down to start on its own, weekly average start gap of 6 minutes,
// and Bio chapter 7 taking 65 minutes instead of 50.
// Everything here is sample data and the app labels it that way on screen.

import { atTime, addDays, MIN } from "./core.js";

let n = 0;
const id = (p) => `${p}-${++n}`;

export function demoState(now) {
  n = 0;
  const t = (h, m, dayOffset = 0) => atTime(addDays(now, dayOffset), h, m);
  const done = (title, subject, h, m, slipMin, tag = null, plannedMin = 50) => ({
    id: id("s"), title, subject, start: t(h, m), plannedMin, status: "done",
    actualStart: t(h, m) + slipMin * MIN, actualEnd: t(h, m) + (slipMin + plannedMin) * MIN, slipMin, tag, quitAttempts: 0,
  });
  const upcoming = (taskId, title, subject, h, m, plannedMin = 50, dayOffset = 0) => ({
    id: id("s"), taskId, title, subject, start: t(h, m, dayOffset), plannedMin, status: "upcoming",
    actualStart: null, actualEnd: null, slipMin: null, tag: null, quitAttempts: 0,
  });

  const sessions = [
    done("Chem lab report", "Chem", 15, 30, 0),
    done("History reading, ch. 12", "History", 16, 45, 12, "YouTube"),
    upcoming("t-calc", "Calc problem set 3.4", "Calc", 18, 0),
    upcoming("t-bio", "Bio chapter 8", "Bio", 16, 0, 50, 1),
    upcoming("t-bio", "Bio chapter 8", "Bio", 17, 0, 15, 1),
    upcoming("t-hist", "History essay outline", "History", 18, 0, 45, 1),
  ];

  // Past week of finished sessions for the Slip Report. Average start gap: 72 / 12 = 6 minutes,
  // half of them on time.
  // Focus Guard numbers for the week: 548 focused minutes, 22 away (96% focused), 5 trips out of Sarge.
  const h = (dayOffset, hh, mm, slipMin, subject, tag = null, focus = null) => ({
    plannedStart: t(hh, mm, dayOffset), slipMin, subject, tag,
    ...(focus && { focusMin: focus[0], awayMin: focus[1], leaves: focus[2], awayByTag: focus[3] || {} }),
  });
  const history = [
    h(0, 15, 30, 0, "Chem", null, [50, 0, 0]), h(0, 16, 45, 12, "History", "YouTube", [50, 6, 2, { Phone: 6 }]),
    h(-1, 16, 0, 0, "Calc", null, [50, 0, 0]), h(-1, 17, 0, 8, "Bio", "Phone", [50, 9, 2, { Phone: 5, YouTube: 4 }]),
    h(-2, 15, 0, 0, "History", null, [50, 0, 0]),
    h(-3, 13, 0, 15, "Calc", "Phone", [50, 7, 1, { Friends: 7 }]),
    h(-4, 16, 0, 2, "Bio", null, [65, 0, 0]), h(-4, 17, 0, 9, "Chem", "YouTube", [50, 0, 0]),
    h(-5, 16, 30, 0, "History", null, [45, 0, 0]), h(-5, 17, 30, 10, "Calc", "Friends", [50, 0, 0]),
    h(-6, 16, 0, 1, "Bio", null, [38, 0, 0]), h(-6, 17, 0, 15, "Chem", "YouTube"),
  ];

  // Most recent Sunday at 8:14 PM: when Jordan's motivated self signed for today.
  const sunday = addDays(now, -new Date(now).getDay() || -7);
  return {
    version: 1,
    mode: "demo",
    profile: { name: "Jordan" },
    window: { startH: 15, startM: 30, endH: 22, endM: 0 },
    tasks: [
      { id: "t-calc", title: "Calc problem set 3.4", subject: "Calc", estimateMin: 45, due: t(23, 59, 1), done: false },
      { id: "t-bio", title: "Bio chapter 8", subject: "Bio", estimateMin: 50, due: t(23, 59, 2), done: false },
      { id: "t-hist", title: "History essay outline", subject: "History", estimateMin: 45, due: t(23, 59, 3), done: false },
    ],
    sessions,
    history,
    factors: { Bio: 1.3, Calc: 1.1, History: 1, Chem: 1 },
    commitment: { day: new Date(now).toDateString(), signedAt: atTime(sunday, 20, 14), signedBy: "Jordan", note: "Tuesday's plan. No skipping, no moving it." },
    ladder: { level: 0, lockdownUntil: null },
    squad: {
      sample: true,
      members: [
        { name: "Maya", avgGap: 3, streak: 9 },
        { name: "Jordan", avgGap: 6, streak: 4, you: true },
        { name: "Ethan", avgGap: 9, streak: 2 },
        { name: "Priya", avgGap: 14, streak: 0 },
      ],
      feed: [
        { who: "Ethan", text: "tried to quit Spanish 6 min in. Sarge said no.", ago: "2h" },
        { who: "Maya", text: "hit a 9-day on-time streak.", ago: "5h" },
        { who: "Priya", text: "started Chem 14 min late. Slip logged.", ago: "yesterday" },
      ],
    },
  };
}
