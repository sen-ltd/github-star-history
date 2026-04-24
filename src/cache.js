// localStorage cache for star history results.
// Keyed by "owner/repo"; stores a JSON envelope with TTL.

const PREFIX = "gsh:v1:";
const DEFAULT_TTL_MS = 24 * 3600 * 1000; // 24 hours

export function cacheKey(owner, repo) {
  return `${PREFIX}${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

export function loadCached(owner, repo, ttlMs = DEFAULT_TTL_MS, store = globalThis.localStorage) {
  if (!store) return null;
  try {
    const raw = store.getItem(cacheKey(owner, repo));
    if (!raw) return null;
    const env = JSON.parse(raw);
    if (typeof env.savedAt !== "number") return null;
    if (Date.now() - env.savedAt > ttlMs) return null;
    return env.data;
  } catch {
    return null;
  }
}

export function saveCached(owner, repo, data, store = globalThis.localStorage) {
  if (!store) return;
  try {
    store.setItem(
      cacheKey(owner, repo),
      JSON.stringify({ savedAt: Date.now(), data }),
    );
  } catch {
    // Quota exceeded or unavailable — non-fatal.
  }
}

export function clearCache(store = globalThis.localStorage) {
  if (!store) return;
  const keys = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && k.startsWith(PREFIX)) keys.push(k);
  }
  for (const k of keys) store.removeItem(k);
}

const TOKEN_KEY = "gsh:v1:token";

export function loadToken(store = globalThis.localStorage) {
  if (!store) return "";
  return store.getItem(TOKEN_KEY) ?? "";
}

export function saveToken(token, store = globalThis.localStorage) {
  if (!store) return;
  if (token) store.setItem(TOKEN_KEY, token);
  else store.removeItem(TOKEN_KEY);
}
