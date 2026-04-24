import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheKey, loadCached, saveCached, clearCache, loadToken, saveToken } from "../src/cache.js";

function makeStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
  };
}

test("cacheKey: lowercases owner and repo", () => {
  assert.equal(cacheKey("Facebook", "React"), "gsh:v1:facebook/react");
});

test("save → load roundtrips data", () => {
  const store = makeStore();
  saveCached("foo", "bar", { points: [{ t: 1, n: 1 }] }, store);
  const got = loadCached("foo", "bar", 3600_000, store);
  assert.deepEqual(got, { points: [{ t: 1, n: 1 }] });
});

test("load returns null after TTL", () => {
  const store = makeStore();
  saveCached("foo", "bar", { x: 1 }, store);
  // Force-rewrite with old timestamp
  const k = cacheKey("foo", "bar");
  store.setItem(k, JSON.stringify({ savedAt: Date.now() - 1_000_000, data: { x: 1 } }));
  const got = loadCached("foo", "bar", 100_000, store);
  assert.equal(got, null);
});

test("load returns null on corrupt JSON", () => {
  const store = makeStore();
  store.setItem(cacheKey("foo", "bar"), "{bad json");
  assert.equal(loadCached("foo", "bar", 1_000_000, store), null);
});

test("clearCache removes only gsh: prefixed keys", () => {
  const store = makeStore();
  saveCached("a", "b", { v: 1 }, store);
  saveCached("c", "d", { v: 2 }, store);
  store.setItem("unrelated", "keep");
  clearCache(store);
  assert.equal(loadCached("a", "b", 1e9, store), null);
  assert.equal(loadCached("c", "d", 1e9, store), null);
  assert.equal(store.getItem("unrelated"), "keep");
});

test("token save/load and delete", () => {
  const store = makeStore();
  assert.equal(loadToken(store), "");
  saveToken("ghp_abc", store);
  assert.equal(loadToken(store), "ghp_abc");
  saveToken("", store);
  assert.equal(loadToken(store), "");
});
