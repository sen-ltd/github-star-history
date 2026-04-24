import { test } from "node:test";
import assert from "node:assert/strict";
import {
  niceMaxY,
  yTicks,
  xTicks,
  formatStarCount,
  formatDateTick,
  pathFor,
  colorFor,
  renderChart,
} from "../src/chart.js";

test("niceMaxY: rounds up to 1/2/2.5/5 × 10^k", () => {
  assert.equal(niceMaxY(0), 1);
  assert.equal(niceMaxY(1), 1);
  assert.equal(niceMaxY(7), 10);
  assert.equal(niceMaxY(11), 20);
  assert.equal(niceMaxY(23), 25);
  assert.equal(niceMaxY(45), 50);
  assert.equal(niceMaxY(80), 100);
  assert.equal(niceMaxY(232000), 250000);
  assert.equal(niceMaxY(450), 500);
  assert.equal(niceMaxY(12000), 20000);
});

test("yTicks: produces count+1 evenly spaced labels including 0 and max", () => {
  const ticks = yTicks(100, 5);
  assert.deepEqual(ticks, [0, 20, 40, 60, 80, 100]);
});

test("xTicks: returns year boundaries for multi-year span", () => {
  const start = Date.UTC(2018, 5, 15);
  const end = Date.UTC(2024, 5, 15);
  const ticks = xTicks(start, end);
  assert.ok(ticks.length >= 4);
  for (const t of ticks) {
    const d = new Date(t);
    assert.equal(d.getUTCMonth(), 0, "should be Jan 1 boundary");
    assert.equal(d.getUTCDate(), 1);
  }
});

test("xTicks: returns month boundaries for sub-2-year span", () => {
  const start = Date.UTC(2024, 0, 15);
  const end = Date.UTC(2024, 8, 15);
  const ticks = xTicks(start, end);
  for (const t of ticks) {
    const d = new Date(t);
    assert.equal(d.getUTCDate(), 1, "month boundary");
  }
});

test("formatStarCount: humanizes large numbers", () => {
  assert.equal(formatStarCount(0), "0");
  assert.equal(formatStarCount(999), "999");
  assert.equal(formatStarCount(1500), "1.5k");
  assert.equal(formatStarCount(12345), "12k");
  assert.equal(formatStarCount(120000), "120k");
});

test("formatDateTick: year-only when span >= 2yrs", () => {
  const span = 3 * 365.25 * 86400 * 1000;
  assert.equal(formatDateTick(Date.UTC(2020, 5, 1), span), "2020");
});

test("formatDateTick: month + year when span < 2yrs", () => {
  const span = 6 * 30 * 86400 * 1000;
  assert.equal(formatDateTick(Date.UTC(2024, 2, 1), span), "Mar 2024");
});

test("pathFor: builds SVG d string with M then L", () => {
  const points = [
    { t: 0, n: 0 },
    { t: 1, n: 1 },
    { t: 2, n: 2 },
  ];
  const id = (v) => v;
  const d = pathFor(points, id, id);
  assert.match(d, /^M0\.00 0\.00 L1\.00 1\.00 L2\.00 2\.00$/);
});

test("pathFor: empty input → empty string", () => {
  assert.equal(pathFor([], (x) => x, (x) => x), "");
});

test("colorFor: cycles through palette", () => {
  const c0 = colorFor(0);
  const c8 = colorFor(8);
  assert.equal(c0, c8, "8 series later returns to first color");
});

// Mock minimal DOM container for renderChart smoke tests
function makeContainer(width = 800) {
  let html = "";
  return {
    clientWidth: width,
    set innerHTML(v) { html = v; },
    get innerHTML() { return html; },
  };
}

test("renderChart: empty series shows placeholder", () => {
  const c = makeContainer();
  renderChart(c, [{ slug: "x", points: [] }]);
  assert.match(c.innerHTML, /chart-empty/);
});

test("renderChart: produces svg with paths and labels", () => {
  const c = makeContainer();
  renderChart(c, [
    {
      slug: "foo/bar",
      points: [
        { t: Date.UTC(2020, 0, 1), n: 0 },
        { t: Date.UTC(2024, 0, 1), n: 100 },
      ],
    },
  ], { width: 800, height: 400 });
  assert.match(c.innerHTML, /<svg /);
  assert.match(c.innerHTML, /<path class="series"/);
  assert.match(c.innerHTML, /<circle class="endpoint"/);
});
