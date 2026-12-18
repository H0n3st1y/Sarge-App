// Sarge app UI. Plain JS modules, no build step. Runs fully offline once installed.
import {
  MIN, ON_TIME_MIN, dayKey, atTime, addDays, clock, countdown, slipMinutes, isOnTime,
  updateFactor, honestMinutes, schedule, nextRung, isLockedDown, LOCKDOWN_MS, weeklyReport,
  leaveSession, returnToSession, awayMs, focusEnd, focusStats, awayByTag, lapseInterval, lapseFps, LAPSE_MAX_FRAMES,
} from "./core.js";
import { demoState } from "./demo.js";
import * as Lapse from "./lapse.js";

const KEY = "sarge.v1";
const TAGS = ["YouTube", "Phone", "Friends", "Games", "Other"];
const SUBJECT_ICON = { Calc: "∫", Bio: "B", Chem: "C", History: "H", English: "E", Spanish: "S", Physics: "P" };

const S = { state: null, tab: "today", sheet: null, sessionOpen: null, hold: null, stopPlayer: null };
const MAX_LAPSES = 12; // older time-lapses are deleted so the phone doesn't fill up
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------------- state ---------------- */

// Demo mode runs on its own clock so the countdown always starts at 5:00 before 6:00 PM.
const now = () => (S.state?.clock ? S.state.clock.demo + (Date.now() - S.state.clock.real) : Date.now());

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) S.state = JSON.parse(raw);
    if (S.state) {
      S.state.lapses ||= [];
      S.state.settings ||= { timelapse: false };
    }
  } catch {
    S.state = null;
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S.state));
  } catch {
    toast("Couldn't save on this device.");
  }
}
function startDemo() {
  // Jordan's story happens on a Tuesday, so the demo clock runs on this week's Tuesday at 5:55 PM:
  // Calc starts on its own in exactly 5 minutes.
  const day = new Date();
  day.setDate(day.getDate() + (2 - day.getDay()));
  const target = atTime(day.getTime(), 17, 55);
  Lapse.stopRecording();
  const oldLapses = S.state?.lapses || [];
  S.state = demoState(target);
  S.state.clock = { real: Date.now(), demo: target };
  S.state.lapses = oldLapses; // time-lapses are real recordings: keep them across demo restarts
  S.tab = "today";
  S.sheet = null;
  S.sessionOpen = null;
  save();
  render();
}
function startReal(name) {
  S.state = {
    version: 1, mode: "real", profile: { name: name || "You" },
    window: { startH: 15, startM: 30, endH: 22, endM: 0 },
    tasks: [], sessions: [], history: [], factors: {}, commitment: null,
    ladder: { level: 0, lockdownUntil: null }, squad: null, clock: null,
    lapses: [], settings: { timelapse: false },
  };
  S.tab = "plan";
  S.sheet = null;
  save();
  render();
}

const isDemo = () => S.state?.mode === "demo";
const today = () => dayKey(now());
const sessionsOn = (key) => S.state.sessions.filter((s) => dayKey(s.start) === key).sort((a, b) => a.start - b.start);
const committedDay = (ms) => S.state.commitment && S.state.commitment.day === new Date(ms).toDateString();
// A checked-in session ends after its planned minutes of focus: time spent away is added back.
const sessionEnd = (s) => (s.actualStart ? focusEnd(s, now()) : s.start + s.plannedMin * MIN);
const liveFocus = () => S.state?.sessions.find((s) => s.status === "live" && s.actualStart);
const subjectIcon = (subj) => SUBJECT_ICON[subj] || (subj || "?").charAt(0);

/* ---------------- clock tick: auto-start, auto-finish ---------------- */

function tick() {
  if (!S.state) return;
  const t = now();
  let changed = false;
  for (const s of S.state.sessions) {
    if (s.status === "upcoming" && t >= s.start) {
      // The session starts on its own. No button to dodge: it opens and the slip clock runs.
      s.status = "live";
      changed = true;
      S.sessionOpen = s.id;
      S.sheet = null;
    }
    if (s.status === "live") {
      if (!s.actualStart && t >= s.start + s.plannedMin * MIN) {
        s.status = "skipped";
        s.slipMin = s.plannedMin;
        S.state.history.push({ plannedStart: s.start, slipMin: s.plannedMin, subject: s.subject, tag: "Skipped" });
        changed = true;
      } else if (s.actualStart && t >= sessionEnd(s)) {
        finishSession(s, t, true);
        changed = true;
      }
    }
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
  if (changed) {
    save();
    render();
  } else updateLive();
}

function updateLive() {
  const t = now();
  document.querySelectorAll("[data-until]").forEach((el) => (el.textContent = countdown(Number(el.dataset.until) - t)));
  document.querySelectorAll("[data-since]").forEach((el) => (el.textContent = `${countdown(t - Number(el.dataset.since))} late`));
  document.querySelectorAll("[data-clock]").forEach((el) => (el.textContent = clock(t)));
  const ring = $("[data-ring]");
  const open = S.state.sessions.find((x) => x.id === S.sessionOpen);
  if (ring && open?.actualStart) {
    const f = focusStats(open, t);
    ring.style.setProperty("--p", Math.min(1, f.focusedMs / (open.plannedMin * MIN)).toFixed(4));
  }
  const focused = $("[data-focused]");
  if (focused && open?.actualStart) focused.textContent = countdown(focusStats(open, t).focusedMs);
  const frames = $("[data-frames]");
  if (frames && open?.lapseId) {
    const l = S.state.lapses.find((x) => x.id === open.lapseId);
    if (l) frames.textContent = `${l.frames} frame${l.frames === 1 ? "" : "s"}`;
  }
}

function finishSession(s, t, auto) {
  s.status = "done";
  s.actualEnd = t;
  const f = recordFocus(s, t);
  // Honest Estimates learn from focused minutes only. Time spent on YouTube isn't Bio taking longer.
  const actual = Math.max(1, Math.round(f.focusedMs / MIN));
  const planned = s.originalMin || s.plannedMin;
  const before = S.state.factors[s.subject] ?? 1;
  S.state.factors[s.subject] = updateFactor(before, planned, actual);
  if (S.sessionOpen === s.id) S.sessionOpen = null;
  endLapse(s);
  const lapse = S.state.lapses.find((l) => l.id === s.lapseId);
  if (lapse?.frames) S.sheet = { kind: "lapse-play", id: lapse.id, fresh: true };
  else if (S.sheet?.kind === "away") S.sheet = null;
  const awayMin = Math.round(f.awayMs / MIN);
  const awayNote = f.leaves ? ` You left ${f.leaves}× and Sarge added ${awayMin ? `${awayMin} min` : "it"} back.` : " Never left once.";
  toast((auto ? `${s.subject} done. Nice.` : `${s.subject} done in ${actual} focused min.`) + awayNote);
}

// Closes any open away interval and writes focus numbers onto the session and its history entry.
function recordFocus(s, t) {
  if (s.away?.some((a) => a.to == null)) s.away = returnToSession(s.away, t).away;
  const f = focusStats(s, t);
  const h = [...S.state.history].reverse().find((x) => x.plannedStart === s.start && x.subject === s.subject);
  if (h) {
    h.focusMin = Math.round(f.focusedMs / MIN);
    h.awayMin = Math.round(f.awayMs / MIN);
    h.leaves = f.leaves;
    h.awayByTag = awayByTag(s.away, t);
  }
  return f;
}

/* ---------------- focus guard: leaving Sarge mid-session ---------------- */

function onHide() {
  const s = liveFocus();
  if (!s) return;
  s.away = leaveSession(s.away, now());
  save();
}

function onShow() {
  const s = liveFocus();
  if (!s) return;
  const { away, lapse } = returnToSession(s.away, now());
  s.away = away;
  // iPhone can cut the camera off while Sarge is in the background. Offer "Resume" instead of filming nothing.
  if (Lapse.isRecording() && !Lapse.cameraAlive()) endLapse(s);
  save();
  if (lapse && stillRunning(s)) {
    S.sessionOpen = s.id;
    S.sheet = { kind: "away", id: s.id, from: lapse.from };
  }
  render();
}
// Only bother the student about a lapse if the session is still running after it.
const stillRunning = (s) => s.status === "live" && now() < sessionEnd(s);

// Keep the screen on during a session. Then the phone never locks by itself, and every
// trip out of Sarge is the student's own choice.
const W = { lock: null, pending: false };
async function keepAwake(on) {
  if (!("wakeLock" in navigator) || W.pending) return;
  try {
    if (on && !W.lock && !document.hidden) {
      W.pending = true;
      W.lock = await navigator.wakeLock.request("screen");
      W.lock.addEventListener("release", () => (W.lock = null));
    } else if (!on && W.lock) {
      W.pending = true;
      await W.lock.release();
      W.lock = null;
    }
  } catch {
    W.lock = null;
  } finally {
    W.pending = false;
  }
}

/* ---------------- time-lapse ---------------- */

async function startLapse(s) {
  if (!Lapse.cameraSupported()) return toast("This browser can't use the camera.");
  try {
    await Lapse.startCamera();
  } catch {
    S.state.settings.timelapse = false;
    save();
    render();
    return toast("Camera is blocked. Allow it for Sarge, then try again.");
  }
  let lapse = S.state.lapses.find((l) => l.id === s.lapseId);
  if (!lapse) {
    lapse = {
      id: `l-${Math.random().toString(36).slice(2, 9)}`, sessionId: s.id, subject: s.subject, title: s.title,
      startedAt: now(), plannedMin: s.plannedMin, intervalSec: isDemo() ? 1 : lapseInterval(s.plannedMin), frames: 0, focusMin: null,
    };
    S.state.lapses.push(lapse);
    s.lapseId = lapse.id;
    while (S.state.lapses.length > MAX_LAPSES) {
      const old = S.state.lapses.shift();
      Lapse.deleteFrames(old.id).catch(() => {});
    }
  }
  S.state.settings.timelapse = true;
  Lapse.record(lapse, {
    overlay: () => {
      const cur = S.state.sessions.find((x) => x.id === s.id);
      const f = cur?.actualStart ? focusStats(cur, now()) : null;
      return { big: f ? countdown(f.focusedMs) : "00:00", small: `${cur?.subject || ""} · focused` };
    },
    onFrame: () => save(),
  });
  save();
  render();
}

function endLapse(s) {
  if (!Lapse.isRecording()) return;
  Lapse.stopRecording();
  const lapse = S.state.lapses.find((l) => l.id === s.lapseId);
  if (lapse && s.actualStart) lapse.focusMin = Math.round(focusStats(s, now()).focusedMs / MIN);
}

/* ---------------- rendering ---------------- */

const TABS = [
  ["today", "Today", '<path d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M3 10h18"/>'],
  ["plan", "Plan", '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>'],
  ["report", "Slip Report", '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>'],
  ["squad", "Squad", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.4 0 4 1.5 4.5 4"/>'],
];
const svg = (paths, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const LOGO = `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="11"><path d="M14 33 50 12l36 21" stroke="#487f5a"/><path d="M14 60 50 39l36 21" stroke="#82a07f"/><path d="M14 87 50 66l36 21" stroke="#bacdb8"/></g></svg>`;

function render() {
  const app = $("#app");
  if (!S.state) {
    app.innerHTML = welcome();
    $("#sheet").innerHTML = S.sheet === "name" ? sheetWrap("Start your own plan", nameSheet()) : "";
    return;
  }
  const views = { today: todayView, plan: planView, report: reportView, squad: squadView };
  app.innerHTML = `
    <header class="top">
      <div class="brand">${LOGO}<span>Sarge</span></div>
      ${isDemo() ? `<button class="demo-pill" data-sheet="settings">Demo · ${esc(S.state.profile.name)}</button>` : ""}
      <button class="icon-btn" data-sheet="settings" aria-label="Settings">${svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>')}</button>
    </header>
    <main class="screen">${views[S.tab]()}</main>
    <nav class="tabbar" aria-label="Sarge">
      ${TABS.map(([k, label, p]) => `<button class="tab ${S.tab === k ? "on" : ""}" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ""}>${svg(p)}<span>${label}</span></button>`).join("")}
    </nav>`;
  const s = S.state.sessions.find((x) => x.id === S.sessionOpen && x.status === "live");
  $("#session").innerHTML = s ? sessionView(s) : "";
  Lapse.mountPreview($("#session"));
  document.body.classList.toggle("in-session", Boolean(s));
  renderSheetLayer();
  keepAwake(Boolean(liveFocus()));
  updateLive();
}

// The time-lapse player lives in a sheet. Re-rendering it would restart playback every
// second, so a sheet already playing the same lapse is left alone.
function renderSheetLayer() {
  const sh = S.sheet;
  const playing = $("#sheet [data-lapse-canvas]");
  if (sh?.kind === "lapse-play" && playing?.dataset.id === sh.id) return;
  S.stopPlayer?.();
  S.stopPlayer = null;
  $("#sheet").innerHTML = sh ? renderSheet() : "";
  if (sh?.kind === "lapse-play") startPlayer(sh.id);
}

function welcome() {
  return `<main class="welcome">
    <div class="welcome-mark">${LOGO}</div>
    <h1>Sarge</h1>
    <p class="tagline">Other apps plan your day.<br>Sarge makes sure you do it.</p>
    <div class="stack">
      <button class="btn primary big" data-act="demo">See Jordan's Tuesday</button>
      <button class="btn big" data-sheet="name">Start my own plan</button>
    </div>
    <p class="fine">Works offline. Your plan stays on this phone.</p>
  </main>`;
}

/* ---------- Today ---------- */

function statusPill(s) {
  if (s.status === "done") return isOnTime(s.slipMin) ? `<span class="pill good">On time</span>` : `<span class="pill warn">${s.slipMin} min slip</span>`;
  if (s.status === "skipped") return `<span class="pill bad">Skipped</span>`;
  if (s.status === "quit") return `<span class="pill bad">Quit</span>`;
  if (s.status === "live") return s.actualStart ? `<span class="pill live">In session</span>` : `<span class="pill bad"><span data-since="${s.start}"></span></span>`;
  return `<span class="pill soft">Starts <b data-until="${s.start}"></b></span>`;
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
    <h1>Today</h1>
    ${next ? heroCard(next) : `<section class="hero done"><div class="hero-kicker">All done</div><h2>Nothing left today.</h2><p>Your evening is free.</p></section>`}
    ${locked ? `<div class="commit-strip">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}<span>Signed ${esc(signedLabel())}. Today's plan can't be moved.</span></div>` : ""}
    <div class="section-head"><h2>Today's plan</h2><span>${list.filter((s) => s.status === "done").length} of ${list.length} done</span></div>
    ${list.length ? `<ul class="plan">${list.map((s) => `
      <li class="row ${s.status}" ${s.status === "live" ? `data-open="${s.id}"` : ""}>
        <time>${clock(s.start).replace(" ", "<small>")}</small></time>
        <span class="subj">${esc(subjectIcon(s.subject))}</span>
        <div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin} min</span></div>
        ${statusPill(s)}
      </li>`).join("")}</ul>` : `<div class="empty"><p>No sessions today.</p><button class="btn" data-tab="plan">Plan your week</button></div>`}
    ${hint ? `<div class="tip"><b>Honest Estimates</b><span>${esc(hint[0])} runs ${Math.round((hint[1] - 1) * 100)}% longer than you plan, so Sarge plans ${esc(hint[0])} longer${hint[0] === "Bio" && bio ? `: a 50 minute chapter gets ${honestMinutes(50, bio)}` : ""}.</span></div>` : ""}`;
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
  return `<section class="hero">
    <div class="hero-kicker">Next up · ${clock(s.start)}</div>
    <h2>${esc(s.subject)}</h2><p>${esc(s.title)} · ${s.plannedMin} min</p>
    <div class="hero-big"><span data-until="${s.start}"></span><small>until it starts on its own</small></div>
  </section>`;
}

function signedLabel() {
  const c = S.state.commitment;
  return `${new Date(c.signedAt).toLocaleDateString("en-US", { weekday: "long" })} ${clock(c.signedAt)} by ${c.signedBy}`;
}

/* ---------- Session (full screen) ---------- */

function sessionView(s) {
  const t = now();
  const locked = isLockedDown(S.state.ladder, t);
  if (!s.actualStart) {
    return `<div class="session late">
      <p class="eyebrow">${esc(s.subject)} · started on its own at ${clock(s.start)}</p>
      <h1>${esc(s.title)}</h1>
      <div class="slip-clock"><span data-since="${s.start}"></span></div>
      <p class="session-note">Every minute from now is logged as a slip.</p>
      <button class="btn primary big" data-act="checkin" data-id="${s.id}">I'm on it</button>
      ${quitButton(s, locked)}
    </div>`;
  }
  return `<div class="session">
    <p class="eyebrow">${esc(s.subject)} · ${isOnTime(s.slipMin) ? "started on time" : `started ${s.slipMin} min late`}</p>
    <h1>${esc(s.title)}</h1>
    <div class="ring" data-ring style="--p:0"><div class="ring-inner"><span data-until="${sessionEnd(s)}"></span><small>left of ${s.plannedMin} min</small></div></div>
    ${focusLine(s)}
    ${lapseCard(s)}
    ${s.slipMin > ON_TIME_MIN && !s.tag ? `<div class="tags"><p>What pulled you away?</p><div class="chips">${TAGS.map((g) => `<button class="chip" data-act="tag" data-id="${s.id}" data-tag="${g}">${g}</button>`).join("")}</div></div>` : ""}
    <div class="session-actions">
      <button class="btn" data-act="extend" data-id="${s.id}">Need 10 more min</button>
      <button class="btn" data-act="finish" data-id="${s.id}">Done with the work</button>
    </div>
    ${quitButton(s, locked)}
  </div>`;
}

function focusLine(s) {
  const f = focusStats(s, now());
  const away = Math.round(f.awayMs / MIN);
  return `<div class="focus-line">
    <span><b data-focused>${countdown(f.focusedMs)}</b> focused</span>
    <span class="${f.leaves ? "warn" : ""}">${f.leaves ? `Left Sarge ${f.leaves}×${away ? ` · +${away} min added` : ""}` : "Haven't left once"}</span>
  </div>`;
}

const CAM_ICON = '<path d="M23 7l-7 5 7 5z"/><rect x="1" y="5" width="15" height="14" rx="2"/>';

function lapseCard(s) {
  if (!Lapse.cameraSupported()) return "";
  const lapse = S.state.lapses.find((l) => l.id === s.lapseId);
  if (Lapse.isRecording(s.lapseId)) {
    return `<div class="cam-card on">
      <div class="cam-slot" data-cam-slot><span class="rec">REC</span></div>
      <div class="cam-meta"><b>Time-lapse</b><span data-frames>${lapse?.frames || 0} frames</span><small>One frame every ${lapse?.intervalSec}s · saved on this phone only</small></div>
      <button class="btn small" data-act="lapse-stop" data-id="${s.id}">Stop</button>
    </div>`;
  }
  const full = lapse && lapse.frames >= LAPSE_MAX_FRAMES;
  return `<button class="cam-card" data-act="lapse-start" data-id="${s.id}" ${full ? "disabled" : ""}>
    ${svg(CAM_ICON)}<div class="cam-meta"><b>${lapse ? (full ? "Time-lapse is full" : "Resume time-lapse") : "Record a time-lapse"}</b><small>${lapse ? `${lapse.frames} frames so far` : "Front camera. Proof you put in the work. Stays on this phone."}</small></div>
  </button>`;
}

function quitButton(s, locked) {
  if (locked) return `<p class="locked-note">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')} Lockdown: quitting is off until ${clock(S.state.ladder.lockdownUntil)} tomorrow.</p>`;
  return `<button class="quit" data-act="quit" data-id="${s.id}">Quit session</button>`;
}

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
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([k, list]) => `
      <h3 class="day">${new Date(list[0].start).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}${committedDay(list[0].start) ? ` <span class="pill soft">Signed</span>` : ""}</h3>
      <ul class="plan compact">${list.map((s) => `<li class="row"><time>${clock(s.start).replace(" ", "<small>")}</small></time><span class="subj">${esc(subjectIcon(s.subject))}</span><div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin} min</span></div></li>`).join("")}</ul>`).join("") : `<p class="muted">Nothing scheduled yet.</p>`}`;
}

/* ---------- Slip Report ---------- */

function reportView() {
  const r = weeklyReport(S.state.history, now());
  const max = Math.max(10, ...r.days.map((d) => d.avgSlip || 0));
  return `
    <p class="eyebrow">This week</p>
    <h1>Slip Report</h1>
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
    ${r.focus ? `<section class="panel focus-panel">
      <h2>Focus Guard</h2>
      <div class="focus-meter"><i style="width:${r.focus.focusRate}%"></i></div>
      <div class="focus-nums"><div><b>${r.focus.focusRate}%</b><span>of session time focused</span></div><div><b>${r.focus.leaves}</b><span>times left Sarge</span></div><div><b>${r.focus.awayMin}</b><span>min added back</span></div></div>
    </section>` : ""}
    ${r.topPulls.length ? `<section class="panel"><h2>What pulled you away</h2><ul class="pulls">${r.topPulls.map((p) => `<li><span>${esc(p.tag)}</span><b>${p.min} min</b></li>`).join("")}</ul></section>` : ""}
    ${lapseGallery()}
    <button class="btn primary wide" data-act="share">Share my score with my Squad</button>`;
}

function lapseGallery() {
  const list = [...(S.state.lapses || [])].filter((l) => l.frames > 0).reverse();
  if (!list.length) return `<section class="panel"><h2>Study time-lapses</h2><p class="muted">Tap "Record a time-lapse" in a session. Sarge films one frame every few seconds and stamps your focused time on it.</p></section>`;
  return `<section class="panel"><h2>Study time-lapses</h2><ul class="lapses">${list.map((l) => `
    <li><button data-act="lapse-open" data-lapse="${l.id}">
      <span class="lapse-thumb">${svg('<path d="M8 5v14l11-7z"/>')}</span>
      <span class="row-main"><strong>${esc(l.subject)}</strong><span>${new Date(l.startedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${l.focusMin != null ? `${l.focusMin || "<1"} min focused` : `${l.frames} frames`}</span></span>
      <span class="pill soft">${Math.max(1, Math.round(l.frames / lapseFps(l.frames)))}s</span>
    </button></li>`).join("")}</ul></section>`;
}

/* ---------- Squad ---------- */

function squadView() {
  const sq = S.state.squad;
  if (!sq) {
    return `<p class="eyebrow">Squad</p><h1>Squad</h1>
      <div class="empty"><p>Squads let friends see your slips and compete on start gap. They need accounts, which come after the pilot.</p></div>`;
  }
  const me = weeklyReport(S.state.history, now()).avgStartGap;
  const members = sq.members.map((m) => (m.you ? { ...m, avgGap: me } : m)).sort((a, b) => a.avgGap - b.avgGap);
  return `
    <p class="eyebrow">Squad</p>
    <h1>Your Squad</h1>
    <div class="sample-note">Sample squad for the demo. Real squads need accounts, coming after the pilot. Nothing here is sent anywhere.</div>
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

function renderSheet() {
  const sh = typeof S.sheet === "string" ? { kind: S.sheet } : S.sheet;
  if (sh.kind === "settings") return sheetWrap("Settings", settingsSheet());
  if (sh.kind === "name") return sheetWrap("Start your own plan", nameSheet());
  if (sh.kind === "task") return sheetWrap("Add a task", taskSheet());
  if (sh.kind === "commit") return sheetWrap("Sign tomorrow's plan", commitSheet());
  if (sh.kind === "ladder") return sheetWrap(ladderTitle(sh.rung), ladderSheet(sh));
  if (sh.kind === "share") return sheetWrap("Share with your Squad", shareSheet());
  if (sh.kind === "away") return sheetWrap("You left Sarge.", awaySheet(sh));
  if (sh.kind === "lapse-play") return sheetWrap(sh.fresh ? "Your time-lapse" : "Time-lapse", lapseSheet(sh));
  return "";
}

function nameSheet() {
  return `<form id="name-form"><label class="field">Your first name<input id="name-input" maxlength="30" autocomplete="given-name" required></label>
    <p class="muted">Everything stays on this phone. No account.</p>
    <button class="btn primary wide" type="submit">Start</button></form>`;
}

// Shown in Settings so you can check on the iPhone, before going into airplane mode,
// that Sarge has saved itself for offline use.
function offlineStatus() {
  if (!("serviceWorker" in navigator)) return { ok: false, text: "This browser can't save Sarge for offline use." };
  if (navigator.serviceWorker.controller) return { ok: true, text: "Ready for airplane mode. Sarge is saved on this phone." };
  return { ok: false, text: "Not saved for offline yet. With internet on, close Sarge and open it again." };
}

function settingsSheet() {
  const off = offlineStatus();
  return `<div class="offline ${off.ok ? "ok" : "no"}">${svg(off.ok ? '<path d="M20 6 9 17l-5-5"/>' : '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>')}<span>${off.text}</span></div>
    ${isDemo() ? `<p class="muted">You're in Jordan's demo. The clock runs from 5:55 PM so Calc starts on its own in 5 minutes.</p>
      <button class="btn primary wide" data-act="demo">Restart Jordan's demo</button>` : ""}
    <button class="btn wide" data-sheet="name">${isDemo() ? "Leave demo and start my own plan" : "Start over"}</button>
    ${!isDemo() ? `<button class="btn wide" data-act="demo">Try Jordan's demo</button>` : ""}
    <details class="whats-built"><summary>What works in this version</summary>
      <ul>
        <li>Plans, auto-starting sessions, the Slip Tracker, Honest Estimates, Hard Commitment and the Slip Report all run on this phone, offline.</li>
        <li>The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.</li>
        <li>The Squad is sample data. Real squads need accounts.</li>
        <li>Sessions start when Sarge is open. Background reminders need the native app.</li>
        <li>Focus Guard keeps the screen on during a session and adds any time you spend outside Sarge back onto the end. A web app can't tell locking the phone from switching apps, so both count.</li>
        <li>Time-lapses use the front camera only while Sarge is open. Frames stay on this phone. The newest ${MAX_LAPSES} are kept.</li>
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
  return `${list.length ? `<ul class="plan compact">${list.map((s) => `<li class="row"><time>${clock(s.start).replace(" ", "<small>")}</small></time><span class="subj">${esc(subjectIcon(s.subject))}</span><div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin} min</span></div></li>`).join("")}</ul>` : `<p class="muted">Tomorrow has no sessions yet. Add tasks and re-plan first.</p>`}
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
      <p class="muted">${who ? `Goes to ${esc(who)}.` : "Squads need accounts."}${S.state.squad?.sample ? " Sample squad: nothing is actually sent." : ""}</p>
      <button class="btn primary wide" data-act="stay">Keep going</button>
      <button class="btn ghost wide" data-act="bail" data-id="${id}">Quit and tell my Squad</button>`;
  }
  return `${rungDots}<p class="big-copy">You've bailed already today. Quitting is locked for 24 hours, until ${clock(S.state.ladder.lockdownUntil)} tomorrow.</p>
    <button class="btn primary wide" data-act="stay">Back to work</button>`;
}

function awaySheet({ id, from }) {
  const s = S.state.sessions.find((x) => x.id === id);
  if (!s) return "";
  const a = (s.away || []).find((x) => x.from === from);
  const gone = a ? a.to - a.from : 0;
  const total = Math.round(awayMs(s.away, now()) / MIN);
  return `<p class="big-copy">Gone for <b>${countdown(gone)}</b>. That time doesn't count, so Sarge added it back onto the end of ${esc(s.subject)}.</p>
    <p class="muted">${s.away.length > 1 ? `That's ${s.away.length} times this session, ${total} min added in all.` : "You still owe the full " + (s.originalMin || s.plannedMin) + " focused minutes."}</p>
    <div class="tags"><p>What pulled you away?</p><div class="chips">${TAGS.map((g) => `<button class="chip ${a?.tag === g ? "on" : ""}" data-act="away-tag" data-id="${id}" data-from="${from}" data-tag="${g}">${g}</button>`).join("")}</div></div>
    <button class="btn primary wide" data-act="close-sheet">Back to it</button>`;
}

function lapseSheet({ id, fresh }) {
  const l = S.state.lapses.find((x) => x.id === id);
  if (!l) return `<p class="muted">This time-lapse is gone.</p><button class="btn wide" data-act="close-sheet">Close</button>`;
  return `<div class="lapse-stage"><canvas class="lapse-canvas" data-lapse-canvas data-id="${l.id}" width="360" height="270"></canvas></div>
    <p class="lapse-meta">${esc(l.subject)} · ${esc(l.title)}<br><span>${l.focusMin != null ? `${l.focusMin || "<1"} min focused` : "Still recording"} · ${l.frames} frames, one every ${l.intervalSec}s</span></p>
    <div class="two">
      <button class="btn" data-act="lapse-replay" data-lapse="${l.id}">Replay</button>
      ${Lapse.exportSupported() ? `<button class="btn primary" data-act="lapse-save" data-lapse="${l.id}">Save video</button>` : `<button class="btn" disabled>Can't save here</button>`}
    </div>
    ${fresh ? `<button class="btn ghost wide" data-act="close-sheet">Done</button>` : `<button class="btn ghost wide danger" data-act="lapse-delete" data-lapse="${l.id}">Delete</button>`}`;
}

async function startPlayer(id) {
  const l = S.state.lapses.find((x) => x.id === id);
  const canvas = $("#sheet [data-lapse-canvas]");
  if (!l || !canvas) return;
  let blobs;
  try {
    blobs = await Lapse.loadFrames(id);
  } catch {
    return toast("Couldn't load this time-lapse.");
  }
  if (!blobs?.length || !canvas.isConnected) return;
  S.stopPlayer?.();
  S.stopPlayer = Lapse.play(canvas, blobs, lapseFps(blobs.length));
}

async function saveLapse(id, btn) {
  const canvas = $("#sheet [data-lapse-canvas]");
  if (!canvas) return;
  S.stopPlayer?.();
  btn.disabled = true;
  btn.textContent = "Making video…";
  try {
    const blobs = await Lapse.loadFrames(id);
    const file = await Lapse.exportVideo(canvas, blobs, lapseFps(blobs.length));
    const how = await Lapse.saveVideo(file);
    if (how === "downloaded") toast("Video saved.");
  } catch {
    toast("Couldn't make a video on this browser.");
  } finally {
    if (btn.isConnected) {
      btn.disabled = false;
      btn.textContent = "Save video";
    }
  }
}

function shareSheet() {
  const r = weeklyReport(S.state.history, now());
  return `<div class="share-card">${LOGO}<b>${esc(S.state.profile.name)}'s week</b><div class="score-num">${r.avgStartGap}<small>min</small></div><span>average start gap · ${r.onTimeRate}% on time</span></div>
    <p class="muted">${S.state.squad?.sample ? "Sample squad: this shows how sharing works. Nothing is sent." : "Sharing needs accounts, coming after the pilot."}</p>
    <button class="btn primary wide" data-act="close-sheet">Done</button>`;
}

/* ---------------- actions ---------------- */

function replan(quiet) {
  const t = now();
  const st = S.state;
  const keep = (s) => s.status !== "upcoming" || s.start <= t || committedDay(s.start);
  const busy = st.sessions.filter(keep);
  const planned = {};
  for (const s of busy) if (s.taskId && s.status !== "skipped" && s.status !== "quit") planned[s.taskId] = (planned[s.taskId] || 0) + s.plannedMin;
  const tasks = st.tasks.filter((k) => !k.done).map((k) => {
    const left = honestMinutes(k.estimateMin, st.factors[k.subject] ?? 1) - (planned[k.id] || 0);
    return left > 0 ? { ...k, estimateMin: left / (st.factors[k.subject] ?? 1) } : null;
  }).filter(Boolean);
  const { blocks, unscheduled } = schedule(tasks, { now: t, window: st.window, factors: st.factors, busy });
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

function bail(id) {
  const t = now();
  const s = S.state.sessions.find((x) => x.id === id);
  if (!s) return;
  s.status = "quit";
  s.actualEnd = t;
  if (s.actualStart) recordFocus(s, t);
  endLapse(s);
  if (s.actualStart == null) {
    s.slipMin = s.plannedMin;
    S.state.history.push({ plannedStart: s.start, slipMin: s.plannedMin, subject: s.subject, tag: S.reason || "Quit" });
  }
  S.state.ladder.level = 3;
  S.state.ladder.lastBailAt = t;
  if (S.state.squad) S.state.squad.feed.unshift({ who: S.state.profile.name, text: `quit ${s.subject} ${Math.max(1, Math.round((t - (s.actualStart || s.start)) / MIN))} min in.`, ago: "now" });
  S.sessionOpen = null;
  S.sheet = null;
  save();
  render();
  toast(S.state.squad?.sample ? "Session quit. Your sample squad would see it." : "Session quit and logged.");
}

document.addEventListener("click", (e) => {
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
    case "demo":
      return startDemo();
    case "close-sheet":
      S.sheet = null;
      return render();
    case "checkin": {
      const t = now();
      s.actualStart = t;
      s.slipMin = slipMinutes(s.start, t);
      st.history.push({ plannedStart: s.start, slipMin: s.slipMin, subject: s.subject, tag: null });
      s.away = [];
      S.sessionOpen = s.id;
      save();
      render();
      // Checking in is a tap, so the camera prompt is allowed here.
      if (st.settings?.timelapse && Lapse.cameraSupported()) startLapse(s);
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
      finishSession(s, now(), false);
      save();
      return render();
    case "quit":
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
    case "lapse-start":
      return startLapse(s);
    case "lapse-stop":
      endLapse(s);
      st.settings.timelapse = false;
      save();
      render();
      return toast("Time-lapse stopped. Frames so far are saved.");
    case "away-tag": {
      const a = (s?.away || []).find((x) => x.from === Number(el.dataset.from));
      if (a) a.tag = el.dataset.tag;
      save();
      return render();
    }
    case "lapse-open":
      S.sheet = { kind: "lapse-play", id: el.dataset.lapse };
      return render();
    case "lapse-replay":
      return startPlayer(el.dataset.lapse);
    case "lapse-save":
      return saveLapse(el.dataset.lapse, el);
    case "lapse-delete": {
      const lid = el.dataset.lapse;
      st.lapses = st.lapses.filter((l) => l.id !== lid);
      Lapse.deleteFrames(lid).catch(() => {});
      S.sheet = null;
      save();
      render();
      return toast("Time-lapse deleted.");
    }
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
  if (f.id === "name-form") return startReal($("#name-input").value.trim());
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
// iPhone may close Sarge while it's in the background. The away time still counts.
onShow();
document.addEventListener("visibilitychange", () => (document.hidden ? onHide() : onShow()));
window.addEventListener("pagehide", onHide);
render();
setInterval(tick, 1000);
tick();
// Offline support: cache the app on first visit (needs HTTPS, or localhost while testing).
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
