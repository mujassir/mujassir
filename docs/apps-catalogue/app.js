/* Mobile Apps dashboard: app catalog with manual App Store / TestFlight entry,
   plus a GitHub issues dashboard. No build step; serve this folder over HTTP. */
(() => {
  "use strict";

  const LS_APPS = "mad.apps.v1";
  const LS_ISSUES = "mad.issues.v1";
  const LS_TOKEN = "mad.ghtoken";
  const LS_THEME = "mad.theme";
  const CACHE_MS = 15 * 60 * 1000;

  const CATS = [
    { id: "planned", label: "Planned", hint: "Open, in a release milestone" },
    { id: "devdone", label: "Dev complete", hint: "Open, labelled \"dev complete\"" },
    { id: "roadmap", label: "Roadmap", hint: "Open, labelled \"roadmap\", no milestone" },
    { id: "backlog", label: "Backlog", hint: "Open, no milestone" },
    { id: "done", label: "Closed", hint: "Closed issues" },
  ];
  const CAT_BY_ID = Object.fromEntries(CATS.map(c => [c.id, c]));

  const AS_STATUSES = ["Ready for Distribution", "Ready for Sale", "Pending Developer Release", "In Review", "Waiting for Review",
    "Rejected", "Developer Removed from Sale", "Prepare for Submission", "Not released", "Unknown"];
  const TF_STATUSES = ["Testing", "Submitted for Review", "Ready to Submit", "Processing", "Approved", "Expired", "Unknown"];
  const REL_STATUSES = ["Planned", "In development", "In TestFlight", "Ready to submit", "In review", "Released", "Cancelled"];

  let state = { apps: [], issues: null, source: "", fetchedAt: null, errors: [] };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  const ver = (v, b) => v ? `${v}${b ? ` (${b})` : ""}` : "—";

  /* ---------- categorise ---------- */
  function categorize(i) {
    if (i.state === "closed") return "done";
    const labels = i.labels.map(l => l.toLowerCase());
    if (labels.includes("dev complete")) return "devdone";
    if (i.milestone) return "planned";
    if (labels.includes("roadmap")) return "roadmap";
    return "backlog";
  }
  function countsFor(repo) {
    const c = Object.fromEntries(CATS.map(k => [k.id, 0]));
    const r = state.issues?.repos?.[repo];
    if (!r) return null;
    r.issues.forEach(i => c[categorize(i)]++);
    c.open = r.issues.filter(i => i.state === "open").length;
    c.total = r.issues.length;
    return c;
  }

  /* ---------- app data (manual entry) ---------- */
  // Browser edits (localStorage) win over data/apps.json, except in read-only
  // mode, and except when apps.json has been updated since the edits began.
  async function loadApps() {
    const seed = await (await fetch("data/apps.json", { cache: "no-cache" })).json();
    state.seedUpdated = seed.updated || "";
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_APPS) || "null"); } catch { /* ignore */ }
    if (state.editable && saved?.apps) {
      if ((saved.seedUpdated || "") === state.seedUpdated
        || !confirm("apps.json has been updated since you edited in this browser.\nOK: load the new data (your browser edits are discarded).\nCancel: keep your edits.")) {
        state.apps = saved.apps; return;
      }
    }
    state.apps = seed.apps;
    if (state.editable) saveApps();
  }
  function saveApps() { localStorage.setItem(LS_APPS, JSON.stringify({ seedUpdated: state.seedUpdated, apps: state.apps })); }
  const icon = (a, size = 40) => a.icon
    ? `<img class="app-icon" src="${esc(a.icon)}" alt="" width="${size}" height="${size}">`
    : `<span class="app-icon placeholder" style="width:${size}px;height:${size}px">${esc((a.name || "?")[0])}</span>`;

  /* ---------- issues: GitHub API with snapshot fallback ---------- */
  function normalizeIssue(i) {
    return { number: i.number, title: i.title, state: i.state, html_url: i.html_url,
      labels: i.labels.map(l => typeof l === "string" ? l : l.name), milestone: i.milestone?.title ?? null,
      created_at: i.created_at, closed_at: i.closed_at, updated_at: i.updated_at,
      assignees: (i.assignees || []).map(a => a.login), comments: i.comments };
  }
  async function gh(path) {
    const headers = { Accept: "application/vnd.github+json" };
    const token = localStorage.getItem(LS_TOKEN);
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/${path}`, { headers });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
    return res.json();
  }
  async function fetchRepo(repo) {
    const issues = [];
    for (let page = 1; page < 20; page++) {
      const batch = await gh(`repos/${repo}/issues?state=all&per_page=100&page=${page}`);
      issues.push(...batch.filter(i => !i.pull_request).map(normalizeIssue));
      if (batch.length < 100) break;
    }
    const ms = await gh(`repos/${repo}/milestones?state=all&per_page=100`);
    return { issues, milestones: ms.map(m => ({ title: m.title, state: m.state, due_on: m.due_on,
      open_issues: m.open_issues, closed_issues: m.closed_issues, html_url: m.html_url, description: m.description })) };
  }
  async function loadIssues(force = false) {
    setStatus("Loading issues…");
    const cached = JSON.parse(localStorage.getItem(LS_ISSUES) || "null");
    const repos = [...new Set(state.apps.map(a => a.repo).filter(Boolean))];
    const cacheValid = cached && repos.every(r => cached.repos[r]) && Date.now() - cached.fetchedAt < CACHE_MS;
    if (!force && cacheValid) {
      Object.assign(state, { issues: cached, source: "GitHub (cached)", fetchedAt: cached.fetchedAt, errors: [] });
      return;
    }
    const out = { repos: {}, fetchedAt: Date.now() };
    const errors = [];
    await Promise.all(repos.map(async r => {
      try { out.repos[r] = await fetchRepo(r); } catch (e) { errors.push(`${r}: ${e.message}`); }
    }));
    if (errors.length) {
      // fall back per repo: previous cache, then committed snapshot
      let snap = null;
      try { snap = await (await fetch("data/issues-snapshot.json")).json(); } catch { /* none */ }
      for (const r of repos) if (!out.repos[r]) out.repos[r] = cached?.repos?.[r] || snap?.repos?.[r] || { issues: [], milestones: [] };
      Object.assign(state, { issues: out, errors,
        source: `Snapshot fallback (${snap?.generated_at ? fmtDate(snap.generated_at) : "n/a"})`, fetchedAt: out.fetchedAt });
    } else {
      localStorage.setItem(LS_ISSUES, JSON.stringify(out));
      Object.assign(state, { issues: out, source: "GitHub (live)", fetchedAt: out.fetchedAt, errors: [] });
    }
  }
  function setStatus(t) { $("#sync-status").textContent = t; }

  /* ---------- helpers ---------- */
  function statusPill(s) {
    const t = (s || "Unknown");
    const cls = /ready for (sale|distribution)|released|approved|testing/i.test(t) ? "good"
      : /reject|expired|removed|cancel/i.test(t) ? "crit"
      : /review|submit|pending|processing/i.test(t) ? "warn" : "";
    const icon = cls === "good" ? "●" : cls === "crit" ? "✕" : cls === "warn" ? "◔" : "○";
    return `<span class="pill ${cls}">${icon} ${esc(t)}</span>`;
  }
  const swatch = id => `<span class="swatch" style="background:var(--cat-${id})"></span>`;
  const legend = () => `<div class="legend">${CATS.map(c => `<span title="${esc(c.hint)}">${swatch(c.id)}${c.label}</span>`).join("")}</div>`;
  const latestTF = a => (a.testflight || [])[0];

  function releasePlan(app) {
    const r = state.issues?.repos?.[app.repo];
    const rows = [];
    (r?.milestones || []).forEach(m => {
      const issues = r.issues.filter(i => i.milestone === m.title);
      const total = issues.length, closed = issues.filter(i => i.state === "closed").length;
      const dev = issues.filter(i => categorize(i) === "devdone").length;
      rows.push({ version: m.title, target: m.due_on, status: m.state === "closed" ? "Released" : "Planned",
        source: "milestone", url: m.html_url, total, closed, dev });
    });
    (app.releases || []).forEach(rel => {
      if (rows.some(x => x.version === rel.version)) {
        const row = rows.find(x => x.version === rel.version);
        Object.assign(row, { status: rel.status || row.status, target: rel.target || row.target, notes: rel.notes });
      } else rows.push({ ...rel, source: "manual" });
    });
    const key = v => (String(v).match(/\d+/g) || ["99999"]).map(n => n.padStart(5, "0")).join(".");
    return rows.sort((a, b) => key(a.version).localeCompare(key(b.version)));
  }
  function planTable(app, compact) {
    const rows = releasePlan(app);
    if (!rows.length) return `<p class="muted">No release plan yet${compact ? "" : ". Add one, or create milestones on GitHub"}.</p>`;
    return `<table><thead><tr><th>Version</th><th>Status</th><th>Target</th><th class="num">Issues</th><th>Progress</th></tr></thead><tbody>
      ${rows.map(r => {
        const pct = r.total ? Math.round(((r.closed + r.dev) / r.total) * 100) : null;
        return `<tr><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.version)}</a>` : esc(r.version)}
          ${!compact && r.notes ? `<div class="muted" style="font-size:12px">${esc(r.notes)}</div>` : ""}</td>
          <td>${statusPill(r.status)}</td><td>${fmtDate(r.target) || '<span class="muted">—</span>'}</td>
          <td class="num">${r.total ?? "—"}</td>
          <td>${pct === null ? '<span class="muted">—</span>' : `<div class="progress" title="${r.closed} closed, ${r.dev} dev complete of ${r.total}"><div style="width:${pct}%"></div></div><span class="muted" style="font-size:11px">${pct}% dev done</span>`}</td></tr>`;
      }).join("")}</tbody></table>`;
  }

  /* ---------- views ---------- */
  function renderOverview() {
    const el = $("#view-overview");
    const totals = Object.fromEntries(CATS.map(c => [c.id, 0])); let open = 0, all = 0;
    const per = state.apps.map(a => ({ app: a, c: countsFor(a.repo) }));
    per.forEach(({ c }) => { if (!c) return; CATS.forEach(k => totals[k.id] += c[k.id]); open += c.open; all += c.total; });
    const maxTotal = Math.max(1, ...per.map(p => p.c?.total || 0));

    el.innerHTML = `
      ${state.errors.length ? `<div class="banner">Couldn't load issues from GitHub for: ${esc(state.errors.join("; "))}. Those apps show the saved snapshot, or no issues if there isn't one. A 404 usually means the repo is private; a 403 means the hourly limit was reached.</div>` : ""}
      <div class="tiles">
        <div class="tile"><div class="label">Apps</div><div class="value">${state.apps.length}</div></div>
        <div class="tile"><div class="label">Total issues</div><div class="value">${all}</div></div>
        <div class="tile"><div class="label">Open</div><div class="value">${open}</div></div>
        ${CATS.map(c => `<div class="tile" title="${esc(c.hint)}"><div class="label">${swatch(c.id)}${c.label}</div><div class="value">${totals[c.id]}</div></div>`).join("")}
      </div>

      <div class="panel">
        <h2>Issues by app</h2>
        ${legend()}
        <div class="bars">
          ${per.map(({ app, c }) => `
            <div class="name">${esc(app.name)}</div>
            <div class="stack" style="width:${c ? (c.total / maxTotal) * 100 : 0}%">
              ${c ? CATS.filter(k => c[k.id]).map(k => `<div class="seg" style="flex:${c[k.id]};background:var(--cat-${k.id})"
                data-tip="${esc(app.name)} · ${k.label}: ${c[k.id]} of ${c.total}"></div>`).join("") : ""}
            </div>
            <div class="total">${c ? c.total : "—"}</div>`).join("")}
        </div>
      </div>

      <div class="cards">
        ${per.map(({ app, c }) => {
          const tf = latestTF(app);
          return `<article class="card">
            <div class="card-head">
              <div class="title-row">${icon(app, 44)}<div><h3>${esc(app.name)}</h3><div class="sub">${esc(app.appStoreName || "")}</div>
                <div class="sub"><a href="https://github.com/${esc(app.repo)}/issues" target="_blank" rel="noopener">${esc(app.repo)}</a></div></div></div>
              <button class="btn small" data-goto-app="${esc(app.id)}">Details</button>
            </div>
            <div class="versions">
              <div class="ver"><div class="k">App Store</div><div class="v">${ver(app.appStore?.version, app.appStore?.build)}</div>${statusPill(app.appStore?.status)}
                <div class="muted" style="font-size:12px;margin-top:2px">Live: ${esc(app.appStore?.live || "none")}</div></div>
              <div class="ver"><div class="k">TestFlight</div><div class="v">${tf ? ver(tf.version, tf.build) : "—"}</div>${tf ? statusPill(tf.status) : '<span class="muted" style="font-size:12px">No build entered</span>'}</div>
            </div>
            <div class="minirow">
              ${CATS.map(k => `<div class="mini" title="${esc(k.hint)}"><div class="n">${c ? c[k.id] : "—"}</div><div class="l">${swatch(k.id)}${k.label}</div></div>`).join("")}
            </div>
            <div><div class="section-head"><strong>Release plan</strong></div>${planTable(app, true)}</div>
          </article>`;
        }).join("")}
      </div>`;
  }

  function renderApps() {
    const el = $("#view-apps");
    el.innerHTML = `
      <div class="section-head">
        <h2>Apps &amp; versions</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn primary" data-act="add-app">Add app</button>
          <button class="btn" data-act="export">Export JSON</button>
          <label class="btn">Import JSON<input type="file" accept="application/json" id="import" hidden></label>
          <button class="btn" data-act="settings">Settings</button>
          <button class="btn danger" data-act="reset">Reset to seed</button>
        </div>
      </div>
      <p class="muted edit-only">App Store and TestFlight details are entered by hand (no App Store Connect integration yet). Changes are saved in this browser; use Export to keep them in <code>dashboard/data/apps.json</code>.</p>

      <div class="panel" style="overflow-x:auto">
        <table>
          <thead><tr><th>App</th><th>Bundle ID</th><th>Platforms</th><th>Dev version</th><th>App Store (latest)</th><th>Live</th><th>TestFlight (latest)</th><th class="num">Open issues</th></tr></thead>
          <tbody>${state.apps.map(a => { const tf = latestTF(a); const c = countsFor(a.repo); return `<tr>
            <td><a href="#app-${esc(a.id)}" class="title-row">${icon(a, 28)}<strong>${esc(a.name)}</strong></a></td><td><code>${esc(a.bundleId)}</code></td>
            <td>${esc(a.platforms)}</td><td>${esc(a.devVersion || "—")}</td>
            <td>${ver(a.appStore?.version, a.appStore?.build)} ${statusPill(a.appStore?.status)}</td><td>${esc(a.appStore?.live || "—")}</td>
            <td>${tf ? `${ver(tf.version, tf.build)} ${statusPill(tf.status)}` : "—"}</td>
            <td class="num">${c ? c.open : "—"}</td></tr>`; }).join("")}</tbody>
        </table>
      </div>

      ${state.apps.map((a, idx) => {
        const tf = a.testflight || [];
        return `<div class="panel" id="app-${esc(a.id)}">
          <div class="section-head"><h2 style="margin:0" class="title-row">${icon(a, 36)}${esc(a.name)} <span class="muted" style="font-weight:400">${esc(a.appStoreName || "")}</span></h2>
            <div style="display:flex;gap:6px"><button class="btn small" data-act="edit-app" data-i="${idx}">Edit details</button>
            <button class="btn small danger" data-act="del-app" data-i="${idx}">Remove</button></div></div>
          <div class="app-detail">
            <div>
              <table class="kv"><tbody>
                ${[["Repo", a.repo ? `<a href="https://github.com/${esc(a.repo)}" target="_blank" rel="noopener">${esc(a.repo)}</a>` : "—"],
                   ["Website", a.website ? `<a href="${esc(a.website)}" target="_blank" rel="noopener">${esc(a.website)}</a>` : "—"],
                   ["Bundle ID", `<code>${esc(a.bundleId || "—")}</code>`],
                   ["App Store ID", a.appStoreId ? `<a href="https://apps.apple.com/app/id${esc(a.appStoreId)}" target="_blank" rel="noopener">${esc(a.appStoreId)}</a>` : "—"],
                   ["Platforms", esc(a.platforms || "—")], ["Minimum OS", esc(a.minOS || "—")],
                   ["Category", esc(a.category || "—")], ["Dev version", esc(a.devVersion || "—")],
                   ["About", esc(a.description || "—")]].map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}
              </tbody></table>
            </div>
            <div>
              <div class="section-head"><strong>App Store</strong><button class="btn small" data-act="edit-as" data-i="${idx}">Edit</button></div>
              <table class="kv"><tbody>
                <tr><th>Latest version</th><td>${ver(a.appStore?.version, a.appStore?.build)}</td></tr>
                <tr><th>Live on the App Store</th><td>${esc(a.appStore?.live || "—")}</td></tr>
                <tr><th>Status</th><td>${statusPill(a.appStore?.status)}</td></tr>
                <tr><th>Date</th><td>${fmtDate(a.appStore?.date) || "—"}</td></tr>
                <tr><th>Notes</th><td>${esc(a.appStore?.notes || "—")}</td></tr>
              </tbody></table>

              <div class="section-head" style="margin-top:16px"><strong>TestFlight builds</strong><button class="btn small" data-act="add-tf" data-i="${idx}">Add build</button></div>
              ${tf.length ? `<table><thead><tr><th>Build</th><th>Status</th><th>Uploaded</th><th>Notes</th><th></th></tr></thead><tbody>
                ${tf.map((b, j) => `<tr><td>${ver(b.version, b.build)}</td><td>${statusPill(b.status)}</td><td>${fmtDate(b.date) || "—"}</td><td>${esc(b.notes || "")}</td>
                  <td style="white-space:nowrap"><button class="btn small" data-act="edit-tf" data-i="${idx}" data-j="${j}">Edit</button>
                  <button class="btn small danger" data-act="del-tf" data-i="${idx}" data-j="${j}">✕</button></td></tr>`).join("")}</tbody></table>`
                : '<p class="muted">No TestFlight builds entered.</p>'}
            </div>
          </div>
          <div class="section-head" style="margin-top:16px"><strong>Release plan</strong>
            <span><span class="muted" style="font-size:12px">GitHub milestones are added automatically · </span><button class="btn small" data-act="add-rel" data-i="${idx}">Add release</button></span></div>
          ${planTable(a, false)}
          ${(a.releases || []).length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${a.releases.map((r, j) =>
            `<span class="pill">${esc(r.version)} <a href="#" data-act="edit-rel" data-i="${idx}" data-j="${j}">edit</a> · <a href="#" data-act="del-rel" data-i="${idx}" data-j="${j}">remove</a></span>`).join("")}</div>` : ""}
        </div>`;
      }).join("")}`;
    $("#import", el).addEventListener("change", importJSON);
  }

  function renderIssues() {
    const el = $("#view-issues");
    const prev = { app: $("#f-app")?.value || "", cat: $("#f-cat")?.value || "", q: $("#f-q")?.value || "", ms: $("#f-ms")?.value || "" };
    const rows = [];
    state.apps.forEach(a => (state.issues?.repos?.[a.repo]?.issues || []).forEach(i => rows.push({ app: a, i, cat: categorize(i) })));
    const milestones = [...new Set(rows.map(r => r.i.milestone).filter(Boolean))].sort();
    el.innerHTML = `
      <h2>All issues</h2>
      <div class="filters">
        <select id="f-app"><option value="">All apps</option>${state.apps.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select>
        <select id="f-cat"><option value="">All categories</option><option value="open">All open</option>${CATS.map(c => `<option value="${c.id}">${c.label}</option>`).join("")}</select>
        <select id="f-ms"><option value="">Any milestone</option><option value="__none">No milestone</option>${milestones.map(m => `<option>${esc(m)}</option>`).join("")}</select>
        <input type="search" id="f-q" placeholder="Search title, label or #number">
        <span id="f-count" class="muted" style="align-self:center"></span>
      </div>
      <div class="panel" style="overflow-x:auto"><table>
        <thead><tr><th>App</th><th class="num">#</th><th>Title</th><th>Category</th><th>Milestone</th><th>Labels</th><th>Updated</th></tr></thead>
        <tbody id="issue-rows"></tbody></table></div>`;
    Object.entries(prev).forEach(([k, v]) => { $(`#f-${k}`).value = v; });
    const apply = () => {
      const app = $("#f-app").value, cat = $("#f-cat").value, ms = $("#f-ms").value, q = $("#f-q").value.trim().toLowerCase();
      const list = rows.filter(r => (!app || r.app.id === app)
        && (!cat || (cat === "open" ? r.i.state === "open" : r.cat === cat))
        && (!ms || (ms === "__none" ? !r.i.milestone : r.i.milestone === ms))
        && (!q || `${r.i.title} ${r.i.labels.join(" ")} #${r.i.number}`.toLowerCase().includes(q)))
        .sort((a, b) => b.i.updated_at.localeCompare(a.i.updated_at));
      $("#f-count").textContent = `${list.length} issue${list.length === 1 ? "" : "s"}`;
      $("#issue-rows").innerHTML = list.map(({ app, i, cat }) => `<tr>
        <td>${esc(app.name)}</td><td class="num"><a href="${esc(i.html_url)}" target="_blank" rel="noopener">${i.number}</a></td>
        <td><a href="${esc(i.html_url)}" target="_blank" rel="noopener">${esc(i.title)}</a></td>
        <td><span class="cat-dot">${swatch(cat)}${CAT_BY_ID[cat].label}</span></td>
        <td>${esc(i.milestone || "")}</td><td>${i.labels.map(l => `<span class="label-chip">${esc(l)}</span>`).join("")}</td>
        <td class="muted">${fmtDate(i.updated_at)}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">No issues match.</td></tr>`;
    };
    ["f-app", "f-cat", "f-ms"].forEach(id => $(`#${id}`).addEventListener("change", apply));
    $("#f-q").addEventListener("input", apply);
    apply();
  }

  function renderAll() {
    renderOverview(); renderApps(); renderIssues();
    const when = state.fetchedAt ? new Date(state.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    setStatus(`${state.source}${when ? ` · ${when}` : ""}`);
  }

  /* ---------- editing ---------- */
  function openForm(title, fields, values = {}) {
    return new Promise(resolve => {
      const dlg = $("#editor"), form = $("#editor-form");
      form.innerHTML = `<h2>${esc(title)}</h2><div class="grid">${fields.map(f => {
        const v = values[f.key] ?? "";
        const input = f.type === "select"
          ? `<select name="${f.key}">${f.options.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`
          : f.type === "textarea" ? `<textarea name="${f.key}" rows="3">${esc(v)}</textarea>`
          : `<input name="${f.key}" type="${f.type || "text"}" value="${esc(v)}" ${f.required ? "required" : ""} placeholder="${esc(f.placeholder || "")}">`;
        return `<label class="${f.full ? "full" : ""}">${esc(f.label)}${input}</label>`;
      }).join("")}</div>
      <div class="actions"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button></div>`;
      dlg.onclose = () => {
        if (dlg.returnValue !== "ok") return resolve(null);
        const data = Object.fromEntries(new FormData(form).entries());
        Object.keys(data).forEach(k => { data[k] = data[k].trim(); });
        resolve(data);
      };
      dlg.showModal();
    });
  }
  const APP_FIELDS = [
    { key: "name", label: "Name", required: true }, { key: "appStoreName", label: "App Store name" },
    { key: "repo", label: "GitHub repo (owner/name)", placeholder: "mujassir/my-app" }, { key: "bundleId", label: "Bundle ID" },
    { key: "appStoreId", label: "App Store ID" }, { key: "website", label: "Website", type: "url" },
    { key: "platforms", label: "Platforms" }, { key: "minOS", label: "Minimum OS" },
    { key: "category", label: "Category" }, { key: "icon", label: "Icon path or URL", placeholder: "icons/myapp.png" }, { key: "devVersion", label: "Dev version", placeholder: "1.3.0 (3)" },
    { key: "description", label: "About", type: "textarea", full: true },
  ];
  const AS_FIELDS = [
    { key: "version", label: "Latest version", placeholder: "1.2.0" }, { key: "build", label: "Build", placeholder: "21" },
    { key: "status", label: "Status", type: "select", options: AS_STATUSES }, { key: "date", label: "Date", type: "date" },
    { key: "live", label: "Live on the App Store", placeholder: "1.0 (4), or blank if not released", full: true },
    { key: "notes", label: "Notes", type: "textarea", full: true },
  ];
  const TF_FIELDS = [
    { key: "version", label: "Version", required: true }, { key: "build", label: "Build", required: true },
    { key: "status", label: "Status", type: "select", options: TF_STATUSES }, { key: "date", label: "Uploaded", type: "date" },
    { key: "notes", label: "Notes", type: "textarea", full: true },
  ];
  const REL_FIELDS = [
    { key: "version", label: "Version (match a milestone name to merge)", required: true },
    { key: "status", label: "Status", type: "select", options: REL_STATUSES }, { key: "target", label: "Target date", type: "date" },
    { key: "notes", label: "Notes", type: "textarea", full: true },
  ];

  async function onAction(e) {
    const t = e.target.closest("[data-act],[data-goto-app]");
    if (!t) return;
    if (t.dataset.gotoApp) { switchView("apps"); document.getElementById(`app-${t.dataset.gotoApp}`)?.scrollIntoView({ behavior: "smooth" }); return; }
    e.preventDefault();
    const i = +t.dataset.i, j = +t.dataset.j, app = state.apps[i];
    let changed = false, refetch = false;
    switch (t.dataset.act) {
      case "add-app": {
        const d = await openForm("Add app", APP_FIELDS);
        if (d) { d.id = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString(36);
          state.apps.push({ ...d, appStore: { status: "Not released" }, testflight: [], releases: [] });
          changed = true; refetch = !!d.repo; }
        break;
      }
      case "edit-app": { const d = await openForm(`Edit ${app.name}`, APP_FIELDS, app);
        if (d) { refetch = d.repo !== app.repo; Object.assign(app, d); changed = true; } break; }
      case "del-app": if (confirm(`Remove ${app.name} from the dashboard?`)) { state.apps.splice(i, 1); changed = true; } break;
      case "edit-as": { const d = await openForm(`${app.name} · App Store`, AS_FIELDS, app.appStore || {}); if (d) { app.appStore = d; changed = true; } break; }
      case "add-tf": { const d = await openForm(`${app.name} · Add TestFlight build`, TF_FIELDS, { status: "Testing", date: new Date().toISOString().slice(0, 10) });
        if (d) { (app.testflight ||= []).unshift(d); changed = true; } break; }
      case "edit-tf": { const d = await openForm(`${app.name} · TestFlight build`, TF_FIELDS, app.testflight[j]); if (d) { app.testflight[j] = d; changed = true; } break; }
      case "del-tf": if (confirm("Remove this build?")) { app.testflight.splice(j, 1); changed = true; } break;
      case "add-rel": { const d = await openForm(`${app.name} · Add release`, REL_FIELDS, { status: "Planned" }); if (d) { (app.releases ||= []).push(d); changed = true; } break; }
      case "edit-rel": { const d = await openForm(`${app.name} · Release`, REL_FIELDS, app.releases[j]); if (d) { app.releases[j] = d; changed = true; } break; }
      case "del-rel": if (confirm("Remove this release?")) { app.releases.splice(j, 1); changed = true; } break;
      case "export": exportJSON(); break;
      case "settings": {
        const d = await openForm("Settings", [{ key: "token", label: "GitHub token (optional, stored only in this browser; raises the API rate limit and allows private repos)", type: "password", full: true }],
          { token: localStorage.getItem(LS_TOKEN) || "" });
        if (d) { d.token ? localStorage.setItem(LS_TOKEN, d.token) : localStorage.removeItem(LS_TOKEN); await loadIssues(true); renderAll(); }
        break;
      }
      case "reset":
        if (confirm("Discard your edits and reload the seed data from apps.json?")) {
          localStorage.removeItem(LS_APPS); await loadApps(); changed = true;
        }
        break;
    }
    if (changed) { saveApps(); if (refetch) await loadIssues(true); renderAll(); }
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify({ apps: state.apps }, null, 2) + "\n"], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "apps.json" });
    a.click(); URL.revokeObjectURL(a.href);
  }
  async function importJSON(e) {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.apps)) throw new Error("expected { \"apps\": [...] }");
      state.apps = data.apps; saveApps(); await loadIssues(true); renderAll();
    } catch (err) { alert(`Import failed: ${err.message}`); }
  }

  /* ---------- shell ---------- */
  function switchView(v) {
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.view === v)));
    document.querySelectorAll(".view").forEach(s => { s.hidden = s.id !== `view-${v}`; });
    history.replaceState(null, "", `#${v}`);
  }
  function initTooltip() {
    const tip = $("#tooltip");
    document.addEventListener("mousemove", e => {
      const t = e.target.closest("[data-tip]");
      if (!t) { tip.hidden = true; return; }
      tip.textContent = t.dataset.tip; tip.hidden = false;
      tip.style.left = `${Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)}px`;
      tip.style.top = `${e.clientY + 14}px`;
    });
  }
  function initTheme() {
    const saved = localStorage.getItem(LS_THEME);
    if (saved) document.documentElement.dataset.theme = saved;
    $("#theme").addEventListener("click", () => {
      const dark = document.documentElement.dataset.theme
        ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      const next = dark ? "light" : "dark";
      document.documentElement.dataset.theme = next; localStorage.setItem(LS_THEME, next);
    });
  }

  async function init() {
    // Editing is on locally; on the public site add ?edit to the URL to enable it.
    const editable = ["localhost", "127.0.0.1", ""].includes(location.hostname) || new URLSearchParams(location.search).has("edit");
    document.body.classList.toggle("readonly", !editable);
    state.editable = editable;
    initTheme(); initTooltip();
    document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => switchView(b.dataset.view)));
    document.addEventListener("click", onAction);
    $("#refresh").addEventListener("click", async () => { await loadIssues(true); renderAll(); });
    const v = location.hash.slice(1);
    if (["overview", "apps", "issues"].includes(v)) switchView(v);
    await loadApps();
    await loadIssues();
    renderAll();
  }
  init().catch(err => { console.error(err); setStatus(`Error: ${err.message}`); });
})();
