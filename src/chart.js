// Hand-rolled SVG line chart for star history. No D3, no dependencies.
//
// Design choices:
//   - Time x-axis (linear in ms), star count y-axis (linear).
//   - Each series is a polyline; series colors cycle through a fixed palette.
//   - Y-axis ticks are "nice" numbers (1, 2, 5 × 10^k).
//   - X-axis ticks are year boundaries when range > 2 years, month boundaries otherwise.

const PALETTE = [
  "#2f81f7", // GitHub blue
  "#f78166", // orange
  "#3fb950", // green
  "#a371f7", // purple
  "#f85149", // red
  "#d29922", // yellow
  "#39c5cf", // teal
  "#db61a2", // pink
];

const MARGIN = { top: 20, right: 24, bottom: 40, left: 64 };

export function colorFor(index) {
  return PALETTE[index % PALETTE.length];
}

export function niceMaxY(max) {
  if (max <= 1) return 1;
  const exp = Math.floor(Math.log10(max));
  const pow = 10 ** exp;
  const norm = max / pow;
  let nice;
  if (norm <= 1) nice = 1;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 5) nice = 5;
  else nice = 10;
  return nice * pow;
}

export function yTicks(maxY, count = 5) {
  const step = maxY / count;
  const out = [];
  for (let i = 0; i <= count; i++) out.push(Math.round(i * step));
  return out;
}

export function xTicks(minMs, maxMs) {
  const range = maxMs - minMs;
  const year = 365.25 * 24 * 3600 * 1000;
  if (range <= 0) return [minMs];
  const yearsSpan = range / year;
  const out = [];
  if (yearsSpan >= 2) {
    // Year boundaries
    const start = new Date(minMs).getUTCFullYear();
    const end = new Date(maxMs).getUTCFullYear();
    const stride = Math.max(1, Math.ceil((end - start) / 6));
    for (let y = start; y <= end; y += stride) {
      out.push(Date.UTC(y, 0, 1));
    }
  } else {
    // Month boundaries (every 1-3 months)
    const months = Math.max(1, Math.round(yearsSpan * 12 / 6));
    let d = new Date(minMs);
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    while (d.getTime() <= maxMs) {
      out.push(d.getTime());
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
    }
  }
  return out.filter((t) => t >= minMs && t <= maxMs);
}

export function formatStarCount(n) {
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 100 ? `${Math.round(k)}k` : `${k.toFixed(k >= 10 ? 0 : 1)}k`;
  }
  return String(n);
}

export function formatDateTick(ms, span) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  if (span >= 2 * 365.25 * 86400 * 1000) return String(y);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getUTCMonth()]} ${y}`;
}

// Compute SVG path "d" string for a series.
export function pathFor(points, scaleX, scaleY) {
  if (points.length === 0) return "";
  let d = "";
  for (let i = 0; i < points.length; i++) {
    const x = scaleX(points[i].t).toFixed(2);
    const y = scaleY(points[i].n).toFixed(2);
    d += (i === 0 ? "M" : "L") + x + " " + y + " ";
  }
  return d.trim();
}

export function renderChart(container, series, options = {}) {
  const width = options.width ?? container.clientWidth ?? 800;
  const height = options.height ?? 420;

  const visible = series.filter((s) => s.points.length > 0);
  if (visible.length === 0) {
    container.innerHTML =
      '<div class="chart-empty">No data yet. Add a repository above to plot its star history.</div>';
    return;
  }

  // Data extents
  let minX = Infinity, maxX = -Infinity, maxY = 0;
  for (const s of visible) {
    for (const p of s.points) {
      if (p.t < minX) minX = p.t;
      if (p.t > maxX) maxX = p.t;
      if (p.n > maxY) maxY = p.n;
    }
  }
  if (minX === maxX) maxX = minX + 1;
  const niceMax = niceMaxY(maxY);

  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = height - MARGIN.top - MARGIN.bottom;
  const scaleX = (t) => MARGIN.left + ((t - minX) / (maxX - minX)) * innerW;
  const scaleY = (n) => MARGIN.top + innerH - (n / niceMax) * innerH;

  const ticksY = yTicks(niceMax, 5);
  const ticksX = xTicks(minX, maxX);
  const span = maxX - minX;

  const parts = [];
  parts.push(
    `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Star history chart">`,
  );

  // Y gridlines + labels
  for (const ty of ticksY) {
    const y = scaleY(ty);
    parts.push(
      `<line class="grid" x1="${MARGIN.left}" y1="${y.toFixed(2)}" x2="${width - MARGIN.right}" y2="${y.toFixed(2)}"/>`,
    );
    parts.push(
      `<text class="axis-label" x="${MARGIN.left - 8}" y="${(y + 4).toFixed(2)}" text-anchor="end">${formatStarCount(ty)}</text>`,
    );
  }

  // X tick labels
  for (const tx of ticksX) {
    const x = scaleX(tx);
    parts.push(
      `<line class="tick" x1="${x.toFixed(2)}" y1="${MARGIN.top + innerH}" x2="${x.toFixed(2)}" y2="${MARGIN.top + innerH + 4}"/>`,
    );
    parts.push(
      `<text class="axis-label" x="${x.toFixed(2)}" y="${MARGIN.top + innerH + 18}" text-anchor="middle">${formatDateTick(tx, span)}</text>`,
    );
  }

  // Series paths
  visible.forEach((s, i) => {
    const color = s.color ?? colorFor(i);
    parts.push(
      `<path class="series" d="${pathFor(s.points, scaleX, scaleY)}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    // Last point dot + label
    const last = s.points[s.points.length - 1];
    const lx = scaleX(last.t).toFixed(2);
    const ly = scaleY(last.n).toFixed(2);
    parts.push(`<circle class="endpoint" cx="${lx}" cy="${ly}" r="4" fill="${color}"/>`);
  });

  parts.push("</svg>");
  container.innerHTML = parts.join("");
}
