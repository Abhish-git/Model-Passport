import * as api from "../api.js";
import { state } from "../app.js";
import { esc, int, pct, raw, dt, copyBtn, errorBox, skeleton, sevClass, featName, NA } from "../util.js";

export async function mount(root, rid) {
  let run = null, result = null, busy = false;

  root.innerHTML = skeleton(8);
  try {
    run = await api.getAudit(rid);
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root, rid);
    return;
  }
  paint();

  function chainState() {
    if (!result) return "";
    return result.valid ? "valid" : "broken";
  }

  function paint() {
    const fs = run.findings || [];
    const tampered = fs.find((f) => f.tampered);
    const brokenAt = result && !result.valid ? result.broken_at : null;
    let past = false;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <p class="eyebrow">Evidence &amp; integrity · run <span class="mono">${esc(run.id)}</span></p>
          <h1>Tamper-evident evidence chain</h1>
          <p class="sub">Every finding is hashed over the previous finding's hash. Editing any sealed number — by a bad actor or a
            careless engineer — breaks the chain and voids the pack. Prove it below.</p>
        </div>
        <div class="btnrow">
          <a class="btn" href="#/audit/${esc(run.id)}">← Audit trace</a>
          <a class="btn" href="${esc(api.evidenceUrl(run.id))}" target="_blank" rel="noopener">Open evidence pack ↗</a>
          <a class="btn btn-ghost" href="${esc(api.evidenceJsonUrl(run.id))}" target="_blank" rel="noopener">JSON pack ↗</a>
        </div>
      </div>

      <div class="card">
        <h2>Seal <span class="hint">SHA-256 over the ordered finding chain · threshold table ${esc(run.threshold_table || "")}</span></h2>
        <div class="grid g2">
          <div>
            <div class="k mono" style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)">evidence seal</div>
            <div class="hash" style="font-size:12.5px;margin-top:4px">${run.seal ? esc(run.seal) : NA} ${run.seal ? copyBtn(run.seal) : ""}</div>
            <div class="grid g2" style="margin-top:14px;gap:10px">
              <div class="mini"><div class="k">findings in chain</div><div class="v">${int((run.findings || []).length)}</div></div>
              <div class="mini"><div class="k">sealed at</div><div class="v" style="font-size:13px">${dt(run.completed)}</div></div>
            </div>
          </div>
          <div>
            <div class="sec-h">Integrity controls</div>
            <div class="btnrow">
              <button class="btn-primary" data-verify type="button">Verify seal</button>
              <button class="btn-danger" data-tamper type="button" ${tampered ? "disabled" : ""}>Tamper with a number</button>
              <button data-restore type="button" ${tampered ? "" : "disabled"}>Restore</button>
            </div>
            <label class="note" style="display:block;margin-top:10px">Block to tamper with
              <select id="fidsel" style="margin-top:6px;max-width:100%;background:var(--surface-3);color:var(--text);border:1px solid var(--line);font-family:var(--mono);font-size:11.5px;padding:4px 6px">
                ${fs.map((f) => `<option value="${esc(f.id)}">${esc(f.id)} · ${esc(featName(f.metric))}${f.attribute ? " · " + esc(featName(f.attribute)) : ""}</option>`).join("")}
              </select>
            </label>
            <div id="vres" style="margin-top:14px">${verdictPanel()}</div>
          </div>
        </div>
      </div>

      ${tampered ? `<div class="err" style="margin-top:18px">
        <h2>SEALED VALUE MODIFIED IN THE DATABASE</h2>
        <p class="sub">Finding <span class="mono">${esc(tampered.id)}</span> ·
          <span class="mono">${esc(featName(tampered.metric))}</span> was silently changed from
          <span class="mono hl-good">${fmt(tampered.metric, tampered._original_value)}</span> to
          <span class="mono hl-bad">${fmt(tampered.metric, tampered.value)}</span> — a value that no longer breaches the limit.
          The stored hash was not recomputed, because whoever edited the row does not hold the audit's chain logic.</p>
        <p class="note" style="margin-top:8px">Verify the seal again: the chain must now fail at exactly this block.</p>
      </div>` : ""}

      <div class="card" style="margin-top:18px">
        <h2>Hash chain <span class="hint">${int(fs.length)} linked blocks · genesis → seal</span></h2>
        ${fs.length ? `<div class="chain ${chainState()}">
          ${fs.map((f, i) => {
            const isBroken = brokenAt && f.id === brokenAt;
            if (isBroken) past = true;
            const cls = isBroken ? "broken" : past ? "after" : "";
            return `${i ? '<div class="lnk"></div>' : ""}
              <div class="blk ${cls}">
                <div class="bid">${esc(f.id)}<div class="tag ${sevClass(f.severity)}" style="margin-top:2px">${esc(f.severity)}</div></div>
                <div class="h">
                  <div>prev <b>${esc((f.prev_hash || "").slice(0, 32))}…</b></div>
                  <div>hash <b>${esc((f.hash || "").slice(0, 32))}…</b></div>
                  ${isBroken ? `<div class="hl-bad" style="margin-top:5px">expected <b>${esc(String(result.expected || "").slice(0, 32))}…</b> — recomputed from the row as it now stands</div>` : ""}
                </div>
                <div style="text-align:right">
                  <div class="mono" style="font-size:11px;color:var(--text-3)">${esc(featName(f.metric))}</div>
                  <div class="mono ${f.tampered ? "hl-bad" : ""}" style="font-size:13px">${fmt(f.metric, f.value)}</div>
                  ${isBroken ? `<span class="chip bad" style="margin-top:4px">chain broken here</span>`
                    : past ? `<span class="tag">not verified</span>`
                    : result && result.valid ? `<span class="chip good" style="margin-top:4px">linked</span>` : ""}
                </div>
              </div>`;
          }).join("")}
          <div class="lnk"></div>
          <div class="blk ${result ? (result.valid ? "" : "broken") : ""}" style="border-color:${result ? (result.valid ? "#1c4536" : "var(--bad)") : "var(--line)"}">
            <div class="bid">SEAL</div>
            <div class="h"><div>seal <b>${run.seal ? esc(run.seal.slice(0, 48)) + "…" : "unsealed"}</b></div></div>
            <div style="text-align:right">${result
              ? (result.valid ? '<span class="chip good">seal matches</span>' : '<span class="chip bad">seal does not match</span>')
              : '<span class="tag">not verified</span>'}</div>
          </div>
        </div>` : `<div class="empty">This run recorded no findings, so there is no chain to verify.</div>`}
      </div>

      <p class="note" style="margin-top:14px">The tamper control exists only to demonstrate the failure mode. It edits the stored
        finding the way a database-level change would, and nothing else — the audit engine is not involved.</p>`;

    wire();
  }

  function verdictPanel() {
    if (!result) {
      return `<div class="note">The seal has not been checked in this session. Press <b style="color:var(--text-2)">Verify seal</b>
        to recompute all ${int((run.findings || []).length)} hashes from the stored rows.</div>`;
    }
    if (result.valid) {
      return `<div class="mini" style="border-color:#1c4536;background:var(--good-dim)">
        <div class="k" style="color:var(--good)">chain verified</div>
        <div class="v hl-good">VALID · ${int(result.chain_length)} blocks</div>
        <div class="note">seal <span class="mono">${esc(String(result.seal || "").slice(0, 24))}…</span> recomputed from the stored
          findings at ${dt(result.checked)}</div></div>`;
    }
    return `<div class="mini" style="border-color:#5c2226;background:var(--bad-dim)">
      <div class="k" style="color:var(--bad)">chain verification failed</div>
      <div class="v hl-bad">BROKEN${result.broken_at ? " AT " + esc(result.broken_at) : ""}</div>
      <div class="note">${raw(result.reason)}</div>
      <div class="note" style="margin-top:6px">expected <span class="mono">${esc(String(result.expected || "").slice(0, 24))}…</span> ·
        found <span class="mono">${esc(String(result.found || "").slice(0, 24))}…</span></div>
      <div class="note" style="margin-top:6px">Every block after this one is unverifiable: the chain is ordered.</div></div>`;
  }

  function wire() {
    const $ = (s) => root.querySelector(s);
    const guard = async (btn, fn) => {
      if (busy) return;
      busy = true;
      const old = btn.textContent;
      btn.textContent = "working…";
      try { await fn(); } catch (e) { btn.textContent = "failed"; console.error(e); }
      busy = false;
      if (btn.isConnected) btn.textContent = old;
    };

    $("[data-verify]").onclick = (e) => guard(e.currentTarget, async () => {
      result = await api.verifySeal(rid);
      run = await api.getAudit(rid);
      paint();
    });
    $("[data-tamper]").onclick = (e) => guard(e.currentTarget, async () => {
      const fid = $("#fidsel").value;
      await api.tamper(rid, fid);
      run = await api.getAudit(rid);
      result = null;
      paint();
    });
    $("[data-restore]").onclick = (e) => guard(e.currentTarget, async () => {
      await api.restore(rid);
      run = await api.getAudit(rid);
      result = null;
      paint();
    });
  }
}

function fmt(metric, v) {
  if (typeof v !== "number") return NA;
  if (metric === "undeclared_feature") return String(v);
  if (metric === "max_feature_psi" || metric === "slice_auc_spread" || metric === "surrogate_fidelity") return v.toFixed(4);
  return pct(v);
}
