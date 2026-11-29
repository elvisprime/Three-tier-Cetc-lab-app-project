import { useEffect, useState, useCallback } from "react";

export default function App() {
  const [apiStatus, setApiStatus] = useState({ ok: null, label: "API: checking..." });
  const [dbStatus, setDbStatus] = useState({ ok: null, label: "DB: checking..." });
  const [appVersion, setAppVersion] = useState("-");
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [title, setTitle] = useState("");
  const [service, setService] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch("/health");
      const data = await res.json();
      setApiStatus({ ok: res.ok, label: `API: ${data.status || "ok"}` });
      setAppVersion(data.version || "dev");
    } catch {
      setApiStatus({ ok: false, label: "API: unreachable" });
    }

    try {
      const res = await fetch("/db-health");
      const data = await res.json();
      setDbStatus({ ok: res.ok, label: `DB: ${data.database || "error"}` });
    } catch {
      setDbStatus({ ok: false, label: "DB: unreachable" });
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    try {
      setLoadError("");
      const res = await fetch("/api/incidents");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setIncidents(data.incidents || []);
    } catch (err) {
      setLoadError(`Unable to load incidents (${err.message}).`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    loadIncidents();
  }, [checkHealth, loadIncidents]);

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          service: service.trim(),
          severity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to create incident.");
        return;
      }
      setTitle("");
      setService("");
      setSeverity("medium");
      await loadIncidents();
    } catch (err) {
      setFormError(`Request failed: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(id, currentStatus) {
    const nextStatus = currentStatus === "resolved" ? "open" : "resolved";
    await fetch(`/api/incidents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadIncidents();
  }

  async function deleteIncident(id) {
    await fetch(`/api/incidents/${id}`, { method: "DELETE" });
    await loadIncidents();
  }

  function badgeClass(ok) {
    if (ok === null) return "badge badge-pending";
    return ok ? "badge badge-ok" : "badge badge-error";
  }

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <div>
            <h1>CETC OpsBoard</h1>
            <p className="subtitle">
              DevOps Zero to Hero — React + Flask + PostgreSQL Containerised Capstone
            </p>
          </div>
          <div className="status-badges">
            <span className={badgeClass(apiStatus.ok)}>{apiStatus.label}</span>
            <span className={badgeClass(dbStatus.ok)}>{dbStatus.label}</span>
            <span className="badge badge-neutral">version: {appVersion}</span>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="card">
          <h2>Log New Incident</h2>
          <form className="incident-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="title">Incident Title</label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Checkout API returning HTTP 502"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="service">Affected Service</label>
              <input
                id="service"
                type="text"
                value={service}
                onChange={(e) => setService(e.target.value)}
                placeholder="e.g. payments-api"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="severity">Severity</label>
              <select
                id="severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="field field-action">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Logging..." : "Log Incident"}
              </button>
            </div>
          </form>
          {formError && <p className="error-text">{formError}</p>}
        </section>

        <section className="card">
          <div className="section-header">
            <h2>Active &amp; Recent Incidents</h2>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                checkHealth();
                loadIncidents();
              }}
            >
              Refresh
            </button>
          </div>

          <div className="incidents-list">
            {loading ? (
              <p className="muted">Loading incidents...</p>
            ) : loadError ? (
              <p className="error-text">{loadError}</p>
            ) : incidents.length === 0 ? (
              <p className="muted">
                No incidents logged yet. Everything looks operational!
              </p>
            ) : (
              incidents.map((item) => {
                const isResolved = item.status === "resolved";
                const created = item.created_at
                  ? new Date(item.created_at).toLocaleString()
                  : "";
                return (
                  <div
                    key={item.id}
                    className={`incident-item ${isResolved ? "resolved" : ""}`}
                  >
                    <div>
                      <div className="incident-title">{item.title}</div>
                      <div className="incident-meta">
                        <span>
                          Service: <strong>{item.service}</strong>
                        </span>
                        <span className={`sev-${item.severity}`}>
                          Severity: {item.severity.toUpperCase()}
                        </span>
                        <span>
                          Status: <strong>{item.status.toUpperCase()}</strong>
                        </span>
                        <span>{created}</span>
                      </div>
                    </div>
                    <div className="incident-actions">
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => toggleStatus(item.id, item.status)}
                      >
                        {isResolved ? "Reopen" : "Resolve"}
                      </button>
                      <button
                        className="btn btn-danger"
                        type="button"
                        onClick={() => deleteIncident(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>

      <footer className="footer container">
        <p>
          React + Nginx (public-net) &rarr; Flask API (public-net + internal-net) &rarr;
          PostgreSQL 16 (internal-net, db_data volume)
        </p>
      </footer>
    </>
  );
}
