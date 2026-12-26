// Sarge UI layer: device settings, theme, motion, haptics, scroll effects, reveals,
// celebrations, sheet dragging and the presenter phone frame. No app state lives here.

const PREFS_KEY = "sarge.prefs";
const DEFAULTS = { theme: "system", motion: "system", haptics: true, sounds: true, voice: "plain", scenery: "auto", frame: false };
const root = document.documentElement;
const systemReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function readPrefs() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

// Device settings. They stay on this device and are not part of a plan backup.
export const prefs = readPrefs();

// Settings › Erase everything: back to the defaults, with nothing left in storage.
export function clearPrefs() {
  Object.assign(prefs, DEFAULTS);
  localStorage.removeItem(PREFS_KEY);
  applyPrefs();
}

export function setPref(key, value) {
  if (!(key in DEFAULTS)) return;
  prefs[key] = value;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* settings still apply for this visit */
  }
  applyPrefs();
}

// iPhones before iOS 17.5 don't know light-dark(). Write both palettes out for them, read from the same list in app.css.
if (!CSS.supports("color", "light-dark(#000, #fff)")) {
  const list = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((rule) => rule.selectorText === ":root").style;
  const pairs = [...list].map((name) => [name, ...(/light-dark\((.+), (.+)\)/.exec(list.getPropertyValue(name)) || []).slice(1)]).filter((pair) => pair[2]);
  const palette = (n) => pairs.map((pair) => `${pair[0]}:${pair[n]}`).join(";");
  const style = document.createElement("style");
  style.textContent = `:root{${palette(1)}} :root[data-theme="dark"],.vista,.welcome,#session,#focus,#sheet.dark{${palette(2)}}`;
  document.head.append(style);
}

export const noMotion = () => prefs.motion === "reduced" || (prefs.motion === "system" && systemReduce.matches);
export const isDark = () => prefs.theme === "dark" || (prefs.theme === "system" && systemDark.matches);
// The phone frame only makes sense on a screen wide enough to show it with room around it.
export const canFrame = () => window.innerWidth >= 720;
export const isFramed = () => Boolean(prefs.frame) && canFrame();
// A real one, with a clock above the page.
const touch = window.matchMedia("(hover: none) and (pointer: coarse)");
export const onPhone = () => touch.matches && !isFramed();

export function applyPrefs() {
  root.style.colorScheme = prefs.theme === "system" ? "light dark" : prefs.theme;
  root.dataset.theme = isDark() ? "dark" : "light";
  root.classList.toggle("calm", noMotion());
  root.classList.toggle("framed", isFramed());
  fitFrame();
  tint();
}

// The browser bar, or the strip behind a phone's clock, goes on where the page stops: it takes the color of the sky
// in the painting, of the top bar once that has filled in, or of the page. A popup darkens it along with the rest.
// Android and older iPhones read it from <meta name="theme-color">, newer iPhones from #roof (see app.css).
let sky = null;
let shade = 0;
let scrolled = 0; // 0 at the top of a screen, 1 once the top bar has filled in
const over = (under, color, amount) => under.map((v, i) => v + (color[i] - v) * amount);
function tint() {
  let color = isDark() ? [12, 19, 15] : [246, 245, 234];
  if (root.classList.contains("on-art") && sky) color = over(sky, [10, 28, 20], shore < Infinity ? scrolled * .46 : 0); // no top bar over a full screen
  if (isFramed()) color = [11, 31, 20]; // the wall behind the phone
  const roof = `rgb(${over(color, [5, 11, 8], shade).map(Math.round).join(" ")})`;
  if (roof === root.style.getPropertyValue("--roof")) return;
  root.style.setProperty("--roof", roof);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute("media");
    m.content = roof;
  });
}
// The color at the top edge of the painting, as [r, g, b]. js/scene.js calls this while one turns into another.
export function setSky(color) {
  sky = color;
  tint();
}
// How dark the page is behind a popup, 0 to 1.
export function setShade(amount) {
  shade = amount;
  tint();
}
systemReduce.addEventListener?.("change", applyPrefs);
systemDark.addEventListener?.("change", applyPrefs);

/* ---------------- presenter frame ---------------- */

const FRAME_W = 417; // 393 pt screen + bezel
const FRAME_H = 876; // 852 pt screen + bezel

function fitFrame() {
  if (!isFramed()) return root.style.removeProperty("--frame-scale");
  const s = Math.min(1, (window.innerHeight - 48) / FRAME_H, (window.innerWidth - 48) / FRAME_W);
  root.style.setProperty("--frame-scale", s.toFixed(3));
}
let resizeRaf = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    const was = root.classList.contains("framed");
    applyPrefs();
    if (was !== isFramed()) onScroll();
  });
});

// The element that scrolls: the phone screen in presenter mode, the page otherwise.
const scroller = () => (isFramed() ? document.getElementById("screen") : null);
export const scrollY = () => (scroller() ? scroller().scrollTop : window.scrollY);
export function scrollTo(y) {
  const el = scroller();
  if (el) el.scrollTop = y;
  else window.scrollTo(0, y);
}
export function scrollToTop() {
  scrollTo(0);
  window.scrollTo(0, 0);
  onScroll();
}

/* ---------------- running clocks ---------------- */

// Lexend's digits have different widths, so a running clock would shuffle sideways every second.
// Each digit gets a box of the same width. One that changed rises into place like a bubble while the old one drifts off.
export function setDigits(el, text, rise = true) {
  const was = el.textContent;
  if (was === text) return;
  if (!rise && was.length === text.length && was.replace(/\d/g, "0") === text.replace(/\d/g, "0")) {
    el.querySelectorAll(".digit > i").forEach((digit, i) => (digit.textContent = text.replace(/\D/g, "")[i]));
    return;
  }
  el.replaceChildren(...[...text].map((ch, i) => {
    if (!/\d/.test(ch)) return ch;
    const box = document.createElement("i"), digit = document.createElement("i");
    box.className = "digit";
    digit.textContent = ch;
    box.append(digit);
    if (rise && was.length === text.length && was[i] !== ch) box.dataset.was = was[i];
    return box;
  }));
}

/* ---------------- scroll: collapsing large title, header hairline ---------------- */

let scrollRaf = 0;
let shore = 0;
let moved = () => {};
function onScroll() {
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const y = scrollY();
    scrolled = Math.max(0, Math.min(1, y / 64));
    root.style.setProperty("--s", scrolled.toFixed(3));
    root.classList.toggle("scrolled", y > 4);
    root.classList.toggle("collapsed", y > 52);
    setShore(shore);
    moved(y);
  });
}
// Where the painting ends and the page begins. The top bar is light on one and dark on the other.
export function setShore(at) {
  shore = at;
  root.classList.toggle("on-art", scrollY() < at - 56);
  tint();
}
// onMove: called with the scroll position, at most once a frame.
export function initScroll(onMove) {
  moved = onMove;
  window.addEventListener("scroll", onScroll, { passive: true });
  document.getElementById("screen")?.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

/* ---------------- reveal on scroll + count-up numbers ---------------- */

let observer = null;
function countUp(el) {
  const target = Number(el.dataset.count);
  if (!Number.isFinite(target) || noMotion()) return;
  const suffix = el.dataset.suffix || "";
  const start = performance.now();
  const dur = 900;
  const step = (t) => {
    if (!el.isConnected) return;
    const p = Math.min(1, (t - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${Math.round(target * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = `0${suffix}`;
  requestAnimationFrame(step);
}

// animate: true right after moving to a screen, so charts grow in as they scroll into view.
// After any other re-render (a tap, a tick) everything shows in its final state at once.
export function reveal(scope, animate) {
  observer?.disconnect();
  const items = [...scope.querySelectorAll("[data-reveal]")];
  if (!animate || noMotion() || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      e.target.querySelectorAll("[data-count]").forEach(countUp);
      if (e.target.matches("[data-count]")) countUp(e.target);
      observer.unobserve(e.target);
    }
  }, { root: scroller(), threshold: 0.18 });
  items.forEach((el) => observer.observe(el));
}

/* ---------------- haptics ---------------- */

// Android: the Vibration API. iPhone Safari has no vibration API, but toggling a native
// switch control gives a light system tap on iOS 18 and newer. Elsewhere this does nothing.
let hapticLabel = null;
export function haptic(strength = 10) {
  if (!prefs.haptics) return;
  if (navigator.vibrate) {
    navigator.vibrate(strength);
    return;
  }
  if (!hapticLabel) {
    hapticLabel = document.createElement("label");
    hapticLabel.className = "offscreen";
    hapticLabel.setAttribute("aria-hidden", "true");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    hapticLabel.append(input);
    document.body.append(hapticLabel);
  }
  hapticLabel.click();
}

/* ---------------- celebration: falling chevrons ---------------- */

export function celebrate() {
  if (noMotion()) return;
  const host = isFramed() ? document.getElementById("device") : document.body;
  const canvas = document.createElement("canvas");
  canvas.className = "confetti";
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = host === document.body ? window.innerWidth : host.clientWidth;
  const h = host === document.body ? window.innerHeight : host.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const colors = ["#a3cc93", "#457d58", "#f6f6e9", "#e9c46a", "#7d9b76"];
  const bits = Array.from({ length: 70 }, () => ({
    x: w / 2 + (Math.random() - 0.5) * w * 0.3,
    y: h * 0.38,
    vx: (Math.random() - 0.5) * 9,
    vy: -6 - Math.random() * 8,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    s: 7 + Math.random() * 7,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  const frame = (t) => {
    const age = t - start;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 1200) / 600);
    for (const b of bits) {
      b.vy += 0.32;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.strokeStyle = b.c;
      ctx.lineWidth = b.s / 3.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-b.s / 2, b.s / 4);
      ctx.lineTo(0, -b.s / 4);
      ctx.lineTo(b.s / 2, b.s / 4);
      ctx.stroke();
      ctx.restore();
    }
    if (age < 1800) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

/* ---------------- sheets: drag down to dismiss ---------------- */

export function enableSheetDrag(sheetRoot, close) {
  const panel = sheetRoot.querySelector(".sheet");
  if (!panel || panel.dataset.drag) return;
  panel.dataset.drag = "1";
  let startY = 0;
  let dy = 0;
  let dragging = false;
  let startT = 0;
  panel.addEventListener("pointerdown", (e) => {
    // Only the grabber and the title drag, so scrolling and tapping inside a sheet stay normal.
    if (!e.target.closest(".grabber, .sheet > h2")) return;
    dragging = true;
    startY = e.clientY;
    startT = performance.now();
    dy = 0;
    panel.setPointerCapture(e.pointerId);
    panel.style.transition = "none";
  });
  panel.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - startY);
    panel.style.transform = `translateY(${dy}px)`;
    const scrim = sheetRoot.querySelector(".scrim");
    if (scrim) scrim.style.opacity = String(Math.max(0.2, 1 - dy / 400));
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    const fast = dy / Math.max(1, performance.now() - startT) > 0.6;
    panel.style.transition = "";
    const scrim = sheetRoot.querySelector(".scrim");
    if (dy > 120 || (fast && dy > 30)) {
      close();
    } else {
      panel.style.transform = "";
      if (scrim) scrim.style.opacity = "";
    }
  };
  panel.addEventListener("pointerup", end);
  panel.addEventListener("pointercancel", end);
}

applyPrefs();
