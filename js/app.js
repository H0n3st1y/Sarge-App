import { drawCode, verifyPhoto } from "./unlock.js";
import * as Art from "./receipt.js";
import * as Study from "./study.js";
// Sarge app UI. Plain JS modules, no build step. Runs fully offline once installed.
import {
  MIN, ON_TIME_MIN, dayKey, atTime, addDays, clock, countdown, slipMinutes, isOnTime,
  updateFactor, honestMinutes, schedule, nextRung, isLockedDown, LOCKDOWN_MS, weeklyReport,
  FOCUS_PRESETS, BREAK_PRESET_MIN, fmtMinutes, focusStats, frameInterval, speedLabel, videoSeconds,
  flexScore, studyRanks,
} from "./core.js";
import { demoState } from "./demo.js";
import { TL, thumbnail, createPlayer, canExport, exportVideo } from "./timelapse.js";
import { saveFrames, loadFrames, deleteFrames, allIds, keepStorage } from "./store.js";

const KEY = "sarge.v1";
const PERSONAL_KEY = KEY + ".personal";
let personalPlan = null;
const TAGS = ["YouTube", "Phone", "Friends", "Games", "Other"];
const SUBJECT_ICON = { Calc: "∫", Bio: "B", Chem: "C", History: "H", English: "E", Spanish: "S", Physics: "P" };

const S = { state: null, tab: "today", sheet: null, sessionOpen: null, hold: null };
const newFocus = () => ({ log: [], active: null, prefs: { min: 50, subject: "Calc", camera: true, partner: null } });
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------------- state ---------------- */

// Demo mode runs on its own clock so the countdown always starts at 5:00 before 6:00 PM.
const now = () => (S.state?.clock ? S.state.clock.demo + (Date.now() - S.state.clock.real) : Date.now());

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) S.state = JSON.parse(raw);
    if (S.state?.mode === "demo") {
      const backup = localStorage.getItem(PERSONAL_KEY);
      if (backup) personalPlan = JSON.parse(backup);
    }
    if (S.state) {
      // Older saves (before the Focus tab) have no focus log or time-lapse list.
      Study.initialize(S.state);
      S.state.focus ||= newFocus();
      S.state.timelapses ||= [];
      if (S.state.squad) S.state.squad.posts ||= [];
    }
  } catch {
    S.state = null;
  }
}
function access() { return Study.entitlement(S.state); }
function requireFeature(key) {
  if (access().has(key)) return true;
  S.sheet = { kind: "upgrade", key };
  render();
  return false;
}

function save() {
  Study.initialize(S.state);
  Study.settleStreak(S.state, now());
  S.state.study.day = dayKey(now());
  try {
    localStorage.setItem(KEY, JSON.stringify(S.state));
    if (S.state.mode === "real") localStorage.removeItem(PERSONAL_KEY);
    return true;
  } catch {
    toast("Couldn't save on this device.");
  }
}
function startDemo() {
  if (S.state?.mode === "real") {
    if (S.state.sessions.some(s => s.status === "live")) return toast("Finish your session before trying the demo.");
    try {
      localStorage.setItem(PERSONAL_KEY, JSON.stringify(S.state));
      personalPlan = S.state;
    } catch {
      return toast("Couldn’t save your plan. Free up space before trying the demo.");
    }
  }
  // Jordan's story happens on a Tuesday, so the demo clock runs on this week's Tuesday at 5:55 PM:
  // Calc starts on its own in exactly 5 minutes.
  const day = new Date();
  day.setDate(day.getDate() + (2 - day.getDay()));
  const target = atTime(day.getTime(), 17, 55);
  stopFocusHard();
  const keepTL = S.state?.timelapses || []; // your own recordings survive a demo restart
  S.state = demoState(target);
  S.state.timelapses = keepTL;
  S.state.clock = { real: Date.now(), demo: target };
  S.tab = "today";
  S.sheet = null;
  S.sessionOpen = null;
  save();
  render();
}
function startReal(name, showTour) {
  stopFocusHard();
  const keepTL = S.state?.timelapses || [];
  S.state = {
    version: 1, mode: "real", profile: { name: name || "You" },
    window: { startH: 15, startM: 30, endH: 22, endM: 0 },
    tasks: [], sessions: [], history: [], factors: {}, commitment: null,
    ladder: { level: 0, lockdownUntil: null }, squad: null, clock: null,
    focus: newFocus(), timelapses: keepTL,
  };
  S.tab = "plan";
  S.sheet = showTour ? { kind: "tour", step: 0, origin: "plan" } : null;
  const saved = save();
  window.scrollTo(0, 0);
  render();
  if (saved && !showTour) toast(`Welcome, ${name}!`);
}

const isDemo = () => S.state?.mode === "demo";
const today = () => dayKey(now());
const sessionsOn = (key) => S.state.sessions.filter((s) => dayKey(s.start) === key).sort((a, b) => a.start - b.start);
const committedDay = (ms) => S.state.commitment && S.state.commitment.day === new Date(ms).toDateString();
const sessionEnd = (s) => (s.actualStart ?? s.start) + s.plannedMin * MIN;
const subjectIcon = (subj) => SUBJECT_ICON[subj] || (subj || "?").charAt(0);

/* ---------------- clock tick: auto-start, auto-finish ---------------- */

async function notifyRitual(key) {
  if (globalThis.Notification?.permission !== "granted") return;
  const title = key === "morning" ? "Sarge · Review your plan" : "Sarge · Your Slip Receipt is ready";
  try {
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker?.active) await worker.showNotification(title);
    else new Notification(title);
  } catch { /* The in-app reminder still works. */ }
}

function tick() {
  if (!S.state) return;
  const t = now();
  const prefs = S.state.study;
  let changed = prefs.day !== dayKey(t);
  prefs.day = dayKey(t);
  if (prefs.offAt && t >= prefs.offAt) {
    prefs.offAt = null;
    prefs.hard = false;
    changed = true;
  }
  for (const s of S.state.sessions) {
    if (s.status === "upcoming" && t >= s.start) {
      // The session starts on its own. No button to dodge: it opens and the slip clock runs.
      s.status = "live";
      s.hard = Study.hardEnabled(S.state, t);
      changed = true;
      S.sessionOpen = s.id;
      S.sheet = null;
    }
    if (s.status === "live") {
      if (!s.actualStart && t >= s.start + Math.min(s.plannedMin, S.state.study.missMin) * MIN) {
        s.status = "skipped";
        if (S.sessionOpen === s.id) S.sessionOpen = null;
        const moved = Study.moveMissed(S.state, s, t);
        if (moved) toast(`Moved ${s.subject} to ${dayKey(moved) === today() ? "" : dayKey(moved) + " "}${clock(moved)}`);
        else if (access().has("auto")) toast("Missed block. No open slot before the deadline.");
        s.slipMin = s.plannedMin;
        if (TL.owner === s.id) TL.stop(); // never checked in: nothing worth keeping
        S.state.history.push({ plannedStart: s.start, slipMin: s.plannedMin, subject: s.subject, tag: "Skipped" });
        changed = true;
      } else if (s.actualStart && t >= sessionEnd(s)) {
        finishSession(s, sessionEnd(s), true);
        changed = true;
      }
    }
  }
  const fa = S.state.focus.active;
  if (fa?.phase === "focus" && fa.plannedMin && focusElapsed(fa) >= fa.plannedMin * MIN) {
    completeFocus(true);
    changed = true;
  } else if (fa?.phase === "break" && t >= fa.breakUntil) {
    S.state.focus.active = null;
    chime();
    toast("Break's over. Next block when you're ready.");
    changed = true;
  }
  const L = S.state.ladder;
  if (L.lockdownUntil && t >= L.lockdownUntil) {
    L.lockdownUntil = null;
    L.level = 0;
    changed = true;
  } else if (L.level && !L.lockdownUntil && L.lastBailAt && t - L.lastBailAt > LOCKDOWN_MS) {
    L.level = 0;
    changed = true;
  }
  const due = Study.dueRitual(S.state.study, t);
  if (due && !S.sessionOpen && !S.sheet && !fa) {
    S.state.study.seen[due] = dayKey(t);
    S.sheet = due;
    notifyRitual(due);
    changed = true;
  }
  if (changed) {
    save();
    render();
  } else updateLive();
}

function updateLive() {
  const t = now();
  document.querySelectorAll("[data-expires]").forEach(el => {
    if (Number(el.dataset.expires) <= t) el.remove();
  });
  document.querySelectorAll("[data-until]").forEach((el) => (el.textContent = countdown(Number(el.dataset.until) - t)));
  document.querySelectorAll("[data-since]").forEach((el) => (el.textContent = `${countdown(t - Number(el.dataset.since))} late`));
  document.querySelectorAll("[data-clock]").forEach((el) => (el.textContent = clock(t)));
  const open = $('[data-act="open-site"]');
  if (open) open.disabled = t < S.state.sessions.find(s => s.id === open.dataset.id)?.pause?.until;
  const ring = $("[data-ring]");
  if (ring) {
    const s = S.state.sessions.find((x) => x.id === S.sessionOpen);
    if (s?.actualStart) {
      const p = Math.min(1, (t - s.actualStart) / (s.plannedMin * MIN));
      ring.style.setProperty("--p", p.toFixed(4));
    }
  }
  const fa = S.state.focus?.active;
  if (fa?.phase === "focus") {
    const el = focusElapsed(fa);
    document.querySelectorAll("[data-f-elapsed]").forEach((x) => (x.textContent = countdown(el)));
    document.querySelectorAll("[data-f-left]").forEach((x) => (x.textContent = countdown(fa.plannedMin * MIN - el)));
    const fr = $("[data-f-ring]");
    if (fr && fa.plannedMin) fr.style.setProperty("--p", Math.min(1, el / (fa.plannedMin * MIN)).toFixed(4));
  }
  document.querySelectorAll("[data-frames]").forEach((x) => (x.textContent = `${TL.frames.length} frames · ${speedLabel(TL.interval)}`));
}

function requestOutcome(s, actualMin) {
  s.pending = { taskTag: s.goal || s.title || s.subject, estimatedMin: s.estimate || s.originalMin || s.plannedMin, actualMin, date: s.actualEnd };
  S.sheet = { kind: "outcome", id: s.id };
}

function finishSession(s, t, auto) {
  Study.squadNetwork.end(s, t);
  s.status = "done";
  s.actualEnd = t;
  const actual = Math.max(1, Math.round((t - s.actualStart) / MIN));
  const planned = s.estimate || s.originalMin || s.plannedMin;
  requestOutcome(s, actual);
  const before = S.state.factors[s.subject] ?? 1;
  S.state.factors[s.subject] = updateFactor(before, planned, actual);
  // Planned sessions count toward focus time too.
  const entry = { id: `f-${Math.random().toString(36).slice(2, 9)}`, start: s.actualStart, end: t, focusMin: actual, subject: s.subject, title: s.title, sessionId: s.id, plannedMin: planned, completed: true, timelapseId: null };
  S.state.focus.log.push(entry);
  if (TL.owner === s.id) finishRecording({ subject: s.subject, title: s.title, plannedMin: s.plannedMin, focusMin: actual }).then((id) => {
    if (!id) return;
    entry.timelapseId = id;
    save();
    toast("Time-lapse saved. It's in Focus.");
  });
  if (S.sessionOpen === s.id) S.sessionOpen = null;
  toast(auto ? `${s.subject} done. Nice.` : `${s.subject} done in ${actual} min.`);
}

/* ---------------- rendering ---------------- */

const TABS = [
  ["today", "Today", '<path d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M3 10h18"/>'],
  ["focus", "Focus", '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5M12 2v3"/>'],
  ["plan", "Plan", '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>'],
  ["report", "Slip Report", '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>'],
  ["squad", "Squad", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.4 0 4 1.5 4.5 4"/>'],
];
const svg = (paths, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const LOGO = `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="11"><path d="M14 33 50 12l36 21" stroke="#487f5a"/><path d="M14 60 50 39l36 21" stroke="#82a07f"/><path d="M14 87 50 66l36 21" stroke="#bacdb8"/></g></svg>`;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const settle = "cubic-bezier(.2,.8,.2,1)";

function updateSheet(markup) {
  const root = $("#sheet");
  const panel = $(".sheet", root);
  $("#app").inert = Boolean(markup);
  if (!markup && panel && !reducedMotion.matches) {
    if (root.inert) return;
    root.inert = true;
    $(".scrim", root).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
    const slide = panel.animate([{ transform: getComputedStyle(panel).transform }, { transform: "translateY(100%)" }],
      { duration: 200, easing: "ease-in", fill: "forwards" });
    slide.onfinish = () => {
      // A new sheet may have opened during dismissal.
      if (root.contains(panel)) root.replaceChildren();
    };
    return;
  }
  root.classList.toggle("replacing", Boolean(panel && !root.inert && markup));
  root.inert = false;
  root.innerHTML = markup;
  const dialog = $(".tour", root)?.closest(".sheet");
  if (dialog) {
    dialog.tabIndex = -1;
    dialog.focus({ preventScroll: true });
  }
}

function animateNavigation(previous, fromWelcome) {
  if (reducedMotion.matches || (!previous && !fromWelcome)) return;
  const delta = TABS.findIndex(([key]) => key === S.tab) - TABS.findIndex(([key]) => key === previous);
  if (!delta && !fromWelcome) return;
  const timing = { duration: 310, easing: settle };
  $(".screen").animate([
    { opacity: 0, transform: fromWelcome ? "translateY(16px)" : `translateX(${Math.sign(delta) * 20}px)` },
    { opacity: 1, transform: "none" }
  ], timing);
  if (!fromWelcome) {
    $(".tab-indicator").animate([{ transform: `translateX(${-delta * 100}%)` }, { transform: "none" }], timing);
  }
}

function render() {
  const app = $("#app");
  const previous = $(".tab.on")?.dataset.tab;
  const fromWelcome = Boolean($(".welcome"));
  if (!S.state) {
    if (!fromWelcome) app.innerHTML = welcome();
    updateSheet(S.sheet === "name" ? sheetWrap("Create a local account", nameSheet()) : "");
    return;
  }
  const views = { today: todayView, focus: focusView, plan: planView, report: reportView, squad: squadView };
  app.innerHTML = `
    <header class="top">
      <div class="brand">${LOGO}<span>Sarge</span></div>
      ${isDemo() ? `<button class="demo-pill" data-sheet="settings">Demo · ${esc(S.state.profile.name)}</button>` : ""}
      <button class="icon-btn" data-sheet="settings" aria-label="Settings">${svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>')}</button>
    </header>
    <main class="screen">${views[S.tab]()}</main>
    <nav class="tabbar" aria-label="Sarge">
      ${TABS.map(([k, label, p]) => `<button class="tab ${S.tab === k ? "on" : ""}" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ""}>${S.tab === k ? '<span class="tab-indicator" aria-hidden="true"></span>' : ""}${svg(p)}<span>${label}</span></button>`).join("")}
    </nav>`;
  const s = S.state.sessions.find((x) => x.id === S.sessionOpen && x.status === "live");
  $("#session").innerHTML = s ? sessionView(s) : "";
  const fa = S.state.focus.active;
  $("#focus").innerHTML = fa ? focusScreen(fa) : "";
  document.body.classList.toggle("in-session", Boolean(s || fa));
  updateSheet(S.sheet ? renderSheet() : "");
  document.querySelectorAll("[data-bear]").forEach(canvas =>
    Art.bear(canvas.getContext("2d"), 0, 0, 6, canvas.dataset.bear, selected("outfit")));
  const qr = $("#exit-code");
  if (qr) drawCode(qr, S.state.study.token).then(() => {
    if (qr.isConnected) $("#save-code").href = qr.toDataURL();
  }).catch(() => toast("Couldn’t load the code. Try again online."));
  const card = $("#receipt");
  if (card) Art.draw(card, Study.daily(S.state, now()), selected("outfit"), selected("design"));
  animateNavigation(previous, fromWelcome);
  TL.attach($("[data-cam-slot]"));
  mountPlayer();
  updateLive();
}

function welcome() {
  return `<main class="welcome">
    <div class="brand">${LOGO} Sarge</div>
    <div class="intro">
      <h1>Study on schedule.</h1>
      <p class="tagline">Set your deadlines. Sarge plans your study time and starts each session.</p>
    </div>
    <section class="sample">
      <div class="hero upcoming">
        <div class="hero-kicker">Sample session · 6:00 PM</div>
        <h2>Calculus</h2>
        <div class="hero-big"><span>05:00</span><small>until auto-start</small></div>
      </div>
    </section>
    <div class="stack">
      <button class="btn primary big" data-sheet="name">Create account</button>
      <button class="btn big" data-act="demo">Try Jordan’s demo</button>
      <p class="fine">Works offline. Your plan stays on this device.</p>
    </div>
  </main>`;
}

/* ---------- Today ---------- */

function statusPill(s) {
  if (s.status === "done") return isOnTime(s.slipMin) ? `<span class="pill good">On time</span>` : `<span class="pill warn">${s.slipMin} min slip</span>`;
  if (s.status === "skipped") return `<span class="pill bad">${s.movedTo ? "Moved" : "Missed"}</span>`;
  if (s.group?.status === "failed") return `<span class="pill bad">Failed</span>`;
  if (s.status === "quit") return `<span class="pill bad">Quit</span>`;
  if (s.status === "live") return s.actualStart ? `<span class="pill live">In session</span>` : `<span class="pill bad"><span data-since="${s.start}"></span></span>`;
  return `<span class="pill soft">Starts <b data-until="${s.start}"></b></span>`;
}

const crown = svg('<path d="M3 6l5 4 4-7 4 7 5-4-2 11H5zM6 21h12"/>', "i crown");

function rankLink(t) {
  const minutes = flexScore(S.state.focus.log, t).totalMin;
  const me = S.state.squad && studyRanks(S.state.squad, minutes).find(m => m.you);
  if (!me) return `<button class="link rank-link" data-tab="focus" aria-label="Focus time in the last seven days">FLEX · ${fmtMinutes(minutes)}</button>`;
  return `<button class="link rank-link" data-tab="squad" aria-label="Your FLEX rank is ${me.rank}. View Squad">
    ${me.top ? crown : ""} FLEX #${me.rank} <span aria-hidden="true">›</span></button>`;
}

function squadInvite(t) {
  const post = S.state.squad?.posts?.find(p => p.type === "pairup" && !p.response &&
    p.who !== S.state.profile.name && p.at <= t && p.data.startAt > t && dayKey(p.data.startAt) === today());
  if (!post) return "";
  const { subject, startAt, min } = post.data;
  return `<aside class="invite" data-expires="${startAt}">
    <span class="avatar">${esc(post.who[0])}</span>
    <div><strong>${esc(post.who)} invited you</strong><small>${esc(subject)} · ${clock(startAt)} · ${min} min</small></div>
    <button class="btn primary small" data-act="pair-join" data-id="${esc(post.id)}">Join</button>
    <button class="icon-btn" aria-label="Dismiss invite" data-act="invite-dismiss" data-id="${esc(post.id)}">×</button>
  </aside>`;
}

function selected(key) {
  return access().has(key) ? S.state.study[key] : null;
}

function studySummary(t) {
  const { mood } = Study.daily(S.state, t);
  const streak = S.state.study.streak || { days: 0, bank: 0 };
  return `<div class="study-summary">
    <button class="bear-button" data-sheet="wardrobe" aria-label="${mood} bear, choose outfit"><canvas data-bear="${mood}" width="120" height="120"></canvas></button>
    <div><b>${Study.encouragement[mood]}</b><small>${streak.days}-day streak</small></div>
    <button class="link" data-sheet="freezes">${streak.bank}/${access().limit("streakFreezesMax")} ${access().limit("streakFreezesMax") === 1 ? "freeze" : "freezes"}</button>
  </div>`;
}

function todayView() {
  const t = now();
  const list = sessionsOn(today());
  const live = list.find((s) => s.status === "live");
  const next = live || list.find((s) => s.status === "upcoming");
  const locked = committedDay(t);
  const bio = S.state.factors.Bio;
  const hint = Object.entries(S.state.factors).filter(([, f]) => f >= 1.15).sort((a, b) => b[1] - a[1])[0];
  const d = new Date(t);
  return `
    <p class="eyebrow">${d.toLocaleDateString("en-US", isDemo() ? { weekday: "long" } : { weekday: "long", month: "short", day: "numeric" })} · <span data-clock></span></p>
    <div class="today-heading"><h1>Today</h1>${rankLink(t)}</div>
    ${studySummary(t)}
    ${squadInvite(t)}
    ${!access().has("auto") && list.some(s => s.status === "skipped" && !s.movedTo) ? '<button class="link" data-act="auto-info">Move missed blocks with Auto-Replan · Pro</button>' : ""}
    ${!list.length ? `<section class="hero done"><h2>No sessions today</h2><p>Add an assignment to schedule study time around your deadlines.</p><button class="btn primary wide" data-tab="plan">Plan your week</button><button class="btn wide" data-tab="focus">Start a focus block</button></section>` : ""}
    ${list.length ? `<div class="agenda"><div>
    ${next ? heroCard(next) : `<section class="hero done"><div class="hero-kicker">Schedule clear</div><h2>Nothing left today.</h2><p>Your evening is free. Want extra reps?</p><button class="btn wide" data-tab="focus">Start a focus block</button></section>`}
    ${locked ? `<div class="commit-strip">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}<span>Plan locked · Signed ${esc(signedLabel())}</span></div>` : ""}
    </div><div>
    <div class="section-head"><h2>Today's plan</h2><span>${list.filter((s) => s.status === "done").length} of ${list.length} done</span></div>
    <ul class="plan">${list.map((s) => `
      <li class="row ${s.status}" ${s.status === "live" ? `data-open="${s.id}"` : ""}>
        <time>${clock(s.start).replace(" ", "<small>")}</small></time>
        <span class="subj">${esc(subjectIcon(s.subject))}</span>
        <div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin}&nbsp;min</span></div>
        ${statusPill(s)}
      </li>`).join("")}</ul></div></div>` : ""}
    <div class="ritual-links"><button class="link" data-sheet="morning">Morning plan</button><button class="link" data-sheet="shutdown">Shutdown</button></div>
    ${hint ? `<div class="tip"><b>Honest Estimates</b><span>${esc(hint[0])} takes about ${Math.round((hint[1] - 1) * 100)}% longer than estimated. ${hint[0] === "Bio" && bio ? `Sarge sets aside ${honestMinutes(50, bio)} minutes for a 50-minute chapter.` : "Sarge adds that time to your plan."}</span></div>` : ""}`;
}

function heroCard(s) {
  if (s.status === "live" && !s.actualStart) {
    return `<section class="hero alert" data-open="${s.id}">
      <div class="hero-kicker">${esc(s.subject)} started on its own at ${clock(s.start)}</div>
      <h2>You're <span data-since="${s.start}"></span></h2>
      <p>The slip clock is running.</p>
      <button class="btn primary big" data-act="checkin" data-id="${s.id}">I'm on it</button>
    </section>`;
  }
  if (s.status === "live") {
    return `<section class="hero live" data-open="${s.id}">
      <div class="hero-kicker">In session</div>
      <h2>${esc(s.subject)}</h2><p>${esc(s.title)}</p>
      <div class="hero-big"><span data-until="${sessionEnd(s)}"></span><small>left</small></div>
      <button class="btn big" data-open="${s.id}">Open session</button>
    </section>`;
  }
  return `<section class="hero upcoming">
    <div class="hero-kicker">Next up · ${clock(s.start)}</div>
    <h2>${esc(s.subject)}</h2><p>${esc(s.title)} · ${s.plannedMin}&nbsp;min</p>
    <div class="hero-big"><span data-until="${s.start}"></span><small>until auto-start</small></div>
  </section>`;
}

function signedLabel() {
  const c = S.state.commitment;
  return `${new Date(c.signedAt).toLocaleDateString("en-US", { weekday: "long" })} ${clock(c.signedAt)} by ${c.signedBy}`;
}

/* ---------- Session (full screen) ---------- */

function pauseView(s) {
  const { app, until } = s.pause;
  return `<div class="session breathe">
    <p class="eyebrow">Pause · ${esc(app)}</p>
    <h1>You planned ${esc(s.subject)}, ${clock(s.start)} to ${clock(s.start + s.plannedMin * MIN)}</h1>
    <div class="breath" style="--duration:${S.state.study.pauseSec}s">${LOGO}</div>
    <p>One slow breath. <span data-until="${until}"></span></p>
    <button class="btn primary wide" data-act="resume-work" data-id="${s.id}">Back to work</button>
    ${s.hard ? unlockButton(s) : `<button class="btn wide" data-act="open-site" data-id="${s.id}" disabled>Open anyway</button>`}
  </div>`;
}

function sessionView(s) {
  if (s.pause) return pauseView(s);
  const t = now();
  const locked = isLockedDown(S.state.ladder, t);
  if (!s.actualStart) {
    return `<div class="session late">
      <p class="eyebrow">${esc(s.subject)} · started on its own at ${clock(s.start)}</p>
      <h1>${esc(s.title)}</h1>
      <div class="slip-clock"><span data-since="${s.start}"></span></div>
      <div class="goal">
        <label class="field">What will you finish?<input id="goal" maxlength="80" value="${esc(s.title)}"></label>
        <label class="field">Estimate in minutes (optional)<input id="estimate" type="number" min="1" max="1440" placeholder="${s.plannedMin}"></label>
      </div>
      <button class="btn primary big" data-act="checkin" data-id="${s.id}">I'm on it</button>
      ${quitButton(s, locked)}
    </div>`;
  }
  return `<div class="session">
    <p class="eyebrow">${esc(s.subject)} · ${isOnTime(s.slipMin) ? "started on time" : `started ${s.slipMin} min late`}</p>
    <h1>${esc(s.title)}</h1>
    ${TL.owner === s.id ? `${camCard()}<div class="cam-timer"><span data-until="${sessionEnd(s)}"></span><small>left of ${s.plannedMin}&nbsp;min</small></div>` : `<div class="ring" data-ring style="--p:0"><div class="ring-inner"><span data-until="${sessionEnd(s)}"></span><small>left of ${s.plannedMin}&nbsp;min</small></div></div>
    ${TL.supported() && !TL.active ? `<button class="btn tl-start" data-act="session-tl" data-id="${s.id}">${svg(CAM_ICON)} Record a time-lapse</button>` : ""}`}
    ${s.slipMin > ON_TIME_MIN && !s.tag ? `<div class="tags"><p>What pulled you away?</p><div class="chips">${TAGS.map((g) => `<button class="chip" data-act="tag" data-id="${s.id}" data-tag="${g}">${g}</button>`).join("")}</div></div>` : ""}
    ${groupControls(s)}
    <details class="distractions"><summary>Blocked sites in Sarge</summary>
      <p class="muted">Only links opened here trigger a pause.</p>
      ${Object.keys(Study.sites).map(app => `<button class="chip" data-act="pause-site" data-app="${app}" data-id="${s.id}">${app}</button>`).join("")}
    </details>
    <div class="session-actions">
      <button class="btn" data-act="extend" data-id="${s.id}">Need 10 more min</button>
      ${!s.hard ? `<button class="btn" data-act="finish" data-id="${s.id}">Done with the work</button>` : ""}
    </div>
    ${quitButton(s, locked)}
  </div>`;
}

function unlockButton(s) {
  return `<button class="link" data-act="unlock" data-id="${s.id}">Hard Mode · Request early exit</button>`;
}

function quitButton(s, locked) {
  if (s.hard) return unlockButton(s);
  if (locked) return `<p class="locked-note">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')} Lockdown: quitting is off until ${clock(S.state.ladder.lockdownUntil)} tomorrow.</p>`;
  return `<button class="quit" data-act="quit" data-id="${s.id}">Quit session</button>`;
}

/* ---------- Focus: timer + time-lapse ---------- */

const CAM_ICON = '<path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>';
const FLIP_ICON = '<path d="M4 9a8 8 0 0 1 14-3l2 2"/><path d="M20 4v4h-4"/><path d="M20 15a8 8 0 0 1-14 3l-2-2"/><path d="M4 20v-4h4"/>';
const PLAY_ICON = '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>';

const focusElapsed = (a) => a.accMs + (a.runningSince ? now() - a.runningSince : 0);
const tlById = (id) => S.state.timelapses.find((x) => x.id === id);

// Live camera card. The <video> element itself is moved in after render (TL.attach).
function camCard() {
  return `<div class="cam" data-cam-slot>
    <span class="rec"><i></i> REC <b data-frames></b></span>
    <button class="cam-flip" data-act="cam-flip" aria-label="Switch camera">${svg(FLIP_ICON)}</button>
  </div>`;
}

function focusView() {
  const t = now();
  const st = S.state.focus;
  const p = st.prefs;
  const f = focusStats(st.log, t);
  const subjects = [...new Set(["Calc", "Bio", "Chem", "History", "English", "Spanish", "Physics", ...S.state.tasks.map((k) => k.subject)])];
  const interval = frameInterval(p.min);
  const max = Math.max(60, ...f.days.map((d) => d.min));
  const camOk = TL.supported();
  return `
    <p class="eyebrow">Focus Timer</p>
    <h1>Focus</h1>
    <section class="focus-setup">
      <label class="field">What are you working on?<select id="focus-subject">${subjects.map((x) => `<option ${x === p.subject ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      <div class="seg" role="group" aria-label="Focus length">
        ${FOCUS_PRESETS.map((m) => `<button class="${p.min === m ? "on" : ""}" data-act="pref-min" data-min="${m}">${m}<small>min</small></button>`).join("")}
        <button class="${!p.min ? "on" : ""}" data-act="pref-min" data-min="0">Open<small>no limit</small></button>
      </div>
      <label class="field">What will you finish?<input id="focus-goal" maxlength="80" value="${esc(p.goal)}" placeholder="e.g. Chapter review"></label>
      <label class="field">Estimate in minutes (optional)<input id="focus-estimate" type="number" min="1" max="1440" value="${esc(p.estimate)}" placeholder="${p.min || "Open"}"></label>
      ${pairRow(p)}
      <button class="toggle-row" data-act="pref-cam" ${camOk ? "" : "disabled"} aria-pressed="${camOk && p.camera}">
        <span class="toggle-icon">${svg(CAM_ICON)}</span>
        <span class="toggle-text"><b>Time-lapse</b><span>${camOk
          ? p.min ? `A frame every ${interval}s. ${p.min} min becomes a ${videoSeconds(Math.round((p.min * 60) / interval))}s video.` : "Starts at 1 frame a second, then thins out. Always 15 to 30s of video."
          : "This browser can't use the camera."}</span></span>
        <span class="switch ${camOk && p.camera ? "on" : ""}"><i></i></span>
      </button>
      <button class="btn primary big" data-act="focus-start">Start ${p.min ? `${p.min} min` : "open"} focus${p.partner ? ` with ${esc(p.partner)}` : ""}</button>
    </section>

    <div class="tiles">
      <div><b>${fmtMinutes(f.todayMin)}</b><span>today</span></div>
      <div><b>${f.streak}<small> day${f.streak === 1 ? "" : "s"}</small></b><span>focus streak</span></div>
      <div><b>${fmtMinutes(f.weekMin)}</b><span>this week</span></div>
    </div>
    ${flexStrip()}
    <section class="panel">
      <h2>Focus minutes by day</h2>
      <div class="bars">${f.days.map((d) => `<div class="bar"><span class="bar-val">${d.min ? (d.min >= 60 ? `${Math.round(d.min / 6) / 10}h` : d.min) : "·"}</span><i style="height:${d.min ? Math.max(4, (d.min / max) * 100) : 2}%" class="${d.min ? "good" : "none"}"></i><span>${d.label}</span></div>`).join("")}</div>
    </section>
    ${f.bySubject.length ? `<section class="panel"><h2>Where the time went</h2><ul class="subj-split">${f.bySubject.map((x) => `<li><span class="subj">${esc(subjectIcon(x.subject))}</span><span class="who">${esc(x.subject)}</span><span class="split-bar"><i style="width:${Math.round((x.min / f.weekMin) * 100)}%"></i></span><b>${fmtMinutes(x.min)}</b></li>`).join("")}</ul></section>` : ""}
    ${isDemo() ? `<p class="muted center sample-line">Past focus minutes are Jordan's sample week.</p>` : ""}

    <div class="section-head"><h2>Time-lapses</h2><span>${S.state.timelapses.length || ""}</span></div>
    ${S.state.timelapses.length ? `<ul class="tl-grid">${S.state.timelapses.map((x) => `
      <li><button data-act="tl-open" data-id="${x.id}" aria-label="Play ${esc(x.subject)} time-lapse">
        <img src="${x.thumb}" alt="">
        <span class="tl-badge">${speedLabel(x.interval)}</span>
        <span class="tl-meta"><b>${esc(x.subject)}</b><span>${fmtMinutes(x.focusMin)} · ${new Date(x.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></span>
      </button></li>`).join("")}</ul>`
      : `<div class="empty"><p>Turn on Time-lapse and prop your phone up. Sarge films your desk, speeds it up, and stamps your focus time on it.</p></div>`}`;
}

function focusScreen(a) {
  if (a.phase === "break") {
    return `<div class="session focus-break">
      <p class="eyebrow">Break</p>
      <h1>Stand up. Drink water.</h1>
      <div class="ring" style="--p:0"><div class="ring-inner"><span data-until="${a.breakUntil}"></span><small>left of ${BREAK_PRESET_MIN} min</small></div></div>
      <p class="session-note">Sarge will chime when it's time to go again.</p>
      <button class="btn big" data-act="focus-close">End break</button>
    </div>`;
  }
  if (a.phase === "done") return focusDone(a);
  const paused = !a.runningSince;
  const big = a.plannedMin ? `<span data-f-left></span><small>left of ${a.plannedMin} min</small>` : `<span data-f-elapsed></span><small>focused so far</small>`;
  return `<div class="session focusing ${paused ? "paused" : ""}">
    <p class="eyebrow">Focus · ${esc(a.subject)}${a.partner ? ` · with ${esc(a.partner)}` : ""}</p>
    ${a.recording && TL.owner === "focus" ? `${camCard()}<div class="cam-timer">${big}</div>`
      : `<div class="ring" ${a.plannedMin ? "data-f-ring" : ""} style="--p:${a.plannedMin ? 0 : 1}"><div class="ring-inner">${big}</div></div>`}
    ${paused ? `<p class="pill warn">Paused</p>` : ""}
    ${a.away.count ? `<p class="away-note">Left Sarge ${a.away.count} time${a.away.count === 1 ? "" : "s"} · ${countdown(a.away.sec * 1000)} away</p>` : `<p class="session-note">Leaving Sarge gets logged.</p>`}
    <div class="session-actions">
      <button class="btn" data-act="${paused ? "focus-resume" : "focus-pause"}">${paused ? "Resume" : "Pause"}</button>
      <button class="btn primary" data-act="focus-finish">${a.plannedMin ? "Done early" : "Done"}</button>
    </div>
  </div>`;
}

function focusDone(a) {
  const mins = a.focusMin;
  const tl = a.timelapseId && tlById(a.timelapseId);
  return `<div class="session focus-done">
    <p class="eyebrow">${a.completed ? "Focus complete" : "Ended early"} · ${esc(a.subject)}</p>
    <h1>${mins ? fmtMinutes(mins) : "Under a minute"} of ${esc(a.subject)}</h1>
    ${a.outcome ? `<p>${esc(a.taskTag)} · ${a.outcome}</p>` : `<div>
      <h2>Did you finish?</h2><p>${esc(a.taskTag || a.subject)}</p>
      <div class="chips">${["Yes", "Partly", "No"].map(x => `<button class="chip" data-act="focus-outcome" data-value="${x}">${x}</button>`).join("")}</div>
    </div>`}
    ${a.partner ? `<p class="pair-line"><span class="duo"><span class="avatar">${esc(S.state.profile.name.charAt(0))}</span><span class="avatar">${esc(a.partner.charAt(0))}</span></span>Paired with ${esc(a.partner)}</p>` : ""}
    <div class="stats wide-stats">
      <div><b>${mins}</b><span>min focused</span></div>
      <div><b>${a.away.count}</b><span>times left</span></div>
      <div><b>${focusStats(S.state.focus.log, now()).streak}</b><span>day streak</span></div>
    </div>
    ${a.saving ? `<div class="tl-saving">Saving your time-lapse…</div>` : tl ? playerCard(tl) + exportArea(tl.id) : TL.supported() ? `<p class="session-note">Turn on Time-lapse next time and Sarge turns this block into a 30 second video.</p>` : ""}
    ${S.state.squad && mins ? `<button class="btn wide post-btn" data-act="post-open" data-type="${a.partner ? "paired" : "flex"}">${svg(POST_ICON)} ${a.partner ? `Post that you paired with ${esc(a.partner)}` : "Share with Squad"}</button>` : ""}
    <div class="session-actions">
      <button class="btn" data-act="focus-break">${BREAK_PRESET_MIN} min break</button>
      <button class="btn primary" data-act="focus-close">Done</button>
    </div>
  </div>`;
}

function playerCard(tl) {
  return `<div class="tl-player" style="aspect-ratio:${tl.w} / ${tl.h}">
    <canvas data-player="${tl.id}"></canvas>
    <button class="tl-play" aria-label="Play or pause">${svg(PLAY_ICON)}</button>
  </div>`;
}

/* ----- export (Save / Share the video file) ----- */

const EXPORTS = {}; // id -> { p } while working, { blob, url } when done, { error } on failure

function exportArea(id) {
  const x = EXPORTS[id];
  if (!canExport()) return `<p class="muted center">This browser can't make video files. The time-lapse still plays here.</p>`;
  if (!x) return `<div class="export" data-export="${id}"><button class="btn wide" data-act="tl-export" data-id="${id}">Make video file</button></div>`;
  if (x.error) return `<div class="export" data-export="${id}"><p class="muted">${esc(x.error)}</p><button class="btn wide" data-act="tl-export" data-id="${id}">Try again</button></div>`;
  if (!x.blob) return `<div class="export" data-export="${id}"><div class="progress"><i style="width:${Math.round(x.p * 100)}%"></i></div><p class="muted center">Making your video… keep Sarge open.</p></div>`;
  const tl = tlById(id);
  const ext = x.blob.type.includes("mp4") ? "mp4" : "webm";
  const name = `sarge-${(tl?.subject || "focus").toLowerCase()}-${dayKey(tl?.createdAt || Date.now())}.${ext}`;
  const file = new File([x.blob], name, { type: x.blob.type });
  const share = navigator.canShare?.({ files: [file] });
  return `<div class="export done" data-export="${id}">
    ${share ? `<button class="btn primary wide" data-act="tl-share" data-id="${id}">Share video</button>` : ""}
    <a class="btn wide" href="${x.url}" download="${name}">Save video</a>
  </div>`;
}

function refreshExport(id) {
  const el = $(`[data-export="${id}"]`);
  if (el) el.outerHTML = exportArea(id);
}

async function runExport(id) {
  const tl = tlById(id);
  if (!tl) return;
  EXPORTS[id] = { p: 0 };
  refreshExport(id);
  try {
    const rec = await recFor(id);
    let lastDraw = 0;
    const blob = await exportVideo(rec, tl, tl.focusMin, (p) => {
      EXPORTS[id].p = p;
      if (performance.now() - lastDraw > 250) {
        lastDraw = performance.now();
        const bar = $(`[data-export="${id}"] .progress i`);
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      }
    });
    EXPORTS[id] = { blob, url: URL.createObjectURL(blob) };
  } catch (err) {
    EXPORTS[id] = { error: err?.message || "Couldn't make the video." };
  }
  refreshExport(id);
}

async function shareExport(id) {
  const x = EXPORTS[id];
  const tl = tlById(id);
  if (!x?.blob) return;
  const ext = x.blob.type.includes("mp4") ? "mp4" : "webm";
  const file = new File([x.blob], `sarge-${(tl?.subject || "focus").toLowerCase()}.${ext}`, { type: x.blob.type });
  try {
    await navigator.share({ files: [file], title: "Focused with Sarge", text: `${tl ? fmtMinutes(tl.focusMin) : "Time"} of ${tl?.subject || "focus"}, sped up.` });
  } catch (err) {
    if (err?.name !== "AbortError") toast("Couldn't open sharing. Use Save video instead.");
  }
}

/* ----- player mounting ----- */

let PLAYER = null; // { id, canvas, api }
let REC = null; // { id, rec } last loaded frames, so replays don't hit IndexedDB again

async function recFor(id) {
  if (REC?.id === id) return REC.rec;
  const rec = await loadFrames(id);
  if (!rec) throw new Error("This time-lapse's frames are gone from this phone.");
  REC = { id, rec };
  return rec;
}

// After any render: bind a player to the visible <canvas data-player>, drop the old one.
function mountPlayer() {
  const canvas = $("canvas[data-player]");
  if (PLAYER && (!canvas || PLAYER.canvas !== canvas)) {
    PLAYER.api?.destroy();
    PLAYER = null;
  }
  if (!canvas || PLAYER) return;
  const id = canvas.dataset.player;
  const tl = tlById(id);
  PLAYER = { id, canvas, api: null };
  recFor(id).then((rec) => {
    if (PLAYER?.canvas !== canvas) return;
    PLAYER.api = createPlayer(canvas, rec, tl);
    PLAYER.api.play();
  }).catch((err) => {
    canvas.closest(".tl-player")?.classList.add("missing");
    toast(err.message);
  });
}

/* ----- recording ----- */

// Stops the camera and stores the frames. Returns the new time-lapse id, or null.
async function finishRecording(info) {
  const rec = TL.stop();
  keepAwake(needAwake());
  if (rec.frames.length < 8) {
    toast("Too short for a time-lapse. Nothing saved.");
    return null;
  }
  const id = `tl-${Date.now().toString(36)}`;
  try {
    const thumb = await thumbnail(rec.frames[Math.floor(rec.frames.length / 2)]);
    await saveFrames({ id, ...rec });
    S.state.timelapses.unshift({ id, createdAt: now(), subject: info.subject, title: info.title, plannedMin: info.plannedMin || 0, focusMin: info.focusMin, interval: rec.interval, frames: rec.frames.length, w: rec.w, h: rec.h, thumb });
    REC = { id, rec };
    keepStorage();
    save();
    return id;
  } catch {
    toast("Not enough space on this phone to save the time-lapse.");
    return null;
  }
}

async function startCamera(owner, plannedMin, getElapsed) {
  try {
    await TL.start({ interval: frameInterval(plannedMin), owner, getElapsed });
    return true;
  } catch {
    TL.stop();
    toast("Camera is off, so no time-lapse this time. Check Settings › Safari › Camera.");
    return false;
  }
}

/* ----- focus actions ----- */

async function focusStart() {
  const st = S.state;
  if (st.sessions.some((x) => x.status === "live")) return toast("A planned session is running. Finish that first.");
  if (st.focus.active) return render();
  unlockAudio();
  const p = st.focus.prefs;
  if (!$("#focus-estimate").reportValidity()) return;
  const a = {
    taskTag: $("#focus-goal").value.trim() || p.subject,
    estimatedMin: Number($("#focus-estimate").value) || p.min || null,
    id: `f-${Math.random().toString(36).slice(2, 9)}`,
    subject: p.subject, plannedMin: p.min, startedAt: now(), accMs: 0, runningSince: now(),
    phase: "focus", away: { count: 0, sec: 0, leftAt: null }, recording: false, partner: p.partner || null,
  };
  delete p.goal;
  delete p.estimate;
  st.focus.active = a;
  save();
  render();
  if (p.camera && TL.supported()) {
    a.recording = await startCamera("focus", p.min, () => (st.focus.active ? focusElapsed(st.focus.active) : 0));
    save();
    render();
  }
  keepAwake(true);
}

function focusPause(on) {
  const a = S.state.focus.active;
  if (!a || a.phase !== "focus") return;
  if (on && a.runningSince) {
    const segment = now() - a.runningSince;
    a.longestMs = Math.max(a.longestMs || 0, segment);
    a.accMs += segment;
    a.runningSince = null;
    TL.owner === "focus" && TL.pause();
  } else if (!on && !a.runningSince) {
    a.runningSince = now();
    TL.owner === "focus" && TL.resume();
  }
  save();
  render();
}

function completeFocus(completed) {
  const a = S.state.focus.active;
  if (!a || a.phase !== "focus") return;
  const t = now();
  if (a.runningSince) {
    const segment = t - a.runningSince;
    a.longestMs = Math.max(a.longestMs || 0, segment);
    a.accMs += segment;
  }
  if (a.plannedMin) a.accMs = Math.min(a.accMs, a.plannedMin * MIN);
  a.runningSince = null;
  a.phase = "done";
  a.completed = completed;
  a.endedAt = t;
  a.focusMin = Math.max(0, Math.round(a.accMs / MIN));
  if (a.focusMin >= 1) {
    S.state.focus.log.push({ id: a.id, start: a.startedAt, end: t, focusMin: a.focusMin, longestMin: Math.min(a.focusMin, Math.round((a.longestMs || 0) / MIN)), subject: a.subject, sessionId: null, plannedMin: a.plannedMin, completed, away: a.away.count, awaySec: a.away.sec, timelapseId: null, partner: a.partner || null });
  }
  if (completed) chime();
  if (TL.owner === "focus") {
    a.saving = true;
    finishRecording({ subject: a.subject, plannedMin: a.plannedMin, focusMin: a.focusMin }).then((id) => {
      a.saving = false;
      a.timelapseId = id;
      const e = S.state.focus.log.find((x) => x.id === a.id);
      if (e) e.timelapseId = id;
      save();
      if (S.state.focus.active === a) render();
    });
  }
  keepAwake(needAwake());
  save();
}

// Ends any focus block and camera without saving (used when the whole state is replaced).
function stopFocusHard() {
  if (TL.stream) TL.stop();
  if (S.state?.focus) S.state.focus.active = null;
  keepAwake(false);
}

/* ----- keep the screen on, chime, and log leaving the app ----- */

let wake = null;
const needAwake = () => Boolean(S.state?.focus?.active?.phase === "focus" || TL.active);
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) {
      wake = await navigator.wakeLock.request("screen");
      wake.addEventListener("release", () => (wake = null));
    } else if (!on && wake) {
      await wake.release();
      wake = null;
    }
  } catch {
    wake = null;
  }
}

let audio = null;
function unlockAudio() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch {
    audio = null;
  }
}
function chime() {
  navigator.vibrate?.(200);
  if (!audio) return;
  const t = audio.currentTime;
  [660, 880, 990].forEach((f, i) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = "sine";
    o.frequency.value = f;
    const at = t + i * 0.16;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
    o.connect(g).connect(audio.destination);
    o.start(at);
    o.stop(at + 0.65);
  });
}

document.addEventListener("visibilitychange", () => {
  const a = S.state?.focus?.active;
  if (document.hidden) {
    if (a?.phase === "focus" && a.runningSince) {
      a.away.leftAt = Date.now();
      save();
    }
    return;
  }
  if (a?.away?.leftAt) {
    const sec = Math.round((Date.now() - a.away.leftAt) / 1000);
    a.away.leftAt = null;
    if (sec >= 3) {
      a.away.count++;
      a.away.sec += sec;
      toast(`You left Sarge for ${countdown(sec * 1000)}. Logged.`);
    }
    save();
    render();
  }
  if (needAwake()) keepAwake(true);
});

/* ---------- Plan ---------- */

function planView() {
  const t = now();
  const upcoming = S.state.sessions.filter((s) => s.status === "upcoming" && s.start > t).sort((a, b) => a.start - b.start);
  const byDay = {};
  for (const s of upcoming) (byDay[dayKey(s.start)] ||= []).push(s);
  const tomorrow = addDays(t, 1);
  const tomorrowSigned = committedDay(tomorrow);
  const tasks = [...S.state.tasks].sort((a, b) => a.done - b.done || a.due - b.due);
  return `
    <p class="eyebrow">Dynamic Scheduling</p>
    <h1>Plan</h1>
    <div class="section-head"><h2>Tasks</h2><button class="link" data-sheet="task">+ Add task</button></div>
    ${tasks.length ? `<ul class="cards">${tasks.map((k) => {
      const f = S.state.factors[k.subject] ?? 1;
      const honest = honestMinutes(k.estimateMin, f);
      return `<li class="task ${k.done ? "is-done" : ""}">
        <button class="check" data-act="toggle-task" data-id="${k.id}" aria-label="${k.done ? "Mark not done" : "Mark done"}">${k.done ? svg('<path d="M20 6 9 17l-5-5"/>') : ""}</button>
        <div class="row-main"><strong>${esc(k.title)}</strong><span>Due ${new Date(k.due).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${esc(k.subject)}</span></div>
        <div class="est">${honest !== k.estimateMin ? `<s>${k.estimateMin}</s>` : ""}<b>${honest}</b><small>min</small></div>
      </li>`;
    }).join("")}</ul>` : `<div class="empty"><p>Add what's due. Sarge finds the time and builds your plan.</p><button class="btn primary" data-sheet="task">Add your first task</button></div>`}
    <button class="btn wide" data-act="replan">${svg('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>')} Life changed? Re-plan</button>
    <section class="commit-card ${tomorrowSigned ? "signed" : ""}">
      <div class="commit-head">${svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>')}<div><b>Hard Commitment</b><span>Your motivated self signs. Your future self can't take it back.</span></div></div>
      ${tomorrowSigned ? `<p class="signed-line">Tomorrow is signed. Those sessions can't be moved or deleted.</p>` : `<button class="btn primary wide" data-sheet="commit">Sign tomorrow's plan</button>`}
    </section>
    <div class="section-head"><h2>Coming up</h2></div>
    ${Object.keys(byDay).length ? Object.values(byDay).map(list => `
      <h3 class="day">${new Date(list[0].start).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}${committedDay(list[0].start) ? ` <span class="pill soft">Signed</span>` : ""}</h3>
      <ul class="plan compact">${list.map((s) => `<li class="row"><time>${clock(s.start).replace(" ", "<small>")}</small></time><span class="subj">${esc(subjectIcon(s.subject))}</span><div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin}&nbsp;min</span></div></li>`).join("")}</ul>`).join("") : `<p class="muted">Nothing scheduled yet.</p>`}`;
}

/* ---------- Slip Report ---------- */

function reportView() {
  const r = weeklyReport(S.state.history, now());
  const max = Math.max(10, ...r.days.map((d) => d.avgSlip || 0));
  return `
    <p class="eyebrow">This week</p>
    <h1>Slip Report</h1>
    <div class="report-actions">
      <button class="btn wide" data-sheet="receipt">Today’s Slip Receipt</button>
      ${S.state.study.slips.length ? `<details class="panel"><summary>Distraction and exit slips</summary>
        ${S.state.study.slips.slice().reverse().map(x => `<p>${dayKey(x.timestamp)} · ${clock(x.timestamp)} · ${x.reason} ${esc(x.app)}</p>`).join("")}</details>` : ""}
      <button class="btn wide" data-sheet="estimates">Honest Estimates</button>
      ${S.state.sessions.filter(s => s.pending).map(s => `<button class="btn wide" data-act="review" data-id="${s.id}">Check in · ${esc(s.subject)}</button>`).join("")}
    </div>
    <section class="score">
      <div class="score-num">${r.avgStartGap}<small>min</small></div>
      <p>average start gap</p>
      <span class="pill ${r.avgStartGap <= 5 ? "good" : r.avgStartGap <= 10 ? "warn" : "bad"}">${r.avgStartGap <= 5 ? "Sharp" : r.avgStartGap <= 10 ? "Getting there" : "Slipping"}</span>
    </section>
    <div class="stats">
      <div><b>${r.onTimeRate}%</b><span>on time</span></div>
      <div><b>${r.sessions}</b><span>sessions</span></div>
      <div><b>${r.minutesLost}</b><span>min lost</span></div>
    </div>
    <section class="panel">
      <h2>Start gap by day</h2>
      <div class="bars">${r.days.map((d) => `<div class="bar"><span class="bar-val">${d.avgSlip ?? "·"}</span><i style="height:${d.avgSlip == null ? 2 : Math.max(4, (d.avgSlip / max) * 100)}%" class="${d.avgSlip == null ? "none" : d.avgSlip <= 2 ? "good" : d.avgSlip <= 8 ? "warn" : "bad"}"></i><span>${d.label}</span></div>`).join("")}</div>
    </section>
    ${r.topPulls.length ? `<section class="panel"><h2>What pulled you away</h2><ul class="pulls">${r.topPulls.map((p) => `<li><span>${esc(p.tag)}</span><b>${p.min} min</b></li>`).join("")}</ul></section>` : ""}
    <button class="btn primary wide" data-act="share">Share my score with my Squad</button>`;
}

/* ---------- Squad ---------- */

/* ---------- Pairing + flex posts ---------- */

const POST_ICON = '<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/>';
const POST_LABEL = { flex: "Flex", pairup: "Pair up", paired: "Paired" };

function ago(at) {
  const m = Math.max(0, Math.round((now() - at) / MIN));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.round(m / 60)}h`;
  return new Date(at).toLocaleDateString("en-US", { weekday: "short" });
}

// Focus setup: who are you pairing with? Solo and paired minutes count equally.
function pairRow(p) {
  const sq = S.state.squad;
  if (!sq) return "";
  const mates = sq.members.filter((m) => !m.you);
  return `<div class="pair-pick">
    <div class="pair-head"><b>Pair up</b><span>Solo and paired time count equally.</span></div>
    <div class="chips left">
      <button class="chip ${!p.partner ? "on" : ""}" data-act="pref-partner" data-name="">Solo</button>
      ${mates.map((m) => `<button class="chip ${p.partner === m.name ? "on" : ""}" data-act="pref-partner" data-name="${esc(m.name)}"><span class="avatar mini">${esc(m.name.charAt(0))}</span>${esc(m.name)}</button>`).join("")}
    </div>
  </div>`;
}

// Focus tab: this week's Flex score with the solo vs paired split.
function flexStrip() {
  const fx = flexScore(S.state.focus.log, now());
  if (!fx.totalMin) return "";
  return `<section class="flex-card">
    <div class="flex-top">
      <div><span class="eyebrow">Focus · last 7 days</span><div class="flex-num">${fmtMinutes(fx.totalMin)}</div></div>
      ${S.state.squad ? `<button class="btn small" data-act="post-open" data-type="flex">${svg(POST_ICON)} Share</button>` : ""}
    </div>
    <div class="split"><i style="width:${fx.pairShare}%"></i></div>
    <div class="split-legend"><span><b class="dot paired"></b>${fmtMinutes(fx.pairedMin)} paired</span><span><b class="dot solo"></b>${fmtMinutes(fx.soloMin)} solo</span></div>
  </section>`;
}

function postCard(post, preview = false) {
  const you = post.who === S.state.profile.name;
  const d = post.data;
  let body;
  if (post.type === "flex") {
    const share = d.weekMin ? Math.round((d.pairedMin / d.weekMin) * 100) : 0;
    body = `<div class="post-flex"><div class="flex-num">${fmtMinutes(d.weekMin)}<small>focused</small></div>
      <div class="split"><i style="width:${share}%"></i></div>
      <p>Last 7 days · <b>${fmtMinutes(d.pairedMin)} paired</b>${d.streak ? ` · ${d.streak}-day streak` : ""}</p></div>`;
  } else if (post.type === "pairup") {
    body = `<div class="post-pairup"><p class="post-big">Who's in? ${esc(d.subject)}, ${d.min} min.</p>
      <p>${clock(d.startAt)}${dayKey(d.startAt) !== today() ? ` ${new Date(d.startAt).toLocaleDateString("en-US", { weekday: "short" })}` : ""}</p>
      ${!you && !preview && d.startAt > now() ? `<button class="btn primary small" data-expires="${d.startAt}" data-act="pair-join" data-id="${post.id}">${post.response === "joined" ? "Open Focus" : "Pair with " + esc(post.who)}</button>` : ""}</div>`;
  } else {
    body = `<div class="post-paired"><span class="duo big"><span class="avatar">${esc(post.who.charAt(0))}</span><span class="avatar">${esc(d.partner.charAt(0))}</span></span>
      <div><p class="post-big">${esc(post.who)} + ${esc(d.partner)}</p><p>${d.min} min of ${esc(d.subject)} together</p></div></div>`;
  }
  return `<article class="post ${post.type} ${preview ? "preview" : ""}">
    <header><span class="avatar ${you ? "me" : ""}">${esc(post.who.charAt(0))}</span><b>${esc(post.who)}${you ? " (you)" : ""}</b><span class="pill ${post.type === "flex" ? "live" : post.type === "pairup" ? "warn" : "good"}">${POST_LABEL[post.type]}</span><time>${preview ? "preview" : ago(post.at)}</time></header>
    ${body}
  </article>`;
}

// Builds the post you'd send right now, for the composer preview and for posting.
function draftPost(type) {
  const t = now();
  const name = S.state.profile.name;
  const d = S.draft || {};
  if (type === "flex") {
    const fx = flexScore(S.state.focus.log, t);
    return { type, who: name, at: t, data: { weekMin: fx.totalMin, pairedMin: fx.pairedMin, score: fx.score, streak: focusStats(S.state.focus.log, t).streak } };
  }
  if (type === "paired") {
    const last = [...S.state.focus.log].reverse().find((f) => f.partner);
    return last ? { type, who: name, at: t, data: { partner: last.partner, subject: last.subject, min: last.focusMin } } : null;
  }
  return { type, who: name, at: t, data: { subject: d.subject || S.state.focus.prefs.subject, startAt: d.startAt || roundToHalfHour(t + 30 * MIN), min: d.min || 50 } };
}
const roundToHalfHour = (ms) => Math.ceil(ms / (30 * MIN)) * 30 * MIN;

function postSheet() {
  const type = S.postType || "flex";
  const hasPaired = S.state.focus.log.some((f) => f.partner);
  const post = draftPost(type);
  const t = now();
  const d = S.draft || {};
  const subjects = [...new Set(["Calc", "Bio", "Chem", "History", "English", "Spanish", "Physics", ...S.state.tasks.map((k) => k.subject)])];
  const times = Array.from({ length: 8 }, (_, i) => roundToHalfHour(t + 30 * MIN) + i * 30 * MIN);
  return `<div class="seg three" role="group" aria-label="Post type">
      <button class="${type === "flex" ? "on" : ""}" data-act="post-type" data-type="flex">Flex<small>your hours</small></button>
      <button class="${type === "pairup" ? "on" : ""}" data-act="post-type" data-type="pairup">Pair up<small>find a partner</small></button>
      <button class="${type === "paired" ? "on" : ""}" data-act="post-type" data-type="paired" ${hasPaired ? "" : "disabled"}>Paired<small>${hasPaired ? "we did it" : "pair first"}</small></button>
    </div>
    ${type === "pairup" ? `<div class="two">
      <label class="field">Subject<select id="pair-subject">${subjects.map((x) => `<option ${x === (d.subject || S.state.focus.prefs.subject) ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      <label class="field">When<select id="pair-time">${times.map((x) => `<option value="${x}" ${x === post.data.startAt ? "selected" : ""}>${clock(x)}</option>`).join("")}</select></label>
    </div>
    <div class="chips left pair-len">${FOCUS_PRESETS.map((m) => `<button class="chip ${post.data.min === m ? "on" : ""}" data-act="pair-len" data-min="${m}">${m} min</button>`).join("")}</div>` : ""}
    ${post ? postCard(post, true) : `<p class="muted">Pair up for a block first, then post it here.</p>`}
    <p class="muted">${S.state.squad?.sample ? "Sample squad: your post shows in the feed here, but nothing is sent." : "Posting requires an online squad."}</p>
    <button class="btn primary wide" data-act="post-send" ${post ? "" : "disabled"}>Post to Squad</button>`;
}

function sharedSummary() {
  const latest = S.state.sessions.filter(s => s.group).sort((a, b) => b.start - a.start)[0];
  const result = latest && Study.squadNetwork.result(latest, S.state.profile.name);
  return `<section class="panel">
    <h2>Shared blocks · Local demo</h2>
    <p class="muted">Invite sample members during a scheduled block. If anyone quits or opens a blocked site, the group fails together.</p>
    ${result ? `<p class="block-line">${esc(latest.subject)} · ${result.status}${result.actor ? " · Ended by " + esc(result.actor) : ""}</p><p>${latest.group.members.map(esc).join(", ")}</p>` : ""}
    <button class="link" data-act="squad-limit">${access().limit("squadMaxMembers")} members including you · Squad limits</button>
  </section>`;
}

function groupControls(s) {
  const names = s.group?.members || [S.state.profile.name];
  const candidates = [...new Set([...(S.state.squad?.members || []).map(m => m.name),
    "Maya", "Ethan", "Priya", "Ari", "Noah", "Lena", "Leo", "Alex", "Sam", "Jules", "Kai", "Remy"])]
    .filter(n => !names.includes(n));
  return `<details class="distractions" ${s.group ? "open" : ""}>
    <summary>Shared block · ${names.length}/${access().limit("squadMaxMembers")}</summary>
    <p class="muted">Local simulation. One person quitting or opening a blocked site ends the block for everyone.</p>
    <div class="chips">${candidates.slice(0, 3).map(name => `<button class="chip" data-act="join-group" data-id="${s.id}" data-name="${esc(name)}">+ ${esc(name)}</button>`).join("")}</div>
    ${names.length > 1 ? `<p>Joined · ${names.map(esc).join(", ")}</p>
      <button class="link" data-act="mock-break" data-id="${s.id}">Simulate ${esc(names[1])} quitting</button>` : ""}
  </details>`;
}

function squadView() {
  const sq = S.state.squad;
  if (!sq) {
    return `<p class="eyebrow">Squad</p><h1>Squad</h1>
      ${flexStrip()}
      ${sharedSummary()}
      <div class="empty"><p>Your study time stays on this device. Try Jordan’s demo in Settings to see squad invites and FLEX rankings.</p></div>`;
  }
  const t = now();
  const me = weeklyReport(S.state.history, t).avgStartGap;
  const fx = flexScore(S.state.focus.log, t);
  const members = sq.members.map((m) => (m.you ? { ...m, avgGap: me } : m)).sort((a, b) => a.avgGap - b.avgGap);
  const flexBoard = studyRanks(sq, fx.totalMin);
  const posts = [...(sq.posts || [])].sort((a, b) => b.at - a.at);
  return `
    <p class="eyebrow">Squad</p>
    <h1>Your Squad</h1>
    <div class="sample-note">Sample squad. Posts and invites stay on this device.</div>
    ${sharedSummary()}
    <div class="post-actions">
      <button class="btn primary" data-act="post-open" data-type="pairup">${svg('<circle cx="9" cy="8" r="3.5"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M19 3v4M17 5h4"/>')} Pair up</button>
      <button class="btn" data-act="post-open" data-type="flex">${svg(POST_ICON)} Flex</button>
    </div>
    <section class="panel">
      <h2>FLEX · Top Studier</h2>
      <p class="muted board-note">Most focus time in the last 7 days. Every minute counts equally.</p>
      <ol class="board">${flexBoard.map(m => `<li class="${m.you ? "you" : ""} ${m.top ? "champion" : ""}">
        <span class="rank">${m.rank}</span><span class="avatar">${esc(m.name.charAt(0))}</span>
        <span class="who">${esc(m.name)}${m.you ? " (you)" : ""}${m.top ? crown + "<small>Top Studier</small>" : ""}</span>
        <b>${fmtMinutes(m.minutes)}</b></li>`).join("")}</ol>
    </section>
    ${posts.length ? `<div class="posts">${posts.map((x) => postCard(x)).join("")}</div>` : ""}
    <section class="panel">
      <h2>Lowest start gap this week</h2>
      <ol class="board">${members.map((m, i) => `<li class="${m.you ? "you" : ""}"><span class="rank">${i + 1}</span><span class="avatar">${esc(m.name.charAt(0))}</span><span class="who">${esc(m.name)}${m.you ? " (you)" : ""}</span><span class="streak">${m.streak ? `${m.streak}-day streak` : ""}</span><b>${m.avgGap} min</b></li>`).join("")}</ol>
    </section>
    <section class="panel">
      <h2>Squad alerts</h2>
      <ul class="feed">${sq.feed.map((f) => `<li><span class="avatar">${esc(f.who.charAt(0))}</span><p><b>${esc(f.who)}</b> ${esc(f.text)}</p><time>${esc(f.ago)}</time></li>`).join("")}</ul>
    </section>
    <p class="muted center">When you bail on a session, rung 3 of the Escalation Ladder tells your Squad.</p>`;
}

/* ---------------- sheets ---------------- */

const sheetWrap = (title, body) => `<div class="scrim" data-act="close-sheet"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grabber"></div><h2>${esc(title)}</h2>${body}</section>`;

function receiptView() {
  const data = Study.daily(S.state, now());
  return `<canvas id="receipt" width="900" height="1080" role="img" aria-label="${data.finished} of ${data.planned} finished, ${data.slips} slips, longest focus ${data.longest} min, bear ${data.mood}"></canvas>
    <div class="chips">${Art.designs.map((v, i) => `<button class="chip ${(selected("design") || "Forest") === v ? "on" : ""}" data-act="design" data-value="${v}">${v}${i ? " · Pro" : ""}</button>`).join("")}</div>
    <button class="btn primary wide" data-act="receipt-share">Share or save PNG</button>`;
}

function renderSheet() {
  const sh = typeof S.sheet === "string" ? { kind: S.sheet } : S.sheet;
  if (sh.kind === "code") return sheetWrap("Hard Mode exit code", `
    <p>Print this code and put it in another room. During an early exit, take a photo of it instead of typing the sentence.</p>
    <canvas id="exit-code" aria-label="Your printable exit code"></canvas>
    <a class="btn wide" id="save-code" download="Sarge-exit.png">Save printable PNG</a>
    <button class="btn primary wide" data-act="close-sheet">Done</button>`);
  if (sh.kind === "unlock") {
    const s = S.state.sessions.find(x => x.id === sh.id);
    return sheetWrap("End this block early?", `<form id="unlock">
      <p>Type this sentence exactly. This exit counts as a slip.</p>
      <p class="panel">${esc(Study.phrase(s, sh.app))}</p>
      <label class="field">Your sentence<input name="phrase" autocomplete="off" autocorrect="off" required></label>
      <button class="btn wide">End block</button>
      ${S.state.study.token ? '<label class="field scan">Or scan your printed QR to end this block<input id="scan-code" type="file" accept="image/*" capture="environment"></label>' : ""}
      <button type="button" class="btn primary wide" data-act="close-sheet">Stay</button></form>`);
  }
  if (sh.kind === "morning") {
    const list = sessionsOn(today());
    return sheetWrap("Morning plan", `<p class="muted">${list.length ? "Check today’s study blocks." : "Add a task in Plan to schedule your first block."}</p>
      ${list.map(s => `<div class="block-line"><div class="morning-block"><b>${clock(s.start)}</b><span>${esc(s.title)}</span><small>${s.plannedMin}&nbsp;min</small></div>
        ${s.status === "upcoming" && !committedDay(s.start) ? `<details><summary>Edit time</summary>
          <form class="edit-block" data-id="${s.id}"><label class="field">Start time<input name="time" type="time" value="${hm(new Date(s.start).getHours(), new Date(s.start).getMinutes())}" required></label>
          <button class="btn">Move block</button></form></details>` : ""}</div>`).join("")}
      <button class="btn wide" data-act="draft">Draft my day · Pro</button>
      <p class="muted">Uses Sarge’s local scheduler to rebuild unsigned blocks in deadline order.</p>
      <button class="btn wide" data-tab="plan">Edit tasks and re-plan</button>
      <button class="btn primary wide" data-act="confirm-day">${S.state.study.confirmed === today() ? "Confirmed · Done" : "Confirm today’s plan"}</button>`);
  }
  if (sh.kind === "shutdown") {
    const next = sessionsOn(dayKey(addDays(now(), 1))).find(s => s.status === "upcoming");
    return sheetWrap("Shutdown", `<p>${next ? `Tomorrow · ${clock(next.start)} · ${esc(next.title)}` : "Tomorrow is open."}</p>${receiptView()}
      <button class="btn wide" data-act="close-sheet">Finish the day</button>`);
  }
  if (sh.kind === "receipt") return sheetWrap("Slip Receipt", receiptView());
  if (sh.kind === "wardrobe") return sheetWrap("Bear outfits", `<canvas class="bear-preview" data-bear="${Study.daily(S.state, now()).mood}" width="120" height="120"></canvas>
    ${["Classic", "Beanie", "Scarf", "Crown"].map((v, i) => `<button class="btn wide" data-act="outfit" data-value="${v}">${v}${i ? " · Pro" : ""}${(selected("outfit") || "Classic") === v ? " ✓" : ""}</button>`).join("")}
    <button class="btn primary wide" data-act="close-sheet">Done</button>`);
  if (sh.kind === "freezes") return sheetWrap("Streak freezes", `
    <p>Finish a planned block each day. Every seven study days in a streak earns a freeze. A missed day automatically uses one to protect your streak.</p>
    ${access().has("freezes") ? "<p>You can bank two freezes.</p>" : '<button class="btn wide" data-act="more-freezes">Second freeze · Pro</button>'}
    <button class="btn primary wide" data-act="close-sheet">Done</button>`);
  if (sh.kind === "outcome") {
    const block = S.state.sessions.find(s => s.id === sh.id);
    const c = block?.pending;
    return c ? sheetWrap("Did you finish?", `${block.group?.actor ? `<p class="block-line">Shared block failed · Ended by ${esc(block.group.actor)}</p>` : ""}<p>${esc(c.taskTag)} · ${c.actualMin} min</p>
      ${["Yes", "Partly", "No"].map(x => `<button class="btn wide" data-act="outcome" data-id="${sh.id}" data-value="${x}">${x}</button>`).join("")}`) : "";
  }
  if (sh.kind === "estimates") {
    const groups = Study.estimates(S.state, now(), sh.all);
    return sheetWrap("Honest Estimates", `<p class="muted">${sh.all ? "All days" : "Today"} · Estimate → actual</p>
      ${groups.map(g => `<section class="panel"><b>${esc(g.tag)} · ${g.multiplier === null ? "No estimate" : g.multiplier.toFixed(2) + "×"}</b>
        ${g.entries.map(c => `<p>${dayKey(c.date)} · ${c.estimatedMin ?? "—"} → ${c.actualMin} min · ${c.outcome}</p>`).join("")}</section>`).join("") || "<p>Finish a planned block and answer the check-in to see your estimates.</p>"}
      ${!sh.all ? '<button class="btn wide" data-act="history">All days · Pro</button>' : ""}
      <button class="btn primary wide" data-act="close-sheet">Done</button>`);
  }
  if (sh.kind === "upgrade") return sheetWrap("Sarge Pro · $6.99/month", `
    <p>${Study.offers[sh.key]}</p>
    <p class="muted">Preview only. Try Pro with the developer switch in Settings. No charges.</p>
    <button class="btn primary wide" data-act="close-sheet">Got it</button>`);
  if (sh.kind === "tour") return tourSheet(sh.step);
  if (sh.kind === "preferences") return sheetWrap("Study settings", preferences());
  if (sh.kind === "settings") return sheetWrap("Settings", settingsSheet());
  if (sh.kind === "name") return sheetWrap("Create a local account", nameSheet());
  if (sh.kind === "task") return sheetWrap("Add a task", taskSheet());
  if (sh.kind === "commit") return sheetWrap("Sign tomorrow's plan", commitSheet());
  if (sh.kind === "ladder") return sheetWrap(ladderTitle(sh.rung), ladderSheet(sh));
  if (sh.kind === "share") return sheetWrap("Share with your Squad", shareSheet());
  if (sh.kind === "tl") return tlSheet(sh.id);
  if (sh.kind === "post") return sheetWrap("Post to your Squad", postSheet());
  if (sh.kind === "focus-early") return sheetWrap("Sarge says finish it.", focusEarlySheet());
  return "";
}

function tlSheet(id) {
  const tl = tlById(id);
  if (!tl) return "";
  const when = new Date(tl.createdAt);
  return sheetWrap(`${tl.subject} time-lapse`, `${playerCard(tl)}
    <p class="muted tl-info">${tl.focusMin ? fmtMinutes(tl.focusMin) : "Under a minute"} of focus · ${when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} ${clock(tl.createdAt)} · ${videoSeconds(tl.frames)}s at ${speedLabel(tl.interval)}</p>
    ${exportArea(id)}
    <button class="btn ghost wide danger" data-act="tl-delete" data-id="${id}">Delete time-lapse</button>`);
}

function focusEarlySheet() {
  const a = S.state.focus.active;
  const left = a ? Math.max(1, Math.ceil((a.plannedMin * MIN - focusElapsed(a)) / MIN)) : 0;
  return `<p class="big-copy">${left} minute${left === 1 ? "" : "s"} left. You picked ${a?.plannedMin} for a reason.</p>
    <button class="btn primary wide" data-act="stay">Keep going</button>
    <button class="btn ghost wide" data-act="focus-end-now">End it now</button>`;
}

const tour = [
  ["plan", "Plan your first session", "Tap Add task and enter a deadline and a time estimate. Sarge fits study blocks around your other tasks."],
  ["today", "Know when to start", "Check Today for your next countdown. Keep Sarge open so the session can start, then tap I’m on it when you begin."],
  ["focus", "Study on your own time", "Pick a subject and a timer length, or choose Open. Camera recording is optional."],
  ["report", "See what slowed you down", "Slip Report compares planned and actual start times. Look for distractions that keep coming up."],
  ["squad", "Track your FLEX rank", "In the demo, tap your rank on Today to see the squad. The crown goes to whoever focused the longest over seven days. Solo and paired minutes count equally."],
];

function tourSheet(step) {
  const [tab, title, copy] = tour[step];
  const last = step === tour.length - 1;
  return sheetWrap(title, `<div class="tour">
    <div class="tour-step">${svg(TABS.find(([key]) => key === tab)[2])} ${step + 1} of ${tour.length}</div>
    <p>${esc(copy)}</p>
    <div class="tour-actions">
      <button class="link" data-act="tour-end">Skip tour</button>
      ${step ? '<button class="btn" data-act="tour-back">Back</button>' : ""}
      <button class="btn primary" data-act="${last ? "tour-end" : "tour-next"}">${last ? "Done" : "Next"}</button>
    </div>
  </div>`);
}

function nameSheet() {
  return `<form id="name-form">
    <p class="muted">Your name and plan are saved in this browser only. Clearing site data removes them.</p>
    ${S.state?.mode === "real" ? '<p class="reset-warning">Creating a new account replaces your current plan and study history.</p>' : ""}
    <label class="field">First name<input id="name-input" maxlength="30" autocomplete="given-name" placeholder="Your name" required></label>
    <label class="tour-opt"><input type="checkbox" id="show-tour" checked> Show me around</label>
    <button class="btn primary wide" type="submit">Create account</button>
    <button class="btn ghost wide" type="button" data-act="close-sheet">Cancel</button>
  </form>`;
}

// Shown in Settings so you can check on the iPhone, before going into airplane mode,
// that Sarge has saved itself for offline use.
function offlineStatus() {
  if (!("serviceWorker" in navigator)) return { ok: false, text: "This browser can't save Sarge for offline use." };
  if (navigator.serviceWorker.controller) return { ok: true, text: "Ready for airplane mode. Sarge is saved on this phone." };
  return { ok: false, text: "Not saved for offline yet. With internet on, close Sarge and open it again." };
}

const hm = (h, m) => [h, m].map(n => String(n).padStart(2, "0")).join(":");

function preferences() {
  const w = S.state.window;
  const p = S.state.study;
  return `<section class="panel"><h2>Hard Mode · Pro</h2>
    <p class="muted">Scheduled blocks require a typed sentence or a printed QR code to exit early. Switching off takes 24 hours and applies to future blocks.</p>
    ${Study.hardEnabled(S.state, now()) && p.offAt ? `<p>Turns off in <b data-until="${p.offAt}"></b></p>` :
      `<button type="button" class="btn wide" data-act="hard">${Study.hardEnabled(S.state, now()) ? "Start switch-off countdown" : "Turn on Hard Mode"}</button>`}
    <button class="btn wide" data-act="exit-code">Printable exit QR · Pro</button>
    </section><form id="preferences">
    <h2>Study hours</h2>
    <div class="two">
      <label class="field">From<input type="time" name="from" required value="${hm(w.startH, w.startM)}"></label>
      <label class="field">Until<input type="time" name="until" required value="${hm(w.endH, w.endM)}"></label>
    </div>
    <p class="muted">Applies to future scheduling. Existing blocks stay in place.</p>
    <label class="field">Morning plan<input type="time" name="morning" required value="${p.morning}"></label>
    <label class="field">Shutdown<input type="time" name="shutdown" required value="${p.shutdown}"></label>
    <label class="tour-opt"><input type="checkbox" name="reminders" ${p.reminders ? "checked" : ""}> Ritual reminders</label>
    <p class="muted">Keep Sarge open for reminders. System notifications need permission and browser support.</p>
    <label class="field">Breathing pause (seconds)<input name="pauseSec" type="number" min="1" max="60" value="${p.pauseSec}" required></label>
    <p class="muted">Pro automatically moves missed blocks to the next opening.</p>
    <label class="field">Mark missed after (minutes)<input name="missMin" type="number" min="1" max="50" value="${p.missMin}" required></label>
    <button class="btn primary wide">Save settings</button></form>`;
}

function settingsSheet() {
  const off = offlineStatus();
  return `<div class="offline ${off.ok ? "ok" : "no"}">${svg(off.ok ? '<path d="M20 6 9 17l-5-5"/>' : '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>')}<span>${off.text}</span></div>
    ${isDemo() ? `<p class="muted">You're in Jordan's demo. The clock runs from 5:55 PM so Calc starts on its own in 5 minutes.</p>
      <button class="btn primary wide" data-act="demo">Restart Jordan's demo</button>` : ""}
    <button class="btn wide" data-sheet="preferences">Study settings · ${access().tier}</button>
    <button class="btn wide" disabled>Stakes (coming soon, 18+)</button>
    <details><summary>Developer options</summary>
      <button class="btn wide" data-act="tier">Switch to ${access().tier === "free" ? "Pro" : "Free"} · no payment</button>
    </details>
    <button class="btn wide" data-act="tour-start">Take the tour</button>
    ${personalPlan ? `<button class="btn primary wide" data-act="return-plan">Return to ${esc(personalPlan.profile.name)}’s plan</button>`
      : `<button class="btn wide" data-sheet="name">${isDemo() ? "Leave demo and create account" : "Start over"}</button>`}
    ${!isDemo() ? `<button class="btn wide" data-act="demo">Try Jordan's demo</button>` : ""}
    <details class="whats-built"><summary>What works in this version</summary>
      <ul>
        <li>Plans, auto-starting sessions, the Slip Tracker, Honest Estimates, Hard Commitment and the Slip Report all run on this phone, offline.</li>
        <li>The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.</li>
        <li>The Squad is sample data. Real squads require online accounts.</li>
        <li>Sessions start when Sarge is open. Background reminders need the native app.</li>
      </ul></details>
    <button class="btn ghost wide" data-act="close-sheet">Close</button>`;
}

function taskSheet() {
  const tomorrow = new Date(addDays(now(), 1));
  const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  const subjects = [...new Set(["Calc", "Bio", "Chem", "History", "English", "Spanish", "Physics", ...S.state.tasks.map((t) => t.subject)])];
  return `<form id="task-form">
    <label class="field">What's due<input id="task-title" maxlength="60" placeholder="Bio chapter 9" required></label>
    <div class="two">
      <label class="field">Subject<select id="task-subject">${subjects.map((s) => `<option>${esc(s)}</option>`).join("")}</select></label>
      <label class="field">Your estimate<select id="task-min">${[15, 30, 45, 60, 90, 120, 180].map((m) => `<option value="${m}" ${m === 45 ? "selected" : ""}>${m} min</option>`).join("")}</select></label>
    </div>
    <label class="field">Due<input id="task-due" type="date" value="${iso}" required></label>
    <p class="muted">Sarge adjusts your estimate with Honest Estimates, then finds time before the deadline.</p>
    <button class="btn primary wide" type="submit">Add and plan it</button></form>`;
}

function commitSheet() {
  const t = now();
  const list = sessionsOn(dayKey(addDays(t, 1)));
  return `${list.length ? `<ul class="plan compact">${list.map((s) => `<li class="row"><time>${clock(s.start).replace(" ", "<small>")}</small></time><span class="subj">${esc(subjectIcon(s.subject))}</span><div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin}&nbsp;min</span></div></li>`).join("")}</ul>` : `<p class="muted">Tomorrow has no sessions yet. Add tasks and re-plan first.</p>`}
    <form id="commit-form">
      <p class="pledge">"I'll start every session on time tomorrow. No moving them, no deleting them."</p>
      <label class="field">Type your name to sign<input id="commit-name" maxlength="30" placeholder="${esc(S.state.profile.name)}" required></label>
      <button class="btn primary wide" type="submit" ${list.length ? "" : "disabled"}>Sign it</button>
    </form>`;
}

function ladderTitle(rung) {
  return { nudge: "Sarge says no.", friction: "Still want out?", squad: "Your Squad will know.", lockdown: "Lockdown." }[rung.key];
}

function ladderSheet({ rung, id }) {
  const s = S.state.sessions.find((x) => x.id === id);
  const left = s ? Math.max(0, Math.ceil((sessionEnd(s) - now()) / MIN)) : 0;
  const rungDots = `<div class="rungs">${["Nudge", "Friction", "Squad", "Lockdown"].map((n, i) => `<span class="${i + 1 <= rung.level ? "on" : ""}">${n}</span>`).join("")}</div>`;
  if (rung.key === "nudge") {
    return `${rungDots}<p class="big-copy">${committedDay(s.start) ? `You signed this plan on ${new Date(S.state.commitment.signedAt).toLocaleDateString("en-US", { weekday: "long" })}.` : "You planned this."} ${left} minutes left.</p>
      <button class="btn primary wide" data-act="stay">Keep going</button>
      <button class="btn ghost wide" data-act="climb" data-id="${id}">Quit anyway</button>`;
  }
  if (rung.key === "friction") {
    return `${rungDots}<p class="big-copy">Hold the button for 5 seconds to keep quitting. Pick what's pulling you away first.</p>
      <div class="chips">${TAGS.map((g) => `<button class="chip ${S.reason === g ? "on" : ""}" data-act="reason" data-tag="${g}">${g}</button>`).join("")}</div>
      <button class="btn primary wide" data-act="stay">Keep going</button>
      <button class="hold ${S.reason ? "" : "disabled"}" data-hold="${id}" ${S.reason ? "" : "disabled"}><i></i><span>${S.reason ? "Hold to quit" : "Pick a reason first"}</span></button>`;
  }
  if (rung.key === "squad") {
    const who = S.state.squad?.members.filter((m) => !m.you).map((m) => m.name).join(", ");
    return `${rungDots}<p class="big-copy">If you quit now, your Squad sees:</p>
      <div class="alert-preview"><b>${esc(S.state.profile.name)}</b> quit ${esc(s.subject)} ${Math.max(1, Math.round((now() - (s.actualStart || s.start)) / MIN))} min in.</div>
      <p class="muted">${who ? `Goes to ${esc(who)}.` : "Squads require online accounts."}${S.state.squad?.sample ? " Sample squad: nothing is actually sent." : ""}</p>
      <button class="btn primary wide" data-act="stay">Keep going</button>
      <button class="btn ghost wide" data-act="bail" data-id="${id}">Quit and tell my Squad</button>`;
  }
  return `${rungDots}<p class="big-copy">You've bailed already today. Quitting is locked for 24 hours, until ${clock(S.state.ladder.lockdownUntil)} tomorrow.</p>
    <button class="btn primary wide" data-act="stay">Back to work</button>`;
}

function shareSheet() {
  const r = weeklyReport(S.state.history, now());
  return `<div class="share-card">${LOGO}<b>${esc(S.state.profile.name)}'s week</b><div class="score-num">${r.avgStartGap}<small>min</small></div><span>average start gap · ${r.onTimeRate}% on time</span></div>
    <p class="muted">${S.state.squad?.sample ? "Sample squad: this shows how sharing works. Nothing is sent." : "Sharing requires an online squad."}</p>
    <button class="btn primary wide" data-act="close-sheet">Done</button>`;
}

/* ---------------- actions ---------------- */

function replan(quiet, scheduler = schedule) {
  const t = now();
  const st = S.state;
  const keep = (s) => s.status !== "upcoming" || s.start <= t || committedDay(s.start);
  const busy = st.sessions.filter(keep);
  const planned = {};
  for (const s of busy) if (s.taskId && s.status !== "skipped" && s.status !== "failed" && s.status !== "quit") planned[s.taskId] = (planned[s.taskId] || 0) + s.plannedMin;
  const tasks = st.tasks.filter((k) => !k.done).map((k) => {
    const left = honestMinutes(k.estimateMin, st.factors[k.subject] ?? 1) - (planned[k.id] || 0);
    return left > 0 ? { ...k, estimateMin: left / (st.factors[k.subject] ?? 1) } : null;
  }).filter(Boolean);
  st.study.confirmed = null;
  const { blocks, unscheduled } = scheduler(tasks, { now: t, window: st.window, factors: st.factors, busy });
  st.sessions = [
    ...busy,
    ...blocks.map((b) => ({ id: `s-${Math.random().toString(36).slice(2, 9)}`, taskId: b.taskId, title: b.title, subject: b.subject, start: b.start, plannedMin: b.plannedMin, status: "upcoming", actualStart: null, actualEnd: null, slipMin: null, tag: null, quitAttempts: 0 })),
  ];
  save();
  if (!quiet) toast(unscheduled.length ? `Couldn't fit ${unscheduled.map((u) => u.title).join(", ")} before the deadline.` : `Plan rebuilt: ${blocks.length} session${blocks.length === 1 ? "" : "s"}.`);
}

function quit(id) {
  const t = now();
  if (isLockedDown(S.state.ladder, t)) return toast("Lockdown is on. Quitting is off.");
  const rung = nextRung(S.state.ladder.level);
  if (rung.key === "lockdown") {
    S.state.ladder.level = 4;
    S.state.ladder.lockdownUntil = t + 24 * 60 * MIN;
    save();
  }
  S.reason = null;
  S.sheet = { kind: "ladder", rung, id };
  render();
}

function climb(id) {
  const L = S.state.ladder;
  L.level = Math.min(3, (L.level || 0) + 1);
  save();
  const rung = nextRung(L.level);
  if (rung.key === "lockdown") return bail(id);
  S.sheet = { kind: "ladder", rung, id };
  render();
}

function failGroup(s, actor) {
  const t = now();
  if (!Study.squadNetwork.end(s, t, actor)) return;
  s.status = "failed";
  s.actualEnd = t;
  if (TL.owner === s.id) TL.stop();
  S.sessionOpen = null;
  requestOutcome(s, Math.round((t - s.actualStart) / MIN));
  save();
  render();
}

function bail(id, unlockedApp) {
  const t = now();
  const s = S.state.sessions.find((x) => x.id === id);
  if (!s || s.status !== "live" || (s.hard && !unlockedApp)) return;
  Study.squadNetwork.end(s, t, S.state.profile.name);
  Study.logSlip(S.state, s, t, unlockedApp || s.subject, unlockedApp ? "Unlocked" : "Quit");
  s.status = "quit";
  s.actualEnd = t;
  if (TL.owner === s.id) TL.stop();
  if (s.actualStart == null) {
    s.slipMin = s.plannedMin;
    S.state.history.push({ plannedStart: s.start, slipMin: s.plannedMin, subject: s.subject, tag: S.reason || "Quit" });
  }
  S.state.ladder.level = 3;
  S.state.ladder.lastBailAt = t;
  if (S.state.squad) S.state.squad.feed.unshift({ who: S.state.profile.name, text: `quit ${s.subject} ${Math.max(1, Math.round((t - (s.actualStart || s.start)) / MIN))} min in.`, ago: "now" });
  S.sessionOpen = null;
  S.sheet = null;
  if (s.actualStart) requestOutcome(s, Math.round((t - s.actualStart) / MIN));
  save();
  render();
  toast(S.state.squad?.sample ? "Session quit. Your sample squad would see it." : "Session quit and logged.");
}

document.addEventListener("click", (e) => {
  if (e.target.closest(".tl-player")) return togglePlayer(); // tap the video to play or pause
  const el = e.target.closest("[data-act],[data-tab],[data-sheet],[data-open]");
  if (!el) return;
  const { act, id } = el.dataset;
  if (el.dataset.tab) {
    S.tab = el.dataset.tab;
    S.sheet = null;
    window.scrollTo(0, 0);
    return render();
  }
  if (el.dataset.sheet) {
    S.sheet = el.dataset.sheet;
    return render();
  }
  if (el.dataset.open && !act) {
    S.sessionOpen = el.dataset.open;
    return render();
  }
  const st = S.state;
  const s = st?.sessions.find((x) => x.id === id);
  switch (act) {
    case "draft":
      if (!requireFeature("draft")) return;
      if (committedDay(now())) return toast("Today’s signed plan is locked.");
      if (!st.tasks.some(k => !k.done)) return toast("Add a task in Plan first.");
      replan(false, Study.planner.draft);
      return render();
    case "confirm-day":
      st.study.confirmed = today();
      st.study.seen.morning = today();
      S.sheet = null;
      save();
      render();
      return toast("Plan confirmed.");
    case "receipt-share":
      return Art.share($("#receipt")).catch(() => toast("Couldn’t save the image. Try again."));
    case "design":
      if (el.dataset.value !== "Forest" && !requireFeature("design")) return;
      st.study.design = el.dataset.value;
      save();
      return render();
    case "outfit":
      if (el.dataset.value !== "Classic" && !requireFeature("outfit")) return;
      st.study.outfit = el.dataset.value;
      save();
      return render();
    case "more-freezes":
      return requireFeature("freezes");
    case "auto-info":
      return requireFeature("auto");
    case "hard":
      if (!requireFeature("hard")) return;
      Study.toggleHard(st, now());
      save();
      return render();
    case "exit-code":
      if (!requireFeature("unlock")) return;
      st.study.token ||= "SARGE-" + Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
      save();
      S.sheet = "code";
      return render();
    case "unlock":
      if (!s?.hard || !requireFeature("unlock")) return;
      S.sheet = { kind: "unlock", id, app: s.pause?.app || "a break" };
      return render();
    case "squad-limit":
      if (requireFeature("squad")) toast("Your squad can include 12 people.");
      return;
    case "join-group":
      if (!s?.actualStart || s.status !== "live") return;
      if (!Study.squadNetwork.join(st, s, el.dataset.name)) {
        if (requireFeature("squad")) toast("This squad is full.");
        return;
      }
      save();
      return render();
    case "mock-break":
      return failGroup(s, s.group.members[1]);
    case "pause-site":
      if (s?.status !== "live" || !Object.hasOwn(Study.sites, el.dataset.app)) return;
      s.pause = { app: el.dataset.app, until: now() + st.study.pauseSec * 1000 };
      save();
      return render();
    case "open-site":
      if (s?.hard || !s?.pause || s.status !== "live" || now() < s.pause.until) return;
      Study.logSlip(st, s, now(), s.pause.app, "Opened");
      window.open(Study.sites[s.pause.app], "_blank", "noopener,noreferrer");
      delete s.pause;
      if (s.group) return failGroup(s, st.profile.name);
      save();
      return render();
    case "resume-work":
      delete s.pause;
      save();
      return render();
    case "review":
      S.sheet = { kind: "outcome", id };
      return render();
    case "outcome":
      if (!s?.pending) return;
      st.study.checks.push({ ...s.pending, outcome: el.dataset.value });
      delete s.pending;
      S.sheet = null;
      save();
      return render();
    case "history":
      if (!requireFeature("history")) return;
      S.sheet = { kind: "estimates", all: true };
      return render();
    case "tier":
      st.entitlement.pro = !st.entitlement.pro;
      save();
      render();
      return toast(`Previewing ${access().tier}`);
    case "return-plan": {
      if (!personalPlan) return;
      stopFocusHard();
      personalPlan.timelapses = st.timelapses;
      S.state = personalPlan;
      personalPlan = null;
      S.tab = "today";
      S.sessionOpen = null;
      S.sheet = null;
      save();
      render();
      tick();
      return;
    }
    case "tour-start":
    case "tour-next":
    case "tour-back": {
      const origin = act === "tour-start" ? S.tab : S.sheet.origin;
      const step = act === "tour-start" ? 0 : S.sheet.step + (act === "tour-next" ? 1 : -1);
      S.sheet = { kind: "tour", step, origin };
      S.tab = tour[step][0];
      window.scrollTo(0, 0);
      return render();
    }
    case "demo":
      return startDemo();
    case "tour-end":
    case "close-sheet":
      if (S.sheet?.kind === "tour") S.tab = S.sheet.origin;
      S.sheet = null;
      return render();
    case "checkin": {
      if (!$("#goal")) {
        S.sessionOpen = id;
        return render();
      }
      if (!$("#estimate").reportValidity()) return;
      s.goal = $("#goal").value.trim() || s.title || s.subject;
      s.estimate = Number($("#estimate").value) || s.plannedMin;
      const t = now();
      s.actualStart = t;
      s.slipMin = slipMinutes(s.start, t);
      st.history.push({ plannedStart: s.start, slipMin: s.slipMin, subject: s.subject, tag: null });
      S.sessionOpen = s.id;
      save();
      render();
      return toast(isOnTime(s.slipMin) ? "On time. Logged." : `${s.slipMin} minute slip logged.`);
    }
    case "tag": {
      s.tag = el.dataset.tag;
      const h = [...st.history].reverse().find((x) => x.plannedStart === s.start);
      if (h) h.tag = s.tag;
      save();
      return render();
    }
    case "extend":
      s.originalMin ||= s.plannedMin;
      s.plannedMin += 10;
      save();
      render();
      return toast("10 more minutes. Sarge will plan this subject longer next time.");
    case "finish":
      if (s.hard || s.status !== "live") return;
      finishSession(s, now(), false);
      save();
      return render();
    case "quit":
      if (s.hard) return;
      return quit(id);
    case "climb":
      return climb(id);
    case "bail":
      return bail(id);
    case "stay":
      S.sheet = null;
      render();
      return toast("Good. Back to it.");
    case "reason":
      S.reason = el.dataset.tag;
      return render();
    case "toggle-task": {
      const k = st.tasks.find((x) => x.id === id);
      k.done = !k.done;
      if (k.done) st.sessions = st.sessions.filter((x) => !(x.taskId === k.id && x.status === "upcoming" && !committedDay(x.start)));
      save();
      render();
      return toast(k.done ? "Done. Its sessions are cleared." : "Back on the list. Re-plan to schedule it.");
    }
    case "replan":
      replan();
      return render();
    case "share":
      S.sheet = "share";
      return render();

    /* focus + time-lapse */
    case "pref-min":
      st.focus.prefs.min = Number(el.dataset.min);
      save();
      return render();
    case "pref-partner":
      st.focus.prefs.partner = el.dataset.name || null;
      save();
      return render();
    case "post-open":
      S.postType = el.dataset.type || "flex";
      S.draft = {};
      S.sheet = "post";
      return render();
    case "post-type":
      S.postType = el.dataset.type;
      return render();
    case "pair-len":
      S.draft = { ...S.draft, min: Number(el.dataset.min) };
      return render();
    case "post-send": {
      const post = draftPost(S.postType || "flex");
      if (!post || !st.squad) return;
      st.squad.posts ||= [];
      st.squad.posts.unshift({ id: `p-${Math.random().toString(36).slice(2, 9)}`, ...post });
      if (st.focus.active?.phase === "done") st.focus.active = null; // posting from the done screen wraps it up
      S.sheet = null;
      S.tab = "squad";
      save();
      render();
      window.scrollTo(0, 0);
      return toast(st.squad.sample ? "Posted to your sample squad. Nothing is sent." : "Posted.");
    }
    case "invite-dismiss":
    case "pair-join": {
      const post = st.squad?.posts.find((x) => x.id === id);
      if (!post || post.type !== "pairup" || post.data.startAt <= now()) return render();
      post.response = act === "invite-dismiss" ? "dismissed" : "joined";
      if (act === "invite-dismiss") {
        save();
        render();
        return toast("Invite hidden. You can still join from Squad.");
      }
      Object.assign(st.focus.prefs, { partner: post.who, subject: post.data.subject, min: post.data.min });
      S.tab = "focus";
      save();
      render();
      window.scrollTo(0, 0);
      return toast(`Focus set up with ${post.who}. Start at ${clock(post.data.startAt)}.`);
    }
    case "pref-cam":
      st.focus.prefs.camera = !st.focus.prefs.camera;
      save();
      return render();
    case "focus-start":
      return focusStart();
    case "focus-pause":
      return focusPause(true);
    case "focus-resume":
      return focusPause(false);
    case "focus-finish": {
      const a = st.focus.active;
      if (a?.plannedMin && focusElapsed(a) < a.plannedMin * MIN - 30000) {
        S.sheet = "focus-early";
        return render();
      }
      completeFocus(!a?.plannedMin || focusElapsed(a) >= a.plannedMin * MIN - 30000);
      return render();
    }
    case "focus-end-now":
      S.sheet = null;
      completeFocus(false);
      return render();
    case "focus-outcome": {
      const a = st.focus.active;
      if (a?.phase !== "done" || a.outcome) return;
      a.outcome = el.dataset.value;
      st.study.checks.push({ taskTag: a.taskTag || a.subject, estimatedMin: a.estimatedMin || null,
        actualMin: a.focusMin, outcome: a.outcome, date: a.endedAt || now() });
      save();
      return render();
    }
    case "focus-break":
      st.focus.active = { ...st.focus.active, phase: "break", breakUntil: now() + BREAK_PRESET_MIN * MIN };
      save();
      return render();
    case "focus-close":
      st.focus.active = null;
      save();
      return render();
    case "cam-flip":
      return TL.flip().then(() => TL.attach($("[data-cam-slot]"))).catch(() => toast("Couldn't switch cameras."));
    case "session-tl":
      unlockAudio();
      return startCamera(s.id, Math.max(1, Math.round((sessionEnd(s) - now()) / MIN)), () => now() - s.actualStart).then((ok) => {
        if (ok) keepAwake(true);
        render();
      });
    case "tl-open":
      S.sheet = { kind: "tl", id };
      return render();
    case "tl-export":
      return runExport(id);
    case "tl-share":
      return shareExport(id);
    case "tl-delete": {
      st.timelapses = st.timelapses.filter((x) => x.id !== id);
      for (const f of st.focus.log) if (f.timelapseId === id) f.timelapseId = null;
      if (EXPORTS[id]?.url) URL.revokeObjectURL(EXPORTS[id].url);
      delete EXPORTS[id];
      if (REC?.id === id) REC = null;
      deleteFrames(id).catch(() => {});
      S.sheet = null;
      save();
      render();
      return toast("Time-lapse deleted.");
    }
  }
});

function togglePlayer() {
  const api = PLAYER?.api;
  if (!api) return;
  if (api.playing) api.pause();
  else api.play();
}

document.addEventListener("input", e => {
  if (e.target.id === "focus-goal") S.state.focus.prefs.goal = e.target.value;
  if (e.target.id === "focus-estimate") S.state.focus.prefs.estimate = e.target.value;
});

document.addEventListener("change", async (e) => {
  if (e.target.id === "scan-code" && S.sheet?.kind === "unlock") {
    const sheet = S.sheet;
    if (!requireFeature("unlock")) return;
    const valid = await verifyPhoto(e.target.files[0], S.state.study.token).catch(() => false);
    if (S.sheet !== sheet) return;
    e.target.value = "";
    if (!valid) return toast("Code not recognized. Try a clearer photo or type the sentence.");
    return bail(sheet.id, sheet.app);
  }
  if (e.target.id === "pair-subject" || e.target.id === "pair-time") {
    S.draft = { ...S.draft, subject: $("#pair-subject").value, startAt: Number($("#pair-time").value) };
    return render();
  }
  if (e.target.id === "focus-subject") {
    S.state.focus.prefs.subject = e.target.value;
    save();
  }
});

// Friction rung: hold for 5 seconds to quit.
function startHold(btn) {
  if (btn.disabled) return;
  btn.classList.add("holding");
  S.hold = setTimeout(() => {
    btn.classList.remove("holding");
    climb(btn.dataset.hold);
  }, 5000);
}
function endHold(btn) {
  clearTimeout(S.hold);
  btn?.classList.remove("holding");
}
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("[data-hold]");
  if (b) startHold(b);
});
["pointerup", "pointerleave", "pointercancel"].forEach((ev) => document.addEventListener(ev, (e) => endHold(e.target.closest?.("[data-hold]"))));

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.matches(".edit-block")) {
    const s = S.state.sessions.find(x => x.id === f.dataset.id);
    const [h, m] = f.elements.time.value.split(":").map(Number);
    if (!Study.editBlock(S.state, s, atTime(now(), h, m), now())) return toast("Choose an open time within your study hours before the deadline.");
    save();
    return render();
  }
  if (f.id === "unlock" && S.sheet?.kind === "unlock") {
    const { id, app } = S.sheet;
    const s = S.state.sessions.find(x => x.id === id);
    if (!s?.hard || !requireFeature("unlock")) return;
    if (f.elements.phrase.value !== Study.phrase(s, app)) return toast("Match the sentence exactly.");
    return bail(id, app);
  }
  if (f.id === "preferences") {
    const data = new FormData(f);
    const p = S.state.study;
    if (data.get("morning") >= data.get("shutdown")) return toast("Set shutdown after your morning plan.");
    if (data.get("from") >= data.get("until")) return toast("Study hours must start before they end.");
    const [startH, startM] = data.get("from").split(":").map(Number);
    const [endH, endM] = data.get("until").split(":").map(Number);
    S.state.window = { startH, startM, endH, endM };
    p.morning = data.get("morning");
    p.shutdown = data.get("shutdown");
    p.reminders = data.has("reminders");
    if (p.reminders && globalThis.Notification?.permission === "default") {
      Notification.requestPermission().catch(() => toast("Reminders will appear in Sarge."));
    }
    p.pauseSec = Number(data.get("pauseSec"));
    p.missMin = Number(data.get("missMin"));
    S.sheet = null;
    save();
    return render();
  }
  if (f.id === "name-form") {
    const input = $("#name-input");
    if (!input.value.trim()) {
      input.focus();
      return toast("Enter your first name.");
    }
    return startReal(input.value.trim(), $("#show-tour").checked);
  }
  if (f.id === "task-form") {
    const [y, m, d] = $("#task-due").value.split("-").map(Number);
    S.state.tasks.push({ id: `t-${Math.random().toString(36).slice(2, 9)}`, title: $("#task-title").value.trim(), subject: $("#task-subject").value, estimateMin: Number($("#task-min").value), due: new Date(y, m - 1, d, 23, 59).getTime(), done: false });
    S.sheet = null;
    replan();
    return render();
  }
  if (f.id === "commit-form") {
    const t = now();
    if (!sessionsOn(dayKey(addDays(t, 1))).length) return toast("Tomorrow has nothing to sign yet. Add tasks first.");
    S.state.commitment = { day: new Date(addDays(t, 1)).toDateString(), signedAt: t, signedBy: $("#commit-name").value.trim(), note: "" };
    S.sheet = null;
    save();
    render();
    return toast("Signed. Tomorrow's plan is locked.");
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && S.sheet) {
    if (S.sheet.kind === "tour") S.tab = S.sheet.origin;
    S.sheet = null;
    render();
  }
});

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

/* ---------------- boot ---------------- */

load();
// A demo started hours ago (say, the night before the pitch) would have run past Calc.
// Start it fresh so it always opens at 5:55 PM with the countdown at 5:00.
if (S.state?.mode === "demo" && S.state.clock && Date.now() - S.state.clock.real > 3 * 60 * MIN) startDemo();
// A session that's running stays on screen after a reload or reopening the app.
S.sessionOpen = S.state?.sessions.find((s) => s.status === "live")?.id || null;
// A focus block survives a reload too, but the camera doesn't: its frames were only in memory.
const fa0 = S.state?.focus?.active;
if (fa0) {
  if (fa0.recording) fa0.recording = false;
  if (fa0.saving) fa0.saving = false;
}
// Clean up frames whose time-lapse was deleted or lost with an old save.
if (S.state && "indexedDB" in window) {
  allIds().then((ids) => {
    const keep = new Set(S.state.timelapses.map((x) => x.id));
    ids.filter((k) => !keep.has(k)).forEach((k) => deleteFrames(k).catch(() => {}));
  }).catch(() => {});
}
render();
if (!S.state && !reducedMotion.matches) {
  const intro = $(".welcome");
  intro.classList.add("opening");
  intro.addEventListener("animationend", e => {
    if (e.target.matches(".stack")) intro.classList.remove("opening");
  });
}
setInterval(tick, 1000);
tick();
// Offline support: cache the app on first visit (needs HTTPS, or localhost while testing).
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
