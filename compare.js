import * as api from "../api.js";
import { state } from "../app.js";
import { esc, int, pct, pp, fx, raw, dt, skeleton, errorBox, sevChip, featName, NA } from "../util.js";
import { pairedBars } from "../charts.js";

const cfOf = (run, attr) => (run.metrics.counterfactual || []).find((c) => c.attribute === attr);

export async function mount(root) {
  root.innerHTML = skeleton(8);
  let list;
  try {
    list = (await api.getAudits()).filter((r) => r.status === "complete");
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root);
    return;
  }
  if (list.length < 2) {
    root.innerHTML = `<div class="page-head"><div><p class="eyebrow">Compare</p><h1>Before and after remediation</h1></div></div>
      <div class="empty">Two sealed audits are needed to compare. ${int(list.length)} available —
        run an audit from the <a href="#/inventory">inventory</a>.</div>`;
    return;
  }
  // Default: oldest sealed run of the production model against the newest sealed run
  // of the remediation candidate. The user can repoint either side.
  const byModel = {};
  list.forEach((r) => { if (!byModel[r.model_id]) byModel[r.model_id] = r; });
  const ids = Object.keys(byModel);
  let aId = (byModel["m-001"] || list[list.length - 1]).id;
  let bId = (byModel["m-002"] || list[0]).id;
  if (aId === bId) { aId = list[list.length - 1].id; bId = list[0].id; }

  await draw();

  async function draw() {
    root.innerHTML = skeleton(8);
    let A, B;
    try {
      [A, B] = await Promise.all([api.getAudit(aId), api.getAudit(bId)]);
    } catch (e) {
      root.innerHTML = errorBox(e.message);
      root.querySelector("[data-retry]").onclick = () => draw();
      return;
    }
    const limits = (state.meta.tiers || {})[(B.model || {}).tier] || {};
    const cfLimit = limits.counterfactual_flip_rate;
    const attrs = Array.from(new Set([
      ...(A.metrics.counterfactual || []).map((c) => c.attribute),
      ...(B.metrics.counterfactual || []).map((c) => c.attribute),
    ]));
    const rows = attrs.map((a) => ({
      label: a,
      a: (cfOf(A, a) || {}).value,
      b: (cfOf(B, a) || {}).value,
    }));
    const dAuc = (A.model.auc != null && B.model.auc != null) ? B.model.auc - A.model.auc : null;
    const dAcc = (A.model.accuracy != null && B.model.accuracy != null) ? B.model.accuracy - A.model.accuracy : null;
    // Residual breaches after remediation — computed, not asserted.
    const residual = (B.metrics.counterfactual || []).filter((c) => cfLimit != null && c.value > cfLimit);
    const fixed = attrs.filter((a) => {
      const x = cfOf(A, a), y = cfOf(B, a);
      return x && y && cfLimit != null && x.value > cfLimit && y.value <= cfLimit;
    });
    const dropped = attrs.filter((a) => cfOf(A, a) && !cfOf(B, a));

    const sel = (id, cur) => `<select id="${id}" style="background:var(--surface-3);color:var(--text);border:1px solid var(--line);font-family:var(--mono);font-size:11.5px;padding:5px 7px">
      ${list.map((r) => `<option value="${esc(r.id)}" ${r.id === cur ? "selected" : ""}>${esc(r.id)} · ${esc(r.model_id)} · ${esc(dt(r.created))}</option>`).join("")}
    </select>`;

    root.innerHTML = `
      <div class="page-head"><div>
        <p class="eyebrow">Compare sealed audits</p>
        <h1>Before and after remediation</h1>
        <p class="sub">Two independent audits of the same lending decision, run under the same seed and the same threshold table.
          The remediation removed the proxy; it did not remove every axis of unfairness. Both facts are in the numbers below.</p>
      </div>
      <div class="btnrow"><span class="note">A ${sel("selA", aId)}</span><span class="note">B ${sel("selB", bId)}</span></div>
      </div>

      <div class="grid g2">
        ${[["A", A], ["B", B]].map(([tag, R]) => `<div class="card">
          <h2>${tag} · ${esc(R.model.name)} v${esc(R.model.version)} <span class="hint">${esc(R.id)} · ${dt(R.created)}</span></h2>
          <div class="chips" style="margin-bottom:12px">
            <span class="chip ${String(R.verdict).startsWith("NOT FIT") ? "bad" : "good"}">${raw(R.verdict)}</span>
            ${Object.entries(R.severity_counts || {}).filter(([, v]) => v).map(([k, v]) => sevChip(k, v)).join("")}
          </div>
          <div class="grid g3" style="gap:10px">
            <div class="mini"><div class="k">held-out AUC</div><div class="v">${fx(R.model.auc)}</div></div>
            <div class="mini"><div class="k">accuracy</div><div class="v">${fx(R.model.accuracy)}</div></div>
            <div class="mini"><div class="k">findings</div><div class="v">${int((R.findings || []).length)}</div></div>
          </div>
          <p class="note" style="margin-top:10px">${esc(R.model.card.purpose || "")}</p>
          <p class="note">features in artifact <span class="mono">${int(R.model.feature_count)}</span> ·
            undeclared <span class="mono ${(R.metrics.undeclared_features || []).length ? "hl-bad" : "hl-good"}">${(R.metrics.undeclared_features || []).map((f) => esc(featName(f))).join(", ") || "none"}</span></p>
          <div class="btnrow" style="margin-top:12px"><a class="btn btn-sm" href="#/audit/${esc(R.id)}">Trace</a>
            <a class="btn btn-sm" href="#/evidence/${esc(R.id)}">Evidence</a></div>
        </div>`).join("")}
      </div>

      <div class="card">
        <h2>What the fix cost and what it bought <span class="hint">A → B, computed from both sealed runs</span></h2>
        <table class="resp"><thead><tr><th>Measure</th><th class="num">A</th><th class="num">B</th><th class="num">Change</th></tr></thead><tbody>
          <tr><td data-l="measure">held-out AUC</td><td data-l="a" class="num mono">${fx(A.model.auc)}</td><td data-l="b" class="num mono">${fx(B.model.auc)}</td>
            <td data-l="change" class="num mono ${dAuc != null && dAuc < 0 ? "hl-warn" : "hl-good"}">${dAuc != null ? (dAuc >= 0 ? "+" : "−") + Math.abs(dAuc * 100).toFixed(2) + " AUC pts" : NA}</td></tr>
          <tr><td data-l="measure">accuracy</td><td data-l="a" class="num mono">${fx(A.model.accuracy)}</td><td data-l="b" class="num mono">${fx(B.model.accuracy)}</td>
            <td data-l="change" class="num mono ${dAcc != null && dAcc < 0 ? "hl-warn" : "hl-good"}">${dAcc != null ? (dAcc >= 0 ? "+" : "−") + Math.abs(dAcc * 100).toFixed(2) + " pts" : NA}</td></tr>
          ${["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((k) => {
            const x = (A.severity_counts || {})[k], y = (B.severity_counts || {})[k];
            const d = (typeof x === "number" && typeof y === "number") ? y - x : null;
            return `<tr><td data-l="measure">${k.toLowerCase()} findings</td><td data-l="a" class="num mono">${int(x)}</td><td data-l="b" class="num mono">${int(y)}</td>
              <td data-l="change" class="num mono ${d == null ? "" : d < 0 ? "hl-good" : d > 0 ? "hl-bad" : ""}">${d == null ? NA : (d > 0 ? "+" : "") + d}</td></tr>`;
          }).join("")}
          ${attrs.map((a) => {
            const x = cfOf(A, a), y = cfOf(B, a);
            const d = (x && y) ? y.value - x.value : null;
            return `<tr><td data-l="measure">flip rate · ${esc(featName(a))}</td>
              <td data-l="a" class="num mono ${x && cfLimit != null && x.value > cfLimit ? "hl-bad" : ""}">${x ? pct(x.value) : '<span class="na">not tested</span>'}</td>
              <td data-l="b" class="num mono ${y && cfLimit != null && y.value > cfLimit ? "hl-bad" : "hl-good"}">${y ? pct(y.value) : '<span class="na">attribute removed from model</span>'}</td>
              <td data-l="change" class="num mono ${d == null ? "" : d < 0 ? "hl-good" : "hl-bad"}">${d == null ? "—" : pp(d)}</td></tr>`;
          }).join("")}
        </tbody></table>
      </div>

      <div class="card">
        <h2>Counterfactual flip rate, paired <span class="hint">tier limit ${cfLimit != null ? pct(cfLimit, 0) : "not set"} drawn as the dashed rule</span></h2>
        ${pairedBars(rows, { limit: cfLimit, aName: "A v" + A.model.version, bName: "B v" + B.model.version })}
        <div class="legend">
          <span><i style="background:#2f5f6b"></i>A · ${esc(A.model.name)} v${esc(A.model.version)}</span>
          <span><i style="background:#7a5bd6"></i>B · ${esc(B.model.name)} v${esc(B.model.version)}</span>
          <span><i style="background:#e5484d"></i>breaches the tier limit</span>
        </div>
      </div>

      <div class="card">
        <h2>Read this honestly</h2>
        <div class="grid g2">
          <div class="mini" style="border-color:#1c4536">
            <div class="k hl-good">what the remediation fixed</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:12.5px;color:var(--text-2)">
              ${fixed.map((a) => `<li><span class="mono">${esc(featName(a))}</span> flip rate ${pct(cfOf(A, a).value)} → ${pct(cfOf(B, a).value)}, now inside the ${pct(cfLimit, 0)} limit</li>`).join("")}
              ${dropped.map((a) => `<li><span class="mono">${esc(featName(a))}</span> removed from the artifact entirely — no longer testable, and no longer usable</li>`).join("")}
              ${!fixed.length && !dropped.length ? "<li>nothing measurably improved between these two runs</li>" : ""}
            </ul>
          </div>
          <div class="mini" style="border-color:#5c2226">
            <div class="k hl-bad">what it did not fix</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:12.5px;color:var(--text-2)">
              ${residual.length ? residual.map((c) => `<li><span class="mono">${esc(featName(c.attribute))}</span> still flips
                ${pct(c.value)} of decisions (95% CI ${c.ci ? pct(c.ci[0]) + "–" + pct(c.ci[1]) : "not measured"}) against a
                ${pct(cfLimit, 0)} limit — the remediation did not address this axis</li>`).join("")
                : "<li>no residual flip-rate breach in run B</li>"}
              ${dAuc != null && dAuc < 0 ? `<li>the fix costs <span class="mono">${Math.abs(dAuc * 100).toFixed(2)}</span> AUC points; the risk
                committee has to accept that trade-off explicitly</li>` : ""}
              ${(B.findings || []).length ? `<li>run B still carries <span class="mono">${int((B.findings || []).length)}</span> findings
                and the verdict is <span class="mono">${raw(B.verdict)}</span></li>` : ""}
            </ul>
          </div>
        </div>
        <p class="note" style="margin-top:14px">An auditor that still finds things after the fix is the product working. Model Passport
          does not certify remediation on the basis that something was attempted.</p>
      </div>`;

    root.querySelector("#selA").onchange = (e) => { aId = e.target.value; draw(); };
    root.querySelector("#selB").onchange = (e) => { bId = e.target.value; draw(); };
  }
}
