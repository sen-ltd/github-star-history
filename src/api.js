// GitHub stargazers API client.
//
// Endpoint: GET /repos/{owner}/{repo}/stargazers
// Header:   Accept: application/vnd.github.star+json   (returns starred_at timestamps)
// Pagination: Link header rel="last" gives the last page number; max 100/page.
// Hard limit: GitHub blocks pages > 400 (i.e. only the first 40,000 stargazers
// are reachable). For larger repos we sample N pages evenly across [1, 400]
// and stitch the cumulative curve, then anchor the right edge with the live
// stargazers_count from /repos/{owner}/{repo}.

const GH_API = "https://api.github.com";
const STAR_ACCEPT = "application/vnd.github.star+json";
const HARD_PAGE_LIMIT = 400;
const PER_PAGE = 100;

export const FETCH_DEFAULTS = {
  // How many stargazer pages to actually fetch when sampling.
  // Each page is 1 API call. Keep modest to respect rate limits.
  maxSamplePages: 24,
  // Concurrency for parallel page fetches.
  concurrency: 4,
};

function authHeaders(token) {
  const h = { Accept: STAR_ACCEPT };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export function parseLastPage(linkHeader) {
  if (!linkHeader) return 1;
  // Example: <https://api.github.com/...&page=2>; rel="next", <https://api.github.com/...&page=42>; rel="last"
  const match = linkHeader.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return match ? Number(match[1]) : 1;
}

export function evenSample(min, max, count) {
  if (count >= max - min + 1) {
    const out = [];
    for (let i = min; i <= max; i++) out.push(i);
    return out;
  }
  if (count <= 1) return [min];
  const step = (max - min) / (count - 1);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(Math.round(min + i * step));
  }
  // Dedup in case of rounding collisions.
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

export class RateLimitError extends Error {
  constructor(resetAt) {
    super(`GitHub API rate limit exceeded. Resets at ${resetAt.toISOString()}`);
    this.name = "RateLimitError";
    this.resetAt = resetAt;
  }
}

export class NotFoundError extends Error {
  constructor(slug) {
    super(`Repository ${slug} not found (or private without token)`);
    this.name = "NotFoundError";
    this.slug = slug;
  }
}

async function gh(path, token, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(`${GH_API}${path}`, { headers: authHeaders(token) });
  if (res.status === 403 || res.status === 429) {
    const remaining = Number(res.headers.get("x-ratelimit-remaining") ?? -1);
    if (remaining === 0) {
      const resetSec = Number(res.headers.get("x-ratelimit-reset") ?? 0);
      throw new RateLimitError(new Date(resetSec * 1000));
    }
  }
  if (res.status === 404) throw new NotFoundError(path);
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${path}`);
  return res;
}

export async function fetchRepoMeta(owner, repo, token, fetchImpl) {
  const res = await gh(`/repos/${owner}/${repo}`, token, fetchImpl);
  const json = await res.json();
  return {
    fullName: json.full_name,
    stargazersCount: json.stargazers_count,
    createdAt: json.created_at,
  };
}

async function fetchStargazerPage(owner, repo, page, token, fetchImpl) {
  const path = `/repos/${owner}/${repo}/stargazers?per_page=${PER_PAGE}&page=${page}`;
  const res = await gh(path, token, fetchImpl);
  const link = res.headers.get("link") ?? res.headers.get("Link");
  const json = await res.json();
  return {
    page,
    lastPage: parseLastPage(link),
    items: json.map((row) => row.starred_at).filter(Boolean),
  };
}

// Run promise-producing tasks with a concurrency cap.
async function runLimited(tasks, limit) {
  const results = new Array(tasks.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (i < tasks.length) {
      const idx = i++;
      results[idx] = await tasks[idx]();
    }
  });
  await Promise.all(workers);
  return results;
}

export async function fetchStarHistory(owner, repo, options = {}) {
  const opts = { ...FETCH_DEFAULTS, ...options };
  const fetchImpl = opts.fetch ?? globalThis.fetch;
  const token = opts.token;

  const meta = await fetchRepoMeta(owner, repo, token, fetchImpl);

  // First page tells us total page count.
  const first = await fetchStargazerPage(owner, repo, 1, token, fetchImpl);
  const reachableLastPage = Math.min(first.lastPage, HARD_PAGE_LIMIT);

  // Decide pages to fetch: every page if small, evenly sampled if huge.
  let pages;
  let sampled = false;
  if (reachableLastPage <= opts.maxSamplePages) {
    pages = [];
    for (let p = 1; p <= reachableLastPage; p++) pages.push(p);
  } else {
    pages = evenSample(1, reachableLastPage, opts.maxSamplePages);
    sampled = true;
  }
  // Page 1 already fetched; fetch the rest.
  const restPages = pages.filter((p) => p !== 1);
  const tasks = restPages.map((p) => () => fetchStargazerPage(owner, repo, p, token, fetchImpl));
  const restResults = await runLimited(tasks, opts.concurrency);

  const allPages = [first, ...restResults].sort((a, b) => a.page - b.page);

  // Build cumulative timeline.
  const points = [];
  for (const pg of allPages) {
    if (pg.items.length === 0) continue;
    // Each starred_at on page P represents stargazer index (P-1)*PER_PAGE + i (0-based).
    pg.items.forEach((iso, i) => {
      const starIndex = (pg.page - 1) * PER_PAGE + i + 1;
      points.push({ t: new Date(iso).getTime(), n: starIndex });
    });
  }
  points.sort((a, b) => a.t - b.t);

  // Anchor the right edge with the current count if we sampled or if API total is ahead.
  const last = points.length ? points[points.length - 1] : null;
  if (last && meta.stargazersCount > last.n) {
    points.push({ t: Date.now(), n: meta.stargazersCount });
  }

  return {
    repo: meta.fullName,
    total: meta.stargazersCount,
    createdAt: meta.createdAt,
    sampled,
    truncatedAtPage: first.lastPage > HARD_PAGE_LIMIT ? HARD_PAGE_LIMIT : null,
    points,
  };
}

export function parseRepoSlug(input) {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Accept "owner/repo", URLs, .git suffixes.
  const url = trimmed
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "");
  const m = url.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}
