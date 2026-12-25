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
import { prefs, setPref, noMotion, isFramed, scrollToTop, initScroll, reveal, haptic, celebrate, enableSheetDrag, applyPrefs } from "./ui.js";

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
      S.state.focus ||= newFocus();
      S.state.timelapses ||= [];
      if (S.state.squad) S.state.squad.posts ||= [];
    }
  } catch {
    S.state = null;
  }
}
function save() {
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
  scrollToTop();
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
        if (TL.owner === s.id) TL.stop(); // never checked in: nothing worth keeping
        S.state.history.push({ plannedStart: s.start, slipMin: s.plannedMin, subject: s.subject, tag: "Skipped" });
        changed = true;
      } else if (s.actualStart && t >= sessionEnd(s)) {
        finishSession(s, t, true);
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

function finishSession(s, t, auto) {
  s.status = "done";
  s.actualEnd = t;
  const actual = Math.max(1, Math.round((t - s.actualStart) / MIN));
  const planned = s.originalMin || s.plannedMin;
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
  celebrate();
  haptic(30);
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

const settle = "cubic-bezier(.2,.8,.2,1)";
const PAGE_TITLES = { today: "Today", focus: "Focus", plan: "Plan", report: "Slip Report", squad: "Squad" };
const MASCOT = (cls = "") => `<img class="mascot ${cls}" src="img/shiba.png" alt="" width="64" height="69">`;
// Big chevron watermark behind hero cards: the three stripes of the Sarge mark.
const HERO_ART = `<svg class="hero-art" viewBox="0 0 100 100" aria-hidden="true"><path d="M14 33 50 12l36 21"/><path d="M14 60 50 39l36 21"/><path d="M14 87 50 66l36 21"/></svg>`;

// Settings › Sergeant voice. Same rules, different delivery.
const VOICE = {
  gentle: { nudge: "Hang in there.", friction: "Sure you want to stop?", squad: "Your Squad will see this.", lockdown: "Taking a break from quitting.", early: "Almost there.", late: "No stress. Start when you can.", ontime: "Right on time. Nice.", slip: (m) => `${m} minute slip noted. You're here now.`, stay: "Glad you stayed." },
  firm: { nudge: "Sarge says no.", friction: "Still want out?", squad: "Your Squad will know.", lockdown: "Lockdown.", early: "Sarge says finish it.", late: "The slip clock is running.", ontime: "On time. Logged.", slip: (m) => `${m} minute slip logged.`, stay: "Good. Back to it." },
  drill: { nudge: "Negative. Sit back down.", friction: "You call that quitting? Prove it.", squad: "The whole Squad hears about this.", lockdown: "Lockdown. No exits.", early: "Did I say stop?", late: "Clock's running, recruit. Move.", ontime: "On the dot. That's how it's done.", slip: (m) => `${m} minutes late. It's on the record.`, stay: "That's what I like to hear. Back to work." },
};
const voice = () => VOICE[prefs.voice] || VOICE.firm;

const wideQuery = window.matchMedia("(min-width: 960px)");
const isWide = () => wideQuery.matches && !isFramed();

function closeSheet() {
  if (S.sheet?.kind === "tour") S.tab = S.sheet.origin;
  S.sheet = null;
  S.confirmReset = false;
  render();
}

function updateSheet(markup) {
  const root = $("#sheet");
  const panel = $(".sheet", root);
  $("#app").inert = Boolean(markup);
  if (!markup && panel && !noMotion()) {
    if (root.inert) return;
    root.inert = true;
    $(".scrim", root).animate([{ opacity: getComputedStyle($(".scrim", root)).opacity }, { opacity: 0 }], { duration: 220, fill: "forwards" });
    const from = getComputedStyle(panel).transform;
    const to = isWide() ? "translate(-50%, -46%) scale(.96)" : "translateY(100%)";
    const slide = panel.animate([{ transform: from, opacity: 1 }, { transform: to, opacity: isWide() ? 0 : 1 }],
      { duration: 240, easing: "cubic-bezier(.4,0,.8,.4)", fill: "forwards" });
    slide.onfinish = () => {
      // A new sheet may have opened during dismissal.
      if (root.contains(panel)) root.replaceChildren();
    };
    return;
  }
  const scroll = panel?.scrollTop || 0;
  const same = panel && markup && panel.getAttribute("aria-label") === /aria-label="([^"]*)"/.exec(markup)?.[1];
  root.classList.toggle("replacing", Boolean(panel && !root.inert && markup && !same));
  root.inert = false;
  root.innerHTML = markup;
  const next = $(".sheet", root);
  if (next && same) {
    // Re-rendering the same sheet (a toggle in Settings, say): keep it still and keep its scroll.
    next.style.animation = "none";
    $(".scrim", root).style.animation = "none";
    next.scrollTop = scroll;
  }
  if (next && !isWide()) enableSheetDrag(root, closeSheet);
  const dialog = $(".tour", root)?.closest(".sheet");
  if (dialog) {
    dialog.tabIndex = -1;
    dialog.focus({ preventScroll: true });
  }
}

function animateNavigation(previous, fromWelcome) {
  if (noMotion() || (!previous && !fromWelcome)) return false;
  const delta = TABS.findIndex(([key]) => key === S.tab) - TABS.findIndex(([key]) => key === previous);
  if (!delta && !fromWelcome) return false;
  const screen = $(".screen");
  // Children rise in one after another, then the class comes off so later renders stay still.
  [...screen.children].forEach((el, i) => el.style.setProperty("--i", Math.min(i, 9)));
  screen.classList.add("enter");
  setTimeout(() => screen.classList.remove("enter"), 1100);
  if (!fromWelcome) {
    const axis = isWide() ? "Y" : "X";
    $(".tab-indicator")?.animate([{ transform: `translate${axis}(${-delta * 100}%)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.9,.25,1.1)" });
  }
  return true;
}

const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';

function render() {
  const app = $("#app");
  const previous = $(".tab.on")?.dataset.tab;
  const fromWelcome = Boolean($(".welcome"));
  if (!S.state) {
    if (!fromWelcome) app.innerHTML = welcome();
    updateSheet(S.sheet === "name" ? sheetWrap("Create a local account", nameSheet()) : S.sheet === "settings" ? settingsPage() : "");
    return;
  }
  const views = { today: todayView, focus: focusView, plan: planView, report: reportView, squad: squadView };
  app.dataset.tab = S.tab;
  app.innerHTML = `
    <header class="top">
      <div class="brand">${LOGO}<span>Sarge</span><b class="top-title" aria-hidden="true">${PAGE_TITLES[S.tab]}</b></div>
      ${isDemo() ? `<button class="demo-pill" data-sheet="settings">Demo · ${esc(S.state.profile.name)}</button>` : ""}
      <button class="icon-btn" data-sheet="settings" aria-label="Settings">${svg(GEAR)}</button>
    </header>
    <main class="screen">${views[S.tab]()}</main>
    <nav class="tabbar" aria-label="Sarge">
      ${TABS.map(([k, label, p]) => `<button class="tab ${S.tab === k ? "on" : ""}" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ""}>${S.tab === k ? '<span class="tab-indicator" aria-hidden="true"></span>' : ""}${svg(p)}<span>${label}</span></button>`).join("")}
      <button class="rail-foot" data-act="pref-toggle" data-k="frame"><b>Presenter mode <span class="kbd">P</span></b>Show Sarge in a phone for projecting</button>
    </nav>`;
  const s = S.state.sessions.find((x) => x.id === S.sessionOpen && x.status === "live");
  $("#session").innerHTML = s ? sessionView(s) : "";
  const fa = S.state.focus.active;
  $("#focus").innerHTML = fa ? focusScreen(fa) : "";
  document.body.classList.toggle("in-session", Boolean(s || fa));
  updateSheet(S.sheet ? renderSheet() : "");
  const navigated = animateNavigation(previous, fromWelcome);
  reveal($(".screen"), navigated);
  TL.attach($("[data-cam-slot]"));
  mountPlayer();
  updateLive();
}

function welcome() {
  return `<main class="welcome">
    <div class="brand">${LOGO} Sarge<button class="icon-btn" data-sheet="settings" aria-label="Settings" style="margin-left:auto">${svg(GEAR)}</button></div>
    <div class="intro">
      <p class="eyebrow">Other apps plan your day.</p>
      <h1>Sarge makes sure you <em>do it.</em></h1>
      <p class="tagline">Add what's due. Sarge plans your study time, starts each session on its own, and logs every late start so tomorrow's plan is more honest.</p>
    </div>
    <section class="sample" aria-label="Sample session">
      <div class="hero upcoming">
        ${HERO_ART}
        <div class="hero-kicker">Sample session · 6:00 PM</div>
        <h2>Calculus</h2>
        <p>Problem set 3.4 · 50 min</p>
        <div class="hero-big"><span>05:00</span><small>until auto-start</small></div>
      </div>
    </section>
    <ol class="steps" aria-label="How it works">
      <li><b>Plan</b>around deadlines</li>
      <li><b>Start</b>on its own</li>
      <li><b>Track</b>every slip</li>
      <li><b>Learn</b>real times</li>
    </ol>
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
  if (s.status === "skipped") return `<span class="pill bad">Skipped</span>`;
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
    ${me.top ? crown : `<span class="chevrons" aria-hidden="true"><i></i><i></i></span>`} FLEX #${me.rank} <span aria-hidden="true">›</span></button>`;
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
    ${squadInvite(t)}
    ${!list.length ? `<section class="hero done">${MASCOT()}<h2>No sessions today</h2><p>Add an assignment to schedule study time around your deadlines.</p><button class="btn primary wide" data-tab="plan">Plan your week</button><button class="btn wide" data-tab="focus">Start a focus block</button></section>` : ""}
    ${list.length ? `<div class="agenda"><div>
    ${next ? heroCard(next) : `<section class="hero done">${MASCOT()}<div class="hero-kicker">All done</div><h2>Nothing left today.</h2><p>Your evening is free. Want extra reps?</p><button class="btn wide" data-tab="focus">Start a focus block</button></section>`}
    ${locked ? `<div class="commit-strip">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}<span>Plan locked · Signed ${esc(signedLabel())}</span></div>` : ""}
    </div><div>
    <div class="section-head"><h2>Today's plan</h2><span>${list.filter((s) => s.status === "done").length} of ${list.length} done</span></div>
    <ul class="plan timeline">${list.map((s) => `
      <li class="row ${s.status}" ${s.status === "live" ? `data-open="${s.id}"` : ""}>
        <time>${clock(s.start).replace(" ", "<small>")}</small></time>
        <span class="subj">${esc(subjectIcon(s.subject))}</span>
        <div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin} min</span></div>
        ${statusPill(s)}
      </li>`).join("")}</ul></div></div>` : ""}
    ${hint ? `<div class="tip" data-reveal><b>Honest Estimates</b><span>${esc(hint[0])} takes about ${Math.round((hint[1] - 1) * 100)}% longer than estimated. ${hint[0] === "Bio" && bio ? `Sarge sets aside ${honestMinutes(50, bio)} minutes for a 50-minute chapter.` : "Sarge adds that time to your plan."}</span></div>` : ""}`;
}

function heroCard(s) {
  if (s.status === "live" && !s.actualStart) {
    return `<section class="hero alert" data-open="${s.id}">${HERO_ART}
      <div class="hero-kicker">${esc(s.subject)} started on its own at ${clock(s.start)}</div>
      <h2>You're <span data-since="${s.start}"></span></h2>
      <p>${esc(voice().late)}</p>
      <button class="btn primary big" data-act="checkin" data-id="${s.id}">I'm on it</button>
    </section>`;
  }
  if (s.status === "live") {
    return `<section class="hero live" data-open="${s.id}">${HERO_ART}
      <div class="hero-kicker">In session</div>
      <h2>${esc(s.subject)}</h2><p>${esc(s.title)}</p>
      <div class="hero-big"><span data-until="${sessionEnd(s)}"></span><small>left</small></div>
      <button class="btn big" data-open="${s.id}">Open session</button>
    </section>`;
  }
  return `<section class="hero upcoming">${HERO_ART}
    <div class="hero-kicker">Next up · ${clock(s.start)}</div>
    <h2>${esc(s.subject)}</h2><p>${esc(s.title)} · ${s.plannedMin} min</p>
    <div class="hero-big"><span data-until="${s.start}"></span><small>until auto-start</small></div>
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
    ${TL.owner === s.id ? `${camCard()}<div class="cam-timer"><span data-until="${sessionEnd(s)}"></span><small>left of ${s.plannedMin} min</small></div>` : `<div class="ring" data-ring style="--p:0"><div class="ring-inner"><span data-until="${sessionEnd(s)}"></span><small>left of ${s.plannedMin} min</small></div></div>
    ${TL.supported() && !TL.active ? `<button class="btn tl-start" data-act="session-tl" data-id="${s.id}">${svg(CAM_ICON)} Record a time-lapse</button>` : ""}`}
    ${s.slipMin > ON_TIME_MIN && !s.tag ? `<div class="tags"><p>What pulled you away?</p><div class="chips">${TAGS.map((g) => `<button class="chip" data-act="tag" data-id="${s.id}" data-tag="${g}">${g}</button>`).join("")}</div></div>` : ""}
    <div class="session-actions">
      <button class="btn" data-act="extend" data-id="${s.id}">Need 10 more min</button>
      <button class="btn" data-act="finish" data-id="${s.id}">Done with the work</button>
    </div>
    ${quitButton(s, locked)}
  </div>`;
}

function quitButton(s, locked) {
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
    <div class="two-col"><div>
    <section class="focus-setup">
      <label class="field">What are you working on?<select id="focus-subject">${subjects.map((x) => `<option ${x === p.subject ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      <div class="seg" role="group" aria-label="Focus length">
        ${FOCUS_PRESETS.map((m) => `<button class="${p.min === m ? "on" : ""}" data-act="pref-min" data-min="${m}">${m}<small>min</small></button>`).join("")}
        <button class="${!p.min ? "on" : ""}" data-act="pref-min" data-min="0">Open<small>no limit</small></button>
      </div>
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
    </div><div>

    <div class="tiles">
      <div><b>${fmtMinutes(f.todayMin)}</b><span>today</span></div>
      <div data-reveal><b><em data-count="${f.streak}">${f.streak}</em><small> day${f.streak === 1 ? "" : "s"}</small></b><span>streak</span></div>
      <div><b>${fmtMinutes(f.weekMin)}</b><span>this week</span></div>
    </div>
    ${flexStrip()}
    <section class="panel" data-reveal>
      <h2>Focus minutes by day</h2>
      <div class="bars">${f.days.map((d, i) => `<div class="bar" style="--i:${i}"><span class="bar-val">${d.min ? (d.min >= 60 ? `${Math.round(d.min / 6) / 10}h` : d.min) : "·"}</span><i style="height:${d.min ? Math.max(4, (d.min / max) * 100) : 2}%" class="${d.min ? "good" : "none"}"></i><span>${d.label}</span></div>`).join("")}</div>
    </section>
    ${f.bySubject.length ? `<section class="panel" data-reveal><h2>Where the time went</h2><ul class="subj-split">${f.bySubject.map((x, i) => `<li style="--i:${i}"><span class="subj">${esc(subjectIcon(x.subject))}</span><span class="who">${esc(x.subject)}</span><span class="split-bar"><i style="width:${Math.round((x.min / f.weekMin) * 100)}%"></i></span><b>${fmtMinutes(x.min)}</b></li>`).join("")}</ul></section>` : ""}
    ${isDemo() ? `<p class="muted center sample-line">Past focus minutes are Jordan's sample week.</p>` : ""}
    </div></div>

    <div class="section-head"><h2>Time-lapses</h2><span>${S.state.timelapses.length || ""}</span></div>
    ${S.state.timelapses.length ? `<ul class="tl-grid">${S.state.timelapses.map((x) => `
      <li><button data-act="tl-open" data-id="${x.id}" aria-label="Play ${esc(x.subject)} time-lapse">
        <img src="${x.thumb}" alt="">
        <span class="tl-badge">${speedLabel(x.interval)}</span>
        <span class="tl-meta"><b>${esc(x.subject)}</b><span>${fmtMinutes(x.focusMin)} · ${new Date(x.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></span>
      </button></li>`).join("")}</ul>`
      : `<div class="empty">${MASCOT()}<p>Turn on Time-lapse and prop your phone up. Sarge films your desk, speeds it up, and stamps your focus time on it.</p></div>`}`;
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
    ${a.partner ? `<p class="pair-line"><span class="duo"><span class="avatar">${esc(S.state.profile.name.charAt(0))}</span><span class="avatar">${esc(a.partner.charAt(0))}</span></span>Paired with ${esc(a.partner)}</p>` : ""}
    <div class="stats wide-stats">
      <div><b>${mins}</b><span>min focused</span></div>
      <div><b>${a.away.count}</b><span>times left</span></div>
      <div><b>${focusStats(S.state.focus.log, now()).streak}</b><span>day streak</span></div>
    </div>
    ${a.saving ? `<div class="tl-saving">Saving your time-lapse…</div>` : tl ? playerCard(tl) + exportArea(tl.id) : TL.supported() ? `${a.completed ? MASCOT() : ""}<p class="session-note">Turn on Time-lapse next time and Sarge turns this block into a 30 second video.</p>` : ""}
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
  const a = {
    id: `f-${Math.random().toString(36).slice(2, 9)}`,
    subject: p.subject, plannedMin: p.min, startedAt: now(), accMs: 0, runningSince: now(),
    phase: "focus", away: { count: 0, sec: 0, leftAt: null }, recording: false, partner: p.partner || null,
  };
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
    a.accMs += now() - a.runningSince;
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
  if (a.runningSince) a.accMs += t - a.runningSince;
  a.runningSince = null;
  a.phase = "done";
  a.completed = completed;
  a.focusMin = Math.max(0, Math.round(a.accMs / MIN));
  if (a.focusMin >= 1) {
    S.state.focus.log.push({ id: a.id, start: a.startedAt, end: t, focusMin: a.focusMin, subject: a.subject, sessionId: null, plannedMin: a.plannedMin, completed, away: a.away.count, awaySec: a.away.sec, timelapseId: null, partner: a.partner || null });
  }
  if (completed) {
    chime();
    celebrate();
  }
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
  haptic(200);
  if (!audio || !prefs.sounds) return;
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
    ${weekStrip(t)}
    <div class="two-col"><div>
    <div class="section-head"><h2>Tasks</h2><button class="link" data-sheet="task">+ Add task</button></div>
    ${tasks.length ? `<ul class="cards">${tasks.map((k) => {
      const f = S.state.factors[k.subject] ?? 1;
      const honest = honestMinutes(k.estimateMin, f);
      return `<li class="task ${k.done ? "is-done" : ""}">
        <button class="check" data-act="toggle-task" data-id="${k.id}" aria-label="${k.done ? "Mark not done" : "Mark done"}">${k.done ? svg('<path d="M20 6 9 17l-5-5"/>') : ""}</button>
        <div class="row-main"><strong>${esc(k.title)}</strong><span>Due ${new Date(k.due).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${esc(k.subject)}</span></div>
        <div class="est">${honest !== k.estimateMin ? `<s>${k.estimateMin}</s>` : ""}<b>${honest}</b><small>min</small></div>
      </li>`;
    }).join("")}</ul>` : `<div class="empty">${MASCOT()}<p>Add what's due. Sarge finds the time and builds your plan.</p><button class="btn primary" data-sheet="task">Add your first task</button></div>`}
    <button class="btn wide" data-act="replan">${svg('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>')} Life changed? Re-plan</button>
    <section class="commit-card ${tomorrowSigned ? "signed" : ""}">
      <div class="commit-head">${svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>')}<div><b>Hard Commitment</b><span>Your motivated self signs. Your future self can't take it back.</span></div></div>
      ${tomorrowSigned ? `<p class="signed-line">Tomorrow is signed. Those sessions can't be moved or deleted.</p>` : `<button class="btn primary wide" data-sheet="commit">Sign tomorrow's plan</button>`}
    </section>
    </div><div>
    <div class="section-head"><h2>Coming up</h2></div>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([k, list]) => `
      <h3 class="day" id="day-${k}">${new Date(list[0].start).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}${committedDay(list[0].start) ? ` <span class="pill soft">Signed</span>` : ""}</h3>
      <ul class="plan timeline">${list.map((s) => `<li class="row upcoming"><time>${clock(s.start).replace(" ", "<small>")}</small></time><span class="subj">${esc(subjectIcon(s.subject))}</span><div class="row-main"><strong>${esc(s.subject)}</strong><span>${esc(s.title)} · ${s.plannedMin} min</span></div></li>`).join("")}</ul>`).join("") : `<p class="muted">Nothing scheduled yet.</p>`}
    </div></div>`;
}

// Seven days at a glance. Dots are planned sessions; tap a day to jump to it.
function weekStrip(t) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i));
  return `<nav class="week" aria-label="This week">${days.map((ms, i) => {
    const k = dayKey(ms);
    const n = S.state.sessions.filter((s) => dayKey(s.start) === k && (s.status === "upcoming" || s.status === "live")).length;
    const d = new Date(ms);
    return `<button class="${i ? "" : "today"}" data-act="jump-day" data-day="${k}" ${n ? "" : "disabled"} aria-label="${d.toLocaleDateString("en-US", { weekday: "long" })}: ${n} session${n === 1 ? "" : "s"}">
      <small>${i ? d.toLocaleDateString("en-US", { weekday: "short" }) : "Today"}</small><b>${d.getDate()}</b><i>${Array.from({ length: Math.min(n, 4) }, () => "<span></span>").join("")}</i></button>`;
  }).join("")}</nav>`;
}

/* ---------- Slip Report ---------- */

function reportView() {
  const r = weeklyReport(S.state.history, now());
  const max = Math.max(10, ...r.days.map((d) => d.avgSlip || 0));
  return `
    <p class="eyebrow">This week</p>
    <h1>Slip Report</h1>
    <section class="score ${r.avgStartGap <= 5 ? "" : r.avgStartGap <= 10 ? "warn" : "bad"}" data-reveal>${HERO_ART}
      <div class="score-num"><span data-count="${r.avgStartGap}">${r.avgStartGap}</span><small>min</small></div>
      <p>average start gap</p>
      <span class="pill ${r.avgStartGap <= 5 ? "good" : r.avgStartGap <= 10 ? "warn" : "bad"}">${r.avgStartGap <= 5 ? "Sharp" : r.avgStartGap <= 10 ? "Getting there" : "Slipping"}</span>
    </section>
    <div class="stats" data-reveal>
      <div><b data-count="${r.onTimeRate}" data-suffix="%">${r.onTimeRate}%</b><span>on time</span></div>
      <div><b data-count="${r.sessions}">${r.sessions}</b><span>sessions</span></div>
      <div><b data-count="${r.minutesLost}">${r.minutesLost}</b><span>min lost</span></div>
    </div>
    <div class="two-col"><section class="panel" data-reveal>
      <h2>Start gap by day</h2>
      <div class="bars">${r.days.map((d, i) => `<div class="bar" style="--i:${i}"><span class="bar-val">${d.avgSlip ?? "·"}</span><i style="height:${d.avgSlip == null ? 2 : Math.max(4, (d.avgSlip / max) * 100)}%" class="${d.avgSlip == null ? "none" : d.avgSlip <= 2 ? "good" : d.avgSlip <= 8 ? "warn" : "bad"}"></i><span>${d.label}</span></div>`).join("")}</div>
    </section>
    ${r.topPulls.length ? `<section class="panel" data-reveal><h2>What pulled you away</h2><ul class="pulls">${r.topPulls.map((p, i) => `<li style="--i:${i}"><span>${esc(p.tag)}</span><b>${p.min} min</b><i style="--w:${Math.round((p.min / r.topPulls[0].min) * 100)}%"></i></li>`).join("")}</ul></section>` : ""}</div>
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
  let body = "";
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

function squadView() {
  const sq = S.state.squad;
  if (!sq) {
    return `<p class="eyebrow">Squad</p><h1>Squad</h1>
      ${flexStrip()}
      <div class="empty">${MASCOT()}<p>Your study time stays on this device. Try Jordan’s demo in Settings to see squad invites and FLEX rankings.</p></div>`;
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
    <div class="post-actions">
      <button class="btn primary" data-act="post-open" data-type="pairup">${svg('<circle cx="9" cy="8" r="3.5"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M19 3v4M17 5h4"/>')} Pair up</button>
      <button class="btn" data-act="post-open" data-type="flex">${svg(POST_ICON)} Flex</button>
    </div>
    <section class="panel">
      <h2>FLEX · Top Studier</h2>
      <p class="muted board-note">Most focus time in the last 7 days. Every minute counts equally.</p>
      <ol class="board" data-reveal>${flexBoard.map((m, i) => `<li style="--i:${i}" class="${m.you ? "you" : ""} ${m.top ? "champion" : ""}">
        <span class="rank">${m.rank}</span><span class="avatar">${esc(m.name.charAt(0))}</span>
        <span class="who">${esc(m.name)}${m.you ? " (you)" : ""}${m.top ? crown + "<small>Top Studier</small>" : ""}</span>
        <b>${fmtMinutes(m.minutes)}</b></li>`).join("")}</ol>
    </section>
    ${posts.length ? `<div class="posts">${posts.map((x) => postCard(x)).join("")}</div>` : ""}
    <section class="panel">
      <h2>Lowest start gap this week</h2>
      <ol class="board" data-reveal>${members.map((m, i) => `<li style="--i:${i}" class="${m.you ? "you" : ""}"><span class="rank">${i + 1}</span><span class="avatar">${esc(m.name.charAt(0))}</span><span class="who">${esc(m.name)}${m.you ? " (you)" : ""}</span><span class="streak">${m.streak ? `${m.streak}-day streak` : ""}</span><b>${m.avgGap} min</b></li>`).join("")}</ol>
    </section>
    <section class="panel">
      <h2>Squad alerts</h2>
      <ul class="feed">${sq.feed.map((f) => `<li><span class="avatar">${esc(f.who.charAt(0))}</span><p><b>${esc(f.who)}</b> ${esc(f.text)}</p><time>${esc(f.ago)}</time></li>`).join("")}</ul>
    </section>
    <p class="muted center">When you bail on a session, rung 3 of the Escalation Ladder tells your Squad.</p>`;
}

/* ---------------- sheets ---------------- */

const sheetWrap = (title, body, cls = "") => `<div class="scrim" data-act="close-sheet"></div><section class="sheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grabber"></div><h2>${esc(title)}</h2>${body}</section>`;

function renderSheet() {
  const sh = typeof S.sheet === "string" ? { kind: S.sheet } : S.sheet;
  if (sh.kind === "tour") return tourSheet(sh.step);
  if (sh.kind === "settings") return settingsPage();
  if (sh.kind === "name") return sheetWrap("Create a local account", nameSheet());
  if (sh.kind === "task") return sheetWrap("Add a task", taskSheet());
  if (sh.kind === "commit") return sheetWrap("Sign tomorrow's plan", commitSheet());
  if (sh.kind === "ladder") return sheetWrap(ladderTitle(sh.rung), ladderSheet(sh));
  if (sh.kind === "share") return sheetWrap("Share with your Squad", shareSheet());
  if (sh.kind === "tl") return tlSheet(sh.id);
  if (sh.kind === "post") return sheetWrap("Post to your Squad", postSheet());
  if (sh.kind === "focus-early") return sheetWrap(voice().early, focusEarlySheet());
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
    <div class="tour-step">${svg(TABS.find(([key]) => key === tab)[2])} ${step + 1} of ${tour.length}<span class="tour-dots" aria-hidden="true">${tour.map((_, i) => `<i class="${i === step ? "on" : ""}"></i>`).join("")}</span></div>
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

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  motion: '<path d="M4 12h3l3-7 4 14 3-7h3"/>',
  haptic: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M3 9v6M21 9v6"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  voice: '<path d="M4 12a8 8 0 0 1 16 0v3a3 3 0 0 1-3 3h-1v-6h4M4 12v3a3 3 0 0 0 3 3h1v-6H4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cap: '<path d="M4 19h16M6 16V9M10 16V5M14 16v-6M18 16V8"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5"/>',
  frame: '<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>',
  tour: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  download: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5"/><path d="M4 17v3h16v-3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
};
const ico = (k) => `<span class="toggle-icon">${svg(ICONS[k])}</span>`;
const hourLabel = (h, m) => clock(new Date(2027, 0, 1, h, m).getTime());

function segRow(key, value, options, label) {
  return `<div class="set-seg"><div class="set-text"><b>${label}</b></div>
    <div class="seg" role="radiogroup" aria-label="${esc(label)}" style="--n:${options.length}">
      ${options.map(([v, text, sub]) => `<button role="radio" aria-checked="${value === v}" class="${value === v ? "on" : ""}" data-act="pref" data-k="${key}" data-v="${v}">${text}${sub ? `<small>${sub}</small>` : ""}</button>`).join("")}
    </div></div>`;
}
function toggleRow(key, on, icon, title, sub) {
  return `<button class="set-row" role="switch" aria-checked="${on}" data-act="pref-toggle" data-k="${key}">${ico(icon)}<span class="set-text"><b>${title}</b><span>${sub}</span></span><span class="switch ${on ? "on" : ""}"><i></i></span></button>`;
}

// Settings: a full page with grouped lists. Device settings (look, motion, sound, voice)
// live in ui.js and stay on this device; plan settings live with the profile.
function settingsPage() {
  const off = offlineStatus();
  const st = S.state;
  const w = st?.window;
  const times = [];
  for (let h = 6; h <= 23; h++) for (const m of [0, 30]) times.push([h, m]);
  const wide = window.innerWidth >= 720;
  const body = `
    ${st ? `<div class="profile-card"><span class="avatar">${esc(st.profile.name.charAt(0))}</span><div><b>${esc(st.profile.name)}</b><span>${isDemo() ? "Jordan's demo · sample data" : "Local account · saved on this device"}</span></div></div>` : ""}
    <div class="offline ${off.ok ? "ok" : "no"}" style="margin-top:12px">${svg(off.ok ? ICONS.check : ICONS.alert)}<span>${off.text}</span></div>

    <section class="set-group"><h3>Appearance</h3><div class="set-list">
      <div class="set-seg"><div class="set-text"><b>Theme</b></div>
        <div class="theme-swatches" role="radiogroup" aria-label="Theme">
          ${[["system", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => `<button role="radio" aria-checked="${prefs.theme === v}" class="${prefs.theme === v ? "on" : ""}" data-act="pref" data-k="theme" data-v="${v}"><span class="sw ${v}"><i></i><i></i></span>${l}</button>`).join("")}
        </div></div>
      ${segRow("motion", prefs.motion, [["system", "Auto", "match device"], ["full", "Full"], ["reduced", "Reduced"]], "Motion")}
      ${wide ? toggleRow("frame", Boolean(prefs.frame), "frame", "Presenter mode", `Show Sarge inside a phone on this screen. Press <span class="kbd">P</span> to switch.`) : ""}
    </div></section>

    <section class="set-group"><h3>Sergeant</h3><div class="set-list">
      ${segRow("voice", prefs.voice, [["gentle", "Gentle", "coach"], ["firm", "Firm", "default"], ["drill", "Drill", "no mercy"]], "Voice")}
      <div class="set-row">${ico("voice")}<span class="set-text"><b>${esc(voice().nudge)}</b><span>What you hear when you try to quit</span></span></div>
      ${toggleRow("sounds", prefs.sounds, "sound", "Sounds", "Chime when a block or break ends")}
      ${toggleRow("haptics", prefs.haptics, "haptic", "Haptics", "A tap on key moments, where the phone supports it")}
    </div></section>

    ${st ? `<section class="set-group"><h3>Your plan</h3><div class="set-list">
      <label class="set-row">${ico("clock")}<span class="set-text"><b>Study from</b><span>Sessions start no earlier</span></span>
        <select data-set="start">${times.map(([h, m]) => `<option value="${h}:${m}" ${w.startH === h && w.startM === m ? "selected" : ""}>${hourLabel(h, m)}</option>`).join("")}</select></label>
      <label class="set-row">${ico("clock")}<span class="set-text"><b>Study until</b><span>No sessions after this</span></span>
        <select data-set="end">${times.map(([h, m]) => `<option value="${h}:${m}" ${w.endH === h && w.endM === m ? "selected" : ""}>${hourLabel(h, m)}</option>`).join("")}</select></label>
      <label class="set-row">${ico("cap")}<span class="set-text"><b>Daily limit</b><span>Most study time Sarge plans in a day</span></span>
        <select data-set="cap">${[60, 90, 120, 180, 240].map((m) => `<option value="${m}" ${(st.maxPerDay || 180) === m ? "selected" : ""}>${fmtMinutes(m)}</option>`).join("")}</select></label>
      <label class="set-row">${ico("timer")}<span class="set-text"><b>Default focus</b><span>Preset on the Focus tab</span></span>
        <select data-set="focus">${[...FOCUS_PRESETS, 0].map((m) => `<option value="${m}" ${st.focus.prefs.min === m ? "selected" : ""}>${m ? `${m} min` : "Open"}</option>`).join("")}</select></label>
    </div><p class="muted" style="margin:8px 6px 0;font-size:12.5px">Changing study hours or the daily limit re-plans sessions you haven't signed.</p></section>` : ""}

    <section class="set-group"><h3>Demo and help</h3><div class="set-list">
      ${isDemo() ? `<button class="set-row" data-act="demo">${ico("play")}<span class="set-text"><b>Restart Jordan's demo</b><span>Clock goes back to 5:55 PM, Calc starts in 5 min</span></span><span class="chev">›</span></button>` : `<button class="set-row" data-act="demo">${ico("play")}<span class="set-text"><b>Try Jordan's demo</b><span>Your own plan is kept safe</span></span><span class="chev">›</span></button>`}
      ${personalPlan ? `<button class="set-row" data-act="return-plan">${ico("user")}<span class="set-text"><b>Return to ${esc(personalPlan.profile.name)}’s plan</b><span>Leave the demo</span></span><span class="chev">›</span></button>` : ""}
      ${st ? `<button class="set-row" data-act="tour-start">${ico("tour")}<span class="set-text"><b>Take the tour</b><span>Five quick stops</span></span><span class="chev">›</span></button>` : ""}
      <details class="whats-built"><summary>What works in this version</summary>
        <ul>
          <li>Plans, auto-starting sessions, the Slip Tracker, Honest Estimates, Hard Commitment and the Slip Report all run on this phone, offline.</li>
          <li>The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.</li>
          <li>The Squad is sample data. Real squads require online accounts.</li>
          <li>Sessions start when Sarge is open. Background reminders need the native app.</li>
        </ul></details>
    </div></section>

    ${st ? `<section class="set-group"><h3>Data</h3><div class="set-list">
      <button class="set-row" data-act="export-data">${ico("download")}<span class="set-text"><b>Download a backup</b><span>Your plan and history as a file</span></span><span class="chev">›</span></button>
      ${!isDemo() ? `<button class="set-row" data-sheet="name">${ico("user")}<span class="set-text"><b>Start over</b><span>New account, new plan</span></span><span class="chev">›</span></button>` : `<button class="set-row" data-sheet="name">${ico("user")}<span class="set-text"><b>Leave demo and create account</b><span>Make it yours</span></span><span class="chev">›</span></button>`}
      ${S.confirmReset ? `<div class="confirm-row"><p>Erase everything on this device? Plans, history and time-lapses go away for good.</p><div><button class="btn" data-act="reset-cancel">Keep it</button><button class="btn primary" style="background:var(--red);color:var(--bg)" data-act="reset-all">Erase</button></div></div>`
        : `<button class="set-row danger" data-act="reset-ask">${ico("trash")}<span class="set-text"><b>Erase all data</b><span>Removes everything Sarge saved here</span></span></button>`}
    </div></section>` : ""}

    <div class="set-foot">${LOGO}<span>Sarge · Other apps plan your day. Sarge makes sure you do it.</span><span>Nashua High School South · DECA ICDC 2027</span></div>
    <button class="btn ghost wide" data-act="close-sheet">Done</button>`;
  return sheetWrap("Settings", body, "page");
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
  return voice()[rung.key];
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
  const { blocks, unscheduled } = schedule(tasks, { now: t, window: st.window, factors: st.factors, busy, maxPerDay: st.maxPerDay || 180 });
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
    scrollToTop();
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
      scrollToTop();
      return render();
    }
    case "demo":
      return startDemo();
    case "tour-end":
    case "close-sheet":
      return closeSheet();
    case "pref":
      haptic();
      setPref(el.dataset.k, el.dataset.v);
      return render();
    case "pref-toggle":
      setPref(el.dataset.k, !prefs[el.dataset.k]);
      haptic();
      if (el.dataset.k === "frame") scrollToTop();
      return render();
    case "jump-day": {
      const target = document.getElementById(`day-${el.dataset.day}`);
      target?.scrollIntoView({ behavior: noMotion() ? "auto" : "smooth", block: "start" });
      return;
    }
    case "export-data": {
      const blob = new Blob([JSON.stringify({ app: "Sarge", exportedAt: new Date().toISOString(), state: { ...st, timelapses: st.timelapses.map(({ thumb, ...x }) => x) } }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sarge-backup-${dayKey(Date.now())}.json`;
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return toast("Backup downloaded.");
    }
    case "reset-ask":
      S.confirmReset = true;
      return render();
    case "reset-cancel":
      S.confirmReset = false;
      return render();
    case "reset-all": {
      stopFocusHard();
      (st?.timelapses || []).forEach((x) => deleteFrames(x.id).catch(() => {}));
      try {
        localStorage.removeItem(KEY);
        localStorage.removeItem(PERSONAL_KEY);
      } catch { /* nothing saved */ }
      S.state = null;
      personalPlan = null;
      S.sheet = null;
      S.confirmReset = false;
      S.tab = "today";
      S.sessionOpen = null;
      $("#app").innerHTML = "";
      $("#session").innerHTML = "";
      $("#focus").innerHTML = "";
      document.body.classList.remove("in-session");
      render();
      return toast("Everything is erased.");
    }
    case "checkin": {
      const t = now();
      s.actualStart = t;
      s.slipMin = slipMinutes(s.start, t);
      st.history.push({ plannedStart: s.start, slipMin: s.slipMin, subject: s.subject, tag: null });
      S.sessionOpen = s.id;
      save();
      render();
      haptic(isOnTime(s.slipMin) ? 15 : 40);
      return toast(isOnTime(s.slipMin) ? voice().ontime : voice().slip(s.slipMin));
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
      return toast(voice().stay);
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
      scrollToTop();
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
      scrollToTop();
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

document.addEventListener("change", (e) => {
  const set = e.target.dataset?.set;
  if (set && S.state) {
    const st = S.state;
    if (set === "start" || set === "end") {
      const [h, m] = e.target.value.split(":").map(Number);
      const next = { ...st.window, ...(set === "start" ? { startH: h, startM: m } : { endH: h, endM: m }) };
      if (next.endH * 60 + next.endM - (next.startH * 60 + next.startM) < 60) {
        toast("Give Sarge at least an hour to plan in.");
        return render();
      }
      st.window = next;
      replan(true);
      toast(`Study hours: ${hourLabel(next.startH, next.startM)} to ${hourLabel(next.endH, next.endM)}. Plan rebuilt.`);
    } else if (set === "cap") {
      st.maxPerDay = Number(e.target.value);
      replan(true);
      toast(`Up to ${fmtMinutes(st.maxPerDay)} a day. Plan rebuilt.`);
    } else if (set === "focus") {
      st.focus.prefs.min = Number(e.target.value);
      toast("Default focus length saved.");
    }
    save();
    return render();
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
  if (e.key === "Escape" && S.sheet) return closeSheet();
  // P toggles presenter mode on a laptop (not while typing).
  if ((e.key === "p" || e.key === "P") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest("input, select, textarea") && window.innerWidth >= 720) {
    setPref("frame", !prefs.frame);
    scrollToTop();
    render();
    toast(prefs.frame ? "Presenter mode on. Press P to leave." : "Presenter mode off.");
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
initScroll();
render();
// The fake status bar in presenter mode shows the app's clock (the demo clock in the demo).
setInterval(() => {
  const el = $(".device-time");
  if (el && isFramed()) el.textContent = new Date(now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/, "");
}, 1000);
if (!S.state && !noMotion()) {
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
