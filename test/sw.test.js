// Runs sw.js in a stand-in for a browser that had Sarge open just before an update: it still has the old files,
// and may use them for any request that doesn't say otherwise.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const HOME = "https://sarge.test/Sarge-App/";
const code = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

function browser() {
  const listeners = {};
  const stores = new Map();
  const state = { online: true };
  const at = (req) => new URL(req.url ?? req, HOME).href;
  class PageRequest extends Request {
    constructor(req, init) { super(req.url ? req : new URL(req, HOME), init); }
  }
  const fetch = async (req, { cache = req.cache } = {}) => {
    if (!state.online) throw new TypeError("No internet");
    return new Response(`${cache === "default" ? "old" : "new"} ${at(req).slice(HOME.length)}`);
  };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async (req) => store.get(at(req))?.clone(),
        put: async (req, res) => { store.set(at(req), res); },
        addAll: (all) => Promise.all(all.map(async (req) => store.set(at(req), await fetch(new PageRequest(req))))),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (req) => [...stores.values()].map((store) => store.get(at(req))).find(Boolean)?.clone(),
  };
  const self = { location: new URL(HOME), clients: { claim() {} }, skipWaiting() {}, addEventListener: (type, fn) => { listeners[type] = fn; } };
  vm.runInNewContext(code, { self, caches, fetch, URL, Request: PageRequest });
  const send = (type, more) => new Promise((done) => listeners[type]({ ...more, waitUntil: done, respondWith: done }));
  return { state, stores, send, get: async (path) => (await send("fetch", { request: new PageRequest(path) })).text() };
}

test("right after an update, the page gets the new files", async () => {
  const { send, get } = browser();
  await send("install");
  assert.equal(await get("index.html"), "new index.html");
  assert.equal(await get("js/app.js"), "new js/app.js");
});

test("an update saves only new files, so Sarge still opens with no internet", async () => {
  const { state, stores, send, get } = browser();
  stores.set("sarge-v1", new Map());
  await send("install");
  await send("activate");
  assert.ok(!stores.has("sarge-v1"));
  state.online = false;
  assert.equal(await get("js/app.js"), "new js/app.js");
  assert.equal(await get("some/other/page"), "new index.html");
});
