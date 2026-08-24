// Hand-rolled inline SVG charts. No chart library: these are simple, and the
// styling has to be exact. Every chart carries axis units, a drawn threshold
// rule where one exists, and an aria-label text alternative.
import { esc, pct, featName, levelLabel } from "./util.js";

const open = (w, h, label) =>
  `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${esc(label)}">`;

/* ------------------------------------------------------------------ bars + CI
   rows: [{label, value, ci:[lo,hi], n}]  limit: threshold in same units */
export function barWhisker(rows, opts = {}) {
  const {
    limit = null, limitLabel = "limit", unit = "% of decisions flipped", pad = 150,
    fmtVal: fv = (v) => pct(v), fmtTick = (v) => (v * 100).toFixed(1), w = 900,
  } = opts;
  const W = w;
  const L = pad, R = W - 74, rowH = 30, top = 30;
  const h = top + rows.length * rowH + 34;
  let max = 0;
  rows.forEach((r) => {
    max = Math.max(max, r.value || 0, (r.ci && r.ci[1]) || 0);
  });
  if (limit != null) max = Math.max(max, limit * 1.4);
  max = max * 1.15 || 1;
  const x = (v) => L + (Math.max(0, v) / max) * (R - L);
  let s = open(W, h, `${unit}. ` + rows.map((r) => `${featName(r.label)} ${fv(r.value)}`).join("; ") +
    (limit != null ? `. Limit ${fv(limit)}.` : ""));

  // gridlines
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    s += `<line class="gridln" x1="${x(v).toFixed(1)}" y1="${top - 8}" x2="${x(v).toFixed(1)}" y2="${top + rows.length * rowH}" />`;
    s += `<text x="${x(v).toFixed(1)}" y="${top + rows.length * rowH + 16}" text-anchor="middle">${fmtTick(v)}</text>`;
  }
  s += `<text x="${((L + R) / 2).toFixed(0)}" y="${h - 4}" text-anchor="middle">${esc(unit)}</text>`;

  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const bh = 13;
    const breach = limit != null && r.value > limit;
    s += `<text class="lbl" x="${L - 10}" y="${y + bh - 2}" text-anchor="end">${esc(featName(r.label))}</text>`;
    s += `<rect class="bar ${limit == null ? "" : breach ? "bad" : "good"}" x="${L}" y="${y}" width="${Math.max(1, x(r.value) - L).toFixed(1)}" height="${bh}" />`;
    if (r.ci && r.ci.length === 2) {
      const a = x(r.ci[0]), b = x(r.ci[1]), cy = y + bh / 2;
      s += `<line class="whisk" x1="${a.toFixed(1)}" y1="${cy}" x2="${b.toFixed(1)}" y2="${cy}" />
            <line class="whisk" x1="${a.toFixed(1)}" y1="${cy - 4}" x2="${a.toFixed(1)}" y2="${cy + 4}" />
            <line class="whisk" x1="${b.toFixed(1)}" y1="${cy - 4}" x2="${b.toFixed(1)}" y2="${cy + 4}" />`;
    }
    s += `<text class="val" x="${R + 8}" y="${y + bh - 2}">${fv(r.value)}</text>`;
  });

  if (limit != null) {
    const lx = x(limit);
    s += `<line class="rule" x1="${lx.toFixed(1)}" y1="${top - 14}" x2="${lx.toFixed(1)}" y2="${top + rows.length * rowH + 2}" />`;
    s += `<text class="rulelbl" x="${Math.min(lx + 5, W - 130).toFixed(1)}" y="${top - 18}">${esc(limitLabel)} ${fv(limit)}</text>`;
  }
  s += `<line class="axis" x1="${L}" y1="${top - 14}" x2="${L}" y2="${top + rows.length * rowH + 2}" />`;
  return s + "</svg>";
}

/* --------------------------------------------------- approval rate by group */
export function groupChart(g) {
  const rows = g.rows || [];
  if (rows.length > 8) return groupLine(g);
  return barWhisker(
    rows.map((r) => ({
      label: `${levelLabel(g.attribute, r.level)}  (n=${r.n})`,
      value: r.approval_rate,
    })),
    { limit: null, unit: "approval rate, % of applicants in slice", pad: 190, w: 560 }
  );
}

function groupLine(g) {
  const W = 560;
  const rows = g.rows.slice().sort((a, b) => a.level - b.level);
  const L = 54, R = W - 20, top = 22, ph = 170;
  const h = top + ph + 44;
  const xs = rows.map((r) => r.level);
  const minL = Math.min(...xs), maxL = Math.max(...xs);
  const x = (l) => L + ((l - minL) / Math.max(1, maxL - minL)) * (R - L);
  const y = (v) => top + ph - v * ph;
  let s = open(W, h, `Approval rate by ${featName(g.attribute)}, from ${minL} to ${maxL}`);
  for (let i = 0; i <= 4; i++) {
    const v = i / 4;
    s += `<line class="gridln" x1="${L}" y1="${y(v).toFixed(1)}" x2="${R}" y2="${y(v).toFixed(1)}" />
          <text x="${L - 8}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${(v * 100).toFixed(0)}</text>`;
  }
  s += `<polyline class="line" points="${rows.map((r) => `${x(r.level).toFixed(1)},${y(r.approval_rate).toFixed(1)}`).join(" ")}" />`;
  rows.forEach((r) => {
    s += `<circle cx="${x(r.level).toFixed(1)}" cy="${y(r.approval_rate).toFixed(1)}" r="1.7" fill="#58cfd4" />`;
  });
  [minL, Math.round((minL + maxL) / 2), maxL].forEach((l) => {
    s += `<text x="${x(l).toFixed(1)}" y="${top + ph + 16}" text-anchor="middle">${l}</text>`;
  });
  s += `<text x="${((L + R) / 2).toFixed(0)}" y="${h - 6}" text-anchor="middle">${esc(featName(g.attribute))} · y-axis: approval rate %</text>`;
  s += `<line class="axis" x1="${L}" y1="${top}" x2="${L}" y2="${top + ph}" />
        <line class="axis" x1="${L}" y1="${top + ph}" x2="${R}" y2="${top + ph}" />`;
  return s + "</svg>";
}

/* ------------------------------------------------------------ SHAP waterfall */
export function waterfall(contribs, opts = {}) {
  const rows = contribs || [];
  const W = opts.w || 560;
  const L = W * 0.4, R = W - 60, rowH = 30, top = 26;
  const h = top + rows.length * rowH + 34;
  const max = Math.max(...rows.map((r) => Math.abs(r.shap || 0)), 0.01) * 1.1;
  const mid = L + (R - L) / 2;
  const half = (R - L) / 2;
  let s = open(W, h, "SHAP contributions to the declined decision: " +
    rows.map((r) => `${featName(r.feature)} ${(r.shap).toFixed(3)}`).join("; "));
  s += `<text x="${mid}" y="${top - 12}" text-anchor="middle">0</text>`;
  s += `<text x="${mid - half / 2}" y="${h - 4}" text-anchor="middle">reduces risk ←  log-odds contribution  → increases risk</text>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH, bh = 13, v = r.shap || 0;
    const w = (Math.abs(v) / max) * half;
    const x0 = v >= 0 ? mid : mid - w;
    s += `<text class="lbl" x="${L - 10}" y="${y + bh - 2}" text-anchor="end">${esc(featName(r.feature))} = ${esc(fmtVal(r.value))}</text>`;
    s += `<rect class="bar ${v >= 0 ? "bad" : "good"}" x="${x0.toFixed(1)}" y="${y}" width="${Math.max(1, w).toFixed(1)}" height="${bh}" />`;
    s += `<text class="val" x="${R + 8}" y="${y + bh - 2}">${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}</text>`;
  });
  s += `<line class="axis" x1="${mid}" y1="${top - 6}" x2="${mid}" y2="${top + rows.length * rowH + 2}" />`;
  return s + "</svg>";
}

function fmtVal(v) {
  if (typeof v !== "number") return String(v);
  if (Number.isInteger(v)) return v.toLocaleString("en-IN");
  return v.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

/* ------------------------------------------------------------- paired bars */
export function pairedBars(rows, opts = {}) {
  // rows: [{label, a, b}]  a = series A value, b = series B value
  const { limit = null, unit = "% of decisions flipped", aName = "A", bName = "B", pad = 160, w = 900 } = opts;
  const W = w;
  const L = pad, R = W - 78, rowH = 42, top = 32;
  const h = top + rows.length * rowH + 34;
  let max = 0;
  rows.forEach((r) => { max = Math.max(max, r.a || 0, r.b || 0); });
  if (limit != null) max = Math.max(max, limit * 1.4);
  max = max * 1.15 || 1;
  const x = (v) => L + (Math.max(0, v) / max) * (R - L);
  let s = open(W, h, `${unit}. ` + rows.map((r) => `${featName(r.label)}: ${aName} ${pct(r.a)}, ${bName} ${pct(r.b)}`).join("; "));
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    s += `<line class="gridln" x1="${x(v).toFixed(1)}" y1="${top - 8}" x2="${x(v).toFixed(1)}" y2="${top + rows.length * rowH}" />
          <text x="${x(v).toFixed(1)}" y="${top + rows.length * rowH + 16}" text-anchor="middle">${(v * 100).toFixed(1)}</text>`;
  }
  s += `<text x="${((L + R) / 2).toFixed(0)}" y="${h - 4}" text-anchor="middle">${esc(unit)}</text>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH, bh = 12;
    s += `<text class="lbl" x="${L - 10}" y="${y + 10}" text-anchor="end">${esc(featName(r.label))}</text>`;
    [["a", 0, "#2f5f6b"], ["b", bh + 4, "#7a5bd6"]].forEach(([k, dy, fill]) => {
      const v = r[k];
      if (typeof v !== "number") {
        s += `<text x="${L + 4}" y="${y + dy + bh - 2}" class="lbl">not present in this run</text>`;
        return;
      }
      const breach = limit != null && v > limit;
      s += `<rect x="${L}" y="${y + dy}" width="${Math.max(1, x(v) - L).toFixed(1)}" height="${bh}" fill="${breach ? "#e5484d" : fill}" />`;
      s += `<text class="val" x="${R + 8}" y="${y + dy + bh - 2}">${pct(v)}</text>`;
    });
  });
  if (limit != null) {
    const lx = x(limit);
    s += `<line class="rule" x1="${lx.toFixed(1)}" y1="${top - 16}" x2="${lx.toFixed(1)}" y2="${top + rows.length * rowH + 2}" />
          <text class="rulelbl" x="${Math.min(lx + 5, W - 140).toFixed(1)}" y="${top - 20}">tier limit ${pct(limit, 1)}</text>`;
  }
  s += `<line class="axis" x1="${L}" y1="${top - 16}" x2="${L}" y2="${top + rows.length * rowH + 2}" />`;
  return s + "</svg>";
}

/* --------------------------------------------------------------- PSI bars */
export function psiBars(features, limit) {
  const rows = (features || []).slice(0, 8).map((f) => ({ label: f.feature, value: f.psi }));
  return barWhisker(rows, {
    limit, limitLabel: "tier PSI limit", unit: "population stability index (PSI)", pad: 170,
    fmtVal: (v) => (typeof v === "number" ? v.toFixed(4) : "not measured"),
    fmtTick: (v) => v.toFixed(2), w: 560,
  });
}
