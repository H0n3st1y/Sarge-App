// Sarge scenery: real landscape paintings behind the app, with water that moves.
//
// One WebGL canvas sits behind the page. On a tab the painting ends in a shoreline where the page begins.
// During a study block it covers the screen and slowly fills with water. All of it is one shader, so a phone
// moves a single picture instead of dozens of elements, and nothing has to load from anywhere else.
//
// Every painting has a small motion map beside it, art/<name>-map.png. Red and green hold the direction a part
// drifts in (clouds, mist, waterfalls, northern lights). Blue holds how much it moves like water.
// Without WebGL 2 the same paintings stand still behind the page: flat(), at the end.

const MET = "The Metropolitan Museum of Art";
const SAAM = "Smithsonian American Art Museum";

// size: pixels of the file. x, y: the part to keep in view when the screen crops it. sky, land: shown while it
// loads. top: the color its upper edge fades into on a phone. deep, shallow: water colors. glow: northern lights.
// rain, motes: weather and drifting specks.
export const PAINTINGS = {
  lake: { size: [2048, 1372], x: .52, y: .56, sky: "#bab39d", land: "#756c57", top: "#5a574a", deep: "#14352a", shallow: "#9db79a", motes: .5,
    short: "Lake", title: "Lake George", by: "John Frederick Kensett", year: "1869", at: MET, url: "https://www.metmuseum.org/art/collection/search/11311" },
  summit: { size: [1487, 2048], x: .6, y: .34, sky: "#a6827f", land: "#3f3337", top: "#684c49", deep: "#2a2431", shallow: "#c69a98", motes: .4,
    short: "Sunrise", title: "Sunrise on the Matterhorn", by: "Albert Bierstadt", year: "after 1875", at: MET, url: "https://www.metmuseum.org/art/collection/search/10158" },
  dusk: { size: [2048, 1185], x: .6, y: .5, sky: "#c89978", land: "#422722", top: "#71513d", deep: "#2b1a20", shallow: "#c08a7c", motes: .5,
    short: "Dusk", title: "Whiteface Mountain from Lake Placid", by: "Sanford Robinson Gifford", year: "1866", at: SAAM, url: "https://americanart.si.edu/collections/search/artwork/?id=9005" },
  aurora: { size: [2048, 1358], x: .36, y: .42, sky: "#57564f", land: "#473f38", top: "#2a3e3f", deep: "#0c2226", shallow: "#5b9a92", glow: 1, motes: .3,
    short: "Aurora", title: "Aurora Borealis", by: "Frederic Edwin Church", year: "1865", at: SAAM, url: "https://americanart.si.edu/collections/search/artwork/?id=4806" },
  sierra: { size: [2400, 1431], x: .44, y: .5, sky: "#847f71", land: "#3f3f39", top: "#4e4937", deep: "#0b2a25", shallow: "#8fb0a2", motes: .6,
    short: "Sierra", title: "Among the Sierra Nevada, California", by: "Albert Bierstadt", year: "1868", at: SAAM, url: "https://americanart.si.edu/collections/search/artwork/?id=2059" },
  storm: { size: [1912, 1204], x: .66, y: .52, sky: "#403d33", land: "#413224", top: "#24241e", deep: "#12171a", shallow: "#5f6a63", rain: 1,
    short: "Storm", title: "Approaching Thunder Storm", by: "Martin Johnson Heade", year: "1859", at: MET, url: "https://www.metmuseum.org/art/collection/search/11050" },
  pond: { size: [1627, 2048], x: .5, y: .46, sky: "#848f92", land: "#565f63", top: "#50585f", deep: "#143341", shallow: "#9cbcc4", motes: .3,
    short: "Pond", title: "Dublin Pond, New Hampshire", by: "Abbott Handerson Thayer", year: "1894", at: SAAM, url: "https://americanart.si.edu/collections/search/artwork/?id=23930" },
  oxbow: { size: [1860, 1254], x: .62, y: .6, sky: "#a39f9c", land: "#726c3c", top: "#5b5659", deep: "#1a3522", shallow: "#a5bb95", motes: .5,
    short: "River bend", title: "The Oxbow", by: "Thomas Cole", year: "1836", at: MET, url: "https://www.metmuseum.org/art/collection/search/10497" },
  merced: { size: [2048, 1462], x: .42, y: .56, sky: "#c9bea8", land: "#84683a", top: "#5e5649", deep: "#232f1f", shallow: "#b9b088", motes: .6,
    short: "Yosemite", title: "Merced River, Yosemite Valley", by: "Albert Bierstadt", year: "1866", at: MET, url: "https://www.metmuseum.org/art/collection/search/10150" },
  moon: { size: [1800, 1439], x: .36, y: .5, sky: "#543d23", land: "#35260f", top: "#35210a", deep: "#241a17", shallow: "#a98566", motes: 1,
    short: "Moon", title: "Two Men Contemplating the Moon", by: "Caspar David Friedrich", year: "about 1825 to 1830", at: MET, url: "https://www.metmuseum.org/art/collection/search/438417" },
};
export const artFile = (name) => `art/${name}.webp`;
const mapFile = (name) => `art/${name}-map.png`;

// Fetches the rest while nothing else is going on. From then on every screen has its painting at once, and offline.
export function preload() {
  if (navigator.connection?.saveData) return;
  const files = ["art/thumbs.webp", ...Object.keys(PAINTINGS).flatMap((name) => [mapFile(name), artFile(name)])];
  const save = async () => {
    for (const file of files) await fetch(file, { priority: "low" }).catch(() => {});
  };
  // The service worker keeps what it sees, so start once it runs the page, and go again when a newer one takes over.
  const worker = navigator.serviceWorker;
  worker?.addEventListener("controllerchange", save);
  if (worker?.controller) save();
  else setTimeout(() => worker?.controller || save(), 5000);
}

// The painting that matches the sky outside. Winter evenings start earlier, so the hours shift through the year.
export function skyArt(ms) {
  const d = new Date(ms);
  const hour = d.getHours() + d.getMinutes() / 60;
  const day = (ms - new Date(d.getFullYear(), 0, 1).getTime()) / 864e5;
  const winter = Math.cos(((day + 10) / 365) * Math.PI * 2); // 1 at the December solstice, -1 in June
  const sunrise = 6.2 + winter * .9;
  const sunset = 18.4 - winter * 2;
  if (hour >= sunrise - 1 && hour < sunrise + 1.8) return "summit";
  if (hour >= sunrise && hour < sunset - .6) return "lake";
  if (hour >= sunset - .6 && hour < sunset + 1.4) return "dusk";
  return "aurora";
}

// Where a painting sits so it covers w by h with (x, y) in view. Returns left, top, width, height in CSS pixels.
const EDGE = 18; // water and clouds pull in pixels from a little outside the frame
const place = (size, room, at, mid = room / 2) => Math.min(-EDGE, Math.max(room + EDGE - size, mid - size * at));
export function cover([iw, ih], w, h, x = .5, y = .5, zoom = 1, mid = h / 2) {
  const scale = zoom * Math.max((w + EDGE * 2) / iw, (h + EDGE * 2) / ih);
  return [place(iw * scale, w, x), place(ih * scale, h, y, mid), iw * scale, ih * scale];
}

// The same, seen from something that moves: past a wide painting sideways, up a tall one. p goes from 0 to 1 and
// covers at most far pixels. Halfway there, y of the painting is at mid.
export function glide([iw, ih], w, h, x, y, p, far, mid) {
  const box = cover([iw, ih], w, h, x, y, 1.14, mid);
  const axis = iw > ih ? 0 : 1;
  const room = -EDGE * 2 - [w, h][axis] + box[axis + 2]; // how much of it is out of sight
  const way = Math.min(far, room);
  const start = Math.max(0, Math.min(room - way, -EDGE - box[axis] - way / 2));
  box[axis] = -EDGE - start - way * (axis ? 1 - p : p);
  return box;
}

// The same three waves the shader draws, so a boat can ride them.
export const wave = (x, t) => Math.sin(x * .017 + t * 1.05) + .55 * Math.sin(x * .031 - t * 1.62 + 1.3) + .3 * Math.sin(x * .067 + t * 2.3 + 4);

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(ivec2((gl_VertexID << 1) & 2, gl_VertexID & 2)) * 2. - 1., 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize, uFrom;
uniform float uDpr, uTime, uMix, uShore, uLine, uLevel, uChop, uFlash, uPage;
uniform sampler2D uArt0, uMap0, uArt1, uMap1;
uniform vec4 uBox0, uBox1, uFx0, uFx1, uSpot, uTop, uDrops[8];
uniform vec3 uSky0, uSky1, uLand0, uLand1, uDeep, uShallow, uShade;
out vec4 color;

float hash(vec2 p) { // whole numbers, so it stays even after hours of study time
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  return float(((q.x ^ q.y) * 1597334673u) >> 8) / 16777216.;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float wave(float x, float t) {
  return sin(x * .017 + t * 1.05) + .55 * sin(x * .031 - t * 1.62 + 1.3) + .3 * sin(x * .067 + t * 2.3 + 4.);
}

// One painting at p, moving. fx: loaded, northern lights, rain, specks.
// The last number is how bright the paint is around this spot, for the shade behind words.
vec4 painting(sampler2D art, sampler2D map, vec4 box, vec3 sky, vec3 land, vec4 fx, vec2 p, float pool) {
  vec2 uv = (p - box.xy) / box.zw;
  vec3 plain = mix(sky, land, smoothstep(.25, .85, uv.y));
  vec3 m = textureLod(map, uv, 0.).rgb;
  float water = max(m.b * fx.x, pool);
  vec2 drift = (m.rg - .502) * 2.;

  // Long flat ripples on lakes and rivers.
  float lines = noise(vec2(p.x * .018 + uTime * .16, p.y * .17 - uTime * .62));
  float fine = noise(vec2(p.x * .05 - uTime * .28, p.y * .4 - uTime * 1.05) + 9.);
  uv += vec2((lines - .5) * 13. + (fine - .5) * 6., (lines - .5) * 4.5) * water / box.zw;

  // Clouds, mist and falls: two copies slide along, and each one fades out before it has to start over.
  float falls = step(.6, abs(drift.y));
  float pace = uTime * mix(.036, .55, falls);
  vec2 along = drift * vec2(box.w / box.z, 1.) * mix(.06, .035, falls);
  float a = fract(pace), b = fract(pace + .5);
  vec2 dx = vec2(1. / (uDpr * box.z), 0), dy = vec2(0, 1. / (uDpr * box.w));
  vec3 c = mix(textureGrad(art, uv - along * (a - .5), dx, dy).rgb, textureGrad(art, uv - along * (b - .5), dx, dy).rgb, abs(a * 2. - 1.));

  // Curtains of light, spreading from the same point as the painted rays.
  if (fx.y > 0.) {
    float ray = atan(uv.x - .5, .78 - uv.y);
    float curtain = noise(vec2(ray * 8. + uTime * .22, uTime * .3)) * noise(vec2(ray * 21. - uTime * .35, uTime * .22 + 5.));
    c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.4);
    vec3 lit = c * (.72 + curtain * 3.4);
    c = mix(c, 1. - exp(-lit * 1.25), fx.y * min(1., length(drift) * 1.4));
  }
  c += c * smoothstep(.5, .95, lines * .5 + fine * .6) * water * .6; // sun on the ripples
  vec3 around = mix(plain, textureLod(art, uv, 6.).rgb, fx.x);
  return vec4(mix(plain, c, fx.x), dot(around, vec3(.3, .59, .11)));
}

float rain(vec2 p) {
  p.x += p.y * .1;
  float column = floor(p.x / 3.4), h = hash(vec2(column, 3.));
  float fall = p.y / (230. + h * 170.) - uTime * (2.4 + h * 1.4) + hash(vec2(column, 8.)) * 17.;
  float on = step(.52, hash(vec2(column, floor(fall)))), f = fract(fall);
  return on * smoothstep(.02, .22, f) * smoothstep(.26, .22, f) * (1. - abs(fract(p.x / 3.4) - .5) * 2.) * (.4 + .6 * h);
}

// Pollen by day, fireflies by night.
float specks(vec2 p) {
  float sum = 0.;
  for (int k = 0; k < 2; k++) {
    float n = float(k);
    vec2 g = p / (120. + n * 60.) + vec2(uTime * .02, uTime * (.05 + n * .03));
    vec2 id = floor(g);
    float h = hash(id + n * 31.);
    vec2 at = .5 + .34 * vec2(sin(uTime * (.4 + h) + h * 40.), cos(uTime * (.3 + h * .7) + h * 90.));
    float r = length(fract(g) - at) * (120. + n * 60.);
    sum += step(.42, h) * (exp(-r * r * .35) + .3 * exp(-r * r * .03)) * (.55 + .45 * sin(uTime * (.8 + h * 1.6) + h * 30.));
  }
  return sum;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;

  // The shoreline breathes in and out. Below it the page shows through.
  float edge = uShore + sin(uTime * .5) * 4. + sin(uTime * .21 + 2.) * 3. + wave(p.x * .62, uTime * .7) * 2.6;
  float film = uShore + 9. + sin(uTime * .5 - .9) * 7. + wave(p.x * .5 + 140., uTime * .6) * 3.4;
  float past = p.y - edge;
  if (past > 2. && p.y > film + 2.) { color = vec4(0); return; }

  // Rings from every touch.
  vec2 push = vec2(0);
  float crest = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 d = uDrops[i];
    if (d.w <= 0.) continue;
    vec2 v = (p - d.xy) * vec2(1, 1.55);
    float r = length(v) + .001, front = d.z * 150.;
    float ring = sin((r - front) * .24) * exp(-pow((r - front) / 42., 2.)) * exp(-d.z * 1.7) * d.w;
    push += v / r * ring * 9.;
    crest += ring;
  }
  // They belong to the water. Up in the sky only a faint one shows.
  float onWater = max(smoothstep(uLine - 150., uLine - 20., p.y), smoothstep(-8., 4., p.y - uLevel));
  push *= mix(.35, 1., onWater);
  crest *= mix(.25, 1., onWater);

  // Under water the picture bends. In the strip above the shore it is mirrored.
  float deep = p.y - (uLevel + wave(p.x, uTime) * uChop - crest * 7.);
  float wet = smoothstep(-.8, .8, deep);
  vec2 q = p + push;
  q += wet * min(1., deep / 40.) * vec2(sin(p.y * .042 + uTime * 1.2) * 4.5 + sin(p.y * .11 - uTime * .9) * 1.6, cos(p.x * .035 - uTime) * 3.);
  float pool = smoothstep(0., 16., q.y - uLine);
  if (q.y > uLine) q.y = uLine - (q.y - uLine) * 1.7;

  // A new painting spreads out from the last touch, like ink dropped in water.
  float m = 0.;
  if (uMix > 0.) {
    vec2 v = p - uFrom;
    float room = length(max(uFrom, vec2(uSize.x, min(uShore, uSize.y)) - uFrom));
    float front = uMix * (room + 330.) - 85.;
    m = 1. - smoothstep(front - 150., front, length(v) + (noise(p * .011 + uTime * .15) - .5) * 120.);
    q += v / (length(v) + .001) * m * (1. - m) * 80.;
  }
  vec4 paint = vec4(0), fx = mix(uFx0, uFx1, m);
  if (m < 1.) paint = painting(uArt0, uMap0, uBox0, uSky0, uLand0, uFx0, q, pool);
  if (m > 0.) paint = mix(paint, painting(uArt1, uMap1, uBox1, uSky1, uLand1, uFx1, q, pool), m);
  vec3 c = paint.rgb;

  c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.14); // a touch more color, to make up for the shade
  c += c * crest * .34;
  c += c * uFlash * smoothstep(uSize.y * .6, 0., p.y) * 1.6;
  c = mix(c, uDeep, pool * .38);
  c *= uShade.z;
  // Words are at the top (down to uShade.x), from uShade.y on, and around uSpot (a timer in the middle).
  // On a wide screen they keep to the left, and the right side stays clear.
  float left = uSize.x > 900. ? 1. - smoothstep(.4, .75, p.x / uSize.x) * .75 : 1.;
  float title = (1. - smoothstep(uShade.x - 10., uShade.x + 170., p.y)) * max(left, .5);
  float words = smoothstep(uShade.y - 150., uShade.y, p.y) * left;
  vec2 v = (p - uSpot.xy) / max(uSpot.zw, 1.);
  float timer = uSpot.z > 0. ? exp(-dot(v, v)) : 0.;
  // Bright paint gets turned down until cream letters read well on it. Paint that is dark already stays as it is,
  // so a white sky can't swallow a title and a dusky lake keeps its detail. The second line catches small highlights.
  float calm = max(max(title, words), min(1., timer * 1.6));
  c = mix(c, uDeep, words * .22);
  c *= mix(1., min(1., .38 / (paint.a * uShade.z)), calm);
  c *= mix(1., min(1., .42 / (dot(c, vec3(.3, .59, .11)) + .001)), calm);
  c *= 1. - .22 * max(words, timer);
  c = max(mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1. + .3 * calm), 0.); // darker paint looks grey without this
  c += vec3(1., .95, .72) * specks(p) * fx.w * .5 * (1. - wet);
  if (fx.z > 0.) c += vec3(.7, .78, .8) * rain(p) * fx.z * .3 * (1. - wet * .8);

  if (deep > -8.) {
    float d = max(deep, 0.) / uSize.y;
    vec3 sea = c * exp(-d * vec3(4.4, 1.5, 1.9));
    sea = mix(sea, uDeep, (1. - exp(-d * 3.)) * .8 + .1);
    // Light through the surface: a moving net near the top, soft shafts further down.
    float na = noise(vec2(p.x * .026 + uTime * .24, deep * .05 - uTime * .12));
    float nb = noise(vec2(p.x * .033 - uTime * .2, deep * .055 + uTime * .16) + 4.);
    sea += uShallow * pow(1. - abs(na - nb), 7.) * exp(-d * 8.) * smoothstep(0., 30., deep) * .3;
    float shaft = noise(vec2((p.x - deep * .34) * .013 + uTime * .05, uTime * .12));
    sea += uShallow * smoothstep(.45, .95, shaft) * exp(-d * 2.4) * .3;
    // A few bubbles on their way up.
    vec2 g = vec2(p.x / 58., (p.y + uTime * 24.) / 96.), id = floor(g);
    float h = hash(id);
    vec2 off = (fract(g) - .5 - vec2(hash(id + 3.) - .5, hash(id + 9.) - .5) * .6) * vec2(58., 96.);
    float size = .8 + h * 1.5, far = length(off);
    float bubble = step(.6, h) * (smoothstep(size + .8, size - .4, far) * .28 + smoothstep(1.2, .2, length(off + size * .35)) * .5);
    sea += uShallow * bubble * smoothstep(6., 40., deep);
    sea += uShallow * exp(-max(deep, 0.) * .085) * .22 * (1. - .7 * timer);
    c = mix(c, sea, wet);
    c += mix(uShallow, vec3(1), .5) * exp(-abs(deep - .6) * 1.05) * (.3 + .6 * noise(vec2(p.x * .014 + uTime * .3, uTime * .2))) * (1. - .85 * timer);
  }
  // On a phone the sky runs out into one plain color at the top: the color of the strip behind the clock.
  if (uTop.w > 0.) c = mix(uTop.rgb, c, smoothstep(0., uTop.w, p.y));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .022;

  // Shallow water, foam, and a thin sheet that runs a little further up the page.
  float body = 1. - smoothstep(-.9, .9, past);
  float shallow = smoothstep(-58., 0., past);
  c = mix(c, uShallow, shallow * shallow * .42);
  float broken = noise(vec2(p.x * .03 + uTime * .22, uTime * .35));
  c = mix(c, vec3(.97, .97, .91), smoothstep(1.5 + broken * 5., 0., abs(past + 1.5 + broken * 3.)) * (.2 + .7 * broken) * uPage);
  float thin = (1. - smoothstep(-.9, .9, p.y - film)) * (1. - body);
  vec3 sheet = mix(uShallow, uDeep, .25);
  float lace = smoothstep(2.6, 0., abs(p.y - film + 1.6)) * .5;
  float sheetAlpha = thin * mix(.34, .8, lace) * uPage;
  color = vec4(c * body + mix(sheet, vec3(.97, .97, .91), lace) * sheetAlpha, body + sheetAlpha);
}`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const ease = (x) => (x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
const spread = (x) => 1 - (1 - x) ** 1.7; // quick at the finger, slower as it reaches the edges, like a ring on a pond
const MIX_SECONDS = 1.5;
const NOWHERE = 1e5; // far below any screen: no water, no shore, no shade

const loaded = new Map(); // image promises, shared by every canvas
function picture(src) {
  if (!loaded.has(src)) {
    const img = new Image();
    img.src = src;
    loaded.set(src, img.decode().then(() => img).catch(() => (loaded.delete(src), null)));
  }
  return loaded.get(src);
}

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.time = 0;
    this.mix = 0;
    this.level = 0;
    this.chop = 0;
    this.flash = 0;
    this.quality = 1;
    this.lag = 0;
    this.slack = 0;
    this.top = [0, 0, 0];
    this.drops = [];
    this.boats = [];
    this.textures = new Map();
    canvas.addEventListener("webglcontextlost", (e) => { // iOS drops contexts of pages left in the background
      e.preventDefault();
      this.lose();
    });
    canvas.addEventListener("webglcontextrestored", () => this.setUp() && this.wake());
    document.addEventListener("visibilitychange", () => this.wake());
    this.ok = this.setUp();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setUp() {
    const gl = this.canvas.getContext("webgl2", { alpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) return false;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    this.gl = gl;
    this.unflat();
    this.textures.clear();
    this.at = new Map();
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      this.at.set(name.replace("[0]", ""), gl.getUniformLocation(program, name));
    }
    ["uArt0", "uMap0", "uArt1", "uMap1"].forEach((name, i) => gl.uniform1i(this.at.get(name), i));
    return true;
  }

  resize() {
    const { canvas, gl } = this;
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    if (!this.w || !this.h) return;
    if (gl) {
      // Paint and water are soft, so a big screen does not need every pixel. This keeps old phones and laptops cool.
      this.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2e6 / (this.w * this.h)))) * this.quality;
      canvas.width = Math.round(this.w * this.dpr);
      canvas.height = Math.round(this.h * this.dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    if (!this.want) return;
    this.resizedAt = performance.now();
    this.settleShore();
    if (gl) this.draw(); // a canvas goes blank when its size changes
    this.wake();
  }

  // What to show.
  // art: a painting. shore: where the page begins, measured from its top. full: cover the screen instead.
  // level: how full of water the screen is, 0 to 1. pan: how far across the painting the view has moved, 0 to 1.
  // Both can be functions, read on every frame. pace: how fast the water follows level.
  // title: where the heading ends. shade: where the words start. Both get darker, calmer paint behind them,
  // and so does spot, a timer: [x, y, width, height]. timer: the edges of its digits, for boats to steer clear of.
  // scroll, view: how far the page is scrolled and how much of it shows. still: one picture, no motion.
  // next: the painting that is likely to come after this one, so it can be ready.
  // mirror: the water is a lake with the painting in it, not a flood. glide: seconds a painting takes to go past.
  // sail: where the boats are heading, 0 to 1, or a function. swell: how high the waves are.
  // fade: how far down the sky takes to turn into the one color it has at the top edge. onTop hears about that color.
  show(want, boats = []) {
    const was = this.want;
    const line = was && this.line();
    this.want = want;
    // A higher tide from the previous screen must clear the new controls from the first frame.
    if (want.maxLevel != null) this.level = Math.min(this.level, want.maxLevel);
    // A boat that was here already sails to its new place.
    const afloat = new Map(this.boats.map(({ el, at }) => [el, at]));
    this.boats = boats.map((el) => {
      const to = Number(el.dataset.boat);
      return { el, w: el.offsetWidth, h: el.offsetHeight, to, at: afloat.get(el) ?? to };
    });
    this.canvas.classList.toggle("full", Boolean(want.full));
    if (!this.gl) return this.flat();
    if (!was) {
      this.a = this.b = want.art;
      this.came = this.time;
      this.settle();
    } else if (Boolean(was.full) !== Boolean(want.full)) {
      // On a tab the canvas scrolls with the page. Over the whole screen it is pinned.
      this.shore += (want.full ? -1 : 1) * (want.scroll || 0);
    }
    // From a gliding view to a still one it is a new picture as well, even of the same painting.
    if (want.art !== this.b || (was && !was.glide !== !want.glide)) {
      // Changed again before the last one got far? Then the painting under it is still most of what shows.
      if (!this.mix || this.mix > .3) {
        this.a = this.b;
        this.held = this.box; // the old painting stays where it was while the new one spreads over it
        this.left = this.came;
      }
      this.b = want.art;
      this.came = this.time;
      this.gliding = Boolean(was?.glide && want.glide); // or keeps going, if both of them do
      this.mix = .001;
    }
    // A window that changes size, or a phone turned on its side, is not a new screen. The shore just follows.
    if (performance.now() - this.resizedAt < 200) this.settleShore();
    if (this.goal() !== this.shoreTo) {
      // A header that grows by a line just moves. Going to another screen, the tide takes its time.
      const far = Math.abs(this.goal() - this.shore) > 60;
      this.shoreTo = this.goal();
      this.shoreFrom = this.shore;
      this.shoreT = 0;
      this.shoreFor = far ? Math.max(.7, Math.min(1.35, Math.abs(this.shoreTo - this.shore) / 480)) : .3;
    }
    if (was) this.slack = line - this.line() + this.slack;
    if (want.still) this.settle();
    this.float();
    this.wake();
  }

  goal() {
    return this.want.full ? this.h + 90 : this.want.shore;
  }

  settleShore() {
    this.shore = this.shoreTo = this.goal();
    this.shoreT = 1;
  }

  // Skips every transition: reduced motion, or the first look at a page.
  settle() {
    this.settleShore();
    this.slack = 0;
    this.mix = 0;
    this.a = this.b;
    this.level = this.read("level");
    this.shade = this.want.shade ?? NOWHERE;
    this.title = this.want.title ?? 0;
    this.top = rgb(PAINTINGS[this.b].top);
    for (const boat of this.boats) boat.at = this.read("sail", boat.to);
  }

  read(key, otherwise = 0) {
    const value = this.want[key] ?? otherwise;
    return typeof value === "function" ? value() : value;
  }

  // From a place in the window to a place on the canvas. Presenter mode scales the canvas down.
  point(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    return [(clientX - box.left) * (this.w / box.width), (clientY - box.top) * (this.h / box.height)];
  }

  // A touch. On the picture it leaves rings, and the next painting spreads from here.
  drop([x, y], strength = 1, pressed = true) {
    if (pressed) this.from = [x, y];
    if (!this.gl || !this.want || this.want.still || y > this.shore) return;
    this.drops.unshift({ x, y, age: 0, strength });
    this.drops.length = Math.min(this.drops.length, 8);
    this.wake();
  }

  scrolled(y) {
    if (!this.want || this.want.full || this.want.scroll === y) return;
    this.want.scroll = y;
    this.scrolling = 8;
    this.wake();
  }

  // Once a second from the app: a still picture catches up with the clock.
  refresh() {
    if (this.want && !this.gl) this.flat();
    else if (this.want?.still) this.wake();
  }

  rest() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.want = null;
    this.unflat();
  }

  wake() {
    if (this.raf || !this.gl || !this.want) return;
    this.last = 0;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  frame(t) {
    this.raf = 0;
    if (!this.gl || document.hidden) return; // visibilitychange wakes it up again
    const { want } = this;
    if (want.still) {
      this.settle();
      return this.draw();
    }
    const again = () => (this.raf = requestAnimationFrame((next) => this.frame(next)));
    const gap = t - this.last;
    const busy = want.glide || this.mix > 0 || this.shoreT < 1 || this.drops.length > 0 || this.scrolling > 0 || Math.abs(this.read("level") - this.level) > .004
      || this.boats.some(({ at, to }) => Math.abs(to - at) > .002);
    // Slow water looks the same at 30 frames a second and uses half the battery.
    if (this.last && !busy && gap < 30) return again();
    if (this.last) {
      // A graphics chip that can't keep up gets fewer pixels to draw.
      this.lag = this.lag * .94 + (gap > 58 ? .06 : 0);
      if (this.lag > .7 && this.quality > .6) {
        this.quality -= .2;
        this.lag = 0;
        this.resize();
      }
    }
    this.step(this.last ? Math.min(.1, gap / 1000) : .016);
    this.last = t;
    const seen = want.full || (want.scroll || 0) < this.shore + 30;
    if (seen) this.draw();
    if (seen || busy) again();
  }

  step(dt) {
    this.time += dt;
    this.scrolling = Math.max(0, (this.scrolling || 0) - 1);
    if (this.shoreT < 1) {
      this.shoreT = Math.min(1, this.shoreT + dt / this.shoreFor);
      this.shore = this.shoreFrom + (this.shoreTo - this.shoreFrom) * ease(this.shoreT);
    }
    if (this.mix > 0) {
      // Wait for the next painting to arrive, but not forever.
      const ready = this.texture(artFile(this.b));
      this.waited = ready ? 0 : (this.waited || 0) + dt;
      const was = this.mix;
      if (ready || this.waited > 1.2) this.mix = Math.min(1, this.mix + dt / MIX_SECONDS);
      if (PAINTINGS[this.b].rain && was < .4 && this.mix >= .4) this.strike(); // a storm comes in with a flash
      if (this.mix === 1) {
        this.a = this.b;
        this.mix = 0;
      }
    } else if (this.want.next) [artFile, mapFile].forEach((file) => this.texture(file(this.want.next)));
    const follow = (from, to, pace) => from + (to - from) * (1 - Math.exp(-dt * pace));
    const level = this.read("level");
    this.chop = follow(this.chop, Math.min(1, Math.abs(level - this.level) * 7), 2.4);
    this.level = follow(this.level, level, this.read("pace", 1.9));
    const shade = this.want.shade ?? NOWHERE;
    this.shade = Math.abs(shade - this.shade) > 2000 ? shade : follow(this.shade, shade, 5);
    this.title = follow(this.title, this.want.title ?? 0, 5);
    this.slack = follow(this.slack, 0, 4);
    const top = rgb(PAINTINGS[this.mix > 0 && this.mix < .2 ? this.a : this.b].top);
    this.top = this.top.map((v, i) => follow(v, top[i], 3.5));
    for (const boat of this.boats) boat.at = follow(boat.at, this.read("sail", boat.to), 1.3);
    for (const d of this.drops) d.age += dt;
    this.drops = this.drops.filter((d) => d.age < 2.6);
    // Far-off lightning in the storm: one soft glow every ten seconds or so, never a strobe.
    this.flash = Math.max(0, this.flash - dt * 1.7);
    if (PAINTINGS[this.b].rain && this.time - (this.struck || 0) > 5 && Math.random() < dt / 8) this.strike();
  }

  strike() {
    this.flash = .55;
    this.struck = this.time;
  }

  // A texture, once its picture has loaded. Asking for one starts the download.
  texture(src) {
    const { gl } = this;
    const kept = this.textures.get(src);
    if (kept !== undefined) return kept?.tex || null;
    this.textures.set(src, null);
    picture(src).then((img) => {
      if (this.gl !== gl) return;
      if (!img) return this.textures.delete(src); // offline: try again next time it is needed
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      this.textures.set(src, { tex, since: this.time });
      this.tidy();
      this.wake();
    }).catch(() => this.lose()); // some browsers keep pictures away from the graphics chip
    return null;
  }

  // Keep a handful of paintings on the graphics chip. Old phones run out of memory first.
  tidy() {
    const inUse = new Set([this.a, this.b].flatMap((name) => [artFile(name), mapFile(name)]));
    const spare = [...this.textures].filter(([src, kept]) => kept && !inUse.has(src));
    while (spare.length > 6) {
      const [src, { tex }] = spare.shift();
      this.gl.deleteTexture(tex);
      this.textures.delete(src);
    }
  }

  layer(n, name) {
    const { gl, want } = this;
    const art = PAINTINGS[name];
    const set = (key, ...v) => gl[`uniform${v.length}f`](this.at.get(key + n), ...v);
    const texture = this.texture(artFile(name));
    const map = this.texture(mapFile(name));
    [texture, map].forEach((tex, i) => {
      gl.activeTexture(gl.TEXTURE0 + n * 2 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    });
    // The picture fades in over the loading colors the first time.
    const since = texture && map && this.textures.get(artFile(name)).since;
    const shown = !texture || !map ? 0 : want.still ? 1 : Math.min(1, (this.time - since) / .7);
    const leaving = this.mix > 0 && n === 0;
    const [x, y, w, h] = (leaving && !this.gliding && this.held) || this.place(art, leaving ? this.left : this.came);
    if (!leaving) this.box = [x, y, w, h];
    // While the page scrolls the painting lags behind it a little, like something far away.
    const lag = want.full || want.still ? 0 : Math.max(0, want.scroll || 0) * .28;
    set("uBox", x, y + lag, w, h);
    set("uSky", ...rgb(art.sky));
    set("uLand", ...rgb(art.land));
    set("uFx", shown, art.glow || 0, art.rain || 0, art.motes || 0);
  }

  // Where a painting goes, if it came on at that time.
  place(art, came) {
    const { want, w } = this;
    const h = Math.min(this.line() - this.slack, this.h);
    if (want.glide && !want.still) {
      const p = 1 - Math.abs(1 - ((this.time - came) / want.glide) % 2); // there, and back again if nothing takes over
      return glide(art.size, w, h, art.x, art.y, p, want.glide * 26, (h + (want.title || 0)) / 2); // in the middle of what the title leaves free
    }
    return cover(art.size, w, h, want.pan == null ? art.x + Math.sin(this.time * .05) * .035 : .16 + this.read("pan") * .7, art.y);
  }

  // From here down the picture is mirrored: a strip above the shore, or all of the water if that is a lake.
  // Between the two the line takes a moment to move over.
  line() {
    return (this.want.mirror ? this.surface() : this.shore - Math.min(74, this.shore * .2)) + this.slack;
  }

  // Where the rising water is, from the top of the screen.
  surface() {
    return Math.min(this.h, this.want.view || this.h) * (1 - this.level) + (this.level < .004 ? 60 : 0);
  }

  swell() {
    return (this.want.swell || 2.1) + this.chop * 5 + (PAINTINGS[this.b ?? this.want.art].rain ? 1.6 : 0);
  }

  draw() {
    const { gl, want } = this;
    const set = (key, ...v) => gl[`uniform${v.length}f`](this.at.get(key), ...v);
    const now = PAINTINGS[this.a], next = PAINTINGS[this.b];
    const blend = (key) => rgb(now[key]).map((v, i) => v + (rgb(next[key])[i] - v) * spread(this.mix));
    const from = this.from || [this.w / 2, this.h];
    this.layer(0, this.a);
    this.layer(1, this.mix ? this.b : this.a);
    set("uSize", this.w, this.h);
    set("uDpr", this.dpr);
    set("uTime", this.time);
    set("uMix", spread(this.mix));
    set("uFrom", from[0], Math.min(from[1], this.shore, this.h));
    set("uShore", this.shore);
    set("uLine", this.line());
    set("uLevel", this.surface());
    set("uChop", this.swell());
    set("uFlash", this.flash ** 2);
    set("uPage", want.dark ? .55 : 1);
    set("uDeep", ...blend("deep"));
    set("uShallow", ...blend("shallow"));
    set("uShade", this.title, this.shade, want.mirror ? .96 : want.full ? .86 : want.dark ? .82 : .96);
    set("uSpot", ...(want.spot || [0, 0, 0, 0]));
    set("uTop", ...this.top, want.fade || 0);
    const drops = new Float32Array(32);
    this.drops.forEach((d, i) => drops.set([d.x, d.y, d.age, d.strength], i * 4));
    gl.uniform4fv(this.at.get("uDrops"), drops);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.tell();
    this.float();
  }

  tell() {
    const color = this.top.map((v) => Math.round(v * 255));
    if (String(color) !== this.told) this.onTop?.(color);
    this.told = String(color);
  }

  // Boats sit on the surface and tilt with it. On a tab they float in the strip above the shore.
  // A phone has little room beside a timer, so a boat floating past one keeps to the edge and looks further away.
  float() {
    const { full, timer } = this.want;
    const swell = full ? this.swell() : 2.4;
    const top = full ? this.surface() : this.line() * .4 + this.shore * .6;
    for (const { el, w, h, at } of this.boats) {
      let mid = at * (this.w - w) + w / 2, size = 1;
      const left = timer && mid < (timer.left + timer.right) / 2;
      if (timer && (left ? mid + w / 2 > timer.left - 6 : mid - w / 2 < timer.right + 6)) {
        const gap = Math.max(timer.top - top - h * .14, top - h * .86 - timer.bottom);
        const near = 1 - Math.max(0, Math.min(1, gap / 50));
        const room = (left ? timer.left : this.w - timer.right) - 10;
        size -= near * (1 - Math.max(.5, Math.min(1, room / w)));
        mid += near * ((left ? 4 + w * size / 2 : this.w - 4 - w * size / 2) - mid);
      }
      const tilt = (wave(mid + w * .3, this.time) - wave(mid - w * .3, this.time)) * swell / (w * .6);
      el.style.transform = `translate(${(mid - w / 2).toFixed(1)}px, ${(top + wave(mid, this.time) * swell - h * .86).toFixed(1)}px) rotate(${(Math.atan(tilt) * .8).toFixed(4)}rad) scale(${size.toFixed(3)})`;
    }
  }

  // Without WebGL 2, or while the phone has taken the graphics away: the same painting, standing still.
  flat() {
    const { want, canvas } = this;
    const art = PAINTINGS[want.art];
    this.b = want.art;
    this.settle();
    canvas.style.visibility = "hidden"; // a canvas that lost its graphics shows a broken picture
    if (!this.plain) canvas.after(this.plain = document.createElement("div"));
    this.plain.className = want.full ? "flat full" : "flat";
    const water = want.full && this.level ? `linear-gradient(to top, ${art.deep}e6 ${(this.level * 100).toFixed(1)}%, transparent 0),` : "";
    this.plain.style.height = want.full ? "" : `${want.shore}px`;
    const sky = want.fade ? `linear-gradient(${art.top}, transparent ${want.fade}px),` : "";
    this.plain.style.background = `${sky} linear-gradient(${art.deep}99, ${art.deep}66 30%, ${art.deep}cc), ${water} url("${artFile(want.art)}") ${art.x * 100}% ${art.y * 100}% / cover`;
    this.tell();
    this.float();
  }

  lose() {
    this.gl = null;
    if (this.want) this.flat();
  }

  unflat() {
    this.plain?.remove();
    this.plain = null;
    this.canvas.style.visibility = "";
  }
}
