// The first screen: put in your name while a day goes by.
//
// Behind the form the bear sails past one painting after another, from sunrise to moonlight, on a lake that mirrors them.
// It answers you, too. Letters land in the water like drops and turn up on the boat, and a tap on the painting
// brings the next one.

import { PAINTINGS, skyArt } from "./scene.js";
import { prefs, noMotion } from "./ui.js";

// The day in order. It opens on the painting that matches the sky outside.
const DAY = ["summit", "lake", "oxbow", "merced", "dusk", "storm", "aurora", "moon"];
const STAY = 9; // seconds until the next painting
const GLIDE = 12; // seconds one needs to go past, a bit longer than it stays, so it never stands still
const CROSSING = 22; // seconds the bear takes from one side to the other
const TIDE = .04; // how far a name lifts the water, in screens

// logo, gear and boat are the app's own drawings.
export const startPage = ({ logo, gear, boat }) => `<main class="welcome start">
    <header class="welcome-top">
      <div class="brand">${logo} Sarge</div>
      <button class="icon-btn" data-sheet="settings" aria-label="Settings">${gear}</button>
    </header>
    <div class="hello">
      <h1>Make time to study.</h1>
      <p>Add a deadline and Sarge finds time for it.</p>
    </div>
    <i class="waterline"></i>
    <form id="name-form">
      <label class="field">First name<input id="name-input" maxlength="30" autocomplete="given-name" enterkeyhint="go" placeholder="Your name" required></label>
      <label class="tour-opt"><input type="checkbox" id="show-tour"> Give me a quick tour</label>
      <div class="pair">
        <button class="btn primary big" type="submit">Get started</button>
        <button class="btn big" type="button" data-act="demo">Try Jordan’s demo</button>
      </div>
      <p class="fine">Your plan is saved in this browser on this device.</p>
    </form>
    <div class="boat" data-boat=".5" aria-hidden="true">${boat}<b class="hull"></b></div>
  </main>`;

export class Start {
  // show: has the scenery look at view() again, with the new painting spreading from [x, y] in the window.
  // ring: a drop lands in the water at [x, y]. mood: gives the bear another face.
  // depth: how far down the picture that height in the window is.
  constructor({ show, ring, mood, depth }) {
    Object.assign(this, { show, ring, mood, depth });
  }

  open(root) {
    if (this.root === root) return;
    const find = (sel) => root.querySelector(sel);
    Object.assign(this, {
      root, n: DAY.indexOf(skyArt(Date.now())), here: 0, since: performance.now(), proud: 0,
      hello: find(".hello"), line: find(".waterline"), form: find("form"), input: find("#name-input"), boat: find(".boat"), hull: find(".hull"),
    });
    this.input.addEventListener("input", () => this.typed());
    root.addEventListener("click", (e) => {
      if (!e.target.closest("form, header")) this.next([e.clientX, e.clientY]);
    });
    this.clock = setInterval(() => this.second(), 1000);
  }

  close() {
    clearInterval(this.clock);
    this.root = null;
  }

  // What the scenery needs, see Scene.show(). tall: how much of the picture is on screen.
  view(tall) {
    const layout = getComputedStyle(this.root);
    const [wide, from, to] = ["--wide", "--from", "--to"].map((name) => Number(layout.getPropertyValue(name)));
    const { offsetTop: top, offsetHeight: height } = this.hello;
    const want = {
      art: this.art(), next: DAY[(this.n + 1) % DAY.length], mirror: true, swell: 3,
      level: () => 1 - this.water() / tall + (Math.min(8, this.input.value.length) / 8) * TIDE,
      title: wide ? 40 : top + height, shade: wide ? top - 60 : this.form.offsetTop + 15,
    };
    // It sails across and back, and slows down at the turns.
    const trip = () => .5 + .5 * Math.sin(((performance.now() - this.since) / 1000 / CROSSING) * Math.PI);
    this.boat.dataset.boat = (from + to) / 2;
    if (!noMotion()) Object.assign(want, { glide: GLIDE, sail: () => from + (to - from) * trip() });
    return want;
  }

  // Someone who picked a painting in Settings keeps it.
  art() {
    return PAINTINGS[prefs.scenery] ? prefs.scenery : DAY[this.n];
  }

  // How far down the water starts. Measured each time, because the page can move while the picture stays put.
  water() {
    return this.depth(this.line.getBoundingClientRect().top);
  }

  second() {
    if (document.hidden || noMotion() || this.root.closest("[inert]")) return;
    const { left, right, bottom, width } = this.boat.getBoundingClientRect();
    this.ring([(left + right) / 2, bottom - width * .1], .3); // the boat's wake
    if (this.proud && !--this.proud) this.face();
    if (++this.here >= STAY) this.next();
  }

  next(from) {
    if (PAINTINGS[prefs.scenery]) return;
    this.n = (this.n + 1) % DAY.length;
    this.here = 0;
    this.face();
    if (!from) {
      const { left, right, bottom } = this.boat.getBoundingClientRect();
      from = [(left + right) / 2, bottom];
    }
    this.show(from);
  }

  // Your name goes on the boat, and the bear likes it.
  typed() {
    const { input, hull, boat } = this;
    const name = input.value.trim();
    hull.textContent = name;
    hull.style.setProperty("--fit", Math.min(1, 11 / Math.max(1, name.length)));
    this.proud = name ? 3 : 0;
    this.face();
    if (noMotion()) return;
    const { left, top, height, width } = input.getBoundingClientRect();
    this.ring([left + Math.min(width - 16, 16 + input.value.length * 9), top + height / 2], .8);
    boat.querySelector("canvas").animate([{ transform: "none" }, { transform: "translateY(-9%)", offset: .4 }, { transform: "none" }], { duration: 300, easing: "ease-out" });
  }

  face() {
    this.mood(this.boat, this.proud ? "proud" : this.art() === "storm" ? "worried" : "okay");
  }
}
