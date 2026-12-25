// The first screen: Jordan's Tuesday evening in six paintings.
//
// The page is a tall, empty track, and everything you see is pinned in front of it. Scrolling moves a playhead:
// the words change over, the next painting spreads across the screen and the bear sails on.
// Left alone it plays by itself, because that is what Sarge does at 6:00 PM.

import * as Art from "./receipt.js";
import { tonight } from "./demo.js";
import { noMotion, scrollY, scrollTo, setDigits } from "./ui.js";

const COUNT = 9; // seconds until 6:00 PM when the page opens
const BLOCK = 50; // minutes of Calc
const BREATH = 8; // seconds, in and out
const LOW = .17; // how much of the screen is water at low tide

// art: the painting. boat: how far across the screen the bear floats, 0 to 1. mood: how it takes things.
// level: how high the water stands. brim is just above the words (on a laptop, below them), high just below the heading.
// from: what the next painting spreads out of when nobody touched the screen.
// stay: seconds until the story moves on. long: extra screens of scrolling, for a scene that moves with your finger.
const SCENES = [
  { art: "dusk", boat: .92, mood: "okay", stay: COUNT, from: ".count", level: (s) => s.brim },
  { art: "storm", boat: .06, mood: "worried", stay: 9, from: ".on-it", level: () => LOW },
  { art: "sierra", boat: .8, mood: "proud", stay: 12, long: 1.2, from: ".left", level: (s) => LOW + (s.high - LOW) * s.part },
  { art: "pond", boat: .5, mood: "okay", stay: BREATH, from: ".breath", level: (s) => s.brim + s.swell * s.breath() },
  { art: "aurora", boat: .97, mood: "proud", stay: 9, from: ".slip", level: (s) => s.brim },
  { art: "summit", boat: .92, mood: "proud", level: (s) => s.above },
];
const LAST = SCENES.length - 1;

const PLAY = '<path d="M8 5.5v13l11-6.5z"/>';
const PAUSE = '<path d="M9 5.5v13M15 5.5v13"/>';

// logo, gear, boat and marks (the ones the water rises past) are the app's own drawings.
export function landing({ logo, gear, boat, marks }) {
  const words = [`
      <p class="eyebrow">Jordan’s Tuesday · 5:59 PM</p>
      <h1>Make time to study.</h1>
      <p>Add a deadline and Sarge finds time for it.</p>
      <p class="until" aria-hidden="true"><span class="count"></span> until Calc starts</p>`, `
      <p class="eyebrow">6:00 PM</p>
      <h2>Calc starts by&nbsp;itself.</h2>
      <p class="slip-clock" aria-hidden="true"></p>
      <p>No start button to put off. The clock runs until you sit down.</p>
      <button class="btn on-it" data-act="story-next">I’m on it</button>`, `
      <p class="eyebrow"></p>
      <h2>The water rises while you&nbsp;work.</h2>
      <div class="tide"><span class="left" aria-hidden="true"></span><small>left of ${BLOCK}&nbsp;min</small><p>At the top mark, you’re done.</p></div>
      ${marks(BLOCK)}`, `
      <p class="breath" aria-hidden="true"><b>Breathe in</b><b>Breathe out</b></p>
      <p class="eyebrow">7:20 PM</p>
      <h2>YouTube? One breath first.</h2>
      <p>Open it from Sarge and you get one slow breath to change your mind.</p>`, `
      <div class="boat slip" data-boat=".3"><canvas width="900" height="1080" role="img" aria-label="Jordan’s Slip Receipt: ${tonight.finished} of ${tonight.planned} blocks finished, ${tonight.slips} slip, longest focus ${tonight.longest} minutes"></canvas></div>
      <p class="eyebrow">9:00 PM</p>
      <h2>See how the day&nbsp;went.</h2>
      <p>Your Slip Receipt shows what you planned, what you finished and how often you slipped.</p>`, `
      <p class="eyebrow">Wednesday · 7:00 AM</p>
      <h2>Your turn.</h2>
      <p>Ready now? Start a focus timer whenever you like.</p>
      <form class="stack" id="name-form">
        <label class="field">First name<input id="name-input" maxlength="30" autocomplete="given-name" placeholder="Your name" required></label>
        <p class="fine">Your plan is saved in this browser on this device.</p>
        <label class="tour-opt"><input type="checkbox" id="show-tour"> Give me a quick tour</label>
        <button class="btn primary big" type="submit">Get started</button>
        <button class="btn big" type="button" data-act="demo">Try Jordan’s demo</button>
      </form>`];
  const beats = SCENES.map(({ art, long = 0 }, n) => `<section class="beat" data-beat="${art}" style="--long:${long}"><div class="words">${words[n]}</div></section>`);
  return `<main class="welcome">
    <header class="story-top">
      <div class="story-bar" aria-hidden="true">${"<i></i>".repeat(SCENES.length)}</div>
      <div class="brand">${logo} Sarge</div>
      <button class="icon-btn story-play" data-act="story-play"></button>
      <button class="icon-btn" data-sheet="settings" aria-label="Settings">${gear}</button>
    </header>
    ${beats.shift()}
    <div class="dock">
      <button class="btn primary big" data-act="story-start">Get started</button>
      <button class="btn big" data-act="demo">Try Jordan’s demo</button>
    </div>
    ${beats.join("")}
    <div class="boat bear" data-boat="${SCENES[0].boat}">${boat}</div>
  </main>`;
}

const between = (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a)));
const ease = (x) => (x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);
const two = (n) => String(Math.floor(n)).padStart(2, "0");
const time = (seconds) => `${two(seconds / 60)}:${two(seconds % 60)}`;
const snaps = window.matchMedia("(hover: none) and (pointer: coarse)"); // phones, where the stylesheet stops every swipe at a scene

export class Story {
  // show: has the scenery look at view() again, with the new painting spreading from [x, y] in the window.
  // mood: gives the bear another face.
  constructor({ show, mood }) {
    Object.assign(this, { show, mood });
    for (const type of ["pointerdown", "touchmove", "wheel"]) window.addEventListener(type, (e) => this.touched(e), { passive: true });
    window.addEventListener("keydown", (e) => this.key(e));
    this.size = new ResizeObserver(() => this.measure());
  }

  open(root) {
    if (this.root === root) return this.measure(); // a setting changed, or presenter mode
    const all = (sel) => [...root.querySelectorAll(sel)];
    Object.assign(this, {
      root, at: -1, off: 0, part: 0, here: 0, wait: 0, rest: 0, playing: true, move: null, spot: null, last: 0,
      beats: all(".beat"), words: all(".words"), bars: all(".story-bar i"), breaths: all(".breath b"),
      bear: root.querySelector(".bear"), dock: root.querySelector(".dock"), play: root.querySelector(".story-play"),
    });
    root.addEventListener("click", (e) => {
      // A tap on the painting turns the page, and the next one spreads from the finger.
      if (this.at < LAST && !e.target.closest("button")) this.go(this.at + 1);
    });
    root.addEventListener("focusin", (e) => {
      const n = this.beats.findIndex((el) => el.contains(e.target));
      if (n >= 0 && n !== this.at) this.go(n);
    });
    scrollTo(0);
    this.measure();
    this.size.observe(this.beats[0]);
    const receipt = root.querySelector(".slip canvas");
    const print = () => {
      Art.draw(receipt, tonight, null, "Forest");
      if (this.root === root) this.show();
    };
    print();
    document.fonts?.load('600 32px "Lexend"').then(print).catch(() => {}); // the words are a different height in it
  }

  close() {
    if (!this.root) return;
    this.stop();
    this.size.disconnect();
    this.root = null;
  }

  // Where each scene starts on the track, and how much room it has to scroll in before the next.
  measure() {
    this.step = this.beats[0].offsetHeight;
    this.stops = this.beats.map((el, n) => ({ y: el.offsetTop, room: n < LAST ? el.offsetHeight - this.step : 0 }));
    if (this.at >= 0) scrollTo(this.stops[this.at].y + this.stops[this.at].room * this.part); // turned on its side: same scene
    this.scrolled(scrollY());
    if (!noMotion() && !this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  scrolled(y) {
    if (!this.root) return;
    if (y !== this.y) this.rest = 0;
    this.y = y;
    const at = this.stops.findLastIndex((stop, n) => !n || y >= stop.y - this.step / 2);
    // How far past each scene the page is, in scenes. Words leave upwards with your finger, and the next ones come up from below.
    const offs = this.stops.map((stop, n) => (y < stop.y ? y - stop.y : n < LAST ? Math.max(0, y - stop.y - stop.room) : 0) / this.step);
    this.off = offs[at];
    this.part = this.stops[at].room ? between(this.stops[at].y, this.stops[at].y + this.stops[at].room, y) : 0;
    offs.forEach((off, n) => {
      const { style } = this.words[n];
      style.opacity = n === at ? 1 - (noMotion() ? 0 : between(.2, .48, Math.abs(off))) : 0;
      style.transform = noMotion() || !off || Math.abs(off) > 1 ? "" : `translateY(${(-off * 90).toFixed(1)}px)`;
      this.beats[n].classList.toggle("on", n === at);
    });
    if (at !== this.at) this.enter(at);
    else this.tell();
    this.swap();
  }

  // The last scene has its own two buttons, in the same place as the dock's. They trade places once the page has come to rest there.
  swap() {
    if (this.at !== LAST || this.off < -.01) this.dock.inert = false;
    else if (noMotion() || this.rest > .2) this.dock.inert = true;
  }

  enter(at) {
    const origin = this.at >= 0 && !this.spot && this.root.querySelector(SCENES[this.at].from)?.getBoundingClientRect();
    this.at = at;
    this.here = at === 1 && !this.runs() ? 5 : 0; // standing still, the storm shows a few seconds on its clock
    this.wait = Math.max(this.wait, 1.5);
    this.label();
    this.mood(this.bear, SCENES[at].mood);
    this.tell(); // first, so view() can measure the clock
    this.show(origin ? [origin.x + origin.width / 2, origin.y + origin.height / 2] : this.spot);
  }

  // What the scenery needs, see Scene.show().
  view() {
    const { art, level, boat, long } = SCENES[this.at];
    const words = this.words[this.at];
    const tall = this.words[0].offsetHeight;
    const wide = Number(getComputedStyle(this.root).getPropertyValue("--wide")); // the words keep to the left, and everything afloat to the right
    const end = (el) => el.offsetTop + el.offsetHeight;
    const top = words.querySelector(".eyebrow").offsetTop;
    const under = (el) => 1 - (end(el) + 84) / tall; // leaves room for the bear
    this.above = 1 - Math.max(wide ? 150 : 0, top - 34) / tall;
    this.brim = wide ? 126 / tall : this.above;
    this.high = wide ? 1 - Math.max(.14, 78 / tall) : under(this.words[2].querySelector("h2"));
    this.swell = wide ? .08 : Math.max(.03, Math.min(.1, under(this.words[3].querySelector(".breath")) - this.brim));
    this.root.style.setProperty("--low", LOW); // for the marks
    this.root.style.setProperty("--high", this.high.toFixed(3));
    for (const el of this.root.querySelectorAll("[data-boat]")) {
      const at = el === this.bear ? boat : .3;
      el.dataset.boat = wide ? .5 + at * .44 : at;
    }
    const want = { art, next: SCENES[this.at + 1]?.art, level: () => level(this), title: 40, shade: top };
    if (!wide && art === "storm") Object.assign(want, { title: end(words.lastElementChild), shade: tall });
    if (long) {
      const clock = words.querySelector(".left");
      const { offsetLeft: left, offsetTop: above, offsetWidth: width, offsetHeight: height } = clock;
      Object.assign(want, { pan: () => this.part, pace: 6, timer: { left, right: left + width, top: above, bottom: above + height } });
      if (!wide) Object.assign(want, { title: end(words.querySelector("h2")), shade: tall, spot: [left + width / 2, above + height / 2, 190, 120] });
    }
    return want;
  }

  // One slow breath, from 0 to 1 and back.
  breath() {
    return .5 - .5 * Math.cos((this.here / BREATH) * Math.PI * 2);
  }

  runs() {
    return this.playing && !noMotion();
  }

  // The clocks of the scene on screen, and the bars on top.
  tell() {
    const { at, part, here } = this;
    const find = (sel) => this.words[at].querySelector(sel);
    if (at === 0) setDigits(find(".count"), time(Math.max(0, Math.ceil(COUNT - here))));
    if (at === 1) setDigits(find(".slip-clock"), `${time(here)} late`);
    if (at === 2) {
      setDigits(find(".left"), time((1 - part) * BLOCK * 60), false);
      find(".eyebrow").textContent = `6:${two(part * BLOCK)} PM`;
    }
    if (at === 3) {
      const x = this.runs() ? (here / BREATH) % 1 : .25;
      this.breaths[0].style.opacity = between(.02, .12, x) - between(.4, .5, x);
      this.breaths[1].style.opacity = between(.5, .6, x) - between(.88, .98, x);
    }
    const now = this.stops[at].room ? part : this.runs() && at < LAST ? here / SCENES[at].stay : 1;
    this.bars.forEach((bar, n) => bar.style.setProperty("--f", n < at ? 1 : n > at ? 0 : Math.min(1, now).toFixed(3)));
  }

  // A finger or a wheel: the story waits a moment, and the next painting starts from there.
  touched(e) {
    if (!this.root) return;
    const { clientX, clientY } = e.touches?.[0] || e;
    this.spot = [clientX, clientY];
    this.hold();
  }

  // Arrow keys and what a presenter's clicker sends turn the page too.
  key(e) {
    if (!this.root || this.root.closest("[inert]") || e.ctrlKey || e.metaKey || e.altKey) return;
    this.spot = null;
    this.hold();
    const turn = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!turn || e.target.closest?.("input")) return;
    // Up and down scroll through a long scene first, like they do on any page.
    const more = this.stops[this.at].room && (turn > 0 ? this.part < .99 : this.part > .01);
    if (more && ["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    this.go(this.at + turn);
  }

  hold() {
    this.rest = 0;
    this.wait = 4;
    this.stop();
  }

  go(n) {
    const to = Math.max(0, Math.min(n, LAST));
    if (!noMotion() && Math.abs(to - this.at) <= 1) return this.roll(this.stops[to].y, .95);
    this.stop();
    scrollTo(this.stops[to].y);
    this.scrolled(this.stops[to].y);
  }

  // Rolls the page to y. The class keeps it from snapping to a scene on the way.
  roll(y, seconds, pace = ease) {
    this.move = { from: scrollY(), to: y, seconds, pace, done: 0 };
    document.documentElement.classList.add("moving");
  }

  stop() {
    this.move = null;
    document.documentElement.classList.remove("moving");
  }

  toggle() {
    const over = this.at === LAST;
    this.playing = over || !this.playing;
    if (over) this.go(0);
    else this.label();
  }

  label() {
    const on = this.playing && this.at < LAST;
    this.play.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${on ? PAUSE : PLAY}</svg>`;
    this.play.setAttribute("aria-label", on ? "Pause the story" : this.at < LAST ? "Play the story" : "Play the story again");
  }

  frame(t) {
    this.raf = 0;
    if (!this.root || noMotion()) return;
    this.raf = requestAnimationFrame((next) => this.frame(next));
    const dt = this.last ? Math.min(.1, (t - this.last) / 1000) : 0;
    this.last = t;
    if (this.root.closest("[inert]")) return; // a popup is open
    this.wait -= dt;
    this.rest += dt;
    this.swap();
    const { move } = this;
    if (move) {
      move.done = Math.min(1, move.done + dt / move.seconds);
      scrollTo(move.from + (move.to - move.from) * move.pace(move.done));
      this.scrolled(scrollY());
      if (move.done === 1) this.stop();
    } else if (this.rest > .2 && Math.abs(this.off) > .01 && !snaps.matches) this.go(this.at); // stopped between two scenes
    if (!this.runs() || this.at === LAST) return;
    this.here += dt;
    this.tell();
    if (this.move || this.wait > 0) return;
    this.spot = null;
    const { room, y } = this.stops[this.at];
    const { stay } = SCENES[this.at];
    if (room && this.part < .99) this.roll(y + room, (stay - 2) * (1 - this.part), (x) => x);
    else if (this.here >= stay) this.go(this.at + 1);
  }
}
