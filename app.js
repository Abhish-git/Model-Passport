import * as api from "./api.js";
import { el, esc, int, pct, setLabels, wireCopy, errorBox } from "./util.js";

import * as inventory from "./views/inventory.js";
import * as model from "./views/model.js";
import * as audit from "./views/audit.js";
import * as evidence from "./views/evidence.js";
import * as compare from "./views/compare.js";
import * as incidents from "./views/incidents.js";
import * as runs from "./views/runs.js";

const app = document.getElementById("app");
const topmeta = document.getElementById("topmeta");
const ticker = document.getElementById("ticker");
const footmeta = document.getElementById("footmeta");

export const state = { meta: null, models: null };

export async function refreshShell() {
  try { await ensureMeta(true); } catch (_) {}
}

export async function ensureMeta(force = false) {
  if (force || !state.meta) {
    state.meta = await api.getMeta();
    setLabels(state.meta);
    paintShell();
  }
  return state.meta;
}

function paintShell() {
  const m = state.meta;
  if (!m) return;
  topmeta.innerHTML = `
    <span><span class="dot"></span>backend live</span>
    <span>seed ${int(m.seed)}</span>
    <span>${esc(m.threshold_table)}</span>
    <button class="copy" id="resetbtn" type="button" title="Wipe runs and reseed the inventory">reset demo</button>`;
  const inv = m.inventory || {};
  ticker.innerHTML = [
    ["models in inventory", int(inv.total)],
    ["independently auditable", int(inv.auditable)],
    ["audit coverage", inv.coverage_pct != null ? inv.coverage_pct + "%" : "—"],
    ["validation overdue", int(inv.overdue_validation)],
    ["third-party", int(inv.third_party)],
    ["audits sealed", int(m.runs_completed)],
    ["open incident drafts", int(m.open_incidents)],
    ["decline threshold", "p ≥ " + m.decline_threshold],
  ].map(([k, v]) => `<span>${esc(k)} <b>${v}</b></span>`).join("");
  footmeta.textContent = `threshold table ${m.threshold_table} · seed ${m.seed} · ${api.API.startsWith("http") ? "local backend" : "sandbox backend"}`;
  document.getElementById("resetbtn").onclick = async (e) => {
    const b = e.currentTarget;
    b.textContent = "resetting…"; b.disabled = true;
    try {
      await api.resetDemo();
      state.models = null;
      await ensureMeta(true);
      location.hash = "#/inventory";
      route(true);
    } catch (err) {
      b.textContent = "reset failed";
    }
  };
}

function shellDown(msg) {
  topmeta.innerHTML = `<span><span class="dot down"></span>backend unreachable</span><span>${esc(msg).slice(0, 60)}</span>`;
  ticker.innerHTML = "";
}

const ROUTES = [
  [/^#\/inventory$/, inventory, () => []],
  [/^#\/model\/([\w-]+)$/, model, (m) => [m[1]]],
  [/^#\/audit\/([\w-]+)$/, audit, (m) => [m[1]]],
  [/^#\/evidence\/([\w-]+)$/, evidence, (m) => [m[1]]],
  [/^#\/compare$/, compare, () => []],
  [/^#\/incidents$/, incidents, () => []],
  [/^#\/runs$/, runs, () => []],
];

let cleanup = null;

function navHighlight(hash) {
  const key = hash.startsWith("#/model") || hash.startsWith("#/inventory") ? "inventory"
    : hash.startsWith("#/compare") ? "compare"
    : hash.startsWith("#/incidents") ? "incidents"
    : hash.startsWith("#/audit") || hash.startsWith("#/evidence") || hash.startsWith("#/runs") ? "runs"
    : "";
  document.querySelectorAll("[data-nav]").forEach((a) => {
    if (a.dataset.nav === key) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

export async function route(force = false) {
  let hash = location.hash || "#/inventory";
  if (!ROUTES.some(([re]) => re.test(hash))) {
    hash = "#/inventory";
    location.replace(hash);
  }
  navHighlight(hash);
  if (cleanup) { try { cleanup(); } catch (_) {} cleanup = null; }
  const [re, view, argf] = ROUTES.find(([r]) => r.test(hash));
  const args = argf(hash.match(re));
  app.scrollTop = 0;
  window.scrollTo(0, 0);
  try {
    // Shell counters are cached: the backend opens a database handle per read
    // and never closes it, so every avoidable request shortens its life. Views
    // that change the roll-ups (a finished run, a reset) call refreshShell().
    await ensureMeta(force);
  } catch (e) {
    shellDown(e.message);
    app.innerHTML = errorBox(e.message, "Retry connection");
    app.querySelector("[data-retry]").onclick = () => route(true);
    return;
  }
  try {
    cleanup = (await view.mount(app, ...args)) || null;
  } catch (e) {
    app.innerHTML = errorBox(e.message, "Retry");
    const r = app.querySelector("[data-retry]");
    if (r) r.onclick = () => route(true);
    console.error(e);
  }
}

wireCopy(document.body);
window.addEventListener("hashchange", () => route());
route();
