import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseLastPage,
  evenSample,
  parseRepoSlug,
  fetchStarHistory,
  RateLimitError,
  NotFoundError,
} from "../src/api.js";

test("parseLastPage: extracts last page number from Link header", () => {
  const link =
    '<https://api.github.com/repositories/10270250/stargazers?page=2>; rel="next", ' +
    '<https://api.github.com/repositories/10270250/stargazers?page=42>; rel="last"';
  assert.equal(parseLastPage(link), 42);
});

test("parseLastPage: returns 1 when no Link header", () => {
  assert.equal(parseLastPage(null), 1);
  assert.equal(parseLastPage(undefined), 1);
  assert.equal(parseLastPage(""), 1);
});

test("parseLastPage: handles Link with only next, no last (single-page-after-first)", () => {
  // GitHub omits rel=last on the second-to-last page; we treat as 1 (caller adapts).
  const link = '<https://api.github.com/x?page=2>; rel="next"';
  assert.equal(parseLastPage(link), 1);
});

test("evenSample: returns full range when count >= size", () => {
  assert.deepEqual(evenSample(1, 5, 10), [1, 2, 3, 4, 5]);
});

test("evenSample: picks endpoints and middle when count < size", () => {
  const r = evenSample(1, 100, 5);
  assert.equal(r[0], 1);
  assert.equal(r[r.length - 1], 100);
  assert.equal(r.length, 5);
  // Each gap should be roughly 25
  for (let i = 1; i < r.length; i++) {
    assert.ok(r[i] > r[i - 1], "monotonic");
  }
});

test("evenSample: dedupes when stride < 1", () => {
  const r = evenSample(1, 3, 10);
  assert.deepEqual(r, [1, 2, 3]);
});

test("parseRepoSlug: bare owner/repo", () => {
  assert.deepEqual(parseRepoSlug("facebook/react"), { owner: "facebook", repo: "react" });
});

test("parseRepoSlug: github URL", () => {
  assert.deepEqual(parseRepoSlug("https://github.com/vuejs/vue"), { owner: "vuejs", repo: "vue" });
});

test("parseRepoSlug: trailing .git and slash", () => {
  assert.deepEqual(parseRepoSlug("https://github.com/sen-ltd/cron-tz-viewer.git/"), {
    owner: "sen-ltd",
    repo: "cron-tz-viewer",
  });
});

test("parseRepoSlug: invalid input returns null", () => {
  assert.equal(parseRepoSlug(""), null);
  assert.equal(parseRepoSlug("just-a-name"), null);
  assert.equal(parseRepoSlug("a/b/c"), null);
  assert.equal(parseRepoSlug(null), null);
});

// Mock fetch helpers
function mockFetch(handlers) {
  return async (url) => {
    for (const [pattern, handler] of handlers) {
      if (url.includes(pattern)) return handler(url);
    }
    throw new Error(`Unhandled mock URL: ${url}`);
  };
}

function jsonResponse(body, headers = {}) {
  const headerMap = new Map(Object.entries({ "content-type": "application/json", ...headers }));
  return {
    ok: true,
    status: 200,
    headers: { get: (k) => headerMap.get(k.toLowerCase()) ?? null },
    json: async () => body,
  };
}

function errorResponse(status, headers = {}) {
  const headerMap = new Map(Object.entries(headers));
  return {
    ok: false,
    status,
    headers: { get: (k) => headerMap.get(k.toLowerCase()) ?? null },
    json: async () => ({}),
  };
}

test("fetchStarHistory: small repo, all pages fetched, builds cumulative timeline", async () => {
  const fetchImpl = mockFetch([
    ["/repos/foo/bar/stargazers", (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      // 3 pages: 100, 100, 50
      const pageSize = page === 3 ? 50 : 100;
      const items = Array.from({ length: pageSize }, (_, i) => ({
        starred_at: new Date(Date.UTC(2020, 0, ((page - 1) * 100 + i + 1))).toISOString(),
      }));
      const link = page === 1
        ? '<https://x?page=2>; rel="next", <https://x?page=3>; rel="last"'
        : null;
      return jsonResponse(items, link ? { link } : {});
    }],
    ["/repos/foo/bar", () =>
      jsonResponse({ full_name: "foo/bar", stargazers_count: 250, created_at: "2020-01-01T00:00:00Z" }),
    ],
  ]);

  const result = await fetchStarHistory("foo", "bar", { fetch: fetchImpl, maxSamplePages: 100, concurrency: 2 });
  assert.equal(result.repo, "foo/bar");
  assert.equal(result.total, 250);
  assert.equal(result.sampled, false);
  // 3 pages × 100/100/50 = 250 points (no synthetic anchor needed)
  assert.equal(result.points.length, 250);
  assert.equal(result.points[0].n, 1);
  assert.equal(result.points[result.points.length - 1].n, 250);
});

test("fetchStarHistory: anchors right edge when total > sampled last", async () => {
  // Tiny repo where API returns 5 stargazers but stargazers_count says 8
  // (e.g. private/blocked accounts trimmed from listing)
  const fetchImpl = mockFetch([
    ["/repos/foo/bar/stargazers", () => {
      const items = Array.from({ length: 5 }, (_, i) => ({
        starred_at: new Date(Date.UTC(2020, 0, i + 1)).toISOString(),
      }));
      return jsonResponse(items);
    }],
    ["/repos/foo/bar", () =>
      jsonResponse({ full_name: "foo/bar", stargazers_count: 8, created_at: "2020-01-01T00:00:00Z" }),
    ],
  ]);
  const result = await fetchStarHistory("foo", "bar", { fetch: fetchImpl });
  // 5 real points + 1 synthetic anchor = 6
  assert.equal(result.points.length, 6);
  assert.equal(result.points[result.points.length - 1].n, 8);
});

test("fetchStarHistory: huge repo triggers sampling and marks sampled=true", async () => {
  const fetchImpl = mockFetch([
    ["/repos/big/repo/stargazers", (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      const items = Array.from({ length: 100 }, (_, i) => ({
        starred_at: new Date(Date.UTC(2010, 0, 1) + page * 86400000).toISOString(),
      }));
      const link = page === 1
        ? '<https://x?page=2>; rel="next", <https://x?page=1000>; rel="last"'
        : null;
      return jsonResponse(items, link ? { link } : {});
    }],
    ["/repos/big/repo", () =>
      jsonResponse({ full_name: "big/repo", stargazers_count: 100000, created_at: "2010-01-01T00:00:00Z" }),
    ],
  ]);
  const result = await fetchStarHistory("big", "repo", { fetch: fetchImpl, maxSamplePages: 8, concurrency: 4 });
  assert.equal(result.sampled, true);
  assert.equal(result.truncatedAtPage, 400);
  // We sampled 8 pages, each contributing up to 100 points, plus anchor.
  assert.ok(result.points.length <= 8 * 100 + 1);
  assert.equal(result.points[result.points.length - 1].n, 100000);
});

test("fetchStarHistory: throws RateLimitError on 403 with remaining=0", async () => {
  const reset = Math.floor(Date.now() / 1000) + 3600;
  const fetchImpl = mockFetch([
    ["/repos/x/y", () =>
      errorResponse(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) }),
    ],
  ]);
  await assert.rejects(
    () => fetchStarHistory("x", "y", { fetch: fetchImpl }),
    (err) => err instanceof RateLimitError,
  );
});

test("fetchStarHistory: throws NotFoundError on 404", async () => {
  const fetchImpl = mockFetch([
    ["/repos/ghost/repo", () => errorResponse(404)],
  ]);
  await assert.rejects(
    () => fetchStarHistory("ghost", "repo", { fetch: fetchImpl }),
    (err) => err instanceof NotFoundError,
  );
});
