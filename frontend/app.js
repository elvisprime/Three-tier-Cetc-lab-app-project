const apiStatusEl = document.getElementById("api-status");
const dbStatusEl = document.getElementById("db-status");
const appVersionEl = document.getElementById("app-version");
const listEl = document.getElementById("incidents-list");
const formEl = document.getElementById("incident-form");
const formErrorEl = document.getElementById("form-error");
const refreshBtn = document.getElementById("refresh-btn");

function setBadge(el, text, ok) {
  el.textContent = text;
  el.className = `badge ${ok ? "badge-ok" : "badge-error"}`;
}

async function checkHealth() {
  try {
    const res = await fetch("/health");
    const data = await res.json();
    setBadge(apiStatusEl, `API: ${data.status || "ok"}`, res.ok);
    appVersionEl.textContent = `version: ${data.version || "dev"}`;
  } catch {
    setBadge(apiStatusEl, "API: unreachable", false);
  }

  try {
    const res = await fetch("/db-health");
    const data = await res.json();
    setBadge(dbStatusEl, `DB: ${data.database || "error"}`, res.ok);
  } catch {
    setBadge(dbStatusEl, "DB: unreachable", false);
  }
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

async function loadIncidents() {
  try {
    const res = await fetch("/api/incidents");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const incidents = data.incidents || [];

    if (incidents.length === 0) {
      listEl.innerHTML = `<p class="muted">No incidents logged yet. Everything looks operational!</p>`;
      return;
    }

    listEl.innerHTML = incidents
      .map((item) => {
        const isResolved = item.status === "resolved";
        const nextStatus = isResolved ? "open" : "resolved";
        const toggleLabel = isResolved ? "Reopen" : "Resolve";
        const created = item.created_at
          ? new Date(item.created_at).toLocaleString()
          : "";

        return `
          <div class="incident-item ${isResolved ? "resolved" : ""}">
            <div>
              <div class="incident-title">${escapeHtml(item.title)}</div>
              <div class="incident-meta">
                <span>Service: <strong>${escapeHtml(item.service)}</strong></span>
                <span class="sev-${escapeHtml(item.severity)}">Severity: ${escapeHtml(item.severity.toUpperCase())}</span>
                <span>Status: <strong>${escapeHtml(item.status.toUpperCase())}</strong></span>
                <span>${escapeHtml(created)}</span>
              </div>
            </div>
            <div class="incident-actions">
              <button class="btn btn-secondary" onclick="toggleStatus(${item.id}, '${nextStatus}')">${toggleLabel}</button>
              <button class="btn btn-danger" onclick="deleteIncident(${item.id})">Delete</button>
            </div>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    listEl.innerHTML = `<p class="error-text">Unable to load incidents (${escapeHtml(err.message)}).</p>`;
  }
}

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  formErrorEl.hidden = true;

  const payload = {
    title: document.getElementById("title").value.trim(),
    service: document.getElementById("service").value.trim(),
    severity: document.getElementById("severity").value,
  };

  try {
    const res = await fetch("/api/incidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      formErrorEl.textContent = data.error || "Failed to create incident.";
      formErrorEl.hidden = false;
      return;
    }
    formEl.reset();
    await loadIncidents();
  } catch (err) {
    formErrorEl.textContent = `Request failed: ${err.message}`;
    formErrorEl.hidden = false;
  }
});

async function toggleStatus(id, nextStatus) {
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

refreshBtn.addEventListener("click", () => {
  checkHealth();
  loadIncidents();
});

checkHealth();
loadIncidents();
