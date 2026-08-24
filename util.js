// Formatting + DOM helpers. Every formatter renders an explicit "not measured"
// state for null/undefined — never a fake zero.

export const NA = '<span class="na">not measured</span>';

export const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export const pct = (v, dp = 2) => (isNum(v) ? (v * 100).toFixed(dp) + "%" : NA);
export const pp = (v, dp = 1) => (isNum(v) ? (v * 100).toFixed(dp) + " pp" : NA);
export const fx = (v, dp = 4) => (isNum(v) ? v.toFixed(dp) : NA);
export const int = (v) => (isNum(v) ? Math.round(v).toLocaleString("en-IN") : NA);
export const money = (v) => (isNum(v) ? "Rs " + Math.round(v).toLocaleString("en-IN") : NA);
export const raw = (v) => (v == null || v === "" ? NA : esc(v));

export const short = (h, n = 12) => (h ? String(h).slice(0, n) + "…" : NA);

export const ts = (s) => {
  if (!s) return NA;
  const d = new Date(s);
  if (isNaN(d)) return esc(s);
  return d.toISOString().slice(11, 19);
};
export const dt = (s) => {
  if (!s) return NA;
  const d = new Date(s);
  if (isNaN(d)) return esc(s);
  return d.toISOString().slice(0, 10) + " " + d.toISOString().slice(11, 16) + "Z";
};

export const el = (html) => {
  const t = document.createElement("template");
  t.innerHTML = String(html).trim();
  return t.content.firstElementChild;
};

export const sevClass = (s) => "sev-" + String(s || "").toUpperCase();
export const sevChip = (s, n) =>
  `<span class="chip ${s === "CRITICAL" || s === "HIGH" ? "bad" : s === "MEDIUM" ? "warn" : ""}">${esc(s)} ${int(n)}</span>`;

export function copyBtn(text, label = "copy") {
  return `<button class="copy" data-copy="${esc(text)}" type="button">${label}</button>`;
}

// Delegated copy handling — clipboard can be blocked in sandboxed iframes,
// so fall back to selecting the value so a human can copy it manually.
export function wireCopy(root) {
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const v = b.getAttribute("data-copy");
    let ok = false;
    try { await navigator.clipboard.writeText(v); ok = true; } catch (_) {}
    if (!ok) {
      const ta = document.createElement("textarea");
      ta.value = v; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (_) {}
      ta.remove();
    }
    const old = b.textContent;
    b.textContent = ok ? "copied" : "select manually";
    setTimeout(() => { b.textContent = old; }, 1400);
  });
}

export function skeleton(rows = 5) {
  return `<div class="card">${'<div class="skel skel-row"></div>'.repeat(rows)}</div>`;
}

export function errorBox(msg, retryLabel = "Retry") {
  return `<div class="err"><h2>API UNREACHABLE</h2>
    <p class="sub">${esc(msg)}</p>
    <p class="note">No numbers are shown when the backend cannot be reached — Model Passport never renders a metric it did not measure.</p>
    <div class="btnrow" style="margin-top:12px"><button data-retry type="button">${esc(retryLabel)}</button></div></div>`;
}

export const LABELS = {};
export function setLabels(meta) {
  Object.assign(LABELS, meta.labels || {});
}
export function levelLabel(attr, lvl) {
  const m = LABELS[attr];
  if (m && m[String(lvl)] != null) return m[String(lvl)];
  return String(lvl);
}
export const featName = (f) => String(f || "").replace(/_/g, " ");
