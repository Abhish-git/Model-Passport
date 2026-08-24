import * as api from "../api.js";
import { state } from "../app.js";
import { esc, int, raw, fx, pct, dt, skeleton, errorBox, sevChip, copyBtn, featName } from "../util.js";

const prov = (meta, f) => {
  const p = meta.provenance || {};
  if ((p.synthetic || []).includes(f)) return "synthetic";
  if ((p.derived || []).includes(f)) return "derived";
  if ((p.real || []).includes(f)) return "real";
  return "unclassified";
};

export async function mount(root, mid) {
  root.innerHTML = skeleton(9);
  let m;
  try {
    m = await api.getModel(mid);
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root, mid);
    return;
  }
  const meta = state.meta;
  const card = m.card || {};
  const declared = card.declared_features || [];
  const actual = m.features || [];
  const undeclared = actual.filter((f) => !declared.includes(f));
  const missing = declared.filter((f) => !actual.includes(f));

  const featChips = (list) => list.map((f) => {
    const pv = prov(meta, f);
    const und = undeclared.includes(f);
    return `<span class="f ${und ? "undeclared" : pv === "synthetic" ? "synthetic" : ""}" title="provenance: ${pv}${und ? " · not in the model card" : ""}">${esc(featName(f))}<span class="tag" style="margin-left:6px">${pv[0]}</span></span>`;
  }).join("");

  const runs = m.runs || [];

  root.innerHTML = `
    <div class="page-head">
      <div>
        <p class="eyebrow">Model passport · ${esc(m.id)}</p>
        <h1>${esc(m.name)} <span class="mono" style="color:var(--text-3);font-size:15px">v${esc(m.version)}</span></h1>
        <p class="sub">${esc(card.purpose || "")}</p>
      </div>
      <div class="btnrow">
        <a class="btn" href="#/inventory">← Inventory</a>
        ${m.auditable ? `<button class="btn-primary" data-run type="button">Run audit</button>` : `<span class="chip">artifact not registered — cannot be validated</span>`}
      </div>
    </div>

    <div class="card">
      <h2>Identity <span class="hint">what the bank has actually registered</span></h2>
      <div class="ident">
        <div><div class="k">model id</div><div class="v mono">${esc(m.id)}</div></div>
        <div><div class="k">version</div><div class="v mono">${esc(m.version)}</div></div>
        <div><div class="k">tier</div><div class="v"><span class="chip ${m.tier === "T1-Critical" ? "bad" : m.tier === "T2-Material" ? "warn" : ""}">${esc(m.tier)}</span></div></div>
        <div><div class="k">owner</div><div class="v mono" style="font-size:12px">${raw(card.owner)}</div></div>
        <div><div class="k">business unit</div><div class="v">${raw(m.business_unit)}</div></div>
        <div><div class="k">decision type</div><div class="v mono" style="font-size:12px">${raw(card.decision_type)}</div></div>
        <div><div class="k">population</div><div class="v">${raw(card.population)}</div></div>
        <div><div class="k">internal validation</div><div class="v mono">${raw(m.last_validated)}</div></div>
        <div><div class="k">held-out AUC</div><div class="v mono">${fx(m.auc)}</div></div>
        <div><div class="k">held-out accuracy</div><div class="v mono">${fx(m.accuracy)}</div></div>
        <div><div class="k">features in artifact</div><div class="v mono">${int(m.feature_count)}</div></div>
        <div><div class="k">third party</div><div class="v mono">${m.third_party ? "yes — vendor supplied" : "no"}</div></div>
      </div>
      <div style="margin-top:16px;display:grid;gap:10px">
        <div><div class="k mono" style="font-size:10px;letter-spacing:.1em;color:var(--text-3);text-transform:uppercase">artifact sha-256</div>
          <div class="hash">${m.artifact_sha256 ? esc(m.artifact_sha256) : '<span class="na">no artifact registered</span>'} ${m.artifact_sha256 ? copyBtn(m.artifact_sha256) : ""}</div></div>
        <div><div class="k mono" style="font-size:10px;letter-spacing:.1em;color:var(--text-3);text-transform:uppercase">evaluation dataset sha-256</div>
          <div class="hash">${m.dataset_sha256 ? esc(m.dataset_sha256) : '<span class="na">not registered</span>'} ${m.dataset_sha256 ? copyBtn(m.dataset_sha256) : ""}</div></div>
      </div>
      ${m.notes ? `<p class="note" style="margin-top:14px">${esc(m.notes)}</p>` : ""}
    </div>

    <div class="grid g2" style="margin-top:18px">
      <div class="card">
        <h2>Declared vs actual features <span class="hint">the model card is the bank's own claim</span></h2>
        <div class="k mono" style="font-size:10px;letter-spacing:.1em;color:var(--text-3);text-transform:uppercase;margin-bottom:6px">features found in the artifact (${int(actual.length)})</div>
        <div class="feat">${actual.length ? featChips(actual) : '<span class="na">artifact not registered — feature list unavailable</span>'}</div>
        <div class="k mono" style="font-size:10px;letter-spacing:.1em;color:var(--text-3);text-transform:uppercase;margin:16px 0 6px">declared in the model card (${int(declared.length)})</div>
        <div class="feat">${declared.length ? declared.map((f) => `<span class="f">${esc(featName(f))}</span>`).join("") : '<span class="na">no declared feature list in the model card</span>'}</div>
        ${undeclared.length ? `<div class="err" style="margin-top:16px">
          <h2>UNDECLARED FEATURE${undeclared.length > 1 ? "S" : ""} IN PRODUCTION</h2>
          <p class="sub"><span class="mono hl-bad">${undeclared.map(esc).join(", ")}</span> is used by the artifact but does not appear in the model card. Registry integrity failure — the documented model is not the deployed model.</p>
        </div>` : actual.length ? `<p class="note" style="margin-top:14px;color:var(--good)">Registry check: artifact features match the model card.</p>` : ""}
        ${missing.length ? `<p class="note warnnote" style="margin-top:10px">Declared but absent from the artifact: <span class="mono">${missing.map(esc).join(", ")}</span></p>` : ""}
        <div class="legend"><span><i style="background:#16222a;border:1px solid #1c2a33"></i>r real · d derived · s synthetic</span>
          <span><i style="background:#402d13;border:1px solid #57411c"></i>synthetic provenance</span>
          <span><i style="background:#46171b;border:1px solid #5c2226"></i>not declared in the card</span></div>
      </div>

      <div class="card">
        <h2>Tier assignment <span class="hint">deterministic scoring, not judgement</span></h2>
        <ol class="mono" style="font-size:12px;color:var(--text-2);padding-left:20px;margin:0">
          ${(m.tier_reasons || []).map((r) => `<li style="margin-bottom:5px">${esc(r)}</li>`).join("") || '<li><span class="na">no tier rationale recorded</span></li>'}
        </ol>
        <h2 style="margin-top:20px">Protected attributes consumed</h2>
        <div class="chips">${(card.protected_attributes || []).map((a) => `<span class="chip warn">${esc(featName(a))}</span>`).join("") || '<span class="na">none declared</span>'}</div>
        <h2 style="margin-top:20px">Applicable tier thresholds</h2>
        <table><thead><tr><th>Metric</th><th class="num">Limit</th></tr></thead><tbody>
          ${Object.entries((meta.tiers || {})[m.tier] || {}).map(([k, v]) => `<tr><td class="mono" style="font-size:11.5px">${esc(featName(k))}</td><td class="num mono">${v}</td></tr>`).join("")}
        </tbody></table>
      </div>
    </div>

    <div class="card">
      <h2>Audit history <span class="hint">independent validations run by Model Passport</span></h2>
      ${runs.length ? `<table class="resp"><thead><tr><th>Run</th><th class="num">Opened</th><th>Verdict</th><th>Severity</th><th>Seal</th><th></th></tr></thead><tbody>
        ${runs.map((r) => `<tr>
          <td data-l="run" class="mono nowrap"><a href="#/audit/${esc(r.id)}">${esc(r.id)}</a></td>
          <td data-l="opened" class="num mono nowrap">${dt(r.created)}</td>
          <td data-l="verdict"><span class="chip ${String(r.verdict).startsWith("NOT FIT") ? "bad" : "good"}">${raw(r.verdict || r.status)}</span></td>
          <td data-l="severity"><div class="chips">${Object.entries(r.severity_counts || {}).filter(([, v]) => v).map(([k, v]) => sevChip(k, v)).join("") || '<span class="na">none</span>'}</div></td>
          <td data-l="seal" class="mono" style="font-size:11px">${r.seal ? esc(r.seal.slice(0, 16)) + "…" : '<span class="na">unsealed</span>'}</td>
          <td data-l="" style="text-align:right"><a class="btn btn-sm" href="#/evidence/${esc(r.id)}">Evidence</a></td>
        </tr>`).join("")}
      </tbody></table>` : `<div class="empty">This model has never been independently audited. Nothing has been proven about it.</div>`}
    </div>`;

  const rb = root.querySelector("[data-run]");
  if (rb) rb.onclick = async () => {
    rb.disabled = true; rb.textContent = "starting…";
    try {
      const r = await api.startAudit(m.id);
      state.models = null;
      location.hash = `#/audit/${r.run_id}`;
    } catch (e) { rb.textContent = "failed: " + e.message; rb.classList.add("btn-danger"); }
  };
}
