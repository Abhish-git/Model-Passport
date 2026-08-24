// Single source of truth for the backend base URL.
// The shipped string is the deploy placeholder; localhost is a QA-only fallback.
const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
export const API = LOCAL ? "http://localhost:8000" : "port/8000";

async function req(path, opts = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      headers: { "content-type": "application/json" },
      ...opts,
    });
  } catch (e) {
    throw new Error(`network unreachable — ${API + path}`);
  }
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).detail || ""; } catch (_) {}
    throw new Error(`${res.status} ${res.statusText}${detail ? " — " + detail : ""}`);
  }
  return res.json();
}

export const evidenceUrl = (rid) => `${API}/api/audits/${rid}/evidence`;
export const evidenceJsonUrl = (rid) => `${API}/api/audits/${rid}/evidence.json`;

export const getMeta = () => req("/api/meta");
export const getModels = () => req("/api/models");
export const getModel = (mid) => req(`/api/models/${mid}`);
export const getAudits = () => req("/api/audits");
export const getAudit = (rid) => req(`/api/audits/${rid}`);
export const startAudit = (model_id) =>
  req("/api/audits", { method: "POST", body: JSON.stringify({ model_id }) });
export const verifySeal = (rid) => req(`/api/audits/${rid}/verify`, { method: "POST" });
export const tamper = (rid, finding_id) =>
  req(`/api/audits/${rid}/tamper`, { method: "POST", body: JSON.stringify({ finding_id }) });
export const restore = (rid) => req(`/api/audits/${rid}/restore`, { method: "POST" });
export const getIncidents = () => req("/api/incidents");
export const resetDemo = () => req("/api/reset", { method: "POST" });
