import { MIN, addDays, atTime, dayKey, roundUp, schedule, LOCKDOWN_MS } from "./core.js";

export const limits = {
  squadMaxMembers: { free: 3, pro: 12 },
  streakFreezesMax: { free: 1, pro: 2 },
  estimateHistoryDays: { free: 1, pro: Infinity },
};
export const offers = {
  hard: "Hard Mode keeps scheduled blocks running with a 24-hour switch-off delay.",
  unlock: "Use a typed sentence for an early exit from Hard Mode.",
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
  return [...groups].map(([tag, entries]) => ({
    tag, entries, multiplier: entries.reduce((sum, c) => sum + c.actualMin / c.estimatedMin, 0) / entries.length,
  }));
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
