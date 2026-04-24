# GitHub Star History

Plot star growth for any GitHub repository — right in your browser.

No server, no proxy, no analytics. Optional GitHub PAT raises the rate limit
from 60 to 5000 requests/hour, and is stored only in `localStorage` on your
device. Multi-repo overlay, 24-hour result cache, PNG export.

![screenshot](assets/screenshot.png)

## Features

- **Browser-only.** All requests go straight from your browser to
  `api.github.com`. Your token never leaves the device.
- **Multi-repo overlay.** Compare star growth across repositories on the same
  axes.
- **Smart sampling.** GitHub blocks the stargazers endpoint past page 400 (the
  first 40,000 stargazers). For larger repos we sample pages evenly across
  the reachable range and anchor the right edge with the live `stargazers_count`.
- **Rate-limit aware.** Surfaces `x-ratelimit-remaining` / `x-ratelimit-reset`
  errors with a clear message and reset time.
- **localStorage cache.** Results are cached for 24 hours per repository.
- **Export PNG.** One click; rendered at 2× for retina displays.
- **Bilingual.** English / 日本語 (auto-detected from `navigator.language`,
  override with `?lang=en` or `?lang=ja`).
- **Linkable.** Pre-fill the input via `?repo=facebook/react&repo=vuejs/vue`.

## Run locally

```sh
npm test           # 33 unit tests, no dependencies
npm run serve      # python3 -m http.server 8080
open http://localhost:8080
```

The app is plain HTML + ES modules. There is no build step.

## How it works

The GitHub stargazers endpoint accepts a custom `Accept` header that switches
the response from a list of users to a list of `{ user, starred_at }` rows:

```
GET /repos/{owner}/{repo}/stargazers
Accept: application/vnd.github.star+json
```

For a repository with N stargazers, that's `ceil(N / 100)` paginated requests,
discoverable from the `Link: …; rel="last"` response header.

GitHub caps reachable pagination at **page 400** — past that the API returns
422 / empty pages. So once `lastPage > 400`, we only have visibility into the
first 40,000 stargazers. This app:

1. Reads `lastPage` from the first response's `Link` header.
2. If `lastPage <= 24`, fetches every page (full fidelity).
3. Otherwise samples 24 pages evenly across `[1, min(lastPage, 400)]`.
4. Concatenates the `starred_at` timestamps and sorts them.
5. Anchors the right edge at `(now, stargazers_count)` so the curve always
   ends at the current total.

The chart is hand-rolled SVG with a tiny "nice number" axis algorithm — no D3
or charting library.

## Project layout

```
src/
  api.js     GitHub client + pagination + sampling
  chart.js   SVG line chart renderer
  cache.js   localStorage envelope with TTL
  i18n.js    EN / JA strings
  main.js    DOM wiring
tests/
  api.test.js, chart.test.js, cache.test.js
index.html, style.css
```

## License

MIT

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/github-star-history/
- 📝 記事: https://qiita.com/sen-ltd/items/19b80b856a604f650281
- 📝 dev.to: https://dev.to/sendotltd/githubs-stargazers-api-caps-at-40000-heres-how-star-history-tools-fake-the-rest-42ej
<!-- /sen-publish:links -->
