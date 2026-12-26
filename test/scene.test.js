import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PAINTINGS, artFile, skyArt, cover, glide } from "../js/scene.js";

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];
const webpSize = (buf) => {
  assert.equal(buf.toString("latin1", 12, 16), "VP8 "); // the plain lossy kind, which is what these are
  return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
};

test("every painting has its picture, its motion map and a credit", () => {
  for (const [name, art] of Object.entries(PAINTINGS)) {
    assert.deepEqual(webpSize(file(artFile(name))), art.size, name);
    const [w, h] = pngSize(file(`art/${name}-map.png`));
    assert.ok(Math.abs(w / h - art.size[0] / art.size[1]) < .02, `${name}: the map has the shape of the painting`);
    for (const key of ["short", "title", "by", "year", "at"]) assert.ok(art[key], `${name} ${key}`);
    assert.match(art.url, /^https:\/\/(www\.metmuseum\.org|americanart\.si\.edu)\//);
  }
});

test("the story and the first screen are made of paintings we have", () => {
  const story = [...file("js/story.js").toString().matchAll(/art: "(\w+)"/g)].map((m) => m[1]);
  const day = [.../^const DAY = \[(.+)\];$/m.exec(file("js/start.js"))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.equal(new Set(story).size, 6);
  assert.equal(new Set(day).size, 8);
  for (const name of [...story, ...day]) assert.ok(PAINTINGS[name], name);
  for (let hour = 0; hour < 24; hour++) assert.ok(day.includes(skyArt(new Date(2027, 0, 11, hour).getTime())), `the day has a painting for ${hour}:00`);
});

test("the strip behind a phone's clock is dark enough for a white clock", () => {
  for (const [name, { top }] of Object.entries(PAINTINGS)) {
    assert.match(top, /^#[0-9a-f]{6}$/, name);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(top.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
    assert.ok(1.05 / (.2126 * r + .7152 * g + .0722 * b + .05) > 4.5, name);
  }
});

test("the strip of small pictures has one tile per painting", () => {
  assert.deepEqual(webpSize(file("art/thumbs.webp")), [Object.keys(PAINTINGS).length * 216, 264]);
});

test("the painting follows the sky outside, through the year", () => {
  const at = (month, day, h, m = 0) => skyArt(new Date(2027, month, day, h, m).getTime());
  assert.equal(at(0, 11, 7), "summit"); // sunrise
  assert.equal(at(0, 11, 12), "lake");
  assert.equal(at(0, 11, 16, 30), "dusk"); // January evenings start early
  assert.equal(at(0, 11, 20), "aurora");
  assert.equal(at(5, 21, 16, 30), "lake"); // June ones do not
  assert.equal(at(5, 21, 20, 30), "dusk");
  assert.equal(at(5, 21, 23), "aurora");
  assert.equal(at(5, 21, 2), "aurora");
});

test("a painting covers any screen, with room for the water to pull at its edges", () => {
  for (const { size, x, y } of Object.values(PAINTINGS)) {
    for (const [w, h] of [[320, 480], [390, 844], [844, 390], [1440, 520], [2560, 1440]]) {
      for (const across of [0, x, 1]) {
        const [left, top, width, height] = cover(size, w, h, across, y);
        assert.ok(left <= -17.9 && top <= -17.9, "covers the top left");
        assert.ok(left + width >= w + 17.9 && top + height >= h + 17.9, "covers the bottom right");
        assert.ok(Math.abs(width / height - size[0] / size[1]) < 1e-6, "keeps its shape");
      }
    }
  }
});

test("a painting that glides past still covers the screen, from the first moment to the last", () => {
  for (const { size, x, y } of Object.values(PAINTINGS)) {
    for (const [w, h] of [[320, 230], [402, 556], [844, 314], [1440, 772], [820, 924]]) {
      const way = [0, .25, .5, 1].map((p) => {
        const [left, top, width, height] = glide(size, w, h, x, y, p, 312, h * .6);
        assert.ok(left <= -17.9 && top <= -17.9, "covers the top left");
        assert.ok(left + width >= w + 17.9 && top + height >= h + 17.9, "covers the bottom right");
        return size[0] > size[1] ? -left : top;
      });
      const far = way.at(-1) - way[0];
      assert.ok(far > 20 && far <= 312.1, "moves, but not too far");
      assert.ok(way.every((at, i) => !i || at > way[i - 1]), "always the same way");
    }
  }
});

test("everything the app loads is saved for offline use", () => {
  const worker = file("sw.js").toString();
  const listed = new Set([...worker.matchAll(/^ {2}"([^"]+)",$/gm)].map((m) => m[1]));
  const imports = (path, seen = new Set()) => {
    if (seen.has(path)) return seen;
    seen.add(path);
    for (const [, from] of file(path).toString().matchAll(/(?:from|import\()\s*"(\.[^"]+)"/g)) {
      imports(new URL(from, `file:///${path}`).pathname.slice(1), seen);
    }
    return seen;
  };
  for (const path of [...imports("js/app.js"), "css/app.css", "index.html", ...readdirSync(new URL("../fonts", import.meta.url)).filter((f) => f.endsWith(".woff2")).map((f) => `fonts/${f}`)]) {
    assert.ok(listed.has(path), `${path} is missing from sw.js`);
  }
  for (const path of listed) if (path !== "./") file(path); // and nothing listed is gone, or installing would fail
});
