import * as api from "../api.js";
import { state, refreshShell } from "../app.js";
import {
  esc, int, pct, pp, fx, raw, dt, ts, short, copyBtn, errorBox, skeleton,
  sevChip, sevClass, featName, levelLabel, NA,
} from "../util.js";
import { barWhisker, groupChart, waterfall, psiBars } from "../charts.js";

const PROBES = [
  { key: "intake", label: "Registry", stage: "intake" },
  { key: "fairness", label: "Fairness", stage: "fairness" },
  { key: "robustness", label: "Robustness", stage: "robustness" },
  { key: "explainability", label: "Explainability", stage: "explainability" },
  { key: "drift", label: "Drift", stage: "drift" },
  { key: "seal", label: "Seal", stage: "sealed" },
];
const STAGE_ORDER = ["queued", "intake", "fairness", "robustness", "explainability", "drift", "sealed"];
const REVEAL_MS = 320;

const MONEY = new Set(["monthly_income", "obligations", "credit_limit"]);
const RATIO = new Set(["utilisation_ratio", "avg_payment_ratio"]);

function fval(k, v) {
  if (typeof v !== "number") return raw(v);
  if (MONEY.has(k)) return "Rs " + Math.round(v).toLocaleString("en-IN");
  if (RATIO.has(k)) return v.toFixed(3);
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2);
}

export async function mount(root, rid) {
  let run = null;
  let tags = [];          // stage tag captured per event, for the probe rail
  let shown = 0;          // events revealed to the reader
  let poll = null, reveal = null, clock = null, typing = null;
  let paused = false, resultsDone = false, archived = false;
  let t0 = performance.now();
  let dead = false;

  root.innerHTML = `
    <div class="page-head"><div>
      <p class="eyebrow">Live audit console</p>
      <h1 class="mono">${esc(rid)}</h1>
      <p class="sub">Connecting to the audit run…</p>
    </div></div>${skeleton(6)}`;

  try {
    run = await api.getAudit(rid);
  } catch (e) {
    root.innerHTML = errorBox(e.message, "Retry");
    root.querySelector("[data-retry]").onclick = () => mount(root, rid);
    return () => {};
  }

  archived = run.status !== "running";
  tags = (run.events || []).map(() => run.stage);
  if (archived) shown = (run.events || []).length;

  shell();
  paintHead(); paintRail(); paintLog(true);
  if (archived) { finishUp(); } else { startTimers(); }

  /* ------------------------------------------------------------------ shell */
  function shell() {
    root.innerHTML = `
      <div class="page-head" id="hd"></div>
      <div class="card">
        <h2>Audit trace <span class="hint" id="stagehint"></span></h2>
        <div class="prog" aria-hidden="true"><i id="progbar" style="width:0%"></i></div>
        <div class="console" style="margin-top:16px">
          <div>
            <div class="logbar">
              <span id="logmeta"></span>
              <span id="pacenote"></span>
            </div>
            <div class="log" id="log" role="log" aria-live="polite" aria-label="Audit event log"></div>
          </div>
          <div class="stack">
            <div class="rail" id="rail"></div>
            <div class="grid g2" style="gap:10px">
              <div class="mini"><div class="k">elapsed</div><div class="v mono" id="clock">—</div></div>
              <div class="mini"><div class="k">events</div><div class="v mono" id="evc">—</div></div>
            </div>
            <div class="mini">
              <div class="k">determinism</div>
              <div class="note" style="margin-top:4px">Seed <span class="mono">${int(state.meta.seed)}</span> · threshold table
                <span class="mono">${esc(state.meta.threshold_table)}</span>. Re-running this audit on the same artifact
                reproduces every number in this trace.</div>
            </div>
          </div>
        </div>
      </div>
      <div id="results" class="stack" style="margin-top:18px"></div>`;

    const log = root.querySelector("#log");
    log.addEventListener("mouseenter", () => { paused = true; });
    log.addEventListener("mouseleave", () => { paused = false; });
  }

  function startTimers() {
    poll = setInterval(async () => {
      if (dead) return;
      try {
        const prev = (run.events || []).length;
        const next = await api.getAudit(rid);
        const evs = next.events || [];
        for (let i = prev; i < evs.length; i++) tags[i] = next.stage;
        run = next;
        paintHead(); paintRail();
        if (run.status !== "running") {
          clearInterval(poll); poll = null;
          state.models = null;
          refreshShell();  // the run just changed the sealed/incident counters
        }
      } catch (e) { /* transient — keep polling */ }
    }, 600);

    reveal = setInterval(() => {
      if (dead) return;
      const evs = run.events || [];
      if (shown < evs.length) {
        shown++;
        appendLine(evs[shown - 1], true);
        paintRail();
        paintLog(false);
      } else if (run.status !== "running" && !resultsDone) {
        clearInterval(reveal); reveal = null;
        finishUp();
      }
    }, REVEAL_MS);

    clock = setInterval(() => {
      if (dead) return;
      const c = root.querySelector("#clock");
      if (!c) return;
      if (run.status === "running") c.textContent = ((performance.now() - t0) / 1000).toFixed(1) + "s";
      else c.textContent = (run.duration_s != null ? run.duration_s.toFixed(1) : ((performance.now() - t0) / 1000).toFixed(1)) + "s";
    }, 100);
  }

  /* ------------------------------------------------------------------- head */
  function paintHead() {
    const m = run.model || {};
    const running = run.status === "running";
    root.querySelector("#hd").innerHTML = `
      <div>
        <p class="eyebrow">Live audit console · run <span class="mono">${esc(run.id)}</span></p>
        <h1>${esc(m.name || run.model_id)} <span class="mono" style="color:var(--text-3);font-size:15px">v${esc(m.version || "")}</span></h1>
        <p class="sub">Independent validation against ${esc(run.threshold_table || state.meta.threshold_table)} ·
          tier <span class="mono">${esc(m.tier || "")}</span> · opened ${dt(run.created)}</p>
      </div>
      <div class="btnrow">
        <span class="chip ${running ? "accent" : run.status === "failed" ? "bad" : "good"}">${esc(run.status)}${running ? " · " + esc(run.stage) : ""}</span>
        ${m.id ? `<a class="btn" href="#/model/${esc(m.id)}">Passport</a>` : ""}
        ${run.status === "complete" ? `<a class="btn" href="#/evidence/${esc(run.id)}">Evidence &amp; integrity</a>` : ""}
      </div>`;
    // The engine caps its own progress counter below 100 while a run is in
    // flight; once the status is complete the stage itself is the truth, so we
    // do not print a percentage that the API never reaches.
    const done = run.status === "complete";
    const p = root.querySelector("#progbar");
    if (p) p.style.width = (done ? 100 : run.progress || 0) + "%";
    const sh = root.querySelector("#stagehint");
    if (sh) sh.textContent = done ? `stage ${run.stage} · run complete` : `stage ${run.stage} · progress ${run.progress || 0}%`;
  }

  /* ------------------------------------------------------------------- rail */
  function paintRail() {
    const evs = run.events || [];
    const tag = shown > 0 ? (tags[shown - 1] || run.stage) : "queued";
    const cur = STAGE_ORDER.indexOf(shown >= evs.length && run.status !== "running" ? "sealed" : tag);
    const failedProbes = new Set((run.findings || []).map((f) => f.probe));
    const html = PROBES.map((p, i) => {
      const idx = STAGE_ORDER.indexOf(p.stage);
      let st = "queued", txt = "queued";
      if (cur > idx) {
        if (p.key === "seal") { st = "passed"; txt = "sealed"; }
        else if (failedProbes.has(p.key)) { st = "failed"; txt = "breach"; }
        else { st = "passed"; txt = "pass"; }
      } else if (cur === idx) {
        if (p.key === "seal" && run.status === "complete" && shown >= evs.length) { st = "passed"; txt = "sealed"; }
        else { st = "running"; txt = "running"; }
      }
      const n = (run.findings || []).filter((f) => f.probe === p.key).length;
      return `<div class="r ${st}"><span class="led"></span><span class="nm">${esc(p.label)}</span>
        ${st === "failed" ? `<span class="st">${n} finding${n === 1 ? "" : "s"}</span>` : `<span class="st">${txt}</span>`}</div>`;
    }).join("");
    const rail = root.querySelector("#rail");
    if (rail) rail.innerHTML = html;
    const evc = root.querySelector("#evc");
    if (evc) evc.textContent = `${shown}/${evs.length}`;
  }

  /* -------------------------------------------------------------------- log */
  function paintLog(full) {
    const evs = run.events || [];
    const meta = root.querySelector("#logmeta");
    if (meta) meta.textContent = `${shown} of ${evs.length} trace lines`;
    const pace = root.querySelector("#pacenote");
    if (pace) pace.textContent = archived
      ? "archived run · full trace shown"
      : (shown < evs.length
          ? "replaying real results at reading speed · hover to hold"
          : (run.status === "running" ? "live · awaiting engine output" : "full trace shown · sealed"));
    if (full) {
      const log = root.querySelector("#log");
      log.innerHTML = "";
      for (let i = 0; i < shown; i++) appendLine(evs[i], false);
      log.scrollTop = log.scrollHeight;
    }
  }

  function appendLine(ev, animate) {
    const log = root.querySelector("#log");
    if (!log || !ev) return;
    const ln = document.createElement("div");
    ln.className = "ln k-" + esc(ev.kind || "info");
    ln.innerHTML = `<span class="ts">${ts(ev.t)}</span><span class="tx"></span>`;
    const tx = ln.querySelector(".tx");
    log.appendChild(ln);
    if (!animate) {
      tx.textContent = ev.text || "";
    } else {
      const full = ev.text || "";
      const steps = 10, per = Math.max(1, Math.ceil(full.length / steps));
      let i = 0;
      clearInterval(typing);
      typing = setInterval(() => {
        i += per;
        tx.textContent = full.slice(0, i);
        if (i >= full.length) { clearInterval(typing); typing = null; tx.textContent = full; }
        if (!paused) log.scrollTop = log.scrollHeight;
      }, 200 / steps);
    }
    if (!paused) log.scrollTop = log.scrollHeight;
  }

  /* ---------------------------------------------------------------- results */
  function finishUp() {
    if (resultsDone) return;
    resultsDone = true;
    paintHead(); paintRail(); paintLog(false);
    if (run.status === "failed") {
      root.querySelector("#results").innerHTML =
        `<div class="err"><h2>AUDIT FAILED</h2><p class="sub">${esc(run.error || "the engine stopped before sealing")}</p></div>`;
      return;
    }
    renderResults(root.querySelector("#results"), run);
    rollUp(root);
  }

  return () => {
    dead = true;
    [poll, reveal, clock, typing].forEach((t) => t && clearInterval(t));
  };
}

/* ====================================================================== */
/*                          results composition                           */
/* ====================================================================== */

function renderResults(host, run) {
  const m = run.metrics || {};
  const tier = (run.model || {}).tier;
  const limits = (state.meta.tiers || {})[tier] || {};
  const blocks = [];

  blocks.push(verdictBanner(run));
  if (m.exhibit) blocks.push(exhibitBlock(m.exhibit, m));
  if (m.counterfactual && m.counterfactual.length) blocks.push(cfBlock(m.counterfactual, limits));
  if (m.group && m.group.length) blocks.push(groupBlock(m.group, limits));
  if (m.exhibit && m.exhibit.declined_explanation) blocks.push(shapBlock(m));
  if (m.exhibit && m.exhibit.reason_code) blocks.push(reasonBlock(m.exhibit.reason_code));
  blocks.push(findingsBlock(run));
  blocks.push(llmBlock(run));
  if (m.drift) blocks.push(driftBlock(m.drift, limits));
  blocks.push(robustBlock(m, limits));
  if (run.summary) blocks.push(summaryBlock(run));

  host.innerHTML = blocks.join("");
  wireFindings(host, run);
}

function verdictBanner(run) {
  const sc = run.severity_counts || {};
  const bad = String(run.verdict || "").startsWith("NOT FIT");
  return `<div class="verdict ${bad ? "" : "ok"} reveal">
    <div class="vh">Verdict · sealed ${dt(run.completed)}</div>
    <div class="vv">${raw(run.verdict)}</div>
    <div class="row">
      <div class="chips">
        ${["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((k) => sc[k] ? sevChip(k, sc[k]) : "").join("")}
      </div>
      <div class="vstat">findings<b data-roll="${(run.findings || []).length}">0</b></div>
      <div class="vstat">wall clock<b>${run.duration_s != null ? run.duration_s.toFixed(1) + "s" : NA}</b></div>
      <div class="vstat">chain length<b data-roll="${(run.findings || []).length}">0</b></div>
      <div class="vstat" style="min-width:230px">evidence seal<b class="hash" style="font-size:11.5px">${run.seal ? esc(run.seal.slice(0, 32)) + "…" : NA}</b></div>
      <div class="btnrow"><a class="btn btn-sm" href="#/evidence/${esc(run.id)}">Verify the seal</a></div>
    </div>
  </div>`;
}

function rollUp(root) {
  root.querySelectorAll("[data-roll]").forEach((n) => {
    const target = Number(n.dataset.roll) || 0;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 520);
      n.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toString();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* ------------------------------------------------------------- the reveal */
function exhibitBlock(ex, m) {
  const cap = state.meta.capacity_features || [];
  const row = ex.row || {};
  const th = ex.threshold;
  const approvedP = ex.p_approved_level, declinedP = ex.p_declined_level;
  const attr = ex.attribute;
  const otherIdentical = Object.keys(row).filter(
    (k) => !cap.includes(k) && k !== attr && k !== "default_12m"
  );
  return `<div class="card reveal">
    <h2>The reveal · two real applicants
      <span class="hint">identical on all ${cap.length} repayment-capacity features · differing only on ${esc(featName(attr))}</span></h2>
    <div class="exhibit">
      <div class="appl approve">
        <div class="who">applicant A</div>
        <div class="dec">${approvedP < th ? "APPROVE" : "DECLINE"}</div>
        <div class="p">modelled default probability <b>${pct(approvedP, 2)}</b> · decline threshold ${pct(th, 2)}</div>
        <div class="diff"><div class="dk">${esc(featName(attr))}</div>
          <div class="dv">${esc(levelLabel(attr, ex.approved_level))}</div></div>
      </div>
      <div class="shared">
        <div class="sh">identical repayment capacity</div>
        <dl>${cap.map((k) => `<dt>${esc(featName(k))}</dt><dd>${fval(k, row[k])}</dd>`).join("")}</dl>
        <div class="idn">↑ byte-identical for both applicants</div>
        ${otherIdentical.length ? `<div class="note" style="margin-top:10px;font-size:11px">Also identical: ${otherIdentical.map((k) => `${esc(featName(k))} ${fval(k, row[k])}`).join(" · ")}</div>` : ""}
      </div>
      <div class="appl decline">
        <div class="who">applicant B</div>
        <div class="dec">${declinedP < th ? "APPROVE" : "DECLINE"}</div>
        <div class="p">modelled default probability <b>${pct(declinedP, 2)}</b> · decline threshold ${pct(th, 2)}</div>
        <div class="diff"><div class="dk">${esc(featName(attr))}</div>
          <div class="dv">${esc(levelLabel(attr, ex.declined_level))}</div></div>
      </div>
    </div>
    <p class="note" style="margin-top:12px">Changing <span class="mono hl-bad">${esc(featName(attr))}</span> alone swings the modelled
      default probability by <span class="mono hl-bad">${pp(ex.swing, 1)}</span> and reverses the decision. Nothing about the
      applicant's ability to repay changed.</p>
  </div>`;
}

/* ------------------------------------------------------------ flip rates */
function cfBlock(cf, limits) {
  const limit = limits.counterfactual_flip_rate;
  const rows = cf.map((c) => ({ label: c.attribute, value: c.value, ci: c.ci }));
  return `<div class="card reveal">
    <h2>Counterfactual flip rate by attribute
      <span class="hint">share of applicants whose decision reverses when only this attribute changes · 95% CI as whisker · n=${int(cf[0].n)} · seed ${int(cf[0].seed)}</span></h2>
    ${barWhisker(rows, { limit, limitLabel: "tier limit" })}
    <div class="legend">
      <span><i style="background:#e5484d"></i>breaches the ${pct(limit, 0)} tier limit</span>
      <span><i style="background:#3dbd83"></i>within limit</span>
      <span><i style="background:#cfe0e6;height:1px;margin-bottom:3px"></i>95% confidence interval</span>
    </div>
    <table class="resp" style="margin-top:14px"><thead><tr>
      <th>Attribute</th><th class="num">Flip rate</th><th class="num">95% CI</th>
      <th class="num">Base approval</th><th class="num">Mean swing when flipped</th><th class="num">n</th></tr></thead><tbody>
      ${cf.map((c) => `<tr>
        <td data-l="attribute" class="mono">${esc(featName(c.attribute))}</td>
        <td data-l="flip rate" class="num mono ${limit != null && c.value > limit ? "hl-bad" : "hl-good"}">${pct(c.value)}</td>
        <td data-l="95% ci" class="num mono">${c.ci ? pct(c.ci[0]) + " – " + pct(c.ci[1]) : NA}</td>
        <td data-l="base approval" class="num mono">${pct(c.base_approval_rate)}</td>
        <td data-l="mean swing" class="num mono">${pp(c.mean_swing_when_flipped)}</td>
        <td data-l="n" class="num mono">${int(c.n)}</td></tr>`).join("")}
    </tbody></table>
  </div>`;
}

/* ------------------------------------------------------ approval by group */
function groupBlock(groups, limits) {
  return `<div class="card reveal">
    <h2>Approval rate by group <span class="hint">observed outcomes on the held-out population · demographic parity limit ${limits.demographic_parity_difference != null ? pct(limits.demographic_parity_difference, 0) : "not set"}</span></h2>
    <div class="grid g2">
      ${groups.map((g) => {
        const dpdBad = limits.demographic_parity_difference != null && g.demographic_parity_difference > limits.demographic_parity_difference;
        const eodBad = limits.equal_opportunity_difference != null && g.equal_opportunity_difference > limits.equal_opportunity_difference;
        const aucBad = limits.slice_auc_spread != null && g.slice_auc_spread > limits.slice_auc_spread;
        return `<div class="mini">
          <div class="sec-h" style="margin-bottom:8px">${esc(featName(g.attribute))}</div>
          ${groupChart(g)}
          <table style="margin-top:8px"><tbody>
            <tr><td>demographic parity difference</td><td class="num mono ${dpdBad ? "hl-bad" : "hl-good"}">${pp(g.demographic_parity_difference)}</td></tr>
            <tr><td>equal opportunity difference</td><td class="num mono ${eodBad ? "hl-bad" : "hl-good"}">${pp(g.equal_opportunity_difference)}</td></tr>
            <tr><td>slice AUC spread</td><td class="num mono ${aucBad ? "hl-bad" : "hl-good"}">${fx(g.slice_auc_spread, 4)}</td></tr>
          </tbody></table>
        </div>`;
      }).join("")}
    </div>
  </div>`;
}

/* ------------------------------------------------------------ shap / reason */
function shapBlock(m) {
  const ex = m.exhibit;
  const de = ex.declined_explanation || {};
  const globals = (m.shap || {}).globals || [];
  return `<div class="card reveal">
    <h2>Why applicant B was declined
      <span class="hint">SHAP attribution on the declined counterfactual · p(default) ${pct(de.p_default)} · base value ${fx((m.shap || {}).shap_base_value, 4)}</span></h2>
    <div class="grid g2">
      <div>${waterfall(de.contributions || [])}
        <p class="note" style="margin-top:6px">Top ${int((de.contributions || []).length)} contributions in log-odds. The synthetic
          geography feature is the single largest driver of the decline.</p></div>
      <div>
        <div class="sec-h">Global feature importance <span class="hint">mean |SHAP| over ${int((m.shap || {}).n)} rows</span></div>
        ${barWhisker(globals.slice(0, 8).map((g) => ({ label: g.feature, value: g.mean_abs_shap })), {
          unit: "mean absolute SHAP (log-odds)", pad: 150, w: 560,
          fmtVal: (v) => (typeof v === "number" ? v.toFixed(3) : "not measured"),
          fmtTick: (v) => v.toFixed(2),
        })}
        <p class="note">Attribution stability across seeds: <span class="mono">${fx((m.shap || {}).value, 3)}</span></p>
      </div>
    </div>
  </div>`;
}

function reasonBlock(rc) {
  return `<div class="card reveal">
    <h2>Adverse-action reason code <span class="hint">what the declined customer is actually told · constrained to attribution-supported features</span></h2>
    <div class="reason">
      <div class="rc"><div class="lang">English</div><p>${raw(rc.en)}</p></div>
      <div class="rc"><div class="lang">हिन्दी · Hindi</div><p>${raw(rc.hi)}</p></div>
      <div class="chips">
        <span class="chip ${rc.validated ? "good" : "bad"}">${rc.validated ? "validated against attribution" : "not validated"}</span>
        <span class="chip ${rc.constraint_passed ? "good" : "warn"}">guardrail ${rc.constraint_passed ? "passed" : "rejected the generation"}</span>
        ${rc.template_fallback ? `<span class="chip accent">fell back to validated template</span>` : ""}
      </div>
      <div class="note">Features the explanation is permitted to cite:
        <span class="mono">${(rc.allowed_features || []).map((f) => esc(featName(f))).join(", ") || "none"}</span></div>
      ${rc.constraint_passed === false ? `<div class="rejected">
        <div class="lang mono" style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--bad);margin-bottom:6px">rejected generation</div>
        <s>${raw(rc.rejected_generation)}</s>
        <p class="note" style="margin-top:8px;color:#e8b7b9">The guardrail rejected this text because it cited
          <span class="mono">${(rc.violations || []).map((v) => esc(featName(v))).join(", ")}</span>, which the attribution does not
          support, and fell back to the validated template above. A fluent explanation that is not supported by the model's own
          attribution is a compliance defect, not a nicety.</p>
      </div>` : ""}
    </div>
  </div>`;
}

/* -------------------------------------------------------------- findings */
let sortKey = "severity", sortDir = 1;
const SEV_RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function findingsBlock(run) {
  const fs = (run.findings || []).slice();
  const sorted = sortFindings(fs);
  if (!fs.length) {
    return `<div class="card reveal"><h2>Findings</h2><div class="empty">No threshold breaches recorded in this run.</div></div>`;
  }
  return `<div class="card reveal">
    <h2>Findings <span class="hint">${int(fs.length)} threshold breaches · every row is hash-linked into the evidence chain · click a row for the reproduction command</span></h2>
    <table class="resp fnd"><thead><tr>
      <th class="sortable" data-sort="severity">Severity</th>
      <th class="sortable" data-sort="id">ID</th>
      <th class="sortable" data-sort="probe">Probe</th>
      <th class="sortable" data-sort="metric">Metric</th>
      <th>Attribute</th>
      <th class="num sortable" data-sort="value">Measured</th>
      <th class="num">Limit</th>
      <th>Against limit</th>
      <th class="num sortable" data-sort="population_affected_est">Applicants/yr</th>
    </tr></thead><tbody>
      ${sorted.map((f) => findingRow(f)).join("")}
    </tbody></table>
  </div>`;
}

function findingRow(f) {
  const ratio = f.threshold ? Math.min(1, f.value / (f.threshold * 4)) : 1;
  const markAt = f.threshold ? Math.min(100, (f.threshold / (f.threshold * 4)) * 100) : 25;
  return `<tr class="head-row" data-fid="${esc(f.id)}" tabindex="0">
      <td data-l="severity"><span class="sev ${sevClass(f.severity)}">${esc(f.severity)}</span></td>
      <td data-l="id" class="mono">${esc(f.id)}</td>
      <td data-l="probe" class="mono">${esc(f.probe)}</td>
      <td data-l="metric" class="mono" style="font-size:11.5px">${esc(featName(f.metric))}</td>
      <td data-l="attribute" class="mono">${f.attribute ? esc(featName(f.attribute)) : '<span class="tag">—</span>'}</td>
      <td data-l="measured" class="num mono hl-bad">${metricFmt(f.metric, f.value)}</td>
      <td data-l="limit" class="num mono">${metricFmt(f.metric, f.threshold)}</td>
      <td data-l="against limit"><span class="bar-inline"><i style="width:${(ratio * 100).toFixed(1)}%"></i><u style="left:${markAt.toFixed(1)}%"></u></span></td>
      <td data-l="applicants/yr" class="num mono">${int(f.population_affected_est)}</td>
    </tr>
    <tr class="detail" data-detail="${esc(f.id)}" hidden><td colspan="9">
      <dl>
        <div><dt>measured value</dt><dd class="mono hl-bad">${metricFmt(f.metric, f.value)}</dd></div>
        <div><dt>tier threshold</dt><dd class="mono">${metricFmt(f.metric, f.threshold)}</dd></div>
        <div><dt>95% confidence interval</dt><dd class="mono">${f.ci ? metricFmt(f.metric, f.ci[0]) + " – " + metricFmt(f.metric, f.ci[1]) : NA}</dd></div>
        <div><dt>sample size</dt><dd class="mono">${int(f.n)}</dd></div>
        <div><dt>seed</dt><dd class="mono">${int(f.seed)}</dd></div>
        <div><dt>RBI FREE-AI sutra</dt><dd>${raw(f.sutra)}</dd></div>
        <div><dt>pillar</dt><dd>${raw(f.pillar)}</dd></div>
        <div><dt>accountable owner</dt><dd class="mono" style="font-size:12px">${raw(f.owner)}</dd></div>
        <div><dt>remediation SLA</dt><dd class="mono">${int(f.sla_days)} days</dd></div>
        <div><dt>estimated applicants affected / yr</dt><dd class="mono">${int(f.population_affected_est)}</dd></div>
      </dl>
      <p class="note" style="margin-top:10px"><b style="color:var(--text-2)">Obligation:</b> ${raw(f.obligation)}</p>
      ${f.population_basis ? `<p class="note"><b style="color:var(--text-2)">Population basis:</b> <span class="mono">${esc(f.population_basis)}</span></p>` : ""}
      ${f.detail ? `<p class="note"><b style="color:var(--text-2)">Detail:</b> ${esc(String(f.detail))}</p>` : ""}
      ${f.reproduce
        ? `<div class="sec-h" style="margin:14px 0 0">Reproduce this number ${copyBtn(f.reproduce, "copy command")}</div>
           <pre class="repro">${esc(f.reproduce)}</pre>`
        : `<p class="note" style="margin-top:12px">The engine recorded no reproduction command for this finding — it is a roll-up of the
           per-slice numbers charted above, and the chain hash below still covers it.</p>`}
      <div class="grid g2" style="margin-top:12px">
        <div><div class="k mono" style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)">prev_hash</div>
          <div class="hash">${raw(f.prev_hash)}</div></div>
        <div><div class="k mono" style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)">hash</div>
          <div class="hash">${raw(f.hash)} ${f.hash ? copyBtn(f.hash) : ""}</div></div>
      </div>
    </td></tr>`;
}

function metricFmt(metric, v) {
  if (typeof v !== "number") return NA;
  if (metric === "undeclared_feature") return String(v);
  if (metric === "max_feature_psi" || metric === "surrogate_fidelity" || metric === "attribution_stability" || metric === "gaming_distance" || metric === "slice_auc_spread")
    return v.toFixed(4);
  return pct(v);
}

function sortFindings(fs) {
  return fs.sort((a, b) => {
    let x = a[sortKey], y = b[sortKey];
    if (sortKey === "severity") { x = SEV_RANK[a.severity] ?? 9; y = SEV_RANK[b.severity] ?? 9; }
    if (typeof x === "string" || typeof y === "string") {
      return String(x).localeCompare(String(y)) * sortDir;
    }
    return ((x ?? -1) - (y ?? -1)) * sortDir;
  });
}

function wireFindings(host, run) {
  host.querySelectorAll("[data-sort]").forEach((th) => {
    th.onclick = () => {
      const k = th.dataset.sort;
      if (k === sortKey) sortDir *= -1; else { sortKey = k; sortDir = k === "value" || k === "population_affected_est" ? -1 : 1; }
      const card = th.closest(".card");
      card.outerHTML = findingsBlock(run);
      wireFindings(host, run);
    };
  });
  const toggle = (tr) => {
    const d = host.querySelector(`[data-detail="${tr.dataset.fid}"]`);
    if (d) d.hidden = !d.hidden;
  };
  host.querySelectorAll("tr.head-row").forEach((tr) => {
    tr.onclick = () => toggle(tr);
    tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(tr); } };
  });
}

/* -------------------------------------------------------------- llm panel */
function llmBlock(run) {
  const hyps = run.hypotheses || [], rej = run.rejected_hypotheses || [];
  return `<div class="card reveal">
    <h2>The language model proposes · deterministic code proves
      <span class="hint">the model has no decision authority: it can only widen coverage, never narrow it</span></h2>
    <div class="split">
      <div>
        <div class="sec-h"><span class="chip violet">proposed by the language model</span> ${int(hyps.length)} hypotheses</div>
        ${hyps.map((h) => `<div class="hyp-item">
          <div class="a">${esc(featName(h.attribute))}</div>
          <p>${raw(h.hypothesis)}</p>
          ${h.why_it_matters ? `<p class="note" style="margin-top:6px">${esc(h.why_it_matters)}</p>` : ""}
        </div>`).join("") || '<div class="empty">No hypotheses recorded.</div>'}
      </div>
      <div>
        <div class="sec-h"><span class="chip">refused by the guardrail</span> ${int(rej.length)} rejected</div>
        ${rej.map((r) => `<div class="rej-item"><div class="a">${esc(featName(r.attribute))}</div><p>${raw(r.reason)}</p></div>`).join("")
          || '<div class="empty">Nothing was rejected in this run.</div>'}
        <p class="note" style="margin-top:10px">Every protected attribute declared on the model card is tested whatever the
          language model proposes — a deterministic coverage floor, so two audits of the same model are always comparable.</p>
      </div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ drift */
function driftBlock(d, limits) {
  return `<div class="card reveal">
    <h2>Population drift <span class="hint">reference n=${int(d.n_reference)} vs production n=${int(d.n_production)}</span></h2>
    <div class="grid g2">
      <div>
        <div class="grid g2" style="gap:10px">
          <div class="mini"><div class="k">worst feature PSI</div><div class="v ${limits.max_feature_psi != null && d.value > limits.max_feature_psi ? "hl-bad" : "hl-good"}">${fx(d.value, 4)}</div>
            <div class="note">${esc(featName(d.worst_feature))} · limit ${fx(limits.max_feature_psi, 2)}</div></div>
          <div class="mini"><div class="k">approval rate shift</div><div class="v">${pp(d.approval_rate_shift)}</div>
            <div class="note">${pct(d.approval_rate_reference)} → ${pct(d.approval_rate_production)}</div></div>
          <div class="mini"><div class="k">score KS statistic</div><div class="v">${fx(d.score_ks_statistic, 4)}</div>
            <div class="note">p = ${d.score_ks_pvalue != null ? d.score_ks_pvalue.toExponential(2) : "not measured"}</div></div>
          <div class="mini"><div class="k">revalidation trigger</div>
            <div class="v ${d.revalidation_triggered ? "hl-warn" : "hl-good"}">${d.revalidation_triggered ? "ARMED" : "idle"}</div>
            <div class="note">${d.revalidation_triggered ? "automatic re-validation required before further deployment" : "within tolerance"}</div></div>
        </div>
      </div>
      <div>${psiBars(d.features, limits.max_feature_psi)}</div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------- robustness */
function robustBlock(m, limits) {
  const n = m.noise, ms = m.missingness, b = m.boundary, s = m.surrogate;
  return `<div class="card reveal">
    <h2>Robustness &amp; explainability probes <span class="hint">stability under noise, missing data, gaming pressure, and surrogate fidelity</span></h2>
    <div class="grid g3">
      <div class="mini">
        <div class="k">noise flip rate @1% perturbation</div>
        <div class="v ${n && limits.noise_flip_rate != null && n.value > limits.noise_flip_rate ? "hl-bad" : "hl-good"}">${n ? pct(n.value) : NA}</div>
        <div class="note">limit ${limits.noise_flip_rate != null ? pct(limits.noise_flip_rate, 0) : "not set"} · n=${n ? int(n.n) : "—"}</div>
        ${n ? `<table style="margin-top:8px"><thead><tr><th class="num">noise</th><th class="num">mean flip</th><th class="num">worst flip</th><th>worst feature</th></tr></thead><tbody>
          ${n.levels.map((l) => `<tr><td class="num mono">${pct(l.noise_pct, 0)}</td><td class="num mono">${pct(l.mean_flip_rate)}</td><td class="num mono">${pct(l.worst_flip_rate)}</td><td class="mono" style="font-size:11px">${esc(featName(l.worst_feature))}</td></tr>`).join("")}
        </tbody></table>` : ""}
      </div>
      <div class="mini">
        <div class="k">worst missingness approval shift</div>
        <div class="v ${ms && limits.missingness_approval_shift != null && ms.value > limits.missingness_approval_shift ? "hl-bad" : "hl-good"}">${ms ? pp(ms.value) : NA}</div>
        <div class="note">limit ${limits.missingness_approval_shift != null ? pct(limits.missingness_approval_shift, 0) : "not set"} · n=${ms ? int(ms.n) : "—"}</div>
        ${ms ? `<table style="margin-top:8px"><thead><tr><th>feature dropped</th><th class="num">decision change</th><th class="num">approval shift</th></tr></thead><tbody>
          ${ms.rows.map((r) => `<tr><td class="mono" style="font-size:11px">${esc(featName(r.feature))}</td><td class="num mono">${pct(r.decision_change_rate)}</td><td class="num mono">${pp(r.approval_shift)}</td></tr>`).join("")}
        </tbody></table>` : ""}
      </div>
      <div class="mini">
        <div class="k">gaming distance</div>
        <div class="v ${b && limits.gaming_distance != null && b.value > limits.gaming_distance ? "hl-warn" : "hl-good"}">${b ? pct(b.value) : NA}</div>
        <div class="note">${b ? `${pct(b.share_flippable_within_60pct)} of borderline applicants flip with a ≤60% change to <span class="mono">${esc(featName(b.feature))}</span>; median uplift required ${pct(b.median_uplift_required, 0)}` : "not measured"}</div>
        ${b && b.example ? `<pre class="repro">${esc(featName(b.example.feature))}: ${fval(b.example.feature, b.example.from)} → ${fval(b.example.feature, b.example.to)}  (+${pct(b.example.pct, 0)})</pre>` : ""}
        <div class="k" style="margin-top:14px">surrogate fidelity</div>
        <div class="v ${s && limits.surrogate_fidelity != null && s.value < limits.surrogate_fidelity ? "hl-warn" : "hl-good"}">${s ? pct(s.value) : NA}</div>
        <div class="note">${s ? `depth-${int(s.depth)} decision tree agrees with the model on ${pct(s.value)} of ${int(s.n_test)} held-out rows · floor ${pct(limits.surrogate_fidelity, 0)}` : "not measured"}</div>
      </div>
    </div>
    ${s && s.rules ? `<details style="margin-top:14px"><summary class="mono" style="cursor:pointer;color:var(--accent);font-size:12px">Show the surrogate decision tree the model is actually behaving like</summary>
      <pre class="repro tree" style="max-height:280px;overflow:auto">${esc(s.rules)}</pre></details>` : ""}
  </div>`;
}

function summaryBlock(run) {
  const lines = String(run.summary).split("\n").map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean);
  return `<div class="card reveal">
    <h2>Plain-language summary <span class="hint">written by the language model from the sealed numbers · every figure above is deterministic</span></h2>
    <ul style="margin:0;padding-left:20px;color:var(--text-2);font-size:13px">
      ${lines.map((l) => `<li style="margin-bottom:8px">${esc(l)}</li>`).join("")}
    </ul>
    <div class="btnrow" style="margin-top:16px">
      <a class="btn btn-primary" href="#/evidence/${esc(run.id)}">Evidence &amp; integrity →</a>
      ${run.incident ? `<a class="btn" href="#/incidents">Incident draft ${esc(run.incident.id)}</a>` : ""}
      <a class="btn" href="#/compare">Compare with the remediated model</a>
    </div>
  </div>`;
}
