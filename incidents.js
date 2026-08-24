import * as api from "../api.js";
import { esc, int, raw, dt, skeleton, errorBox } from "../util.js";

export async function mount(root) {
  root.innerHTML = skeleton(6);
  let list;
  try {
    list = await api.getIncidents();
  } catch (e) {
    root.innerHTML = errorBox(e.message);
    root.querySelector("[data-retry]").onclick = () => mount(root);
    return;
  }

  root.innerHTML = `
    <div class="page-head"><div>
      <p class="eyebrow">Incident drafts</p>
      <h1>Drafted by the auditor · signed by a human</h1>
      <p class="sub">When a T1 fairness threshold is breached, Model Passport drafts the incident notice with containment,
        root-cause hypothesis and remediation already populated from the sealed findings. Nothing is filed automatically.
        A named human must review, amend and sign.</p>
    </div>
    <div class="btnrow"><span class="chip warn">${int(list.length)} awaiting sign-off</span></div>
    </div>

    ${list.length ? list.map((i) => `<div class="inc" style="margin-bottom:18px">
      <div class="ih">
        <div>
          <div class="mono" style="font-size:15px">${esc(i.id)}</div>
          <div class="note" style="margin-top:3px">${esc(i.model)} · raised ${dt(i.raised)} ·
            run <a href="#/audit/${esc(i.run_id)}" class="mono">${esc(i.run_id)}</a></div>
        </div>
        <div class="chips">
          <span class="chip warn">${raw(i.status)}</span>
          <span class="chip bad">${raw(i.tier)}</span>
          <span class="chip">SLA ${int(i.sla_days)} days</span>
        </div>
      </div>
      <div class="ib">
        <div>
          <div class="sec-h">Trigger</div>
          <p class="note" style="font-size:12.5px;color:var(--text-2)">${raw(i.trigger)}</p>
          <div class="sec-h" style="margin-top:16px">Estimated affected population</div>
          <div class="mono" style="font-size:20px">${int(i.affected_population_est)}<span class="tag" style="margin-left:8px">applicants / yr</span></div>
          <div class="sec-h" style="margin-top:16px">Root cause hypothesis</div>
          <p class="note" style="font-size:12.5px;color:var(--text-2)">${raw(i.root_cause_hypothesis)}</p>
          <div class="sec-h" style="margin-top:16px">Accountable owner</div>
          <div class="mono" style="font-size:12.5px">${raw(i.owner)}</div>
        </div>
        <div>
          <div class="sec-h">Immediate containment</div>
          <ol>${(i.containment || []).map((c) => `<li>${esc(c)}</li>`).join("") || "<li>none recorded</li>"}</ol>
          <div class="sec-h" style="margin-top:16px">Remediation plan</div>
          <ol>${(i.remediation || []).map((c) => `<li>${esc(c)}</li>`).join("") || "<li>none recorded</li>"}</ol>
        </div>
      </div>
      <div class="signrow">
        <span class="note">${raw(i.notes)}</span>
        <span class="btnrow">
          <a class="btn btn-sm" href="#/evidence/${esc(i.run_id)}">Attach sealed evidence</a>
          <button class="btn-sm" type="button" disabled title="Sign-off is a human control and is out of scope for this console">Sign &amp; file — requires authorised human</button>
        </span>
      </div>
    </div>`).join("") : `<div class="empty">No incident drafts. Either nothing breached a T1 threshold, or the demo was reset.</div>`}

    <p class="note">Model Passport never implies autonomous filing. The draft exists so a human spends their time judging, not typing.</p>`;
}
