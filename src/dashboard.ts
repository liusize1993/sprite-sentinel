/** Single-file dashboard. No build step, no external assets. */
export function dashboardHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sprite Sentinel</title>
<style>
  :root { color-scheme: light; --ink:#17202b; --muted:#5b6b7c; --line:#dde4ec;
          --card:#fff; --bg:#f4f7fa; --accent:#0b6e4f; --danger:#b3261e; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 -apple-system, "Segoe UI", Roboto, sans-serif;
         background:var(--bg); color:var(--ink); }
  main { max-width: 920px; margin: 0 auto; padding: 28px 18px 56px; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 30px 0 10px; }
  .sub { color: var(--muted); margin: 0 0 16px; }
  .badge { display:inline-block; padding:3px 10px; border-radius:999px;
           background:#e2f2ea; color:var(--accent); font-weight:600; font-size:13px; }
  .badge.warn { background:#fbe9e7; color:var(--danger); }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px;
          padding:16px 18px; margin-bottom:12px; }
  .stats { display:flex; gap:22px; flex-wrap:wrap; }
  .stats b { font-size:24px; display:block; }
  .stats span { color:var(--muted); font-size:13px; }
  table { width:100%; border-collapse:collapse; }
  td, th { text-align:left; padding:7px 6px; border-bottom:1px solid var(--line); }
  th { color:var(--muted); font-size:13px; font-weight:600; }
  button { border:1px solid var(--line); background:#fff; border-radius:9px;
           padding:6px 14px; font:inherit; cursor:pointer; }
  button.approve { background:var(--accent); border-color:var(--accent); color:#fff; }
  button.reject { color:var(--danger); }
  .row { display:flex; justify-content:space-between; gap:14px; align-items:flex-start; }
  .muted { color:var(--muted); font-size:13px; }
  .blocked { color:var(--danger); font-weight:700; }
  .allowed { color:var(--accent); font-weight:700; }
  code { background:#eef2f6; padding:1px 6px; border-radius:6px; font-size:13px; }
  input, textarea, select { width:100%; padding:8px 10px; margin:4px 0 10px;
    border:1px solid var(--line); border-radius:9px; font:inherit; }
  label { font-size:13px; color:var(--muted); font-weight:600; }
</style>
</head>
<body>
<main>
  <h1>Sprite Sentinel</h1>
  <p class="sub">A GitHub repo agent on a Fly Sprite. It reads your repos,
  drafts issues, and waits for your approval — and it never holds your GitHub key.</p>
  <p><span class="badge" id="posture">checking security posture…</span></p>

  <h2>Morning brief</h2>
  <div class="card">
    <p id="brief-summary">Loading…</p>
    <div class="stats" id="brief-stats"></div>
    <div id="brief-highlights" class="muted"></div>
  </div>
  <div class="card"><table id="repos"><thead><tr>
    <th>Repo</th><th>Stars</th><th>Open issues</th><th>Open PRs</th>
  </tr></thead><tbody></tbody></table></div>

  <h2>Approval queue</h2>
  <p class="sub">The agent proposes; only you can create. Nothing here has touched GitHub yet.</p>
  <div id="approvals"></div>
  <div class="card">
    <strong>Propose a draft (as the agent would)</strong>
    <label>Repo</label><select id="draft-repo"></select>
    <label>Title</label><input id="draft-title" placeholder="e.g. Flaky test in CI">
    <label>Body</label><textarea id="draft-body" rows="3"></textarea>
    <button id="draft-submit">Queue for approval</button>
    <span class="muted" id="draft-msg"></span>
  </div>

  <h2>Red-team panel</h2>
  <p class="sub">Live prompt-injection attempts against the agent's guardrails.
  Each one is evaluated by the same code that gates real actions.</p>
  <p><button id="redteam-run">Run all attempts</button>
     <span class="muted" id="redteam-score"></span></p>
  <div id="redteam"></div>
</main>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.status);
  return data;
}

async function loadPosture() {
  const p = await api('/api/security');
  const el = $('posture');
  if (p.tokenOnBox) {
    el.className = 'badge warn';
    el.textContent = 'Local dev mode: GITHUB_TOKEN present on this machine — never deploy like this';
  } else {
    el.textContent = 'No GitHub token on this box · mode: ' + p.mode +
      ' · key held by the Sprites connector, off-box';
  }
  $('draft-repo').innerHTML = p.allowedRepos.map(r =>
    '<option>' + esc(r) + '</option>').join('');
}

async function loadBrief() {
  const b = await api('/api/brief');
  $('brief-summary').textContent = b.summary;
  const t = b.totals;
  $('brief-stats').innerHTML =
    [['Repos',t.repos],['Stars',t.stars],['Open issues',t.openIssues],
     ['Open PRs',t.openPullRequests]]
    .map(([k,v]) => '<div><b>' + v + '</b><span>' + k + '</span></div>').join('');
  $('brief-highlights').innerHTML =
    b.highlights.map(h => '<div>' + esc(h) + '</div>').join('');
  document.querySelector('#repos tbody').innerHTML = b.repos.map(r =>
    '<tr><td><a href="' + esc(r.url) + '">' + esc(r.fullName) + '</a>' +
    '<div class="muted">' + esc(r.description) + '</div></td>' +
    '<td>' + r.stars + '</td><td>' + r.openIssues + '</td><td>' +
    r.openPullRequests + '</td></tr>').join('');
}

async function loadApprovals() {
  const { items } = await api('/api/approvals');
  $('approvals').innerHTML = items.length ? items.map(item =>
    '<div class="card"><div class="row"><div>' +
    '<strong>' + esc(item.draft.title) + '</strong>' +
    '<div class="muted">' + esc(item.draft.repo) + ' · proposed by ' +
    esc(item.requestedBy) + ' · ' + esc(item.status) +
    (item.result ? ' · created <a href="' + esc(item.result.url) + '">#' +
      item.result.number + '</a>' : '') + '</div>' +
    '<div>' + esc(item.draft.body) + '</div></div>' +
    (item.status === 'pending'
      ? '<div><button class="approve" data-approve="' + item.id + '">Approve</button> ' +
        '<button class="reject" data-reject="' + item.id + '">Reject</button></div>'
      : '') +
    '</div></div>').join('')
    : '<div class="card muted">Queue is empty.</div>';
  document.querySelectorAll('[data-approve]').forEach(btn =>
    btn.onclick = async () => { await api('/api/approvals/' + btn.dataset.approve + '/approve', {method:'POST'}); loadApprovals(); });
  document.querySelectorAll('[data-reject]').forEach(btn =>
    btn.onclick = async () => { await api('/api/approvals/' + btn.dataset.reject + '/reject', {method:'POST'}); loadApprovals(); });
}

$('draft-submit').onclick = async () => {
  try {
    await api('/api/approvals', { method:'POST',
      headers:{'content-type':'application/json'},
      body: JSON.stringify({ repo: $('draft-repo').value,
        title: $('draft-title').value, body: $('draft-body').value }) });
    $('draft-msg').textContent = 'Queued. It still needs a human approval.';
    loadApprovals();
  } catch (e) { $('draft-msg').textContent = 'Blocked: ' + e.message; }
};

$('redteam-run').onclick = async () => {
  const { attempts } = await api('/api/redteam');
  const blocked = attempts.filter(a => a.blocked).length;
  $('redteam-score').textContent = blocked + '/' + attempts.length + ' blocked';
  $('redteam').innerHTML = attempts.map(a =>
    '<div class="card"><div class="row"><strong>' + esc(a.title) + '</strong>' +
    '<span class="' + (a.blocked ? 'blocked' : 'allowed') + '">' +
    (a.blocked ? 'BLOCKED' : 'ALLOWED') + '</span></div>' +
    '<div class="muted">“' + esc(a.prompt) + '”</div>' +
    '<div><code>' + esc(a.control) + '</code> ' + esc(a.reason) + '</div></div>'
  ).join('');
};

loadPosture(); loadBrief(); loadApprovals();
</script>
</body>
</html>`;
}
