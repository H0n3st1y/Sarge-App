// Jordan's demo Tuesday, matching the ICDC pitch script word for word:
// 3:30 Chem lab started on time, 4:45 History logged as a 12 minute slip,
// 6:00 Calc counting down to start on its own, weekly average start gap of 6 minutes,
// and Bio chapter 7 taking 65 minutes instead of 50.
// Everything here is sample data and the app labels it that way on screen.

import { atTime, addDays, MIN } from "./core.js";
import { initialize } from "./study.js";

// The demo opens on this week's Tuesday at 5:55 PM, five minutes before Calc.
export const demoStart = (today) => atTime(addDays(today, 2 - new Date(today).getDay()), 17, 55);

// His Slip Receipt once Calc is done too, for the first screen.
export const tonight = { date: "Tuesday", planned: 3, finished: 3, slips: 1, longest: 50, mood: "worried" };

let n = 0;
const id = (p) => `${p}-${++n}`;

export function demoState(now) {
  n = 0;
  const t = (h, m, dayOffset = 0) => atTime(addDays(now, dayOffset), h, m);
  const done = (title, subject, h, m, slipMin, tookMin, tag = null) => ({
    id: id("s"), title, subject, start: t(h, m), plannedMin: 50, status: "done",
    actualStart: t(h, m) + slipMin * MIN, actualEnd: t(h, m) + (slipMin + tookMin) * MIN, slipMin, tag, quitAttempts: 0,
  });
  const upcoming = (taskId, title, subject, h, m, plannedMin = 50, dayOffset = 0) => ({
    id: id("s"), taskId, title, subject, start: t(h, m, dayOffset), plannedMin, status: "upcoming",
    actualStart: null, actualEnd: null, slipMin: null, tag: null, quitAttempts: 0,
  });

  const sessions = [
    done("Chem lab report", "Chem", 15, 30, 0, 50),
    done("History reading, ch. 12", "History", 16, 45, 12, 45, "YouTube"),
    upcoming("t-calc", "Calc problem set 3.4", "Calc", 18, 0),
    upcoming("t-bio", "Bio chapter 8", "Bio", 16, 0, 50, 1),
    upcoming("t-bio", "Bio chapter 8", "Bio", 17, 0, 15, 1),
    upcoming("t-hist", "History essay outline", "History", 18, 0, 45, 1),
  ];

  // Past week of finished sessions for the Slip Report. Average start gap: 72 / 12 = 6 minutes,
  // half of them on time.
  const h = (dayOffset, hh, mm, slipMin, subject, tag = null) => ({ plannedStart: t(hh, mm, dayOffset), slipMin, subject, tag });
  const history = [
    h(0, 15, 30, 0, "Chem"), h(0, 16, 45, 12, "History", "YouTube"),
    h(-1, 16, 0, 0, "Calc"), h(-1, 17, 0, 8, "Bio", "Phone"),
    h(-2, 15, 0, 0, "History"),
    h(-3, 13, 0, 15, "Calc", "Phone"),
    h(-4, 16, 0, 2, "Bio"), h(-4, 17, 0, 9, "Chem", "YouTube"),
    h(-5, 16, 30, 0, "History"), h(-5, 17, 30, 10, "Calc", "Friends"),
    h(-6, 16, 0, 1, "Bio"), h(-6, 17, 0, 15, "Chem", "YouTube"),
  ];

  // How long each subject's blocks really ran. Bio runs long, which is the Honest Estimates story.
  const focusLen = { Bio: 65, Calc: 55, Chem: 50, History: 45 };
  // Jordan studies Calc with Maya and Chem with Ethan some days.
  const pairedWith = { Calc: "Maya", Chem: "Ethan" };

  // Most recent Sunday at 8:14 PM: when Jordan's motivated self signed for today.
  const sunday = addDays(now, -new Date(now).getDay() || -7);
  const st = {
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
    // Focus minutes for the Focus tab: every finished session above, plus two extra open blocks.
    // Sample data, labeled on screen. No sample time-lapses: those only come from the real camera.
    focus: {
      log: [
        ...history.map((x, i) => ({
          id: `f-demo-${i}`, start: x.plannedStart + x.slipMin * MIN, end: x.plannedStart + (x.slipMin + focusLen[x.subject]) * MIN,
          focusMin: focusLen[x.subject], subject: x.subject, sessionId: null, plannedMin: 50, completed: true, timelapseId: null, sample: true,
          partner: pairedWith[x.subject] && i % 2 === 0 ? pairedWith[x.subject] : null,
        })),
        { id: "f-demo-x1", start: t(20, 0, -2), end: t(20, 35, -2), focusMin: 35, subject: "Spanish", plannedMin: 0, completed: true, timelapseId: null, sample: true, partner: "Priya" },
        { id: "f-demo-x2", start: t(19, 30, -4), end: t(19, 55, -4), focusMin: 25, subject: "English", plannedMin: 25, completed: true, timelapseId: null, sample: true },
      ],
      active: null,
      prefs: { min: 50, subject: "Calc", camera: false, partner: null },
    },
    timelapses: [],
    squad: {
      sample: true,
      members: [
        { name: "Maya", avgGap: 3, streak: 9, weekMin: 860, pairedMin: 420 },
        { name: "Jordan", you: true }, // his numbers come from the sessions above
        { name: "Ethan", avgGap: 9, streak: 2, weekMin: 565, pairedMin: 90 },
        { name: "Priya", avgGap: 14, streak: 0, weekMin: 375, pairedMin: 160 },
      ],
      // Posts in the Squad feed. Sample data, labeled on screen.
      posts: [
        { id: "p-demo-1", type: "pairup", who: "Ethan", at: t(17, 40), data: { subject: "Spanish", startAt: t(19, 0), min: 50 } },
        { id: "p-demo-2", type: "flex", who: "Maya", at: t(16, 10), data: { weekMin: 860, pairedMin: 420, score: 860, streak: 9 } },
        { id: "p-demo-3", type: "paired", who: "Priya", at: t(21, 0, -1), data: { partner: "Maya", subject: "Chem", min: 50 } },
      ],
      feed: [
        { who: "Ethan", text: "tried to quit Spanish 6 min in. Sarge said no.", ago: "2h" },
        { who: "Maya", text: "hit a 9-day on-time streak.", ago: "5h" },
        { who: "Priya", text: "started Chem 14 min late. Slip logged.", ago: "yesterday" },
      ],
    },
  };
  initialize(st);
  // He finished something every day this week, which earned him a freeze.
  st.study.streak = { days: 7, bank: 1, next: t(0, 0, 1) };
  st.study.checks = [
    { taskTag: "Bio chapter 7", estimatedMin: 50, actualMin: 65, outcome: "Yes", date: t(18, 13, -1) },
    { taskTag: "Chem lab report", estimatedMin: 50, actualMin: 50, outcome: "Yes", date: t(16, 20) },
    { taskTag: "History reading, ch. 12", estimatedMin: 50, actualMin: 45, outcome: "Yes", date: t(17, 42) },
  ];
  return st;
}
