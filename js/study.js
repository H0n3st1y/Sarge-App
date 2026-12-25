import { MIN, ON_TIME_MIN, addDays, atTime, dayKey, roundUp, schedule, LOCKDOWN_MS } from "./core.js";

export const limits = {
  squadMaxMembers: { free: 3, pro: 12 },
  streakFreezesMax: { free: 1, pro: 2 },
  estimateHistoryDays: { free: 1, pro: Infinity },
};
export const offers = {
  hard: "Hard Mode keeps scheduled blocks running with a 24-hour switch-off delay.",
  unlock: "Use a typed sentence or printable QR code for an early exit from Hard Mode.",
  auto: "Auto-Replan moves missed blocks to the next open slot.",
  draft: "Draft a day from your tasks, deadlines and study hours.",
  freezes: "Bank a second streak freeze.",
  squad: "Study with up to 12 people in a shared block.",
  history: "Review estimates from previous days.",
  outfit: "Choose a look for your bear.",
  design: "Unlock two more Slip Receipt designs.",
};
export function entitlement(st) {
  const tier = st.entitlement?.pro === true ? "pro" : "free";
  return {
    tier, has: key => Object.hasOwn(offers, key) && tier === "pro",
    limit: key => limits[key][tier],
  };
}
export function initialize(st) {
  st.entitlement ??= { pro: false };
  st.study ??= { slips: [], checks: [], pauseSec: 5, missMin: 10, morning: "08:00", shutdown: "21:00", seen: {} };
}

export function estimates(st, t, all) {
  const days = all ? entitlement(st).limit("estimateHistoryDays") : 1;
  const rows = st.study.checks.filter(c => days === Infinity || dayKey(c.date) === dayKey(t));
  const groups = new Map();
  for (const c of rows) {
    if (!groups.has(c.taskTag)) groups.set(c.taskTag, []);
    groups.get(c.taskTag).push(c);
  }
  return [...groups].map(([tag, entries]) => {
    const pairs = entries.filter(c => c.estimatedMin > 0);
    const multiplier = pairs.length ? pairs.reduce((sum, c) => sum + c.actualMin / c.estimatedMin, 0) / pairs.length : null;
    return { tag, entries, multiplier };
  });
}

export const sites = { YouTube: "https://www.youtube.com/", Instagram: "https://www.instagram.com/", Reddit: "https://www.reddit.com/" };
export function logSlip(st, session, timestamp, app, reason) {
  st.study.slips.push({ sessionId: session.id, timestamp, app, reason });
}

export function hardEnabled(st, t) {
  const p = st.study;
  return entitlement(st).has("hard") && !!p.hard && (!p.offAt || t < p.offAt);
}
export function toggleHard(st, t) {
  if (!entitlement(st).has("hard")) return;
  const p = st.study;
  if (!hardEnabled(st, t)) {
    p.hard = true;
    p.offAt = null;
  } else if (!p.offAt) p.offAt = t + LOCKDOWN_MS;
}
export function phrase(s, app) {
  return `I am choosing ${app} over ${s.goal || s.title || s.subject}`;
}

export function findSlot(now, minutes, hours, sessions, due = Infinity, signedDay) {
  const busy = sessions.filter(s => !["skipped", "quit"].includes(s.status));
  for (let d = 0; d < 14; d++) {
    const day = addDays(now, d);
    if (new Date(day).toDateString() === signedDay) continue;
    const end = Math.min(due, atTime(day, hours.endH, hours.endM));
    const first = Math.max(roundUp(now + MIN), atTime(day, hours.startH, hours.startM));
    for (let t = first; t + minutes * MIN <= end; t += 5 * MIN) {
      if (busy.every(s => t + minutes * MIN <= s.start ||
        t >= (s.actualEnd || (s.actualStart || s.start) + s.plannedMin * MIN))) return t;
    }
  }
  return null;
}

export function moveMissed(st, s, t) {
  if (!entitlement(st).has("auto")) return null;
  const task = st.tasks.find(k => k.id === s.taskId);
  if (task?.done) return null;
  const start = findSlot(t, s.plannedMin, st.window, st.sessions, task?.due, st.commitment?.day);
  if (!start) return null;
  const { title, subject, taskId, plannedMin } = s;
  st.sessions.push({ id: `s-${Math.random().toString(36).slice(2)}`, start, taskId, title, subject,
    plannedMin, status: "upcoming", actualStart: null, actualEnd: null, quitAttempts: 0 });
  s.movedTo = start;
  return start;
}

// Settle each calendar date once. Today remains open until a block finishes.
export function settleStreak(st, t) {
  const cap = entitlement(st).limit("streakFreezesMax");
  const done = new Set(st.sessions.filter(s => s.status === "done").map(s => dayKey(s.actualEnd || s.start)));
  const first = st.sessions.reduce((a, s) => Math.min(a, s.start), t);
  const streak = st.study.streak ??= { days: 0, bank: 0, next: atTime(first, 0) };
  streak.bank = Math.min(streak.bank, cap);
  const today = atTime(t, 0);
  while (streak.next <= today) {
    if (done.has(dayKey(streak.next))) {
      streak.days++;
      if (streak.days % 7 === 0) streak.bank = Math.min(cap, streak.bank + 1);
    } else if (streak.next === today) break;
    else if (streak.days && streak.bank) streak.bank--;
    else streak.days = 0;
    streak.next = addDays(streak.next, 1);
  }
  return streak;
}

export const encouragement = {
  proud: "Strong work. Keep it up.",
  okay: "Ready when you are.",
  worried: "Regroup. One step at a time.",
  disappointed: "Reset. You’ve got this.",
};
export function bearMood(slips, planned) {
  if (!planned) return "okay";
  const rate = slips / planned;
  return rate === 0 ? "proud" : rate <= .25 ? "okay" : rate <= .5 ? "worried" : "disappointed";
}
export function daily(st, t) {
  const sameDay = date => dayKey(date) === dayKey(t);
  const blocks = st.sessions.filter(s => sameDay(s.start));
  const events = st.study.slips.filter(x => sameDay(x.timestamp));
  const slips = events.length + blocks.filter(s =>
    s.status === "skipped" || (s.actualStart && s.slipMin > ON_TIME_MIN) ||
    (s.status === "quit" && !events.some(e => e.sessionId === s.id))).length;
  const longest = st.focus.log.filter(f => sameDay(f.start)).reduce((best, f) => {
    const stops = events.filter(e => e.sessionId === f.sessionId && e.timestamp >= f.start && e.timestamp <= f.end)
      .map(e => e.timestamp).sort((a, b) => a - b);
    if (!stops.length) return Math.max(best, f.longestMin ?? f.focusMin);
    let prev = f.start;
    for (const stop of [...stops, f.end]) {
      best = Math.max(best, Math.round((stop - prev) / MIN));
      prev = stop;
    }
    return best;
  }, 0);
  return { date: dayKey(t), planned: blocks.length, finished: blocks.filter(s => s.status === "done").length,
    slips, longest, mood: bearMood(slips, blocks.length) };
}

export function dueRitual(p, t) {
  if (!p.reminders) return null;
  const due = ["morning", "shutdown"].filter(key => {
    const [h, m] = p[key].split(":").map(Number);
    return atTime(t, h, m) <= t;
  }).at(-1);
  return due && p.seen[due] !== dayKey(t) ? due : null;
}

// Replace this adapter when an AI planner is available. Keep deadline and busy-slot constraints.
export const planner = {
  draft(tasks, options) { return schedule(tasks, options); },
};

// Local transport. Every participant reads the same terminal event.
export const squadNetwork = {
  join(st, block, name) {
    const group = block.group ??= { status: "active", members: [st.profile.name] };
    if (group.status !== "active" || !name || group.members.includes(name)) return false;
    if (group.members.length >= entitlement(st).limit("squadMaxMembers")) return false;
    group.members.push(name);
    return true;
  },
  end(block, at, actor = null) {
    const group = block.group;
    if (!group || group.status !== "active" || (actor && !group.members.includes(actor))) return false;
    Object.assign(group, { status: actor ? "failed" : "finished", at, actor });
    return true;
  },
  result(block, member) {
    const group = block.group;
    if (!group?.members.includes(member)) return null;
    return { status: group.status, actor: group.actor };
  },
};

export function editBlock(st, block, start, t) {
  if (!block || block.status !== "upcoming" || dayKey(start) !== dayKey(block.start) || start <= t) return false;
  if (new Date(start).toDateString() === st.commitment?.day) return false;
  const { startH, startM, endH, endM } = st.window;
  const end = start + block.plannedMin * MIN;
  const due = st.tasks.find(task => task.id === block.taskId)?.due;
  if (start < atTime(start, startH, startM) || end > atTime(start, endH, endM) || end > due) return false;
  if (st.sessions.some(s => s !== block && ["live", "upcoming"].includes(s.status) &&
    s.start < end && start < (s.actualStart || s.start) + s.plannedMin * MIN)) return false;
  block.start = start;
  st.study.confirmed = null;
  return true;
}
