// Sarge core logic. Pure functions, no DOM, so the tests run them directly in Node.
// Times are epoch milliseconds; durations are minutes.

export const MIN = 60000;
export const ON_TIME_MIN = 2; // starting within 2 minutes of the plan counts as on time
export const MAX_BLOCK_MIN = 50; // long tasks are split into study blocks of at most 50 minutes
export const BREAK_MIN = 10;

/* ---------------- time ---------------- */

export const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const atTime = (ms, h, m = 0) => {
  const d = new Date(ms);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
export const addDays = (ms, n) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
export const roundUp = (ms, stepMin = 5) => Math.ceil(ms / (stepMin * MIN)) * stepMin * MIN;
export function clock(ms) {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
export function countdown(msLeft) {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/* ---------------- slips ---------------- */

// Minutes between the planned start and when the student actually started. Never negative.
export function slipMinutes(plannedMs, actualMs) {
  return Math.max(0, Math.round((actualMs - plannedMs) / MIN));
}
export const isOnTime = (slip) => slip <= ON_TIME_MIN;

/* ---------------- honest estimates ---------------- */

// How much longer (or shorter) a subject really takes than planned. 1.3 = 30% longer.
// Moves halfway toward each new observation, kept between 0.75 and 2.
export function updateFactor(oldFactor = 1, estimatedMin, actualMin) {
  if (!(estimatedMin > 0) || !(actualMin > 0)) return oldFactor;
  const observed = actualMin / estimatedMin;
  const next = oldFactor + (observed - oldFactor) * 0.5;
  return Math.round(Math.min(2, Math.max(0.75, next)) * 100) / 100;
}
export const honestMinutes = (estimateMin, factor = 1) => Math.round((estimateMin * factor) / 5) * 5 || 5;

/* ---------------- dynamic scheduling ---------------- */

// Places each task's study time into free slots before its deadline.
// Earliest deadline first. Tasks longer than MAX_BLOCK_MIN become several blocks.
// window: study hours per day, e.g. { startH: 15, startM: 30, endH: 22, endM: 0 }.
// busy: sessions already fixed (done, live, or committed) that new blocks must not overlap.
// maxPerDay caps study minutes per day (existing sessions included) so work spreads out
// instead of piling into one night.
export function schedule(tasks, { now, window, factors = {}, busy = [], days = 14, maxPerDay = 180 }) {
  const blocks = [];
  const unscheduled = [];
  const taken = busy.map((b) => [b.start, b.start + (b.plannedMin + BREAK_MIN) * MIN]);
  const load = {};
  for (const b of busy) load[dayKey(b.start)] = (load[dayKey(b.start)] || 0) + b.plannedMin;
  const free = (s, e) => taken.every(([a, b]) => e <= a || s >= b);
  const open = [...tasks].filter((t) => !t.done).sort((a, b) => a.due - b.due || a.title.localeCompare(b.title));

  for (const task of open) {
    let remaining = honestMinutes(task.estimateMin, factors[task.subject] ?? 1);
    let part = 1;
    for (let d = 0; d < days && remaining > 0; d++) {
      const day = addDays(now, d);
      let cursor = Math.max(roundUp(now), atTime(day, window.startH, window.startM));
      const end = Math.min(atTime(day, window.endH, window.endM), task.due);
      const key = dayKey(day);
      while (remaining > 0 && cursor < end) {
        const room = maxPerDay - (load[key] || 0);
        if (room < 15 && remaining > room) break; // day is full: continue tomorrow
        const len = Math.min(remaining, MAX_BLOCK_MIN, Math.max(room, 0) || remaining);
        const blockEnd = cursor + len * MIN;
        if (blockEnd > end) break;
        if (free(cursor, blockEnd)) {
          blocks.push({ taskId: task.id, title: task.title, subject: task.subject, start: cursor, plannedMin: len, part });
          taken.push([cursor, blockEnd + BREAK_MIN * MIN]);
          load[key] = (load[key] || 0) + len;
          remaining -= len;
          part++;
          cursor = blockEnd + BREAK_MIN * MIN;
        } else {
          cursor += 5 * MIN;
        }
      }
    }
    if (remaining > 0) unscheduled.push({ taskId: task.id, title: task.title, minutesShort: remaining });
  }
  blocks.sort((a, b) => a.start - b.start);
  return { blocks, unscheduled };
}

/* ---------------- escalation ladder ---------------- */

// Each time a student tries to quit, Sarge climbs one rung. Rung 4 locks quitting for 24 hours.
export const RUNGS = [
  null,
  { level: 1, key: "nudge", name: "Nudge" },
  { level: 2, key: "friction", name: "Friction" },
  { level: 3, key: "squad", name: "Squad alert" },
  { level: 4, key: "lockdown", name: "24-hour lockdown" },
];
export const LOCKDOWN_MS = 24 * 60 * MIN;
export function nextRung(level = 0) {
  return RUNGS[Math.min(4, level + 1)];
}
export const isLockedDown = (ladder, now) => Boolean(ladder?.lockdownUntil && now < ladder.lockdownUntil);

/* ---------------- slip report ---------------- */

// Weekly report from finished sessions: average start gap, on-time rate, minutes lost, top pulls.
export function weeklyReport(history, now) {
  const since = atTime(addDays(now, -6), 0);
  const week = history.filter((h) => h.plannedStart >= since && h.plannedStart <= now);
  const days = [];
  for (let d = 6; d >= 0; d--) {
    const day = addDays(now, -d);
    const key = dayKey(day);
    const list = week.filter((h) => dayKey(h.plannedStart) === key);
    const avg = list.length ? Math.round(list.reduce((s, h) => s + h.slipMin, 0) / list.length) : null;
    days.push({ key, label: new Date(day).toLocaleDateString("en-US", { weekday: "short" }), sessions: list.length, avgSlip: avg });
  }
  const total = week.length;
  const lost = week.reduce((s, h) => s + h.slipMin, 0);
  const onTime = week.filter((h) => isOnTime(h.slipMin)).length;
  const tags = {};
  for (const h of week) if (h.tag && h.slipMin > ON_TIME_MIN) tags[h.tag] = (tags[h.tag] || 0) + h.slipMin;
  return {
    sessions: total,
    avgStartGap: total ? Math.round(lost / total) : 0,
    onTimeRate: total ? Math.round((onTime / total) * 100) : 0,
    minutesLost: lost,
    topPulls: Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag, min]) => ({ tag, min })),
    days,
  };
}
