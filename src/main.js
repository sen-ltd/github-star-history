import {
  fetchStarHistory,
  parseRepoSlug,
  RateLimitError,
  NotFoundError,
} from "./api.js";
import { renderChart, colorFor } from "./chart.js";
import { loadCached, saveCached, clearCache, loadToken, saveToken } from "./cache.js";
import { STRINGS, detectLang } from "./i18n.js";

const state = {
  lang: detectLang(),
  series: [], // { slug, color, points, total, sampled }
  loading: false,
};

const els = {
  title: document.getElementById("title"),
  subtitle: document.getElementById("subtitle"),
  repoLabel: document.getElementById("repo-label"),
  repoInput: document.getElementById("repo-input"),
  tokenLabel: document.getElementById("token-label"),
  tokenInput: document.getElementById("token-input"),
  tokenHelp: document.getElementById("token-help"),
  plotBtn: document.getElementById("plot-btn"),
  clearBtn: document.getElementById("clear-btn"),
  cacheBtn: document.getElementById("cache-btn"),
  exportBtn: document.getElementById("export-btn"),
  status: document.getElementById("status"),
  chart: document.getElementById("chart"),
  legend: document.getElementById("legend"),
  langSelect: document.getElementById("lang-select"),
};

function t() { return STRINGS[state.lang]; }

function applyLang() {
  const s = t();
  document.documentElement.lang = state.lang;
  document.title = s.title;
  els.title.textContent = s.title;
  els.subtitle.textContent = s.subtitle;
  els.repoLabel.textContent = s.repoLabel;
  els.repoInput.placeholder = s.repoPlaceholder;
  els.tokenLabel.textContent = s.tokenLabel;
  els.tokenInput.placeholder = s.tokenPlaceholder;
  els.tokenHelp.textContent = s.tokenHelp;
  els.plotBtn.textContent = s.plotBtn;
  els.clearBtn.textContent = s.clearBtn;
  els.cacheBtn.textContent = s.cacheBtn;
  els.exportBtn.textContent = s.exportBtn;
  if (!state.loading) setStatus(s.statusIdle);
  redrawLegend();
  redrawChart();
}

function setStatus(msg, kind = "info") {
  els.status.textContent = msg;
  els.status.dataset.kind = kind;
}

function redrawChart() {
  renderChart(els.chart, state.series, { width: els.chart.clientWidth, height: 420 });
}

function redrawLegend() {
  if (state.series.length === 0) {
    els.legend.innerHTML = "";
    return;
  }
  const s = t();
  els.legend.innerHTML = state.series
    .map((sr, i) => {
      const color = sr.color ?? colorFor(i);
      const note = sr.sampled ? ' <span class="legend-note">(sampled)</span>' : "";
      return `<span class="legend-item"><span class="legend-swatch" style="background:${color}"></span>${escapeHtml(sr.slug)} <span class="legend-total">${s.legendTotal(sr.total)}</span>${note}</span>`;
    })
    .join("");
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function parseInputs(raw) {
  return raw
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ raw: line, parsed: parseRepoSlug(line) }));
}

async function plot() {
  if (state.loading) return;
  const lines = parseInputs(els.repoInput.value);
  if (lines.length === 0) return;

  const invalid = lines.find((l) => !l.parsed);
  if (invalid) {
    setStatus(t().invalidSlug(invalid.raw), "error");
    return;
  }

  const token = els.tokenInput.value.trim();
  saveToken(token);

  state.loading = true;
  state.series = [];
  redrawLegend();
  redrawChart();
  els.plotBtn.disabled = true;

  const collected = [];
  let sampledNotes = [];

  try {
    for (let i = 0; i < lines.length; i++) {
      const { owner, repo } = lines[i].parsed;
      const slug = `${owner}/${repo}`;
      setStatus(t().statusFetching(slug));

      let result = loadCached(owner, repo);
      if (!result) {
        try {
          result = await fetchStarHistory(owner, repo, { token });
          saveCached(owner, repo, result);
        } catch (err) {
          if (err instanceof RateLimitError) {
            setStatus(t().statusRate(err.resetAt), "error");
            break;
          }
          if (err instanceof NotFoundError) {
            setStatus(t().statusNotFound(slug), "error");
            continue;
          }
          throw err;
        }
      }
      const series = {
        slug,
        color: colorFor(i),
        points: result.points,
        total: result.total,
        sampled: !!result.sampled,
      };
      collected.push(series);
      if (series.sampled) sampledNotes.push(t().statusSampled(slug, series.total));
      // Progressive render
      state.series = collected.slice();
      redrawLegend();
      redrawChart();
    }
    if (collected.length > 0) {
      const lines = [t().statusDone(collected.length), ...sampledNotes];
      setStatus(lines.join(" "));
    }
  } catch (err) {
    setStatus(t().statusError(err.message ?? String(err)), "error");
  } finally {
    state.loading = false;
    els.plotBtn.disabled = false;
  }
}

function clearAll() {
  state.series = [];
  els.repoInput.value = "";
  redrawLegend();
  redrawChart();
  setStatus(t().statusIdle);
}

function exportPng() {
  const svg = els.chart.querySelector("svg");
  if (!svg) return;
  const xml = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    const scale = 2;
    canvas.width = svg.clientWidth * scale;
    canvas.height = svg.clientHeight * scale;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0d1117";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    canvas.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "star-history.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  };
  img.src = url;
}

function init() {
  els.tokenInput.value = loadToken();
  // Language selector
  els.langSelect.innerHTML = `<option value="en">English</option><option value="ja">日本語</option>`;
  els.langSelect.value = state.lang;
  els.langSelect.addEventListener("change", (e) => {
    state.lang = e.target.value;
    applyLang();
  });
  els.plotBtn.addEventListener("click", plot);
  els.clearBtn.addEventListener("click", clearAll);
  els.cacheBtn.addEventListener("click", () => {
    clearCache();
    setStatus("Cache cleared.");
  });
  els.exportBtn.addEventListener("click", exportPng);
  els.repoInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      plot();
    }
  });
  // Pre-fill from ?repo=owner/repo&repo=...
  const url = new URL(globalThis.location.href);
  const repos = url.searchParams.getAll("repo");
  if (repos.length > 0) {
    els.repoInput.value = repos.join("\n");
  }
  window.addEventListener("resize", () => redrawChart());
  applyLang();
  if (repos.length > 0) plot();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
