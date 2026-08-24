import * as api from "../api.js";
import { state } from "../app.js";
import { esc, int, raw, skeleton, errorBox, sevChip, short, copyBtn } from "../util.js";

function tierChip(t) {
  const c = t === "T1-Critical" ? "bad" : t === "T2-Material" ? "warn" : "";
  return `<span class="chip ${c}">${esc(t)}</span>`;
}

function statusCell(m) {
  if (!m.auditable) return `<span class="chip">artifact not registered</span>`;
  const r = m.latest_run;
  if (!r) return `<span class="chip warn">never independently audited</span>`;
  const sc = r.severity_counts || {};
  return `<a href="#/audit/${esc(r.id)}"><span class="chip ${String(r.verdict).startsWith("NOT FIT") ? "bad" : "good"}">${esc(r.verdict || r.status)}</span></a>
    <div class="chips" style="margin-top:5px">${["CRITICAL", "HIGH", "MEDIUM"].filter((k) => sc[k]).map((k) => sevChip(k, sc[k])).join("")}</div>`;
}

export async function mount(root) {
  root.innerHTML = `<div class="page-head"><div>
      <p class="eyebrow">Model inventory · Example Bank Ltd</p>
      <h1>Every AI model that touches a credit decision</h1>
      <p class="sub">Banks are deploying AI faster than they can prove it is safe. Model Passport validates the models a bank
      can hand over, and makes the ones it cannot hand over visible.</p>
    </div></div>${skeleton(8)}`;

  let models;
  try {
    models = state.models || (models = await api.getModels());
    state.models = models;
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root);
    return;
  }

  const meta = state.meta;
  const inv = meta.inventory || {};
  const tc = inv.tier_counts || {};

  const kpis = `<div class="kpis">
    <div class="kpi ${inv.coverage_pct != null && inv.coverage_pct < 50 ? "bad" : "good"}">
      <div class="k">audit coverage</div>
      <div class="v">${inv.coverage_pct != null ? inv.coverage_pct + "%" : "—"}</div>
      <div class="n">${int(inv.auditable)} of ${int(inv.total)} models have a registered artifact</div></div>
    <div class="kpi"><div class="k">models in scope</div><div class="v">${int(inv.total)}</div>
      <div class="n">T1 ${int(tc["T1-Critical"])} · T2 ${int(tc["T2-Material"])} · T3 ${int(tc["T3-Low"])}</div></div>
    <div class="kpi warn"><div class="k">validation overdue</div><div class="v">${int(inv.overdue_validation)}</div>
      <div class="n">no validation on record inside the review cycle</div></div>
    <div class="kpi"><div class="k">third-party models</div><div class="v">${int(inv.third_party)}</div>
      <div class="n">vendor-supplied, bank still carries the obligation</div></div>
    <div class="kpi ${meta.open_incidents ? "warn" : ""}"><div class="k">incident drafts open</div><div class="v">${int(meta.open_incidents)}</div>
      <div class="n">drafted by the auditor, awaiting human sign-off</div></div>
  </div>`;

  const rows = models.map((m) => `
    <tr class="${m.auditable ? "" : "dim"}">
      <td data-l="id" class="num mono nowrap">${esc(m.id)}</td>
      <td data-l="model"><div class="name">${m.auditable ? `<a href="#/model/${esc(m.id)}">${esc(m.name)}</a>` : esc(m.name)} <span class="mono tag">v${esc(m.version)}</span></div>
        <div class="rowsub">${esc(m.business_unit)} · ${esc((m.card && m.card.owner) || "")}${m.third_party ? " · vendor" : ""}</div></td>
      <td data-l="tier">${tierChip(m.tier)}</td>
      <td data-l="features" class="num">${int(m.feature_count)}</td>
      <td data-l="internal validation" class="num mono nowrap">${raw(m.last_validated)}</td>
      <td data-l="artifact" class="mono" style="font-size:11px">${m.artifact_sha256 ? short(m.artifact_sha256, 10) : '<span class="na">no artifact</span>'}</td>
      <td data-l="independent audit">${statusCell(m)}</td>
      <td data-l="" style="text-align:right">${m.auditable
        ? `<button class="btn-sm btn-primary" data-run="${esc(m.id)}" type="button">Run audit</button>`
        : `<span class="tag nowrap">nothing to validate</span>`}</td>
    </tr>`).join("");

  root.innerHTML = `
    <div class="page-head"><div>
      <p class="eyebrow">Model inventory · Example Bank Ltd</p>
      <h1>Every AI model that touches a credit decision</h1>
      <p class="sub">Banks are deploying AI faster than they can prove it is safe. Model Passport validates the models a bank
      can hand over — and makes the ones it cannot hand over impossible to ignore.</p>
    </div>
    <div class="btnrow"><a class="btn" href="#/compare">Compare runs</a><a class="btn" href="#/incidents">Incident drafts</a></div>
    </div>
    ${kpis}
    <div class="card scrollx" style="margin-top:18px">
      <h2>Coverage finding
        <span class="hint">${int(inv.total - inv.auditable)} of ${int(inv.total)} models cannot be independently validated because no artifact was registered. The gap is the finding.</span>
      </h2>
      <table class="resp">
        <thead><tr>
          <th>ID</th><th>Model</th><th>Tier</th><th class="num">Features</th>
          <th class="num">Last validated</th><th>Artifact SHA-256</th><th>Independent audit</th><th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="note" style="margin-top:14px">Tier is assigned deterministically from the model card — decision impact, automation level, protected-attribute use and vendor status. Thresholds tighten with tier.</p>`;

  root.querySelectorAll("[data-run]").forEach((b) => {
    b.onclick = async () => {
      const mid = b.dataset.run;
      root.querySelectorAll("[data-run]").forEach((x) => (x.disabled = true));
      b.textContent = "starting…";
      try {
        const r = await api.startAudit(mid);
        state.models = null;
        location.hash = `#/audit/${r.run_id}`;
      } catch (e) {
        b.textContent = "failed";
        b.classList.add("btn-danger");
        root.querySelectorAll("[data-run]").forEach((x) => (x.disabled = false));
      }
    };
  });
}
