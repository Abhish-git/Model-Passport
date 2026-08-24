import * as api from "../api.js";
import { esc, int, raw, dt, fx, skeleton, errorBox, sevChip, short } from "../util.js";

export async function mount(root) {
  root.innerHTML = skeleton(6);
  let list;
  try {
    list = await api.getAudits();
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root);
    return;
  }

  root.innerHTML = `
    <div class="page-head"><div>
      <p class="eyebrow">Audit register</p>
      <h1>Every validation this console has run</h1>
      <p class="sub">Each sealed run is reproducible from its seed and threshold table, and carries its own evidence chain.</p>
    </div>
    <div class="btnrow"><a class="btn" href="#/inventory">Run a new audit</a><a class="btn" href="#/compare">Compare</a></div>
    </div>
    ${list.length ? `<div class="card scrollx"><table class="resp"><thead><tr>
      <th>Run</th><th>Model</th><th class="num">Opened</th><th>Status</th><th>Verdict</th><th>Severity</th>
      <th class="num">Duration</th><th>Seal</th><th></th></tr></thead><tbody>
      ${list.map((r) => `<tr>
        <td data-l="run" class="mono nowrap"><a href="#/audit/${esc(r.id)}">${esc(r.id)}</a></td>
        <td data-l="model" class="mono nowrap">${esc(r.model_id)}</td>
        <td data-l="opened" class="num mono nowrap">${dt(r.created)}</td>
        <td data-l="status"><span class="chip ${r.status === "complete" ? "good" : r.status === "failed" ? "bad" : "accent"}">${esc(r.status)}${r.status === "running" ? " · " + esc(r.stage || "") : ""}</span></td>
        <td data-l="verdict"><span class="chip ${String(r.verdict).startsWith("NOT FIT") ? "bad" : r.verdict ? "good" : ""}">${r.verdict ? esc(r.verdict) : '<span class="na">pending</span>'}</span></td>
        <td data-l="severity"><div class="chips">${Object.entries(r.severity_counts || {}).filter(([, v]) => v).map(([k, v]) => sevChip(k, v)).join("") || '<span class="tag">—</span>'}</div></td>
        <td data-l="duration" class="num mono">${r.duration_s != null ? r.duration_s.toFixed(1) + "s" : '<span class="tag">—</span>'}</td>
        <td data-l="seal" class="mono" style="font-size:11px">${r.seal ? esc(short(r.seal, 14)) : '<span class="na">unsealed</span>'}</td>
        <td data-l="" style="text-align:right">${r.status === "complete" ? `<a class="btn btn-sm" href="#/evidence/${esc(r.id)}">Evidence</a>` : ""}</td>
      </tr>`).join("")}
    </tbody></table></div>` : `<div class="empty">No audits yet. Start one from the <a href="#/inventory">inventory</a>.</div>`}`;
}
