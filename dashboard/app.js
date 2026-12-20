// AI 스튜디오 대시보드 — 정적 웹앱 (GitHub Pages). 서버·API 키 없이 GitHub API만 사용한다.
// 토큰은 이 기기의 브라우저 저장소에만 보관되며 어디에도 전송되지 않는다(GitHub API 제외).

const LABELS = {
  task: 'studio:task', brief: 'studio:brief', control: 'studio:control',
  turnGpt: 'turn:gpt', turnClaude: 'turn:claude',
  needsDirector: 'studio:needs-director', awaiting: 'studio:awaiting-approval',
  held: 'studio:held', stopped: 'studio:stopped', stalled: 'studio:stalled', approved: 'director-approved',
};
const LABEL_META = {
  [LABELS.task]: ['5b6ee1', 'AI 스튜디오 작업 PR'],
  [LABELS.brief]: ['c5def5', '업무 지시 이슈'],
  [LABELS.control]: ['000000', '스튜디오 제어판'],
  [LABELS.turnGpt]: ['0f8a6c', 'GPT(Codex) 차례'],
  [LABELS.turnClaude]: ['c2571a', 'Claude 차례'],
  [LABELS.needsDirector]: ['d93f0b', '디렉터 판단 필요'],
  [LABELS.awaiting]: ['fbca04', '디렉터 승인 대기'],
  [LABELS.held]: ['bfd4f2', '보류(일시정지·한도)'],
  [LABELS.stopped]: ['b60205', '강제 종료됨'],
  [LABELS.stalled]: ['e99695', '진행 정체(사용량 소진 의심)'],
  [LABELS.approved]: ['1f8a4c', '디렉터 승인 — 병합 허용'],
};
const DEFAULT_CONFIG = {
  state: 'running', maxRounds: 5, maxHandoffsPerDay: 30, maxChangedFiles: 25, stallHours: 6, repeatThreshold: 0.85,
  gptLogins: ['chatgpt-codex-connector[bot]', 'chatgpt-codex-connector'],
  protectedPaths: ['.github/', 'studio/', 'AGENTS.md', 'CLAUDE.md', 'docs/memory/confirmed.md'],
  counters: { date: '', handoffs: 0 },
};
const TURN_LABELS = [LABELS.turnGpt, LABELS.turnClaude];
const WAIT_LABELS = [LABELS.needsDirector, LABELS.awaiting, LABELS.held, LABELS.stopped, LABELS.stalled];

// ---------- 저장소 ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('studio.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('studio.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
};
const S = {
  token: store.get('token', ''),
  projects: store.get('projects', []),
  current: store.get('current', ''),
  pollSec: store.get('pollSec', 30),
  apiBase: store.get('apiBase', 'https://api.github.com'),
  control: null, config: { ...DEFAULT_CONFIG }, repoInfo: null, me: null, timer: null,
};

// ---------- 유틸 ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = (pr, l) => (pr.labels || []).some((x) => (x.name || x) === l);
const labelNames = (pr) => (pr.labels || []).map((x) => x.name || x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64enc = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; bytes.forEach((b) => (bin += String.fromCharCode(b))); return btoa(bin); };
const b64dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return '방금';
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toast(msg, ms = 3500) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}

// 안전한 마크다운 렌더러: 먼저 전부 이스케이프한 뒤 제한된 문법만 변환한다(AI·외부 내용은 신뢰하지 않음).
function md(src = '') {
  const text = String(src).replace(/<!--[\s\S]*?-->/g, '').trim();
  const blocks = [];
  let html = esc(text).replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => { blocks.push(code); return `\u0000${blocks.length - 1}\u0000`; });
  const lines = html.split('\n');
  const out = [];
  let list = null;
  let table = null;
  const inline = (s) => s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const flush = () => {
    if (list) { out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`); list = null; }
    if (table) { out.push(`<table>${table.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('')}</table>`); table = null; }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (/^\|.*\|$/.test(line.trim())) {
      if (list) flush();
      if (/^\|[\s:|-]+\|$/.test(line.trim())) continue;
      table = table || [];
      table.push(line.trim().slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (table) flush(); if (!list || list.t !== 'ul') { flush(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = line.match(/^\s*\d+\.\s+(.*)/))) { if (table) flush(); if (!list || list.t !== 'ol') { flush(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    flush();
    if ((m = line.match(/^(#{1,4})\s+(.*)/))) out.push(`<h${Math.min(m[1].length + 1, 4)}>${inline(m[2])}</h${Math.min(m[1].length + 1, 4)}>`);
    else if (/^&gt;\s?/.test(line)) out.push(`<p class="muted">${inline(line.replace(/^&gt;\s?/, ''))}</p>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => `<pre><code>${blocks[i]}</code></pre>`);
}

// ---------- GitHub API ----------
const etags = new Map();
async function api(method, path, body, opt = {}) {
  if (!S.token) throw new Error('설정에서 GitHub 토큰을 먼저 입력하세요.');
  const url = path.startsWith('http') ? path : `${S.apiBase}${path}`;
  const headers = { Authorization: `Bearer ${S.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (body) headers['Content-Type'] = 'application/json';
  const cached = method === 'GET' && !opt.noCache ? etags.get(url) : null;
  if (cached) headers['If-None-Match'] = cached.etag;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (res.status === 304 && cached) return structuredClone(cached.data);
  if (res.status === 204) return null;
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (opt.allow && opt.allow.includes(res.status)) return null;
    const hint = { 401: '토큰이 잘못됐거나 만료됐습니다.', 403: '권한이 부족하거나 API 한도를 넘었습니다.', 404: '대상을 찾을 수 없거나 토큰에 저장소 권한이 없습니다.', 409: '충돌이 발생했습니다.', 422: '요청 형식이 거부됐습니다.' }[res.status] || '';
    const err = new Error(`${hint} (${res.status}) ${(data && data.message) || ''}`.trim());
    err.status = res.status;
    throw err;
  }
  if (method === 'GET' && res.headers.get('ETag')) etags.set(url, { etag: res.headers.get('ETag'), data });
  return data;
}
const R = () => `/repos/${S.current}`;

async function addLabels(num, labels) { if (labels.length) await api('POST', `${R()}/issues/${num}/labels`, { labels }); }
async function removeLabels(pr, labels) {
  for (const l of labels) if (has(pr, l)) await api('DELETE', `${R()}/issues/${pr.number}/labels/${encodeURIComponent(l)}`, null, { allow: [404] });
}
async function comment(num, body) { return api('POST', `${R()}/issues/${num}/comments`, { body }); }

async function loadRepo() {
  S.repoInfo = await api('GET', R());
  S.me = S.me || (await api('GET', '/user'));
}
async function loadControl() {
  if (!S.me) S.me = await api('GET', '/user');
  const list = await api('GET', `${R()}/issues?labels=${encodeURIComponent(LABELS.control)}&state=open&per_page=5`);
  S.control = list[0] || null;
  if (S.control) {
    const m = (S.control.body || '').match(/```json\s*([\s\S]*?)```/);
    try { const p = m ? JSON.parse(m[1]) : {}; S.config = { ...DEFAULT_CONFIG, ...p, counters: { ...DEFAULT_CONFIG.counters, ...(p.counters || {}) } }; }
    catch { S.config = { ...DEFAULT_CONFIG }; }
  } else S.config = { ...DEFAULT_CONFIG };
  renderStateBadge();
  return S.config;
}
function renderControlBody(cfg) {
  return ['이 이슈는 AI 스튜디오 제어판입니다. 대시보드가 아래 설정을 읽고 씁니다. 닫거나 지우지 마세요.', '',
    '- state: running(진행) / paused(일시정지) / stopped(강제 종료)', '- maxRounds: 작업 1건당 GPT→Claude 인계 최대 횟수',
    '- maxHandoffsPerDay: 하루 전체 AI 인계 최대 횟수 (구독 사용량 보호)', '', '```json', JSON.stringify(cfg, null, 2), '```'].join('\n');
}
async function saveConfig(patch) {
  await loadControl();
  if (!S.control) throw new Error('제어판 이슈가 없습니다. 설정 > 프로젝트 초기화를 먼저 실행하세요.');
  const cfg = { ...S.config, ...patch };
  await api('PATCH', `${R()}/issues/${S.control.number}`, { body: renderControlBody(cfg) });
  S.config = cfg;
  renderStateBadge();
}
async function studioPRs(state = 'open') {
  const prs = await api('GET', `${R()}/pulls?state=${state}&per_page=${state === 'open' ? 100 : 30}&sort=updated&direction=desc`);
  return prs.filter((p) => has(p, LABELS.task));
}

// 누가 쓴 글인지 판별
function roleOf(login = '', body = '') {
  const gpt = (S.config.gptLogins || []).map((s) => s.toLowerCase());
  if (gpt.includes(login.toLowerCase()) || /codex/i.test(login) || /^\s*🧭\s*GPT/.test(body) || /studio:agent=gpt/.test(body)) return ['gpt', '🧭 GPT · 기획·검수'];
  if (/studio:agent=claude/.test(body)) return ['claude', '🛠️ Claude · 개발'];
  if (/^🤖 스튜디오 자동화/.test(body) || /\[bot\]$/.test(login)) return ['sys', '🤖 자동화'];
  if (S.me && login === S.me.login) return ['dir', '🎬 디렉터(나)'];
  return ['sys', login];
}

// ---------- 새 소식(읽지 않은 AI 메시지) ----------
// 저장소 전체 댓글을 한 번에 가져와, 작업별로 마지막으로 본 시각 이후의 AI·자동화 댓글을 센다.
async function loadUnread() {
  const key = `seen.${S.current}`;
  const seen = store.get(key, null);
  if (!seen) { store.set(key, { _base: new Date().toISOString() }); return { byPr: {}, list: [] }; }
  const base = seen._base;
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const comments = await api('GET', `${R()}/issues/comments?since=${since}&sort=created&direction=desc&per_page=100`);
  const byPr = {};
  const list = [];
  for (const c of comments) {
    const num = Number((c.issue_url || '').split('/').pop());
    const [role, who] = roleOf(c.user.login, c.body || '');
    if (role === 'dir') continue;
    if (new Date(c.created_at) <= new Date(seen[num] || base)) continue;
    byPr[num] = (byPr[num] || 0) + 1;
    list.push({ num, role, who, at: c.created_at, text: (c.body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/[#*`>|]/g, ' ').replace(/-{3,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) });
  }
  return { byPr, list };
}
function markSeen(num) {
  const key = `seen.${S.current}`;
  const seen = store.get(key, { _base: new Date().toISOString() });
  seen[num] = new Date().toISOString();
  store.set(key, seen);
}
function setTitleCount(n) { document.title = n ? `(${n}) AI 스튜디오` : 'AI 스튜디오'; }

// ---------- 공통 동작 ----------
async function waitForGuard(sha, maxSec = 90) {
  const until = Date.now() + maxSec * 1000;
  while (Date.now() < until) {
    const st = await api('GET', `${R()}/commits/${sha}/status`, null, { noCache: true });
    const g = (st.statuses || []).find((s) => s.context === 'studio/guard');
    if (g && g.state === 'success') return true;
    await sleep(5000);
  }
  return false;
}

async function approveAndMerge(prNum) {
  const pr = await api('GET', `${R()}/pulls/${prNum}`, null, { noCache: true });
  if (!confirm(`#${pr.number} "${pr.title}"\n\n메인 브랜치(${pr.base.ref})에 반영합니다. 진행할까요?`)) return false;
  if (pr.draft) {
    toast('초안 상태를 해제하는 중…');
    await api('POST', '/graphql', { query: 'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{id}}}', variables: { id: pr.node_id } });
  }
  await removeLabels(pr, [...TURN_LABELS, ...WAIT_LABELS]);
  await addLabels(pr.number, [LABELS.approved]);
  toast('승인 확인(studio/guard)을 기다리는 중… 최대 90초', 90000);
  const ok = await waitForGuard(pr.head.sha);
  if (!ok) toast('승인 확인이 아직 안 보여 병합을 시도합니다. 실패하면 잠시 후 다시 누르세요.');
  try {
    await api('PUT', `${R()}/pulls/${pr.number}/merge`, { merge_method: 'squash', commit_title: `${pr.title} (#${pr.number})` });
  } catch (e) {
    toast(`병합 실패: ${e.message}`, 6000);
    return false;
  }
  await api('DELETE', `${R()}/git/refs/heads/${encodeURIComponent(pr.head.ref)}`, null, { allow: [404, 422] });
  toast('메인 브랜치에 반영했습니다.');
  return true;
}

// 디렉터가 공동 기억(docs/memory)에 한 줄 추가: 작은 PR을 만들어 즉시 승인·병합한다.
async function memoryAppend(path, line) {
  await loadRepo();
  const base = S.repoInfo.default_branch;
  const ref = await api('GET', `${R()}/git/ref/heads/${base}`, null, { noCache: true });
  const branch = `studio/memory-${Date.now()}`;
  await api('POST', `${R()}/git/refs`, { ref: `refs/heads/${branch}`, sha: ref.object.sha });
  const file = await api('GET', `${R()}/contents/${path}?ref=${branch}`, null, { noCache: true });
  const next = `${b64dec(file.content).replace(/\s*$/, '')}\n${line}\n`;
  await api('PUT', `${R()}/contents/${path}`, { message: `디렉터 기록: ${path}`, content: b64enc(next), sha: file.sha, branch });
  const pr = await api('POST', `${R()}/pulls`, { title: `[memory] ${path} 기록 추가`, head: branch, base, body: `디렉터가 대시보드에서 추가한 기록입니다.\n\n> ${line}` });
  await addLabels(pr.number, [LABELS.approved]);
  const okGuard = await waitForGuard(pr.head.sha, 90);
  if (!okGuard) toast('승인 확인을 기다리는 중 시간이 지나 병합을 시도합니다.');
  await api('PUT', `${R()}/pulls/${pr.number}/merge`, { merge_method: 'squash' });
  await api('DELETE', `${R()}/git/refs/heads/${encodeURIComponent(branch)}`, null, { allow: [404, 422] });
}

async function sendToAgent(pr, text, target) {
  const n = taskNo(pr);
  if (target === 'gpt') {
    await comment(pr.number, `@codex ${text}\n\n(디렉터 지시 · 작업 번호: task-${n} · AGENTS.md와 studio/RULES.md를 따를 것)`);
    await removeLabels(pr, [LABELS.turnClaude, ...WAIT_LABELS]);
    await addLabels(pr.number, [LABELS.turnGpt]);
  } else if (target === 'claude') {
    await comment(pr.number, `🎬 디렉터 지시 (Claude에게)\n\n${text}`);
    await removeLabels(pr, [LABELS.turnGpt, LABELS.turnClaude, ...WAIT_LABELS]);
    await addLabels(pr.number, [LABELS.turnClaude]);
  } else {
    await comment(pr.number, `🎬 디렉터 메모\n\n${text}`);
  }
}
const taskNo = (pr) => ((pr.body || '').match(/작업 번호:\s*task-(\d+)/) || [])[1] || pr.number;

// ---------- 상단 제어 ----------
function renderStateBadge() {
  const b = $('#stateBadge');
  const st = S.config.state;
  b.className = `badge ${st}`;
  b.textContent = { running: '진행 중', paused: '일시정지', stopped: '강제 종료' }[st] || st;
}

async function controlResume() {
  await saveConfig({ state: 'running' });
  const prs = await studioPRs();
  let n = 0;
  for (const pr of prs) {
    if (has(pr, LABELS.held)) { await removeLabels(pr, [LABELS.held]); await addLabels(pr.number, [LABELS.turnClaude]); n++; }
    else if (has(pr, LABELS.stopped)) { await removeLabels(pr, [LABELS.stopped]); await addLabels(pr.number, [LABELS.needsDirector]); }
  }
  toast(`재개했습니다. 보류 작업 ${n}건을 Claude에게 넘겼습니다. 강제 종료됐던 작업은 '판단 필요'로 옮겼습니다.`, 5000);
  route();
}
async function controlPause() {
  await saveConfig({ state: 'paused' });
  toast('일시정지했습니다. 진행 중인 AI 작업은 이번 차례를 마치면 멈춥니다.', 5000);
}
async function controlStop() {
  if (!confirm('강제 종료할까요?\n\n- 모든 작업의 AI 차례를 해제합니다\n- 실행 중인 GitHub Actions를 취소합니다\n- 이미 실행 중인 Claude·Codex 클라우드 작업은 각 앱에서 직접 중지해야 합니다')) return;
  await saveConfig({ state: 'stopped' });
  for (const pr of await studioPRs()) {
    if (TURN_LABELS.some((l) => has(pr, l))) { await removeLabels(pr, TURN_LABELS); await addLabels(pr.number, [LABELS.stopped]); }
  }
  const runs = await api('GET', `${R()}/actions/runs?status=in_progress&per_page=50`, null, { noCache: true });
  for (const run of runs.workflow_runs || []) await api('POST', `${R()}/actions/runs/${run.id}/cancel`, null, { allow: [409] });
  toast('강제 종료했습니다. Claude(claude.ai/code)·Codex(chatgpt.com/codex)에서 실행 중인 작업이 있으면 직접 중지하세요.', 7000);
  route();
}

// ---------- 화면 ----------
const views = {};
const viewEl = () => $('#view');
function setView(html) { viewEl().innerHTML = html; }
function needSetup() {
  if (!S.token || !S.current) {
    setView(`<div class="panel stack"><h2>시작하기</h2><p>설정에서 GitHub 토큰과 프로젝트 저장소를 입력하세요.</p><a class="btn primary" href="#settings">설정 열기</a></div>`);
    return true;
  }
  return false;
}

views.home = async () => {
  if (needSetup()) return;
  await loadControl();
  const [open, closed, unread] = await Promise.all([studioPRs('open'), studioPRs('closed'), loadUnread().catch(() => ({ byPr: {}, list: [] }))]);
  setTitleCount(unread.list.length);
  const gptBusy = open.filter((p) => has(p, LABELS.turnGpt));
  const claudeBusy = open.filter((p) => has(p, LABELS.turnClaude));
  const col = { wait: [], run: [], need: [], approve: [], done: closed.slice(0, 15) };
  for (const p of open) {
    if (has(p, LABELS.awaiting)) col.approve.push(p);
    else if (has(p, LABELS.needsDirector)) col.need.push(p);
    else if (TURN_LABELS.some((l) => has(p, l))) col.run.push(p);
    else col.wait.push(p);
  }
  const card = (p) => {
    const st = has(p, LABELS.turnGpt) ? '<span class="badge gpt">GPT 차례</span>'
      : has(p, LABELS.turnClaude) ? '<span class="badge claude">Claude 차례</span>'
      : has(p, LABELS.awaiting) ? '<span class="badge dir">승인 대기</span>'
      : has(p, LABELS.needsDirector) ? '<span class="badge stopped">판단 필요</span>'
      : has(p, LABELS.stalled) ? '<span class="badge paused">정체</span>'
      : has(p, LABELS.held) ? '<span class="badge paused">보류</span>'
      : has(p, LABELS.stopped) ? '<span class="badge stopped">종료됨</span>'
      : p.merged_at ? '<span class="badge running">완료</span>' : p.state === 'closed' ? '<span class="badge">취소</span>' : '<span class="badge">대기</span>';
    const rounds = ((p.body || '').match(/studio:rounds=(\d+)/) || [])[1] || 0;
    const nu = unread.byPr[p.number];
    return `<button class="task ${nu ? 'unread' : ''}" data-go="task/${p.number}"><div class="t">${nu ? `<span class="badge new">새 ${nu}</span> ` : ''}${esc(p.title)}</div><div class="row muted">${st}<span>협의 ${rounds}/${S.config.maxRounds}</span><span>${fmtTime(p.updated_at)}</span></div></button>`;
  };
  const column = (title, list, emptyMsg) => `<div class="panel col"><h3>${title}<span class="badge">${list.length}</span></h3>${list.map(card).join('') || `<div class="empty">${emptyMsg}</div>`}</div>`;
  const agent = (name, cls, busy, idleMsg) => `<div class="panel agent"><span class="dot ${busy.length ? 'busy' : ''}"></span><div><h3>${name}</h3>${busy.length ? busy.map((p) => `<div><button class="link list" data-go="task/${p.number}" style="border:0;background:none;color:var(--accent);cursor:pointer;padding:0">#${p.number} ${esc(p.title)}</button></div>`).join('') : `<div class="muted">${idleMsg}</div>`}</div></div>`;
  const news = unread.list.length ? `<div class="panel stack news"><h3>🔔 새 소식 <span class="badge new">${unread.list.length}</span></h3>
    ${unread.list.slice(0, 6).map((n) => `<button class="newsitem ${n.role}" data-go="task/${n.num}"><b>${esc(n.who)}</b> <span class="muted">#${n.num} · ${fmtTime(n.at)}</span><div>${esc(n.text)}</div></button>`).join('')}</div>` : '';
  setView(`${news}
    <div class="grid cards3">
      ${agent('🧭 GPT · 기획·검수', 'gpt', gptBusy, '대기 중')}
      ${agent('🛠️ Claude · 개발', 'claude', claudeBusy, '대기 중')}
      <div class="panel agent"><span class="dot ${col.approve.length + col.need.length ? 'busy' : ''}"></span><div><h3>🎬 디렉터(나)</h3>
        <div class="muted">승인 대기 ${col.approve.length}건 · 판단 필요 ${col.need.length}건</div>
        <div class="muted">오늘 AI 인계 ${S.config.counters.date === todayKST() ? S.config.counters.handoffs : 0}/${S.config.maxHandoffsPerDay}회</div></div></div>
    </div>
    ${S.control ? '' : '<div class="panel" style="margin-top:12px">⚠️ 제어판이 없습니다. <a href="#settings">설정 &gt; 프로젝트 초기화</a>를 실행하세요.</div>'}
    <div class="grid board" style="margin-top:12px">
      ${column('대기·보류', col.wait, '없음')}
      ${column('진행 중', col.run, '진행 중인 작업 없음')}
      ${column('판단 필요', col.need, '없음')}
      ${column('승인 대기', col.approve, '없음')}
      ${column('완료·종료', col.done, '아직 없음')}
    </div>`);
};
views.home.poll = true;

views.task = async (num) => {
  if (needSetup()) return;
  await loadControl();
  const [pr, comments, reviews, rcomments, commits] = await Promise.all([
    api('GET', `${R()}/pulls/${num}`),
    api('GET', `${R()}/issues/${num}/comments?per_page=100`),
    api('GET', `${R()}/pulls/${num}/reviews?per_page=100`),
    api('GET', `${R()}/pulls/${num}/comments?per_page=100`),
    api('GET', `${R()}/pulls/${num}/commits?per_page=100`),
  ]);
  const items = [];
  items.push({ at: pr.created_at, login: pr.user.login, body: `🎬 업무 지시\n\n${pr.body || ''}`, forceRole: ['dir', '🎬 디렉터(나) · 업무 지시'] });
  for (const c of comments) items.push({ at: c.created_at, login: c.user.login, body: c.body });
  for (const r of reviews) {
    const inline = rcomments.filter((c) => c.pull_request_review_id === r.id).map((c) => `- \`${c.path}\` ${c.body}`).join('\n');
    const state = { APPROVED: '승인', CHANGES_REQUESTED: '변경 요청', COMMENTED: '의견' }[r.state] || r.state;
    if (r.body || inline) items.push({ at: r.submitted_at, login: r.user.login, body: `**검수 리뷰 (${state})**\n\n${r.body || ''}\n${inline}` });
  }
  for (const c of commits) items.push({ at: c.commit.author.date, login: c.author?.login || '', body: `커밋: ${c.commit.message.split('\n')[0]}`, forceRole: ['sys', `📦 커밋 · ${c.author?.login || c.commit.author.name}`], small: true });
  items.sort((a, b) => new Date(a.at) - new Date(b.at));
  markSeen(Number(num));
  const rounds = ((pr.body || '').match(/studio:rounds=(\d+)/) || [])[1] || 0;
  const n = taskNo(pr);
  const labels = labelNames(pr).filter((l) => l !== LABELS.task).map((l) => `<span class="badge">${esc(l)}</span>`).join(' ');
  const canApprove = pr.state === 'open';
  setView(`
    <div class="stack">
      <div class="panel stack">
        <div class="row"><button class="btn small" data-go="home">← 현황</button><h2 style="margin:0">${esc(pr.title)}</h2></div>
        <div class="row muted">${labels} <span>협의 ${rounds}/${S.config.maxRounds}</span> <span>브랜치 ${esc(pr.head.ref)}</span>
          <a href="${esc(pr.html_url)}" target="_blank" rel="noopener">GitHub에서 보기</a>
          <button class="btn small" data-go="files?ref=${encodeURIComponent(pr.head.ref)}">파일</button>
          <button class="btn small" data-doc="docs/specs/task-${n}.md" data-ref="${esc(pr.head.ref)}">기획안</button>
          <button class="btn small" data-doc="docs/reports/task-${n}.md" data-ref="${esc(pr.head.ref)}">보고서</button></div>
        ${canApprove ? `<div class="row">
          <button class="btn primary" data-act="approve" data-num="${pr.number}">✅ 승인·메인 반영</button>
          <button class="btn warn" data-act="reject">↩️ 반려·수정 지시</button>
          <button class="btn danger small" data-act="close" data-num="${pr.number}">작업 취소</button></div>` : `<div class="muted">${pr.merged_at ? '메인에 반영된 작업입니다.' : '닫힌 작업입니다.'}</div>`}
      </div>
      <div id="docBox"></div>
      <div class="timeline">
        ${items.map((it) => {
          const [cls, who] = it.forceRole || roleOf(it.login, it.body || '');
          return `<div class="msg ${cls}"><div class="who">${esc(who)}<time>${fmtTime(it.at)}</time></div><div class="body md">${it.small ? esc(it.body) : md(it.body)}</div></div>`;
        }).join('')}
      </div>
      ${canApprove ? `<div class="panel stack"><h3>AI 부르기 (한 번 누르면 바로 전달)</h3>
        <div class="quick">
          <button class="btn big gptb" data-quick="plan" data-num="${pr.number}">🧭 GPT 기획 요청</button>
          <button class="btn big gptb" data-quick="review" data-num="${pr.number}">🔍 GPT 검수 요청</button>
          <button class="btn big claudeb" data-quick="claude" data-num="${pr.number}">🛠️ Claude 진행</button>
        </div></div>` : ''}
      ${canApprove ? `<div class="composer stack">
        <div class="row"><span class="muted">보낼 대상</span>
          <div class="seg" id="target"><button data-t="gpt">GPT</button><button data-t="claude" class="on">Claude</button><button data-t="none">기록만</button></div>
          <label class="row" style="margin:0"><input type="checkbox" id="asFeedback"> 피드백으로 공동 기억에 저장</label></div>
        <textarea id="msg" placeholder="지시나 의견을 입력하세요. 보내면 해당 AI의 차례가 됩니다."></textarea>
        <div class="row"><button class="btn primary" data-act="send" data-num="${pr.number}">보내기</button></div>
      </div>` : ''}
    </div>`);
  window.scrollTo(0, document.body.scrollHeight);
};
views.task.poll = true;

views.new = async () => {
  if (needSetup()) return;
  setView(`
    <div class="panel stack" style="max-width:720px">
      <h2>새 작업 지시</h2>
      <div><label>작업 제목</label><input type="text" id="tTitle" placeholder="예: 카르투라 카드 소환 시스템 제작"></div>
      <div><label>지시 내용 (목표, 참고할 기획, 원하는 결과)</label><textarea id="tDesc" style="min-height:160px" placeholder="예: 기존 기획서의 카드 등급을 기준으로 소환 확률·천장 시스템을 설계하고 구현해 줘."></textarea></div>
      <div class="row"><div><label>작업 종류</label><select id="tType"><option>기능 구현</option><option>버그 수정</option><option>밸런스 조정</option><option>문서 정리</option></select></div>
        <div><label>시작 단계</label><select id="tStart"><option value="gpt">GPT 상세 기획부터 (권장)</option><option value="claude">바로 Claude 개발 (버그 수정 등)</option></select></div></div>
      <p class="muted">작업을 만들면 전용 브랜치와 PR이 생기고, 선택한 AI에게 자동으로 전달됩니다. 이후 협의·구현·테스트·검수는 자동으로 진행되고, 메인 반영 전 승인 요청이 옵니다.</p>
      <div><button class="btn primary" data-act="create">작업 시작</button></div>
    </div>`);
};

async function createTask() {
  const title = $('#tTitle').value.trim();
  const desc = $('#tDesc').value.trim();
  const type = $('#tType').value;
  const start = $('#tStart').value;
  if (!title || !desc) return toast('제목과 지시 내용을 입력하세요.');
  await loadControl();
  if (S.config.state !== 'running') return toast('스튜디오가 진행 상태가 아닙니다. 상단 ▶ 재개를 먼저 누르세요.');
  const btn = $('[data-act="create"]'); btn.disabled = true; btn.textContent = '만드는 중…';
  try {
    await loadRepo();
    const base = S.repoInfo.default_branch;
    const ref = await api('GET', `${R()}/git/ref/heads/${base}`, null, { noCache: true });
    const issue = await api('POST', `${R()}/issues`, { title: `[task] ${title}`, body: `종류: ${type}\n\n${desc}`, labels: [LABELS.brief] });
    const n = issue.number;
    const branch = `studio/task-${n}`;
    await api('POST', `${R()}/git/refs`, { ref: `refs/heads/${branch}`, sha: ref.object.sha });
    const brief = `# task-${n} 업무 지시서\n\n- 제목: ${title}\n- 종류: ${type}\n- 지시일: ${todayKST()}\n- 지시자: 디렉터\n\n## 지시 내용\n\n${desc}\n`;
    await api('PUT', `${R()}/contents/docs/tasks/task-${n}.md`, { message: `task-${n} 업무 지시서`, content: b64enc(brief), branch });
    const prBody = `작업 번호: task-${n}\n\nCloses #${n}\n\n## 지시 내용\n${desc}\n\n<!-- studio:rounds=0 -->`;
    let pr;
    try { pr = await api('POST', `${R()}/pulls`, { title: `[task-${n}] ${title}`, head: branch, base, body: prBody, draft: true }); }
    catch (e) { if (e.status !== 422) throw e; pr = await api('POST', `${R()}/pulls`, { title: `[task-${n}] ${title}`, head: branch, base, body: prBody }); }
    if (start === 'gpt') {
      await addLabels(pr.number, [LABELS.task, LABELS.turnGpt]);
      await comment(pr.number, `@codex 기획 요청 — 작업 번호: task-${n}\n\nAGENTS.md의 "기획 요청을 받았을 때" 절차에 따라 docs/specs/TEMPLATE.md 형식으로 docs/specs/task-${n}.md를 작성해 이 PR 브랜치(${branch})에 커밋하고, 요약 댓글을 남겨 줘.\n\n지시 내용:\n${desc}`);
    } else {
      await addLabels(pr.number, [LABELS.task]);
      await comment(pr.number, `🎬 디렉터 지시 (Claude에게)\n\n작업 번호 task-${n}. 기획 단계 없이 바로 진행합니다. studio/prompts/claude-turn.md의 "구현" 절차를 따르세요.\n\n${desc}`);
      await addLabels(pr.number, [LABELS.turnClaude]);
    }
    toast('작업을 시작했습니다.');
    location.hash = `task/${pr.number}`;
  } catch (e) {
    toast(`작업 생성 실패: ${e.message}`, 7000);
    btn.disabled = false; btn.textContent = '작업 시작';
  }
}

async function showDoc(path, ref, box = $('#docBox')) {
  try {
    const f = await api('GET', `${R()}/contents/${path}?ref=${encodeURIComponent(ref)}`);
    const text = b64dec(f.content);
    box.innerHTML = `<div class="panel stack"><div class="row"><strong>${esc(path)}</strong><span class="muted">${esc(ref)}</span><button class="btn small" data-close-doc>닫기</button></div><div class="md">${/\.md$/i.test(path) ? md(text) : `<pre>${esc(text)}</pre>`}</div></div>`;
  } catch (e) {
    box.innerHTML = `<div class="panel muted">${esc(path)} 파일이 아직 없습니다. (${esc(e.message)})</div>`;
  }
}

views.files = async (q) => {
  if (needSetup()) return;
  await loadRepo();
  const params = new URLSearchParams(q || '');
  const ref = params.get('ref') || S.repoInfo.default_branch;
  const [tree, open] = await Promise.all([api('GET', `${R()}/git/trees/${encodeURIComponent(ref)}?recursive=1`), studioPRs()]);
  const files = (tree.tree || []).filter((t) => t.type === 'blob' && /^(docs|studio|src|tests|assets)\/|^[^/]+\.(md|json|html)$/.test(t.path));
  const groups = {};
  for (const f of files) { const g = f.path.includes('/') ? f.path.split('/').slice(0, f.path.startsWith('docs/') ? 2 : 1).join('/') : '(루트)'; (groups[g] = groups[g] || []).push(f.path); }
  const refs = [S.repoInfo.default_branch, ...open.map((p) => p.head.ref)];
  setView(`
    <div class="split">
      <div class="panel stack">
        <div><label>브랜치</label><select id="refSel">${refs.map((r) => `<option ${r === ref ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
        ${Object.keys(groups).sort().map((g) => `<div><h3>${esc(g)}</h3><ul class="list">${groups[g].map((p) => `<li><button class="link" data-doc="${esc(p)}" data-ref="${esc(ref)}" data-target="#fileBox">${esc(p.split('/').pop())}</button></li>`).join('')}</ul></div>`).join('')}
      </div>
      <div class="stack">
        <div id="fileBox"><div class="panel muted">왼쪽에서 문서를 고르세요. 기획서·확정 기획·결정 기록·보고서가 모두 여기 있습니다.</div></div>
        <div class="panel stack">
          <h3>공동 기억에 디렉터 기록 추가</h3>
          <div class="row"><select id="memTarget">
            <option value="docs/memory/feedback.md">디렉터 피드백</option>
            <option value="docs/memory/confirmed.md">확정 기획 (AI 변경 불가)</option>
            <option value="docs/memory/decisions.md">결정 사항</option>
            <option value="docs/memory/issues.md">문제 기록</option></select></div>
          <textarea id="memText" placeholder="예: 카드 등급은 일반·희귀·영웅·전설 4단계로 확정"></textarea>
          <div><button class="btn primary" data-act="memory">기록하고 메인에 반영</button></div>
          <p class="muted">작은 PR을 만들어 승인 표시 후 바로 병합합니다. 30~90초 걸릴 수 있습니다.</p>
        </div>
      </div>
    </div>`);
  $('#refSel').addEventListener('change', (e) => (location.hash = `files?ref=${encodeURIComponent(e.target.value)}`));
};

views.changes = async () => {
  if (needSetup()) return;
  await loadRepo();
  const [commits, open] = await Promise.all([api('GET', `${R()}/commits?sha=${S.repoInfo.default_branch}&per_page=30`), studioPRs()]);
  setView(`
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="panel"><h3>진행 중 작업의 변경 파일</h3>${open.map((p) => `<details data-files="${p.number}"><summary>#${p.number} ${esc(p.title)}</summary><div class="muted">불러오는 중…</div></details>`).join('') || '<div class="empty">없음</div>'}</div>
      <div class="panel"><h3>메인 브랜치 변경 내역</h3><ul class="list">${commits.map((c) => `<li><div>${esc(c.commit.message.split('\n')[0])}</div><div class="muted">${esc(c.commit.author.name)} · ${fmtTime(c.commit.author.date)} · <a href="${esc(c.html_url)}" target="_blank" rel="noopener">${c.sha.slice(0, 7)}</a></div></li>`).join('')}</ul>
      <p class="muted">이전 버전으로 되돌리려면 GitHub에서 해당 PR의 "Revert" 버튼을 누르면 되돌리기 PR이 만들어집니다.</p></div>
    </div>`);
  viewEl().querySelectorAll('details[data-files]').forEach((d) => d.addEventListener('toggle', async () => {
    if (!d.open || d.dataset.loaded) return;
    d.dataset.loaded = '1';
    const files = await api('GET', `${R()}/pulls/${d.dataset.files}/files?per_page=100`);
    d.querySelector('div').outerHTML = `<ul class="list">${files.map((f) => `<li><code>${esc(f.filename)}</code> <span class="muted">${esc(f.status)} +${f.additions} −${f.deletions}</span>${f.patch ? `<details><summary class="muted">변경 내용</summary><pre>${esc(f.patch.slice(0, 6000))}</pre></details>` : ''}</li>`).join('')}</ul>`;
  }));
};

views.reports = async () => {
  if (needSetup()) return;
  await loadRepo();
  const base = S.repoInfo.default_branch;
  const [done, open] = await Promise.all([
    api('GET', `${R()}/contents/docs/reports?ref=${base}`, null, { allow: [404] }),
    studioPRs(),
  ]);
  const rows = [
    ...open.map((p) => ({ path: `docs/reports/task-${taskNo(p)}.md`, ref: p.head.ref, title: `진행 중 · ${p.title}` })),
    ...(done || []).filter((f) => f.name !== 'TEMPLATE.md' && f.name.endsWith('.md')).map((f) => ({ path: f.path, ref: base, title: `완료 · ${f.name}` })),
  ];
  setView(`<div class="split"><div class="panel"><h3>작업 보고서</h3><ul class="list">${rows.map((r) => `<li><button class="link" data-doc="${esc(r.path)}" data-ref="${esc(r.ref)}" data-target="#repBox">${esc(r.title)}</button></li>`).join('') || '<li class="empty">아직 보고서가 없습니다.</li>'}</ul></div><div id="repBox"><div class="panel muted">보고서를 고르세요.</div></div></div>`);
};

views.usage = async () => {
  if (needSetup()) return;
  await Promise.all([loadRepo(), loadControl()]);
  const open = await studioPRs();
  const month = todayKST().slice(0, 7) + '-01';
  const runs = await api('GET', `${R()}/actions/runs?created=%3E%3D${month}&per_page=100`, null, { allow: [403, 404] });
  const list = (runs && runs.workflow_runs) || [];
  const minutes = list.reduce((s, r) => s + Math.max(1, Math.ceil((new Date(r.updated_at) - new Date(r.run_started_at || r.created_at)) / 60000)), 0);
  const today = S.config.counters.date === todayKST() ? S.config.counters.handoffs : 0;
  const pct = Math.min(100, Math.round((today / S.config.maxHandoffsPerDay) * 100));
  const checks = store.get(`checks.${S.current}`, {});
  const item = (id, text) => `<label class="check"><input type="checkbox" data-check="${id}" ${checks[id] ? 'checked' : ''}><span>${text}</span></label>`;
  setView(`
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
      <div class="panel stack"><h3>오늘의 AI 인계 (구독 사용량 보호 한도)</h3>
        <div class="meter"><div style="width:${pct}%"></div></div><div class="muted">${today} / ${S.config.maxHandoffsPerDay}회 · 한도에 도달하면 자동 보류</div>
        <h3>작업별 협의 횟수</h3><ul class="list">${open.map((p) => `<li>#${p.number} ${esc(p.title)} — ${((p.body || '').match(/studio:rounds=(\d+)/) || [])[1] || 0}/${S.config.maxRounds}회</li>`).join('') || '<li class="empty">진행 중인 작업 없음</li>'}</ul></div>
      <div class="panel stack"><h3>GitHub Actions (이번 달)</h3>
        <div>실행 ${list.length}회 · 약 ${minutes}분</div>
        <div class="muted">${S.repoInfo.private ? '비공개 저장소: GitHub Free 포함 사용량(표준 리눅스 기준 월 약 2,000분) 안에서 무료. 결제 수단이 등록돼 있다면 Billing에서 Actions 예산을 $0으로 두세요.' : '공개 저장소: 표준 러너 사용량 무료·무제한.'}</div>
        <h3>AI 구독 사용량 (직접 확인)</h3>
        <div class="muted">Claude와 ChatGPT는 구독 사용량을 외부에서 조회하는 공식 API를 제공하지 않습니다. 아래에서 확인하세요.</div>
        <div class="row"><a class="btn small" href="https://claude.ai/settings/usage" target="_blank" rel="noopener">Claude 사용량</a>
          <a class="btn small" href="https://chatgpt.com/codex/settings/usage" target="_blank" rel="noopener">Codex 사용량</a></div></div>
      <div class="panel stack"><h3>추가 비용 0원 안전 점검</h3>
        ${item('claudeExtra', 'Claude: 설정 › 사용량에서 <b>추가 사용량(usage credits) 꺼짐</b> 확인')}
        ${item('codexTopup', 'ChatGPT: Codex 설정 › 사용량에서 <b>자동 충전(Auto top-up) 꺼짐</b>, 크레딧 잔액 0 확인')}
        ${item('ghBudget', 'GitHub: Billing › Budgets에서 Actions 예산 <b>$0 + 초과 시 중지</b> 확인')}
        ${item('noApiKey', 'OpenAI·Anthropic <b>API 키를 저장소 Secrets에 넣지 않음</b>')}
        ${item('ruleset', 'GitHub 규칙: main 브랜치 직접 푸시 금지 + studio/guard 통과 필수')}
        <p class="muted">체크 상태는 이 기기에만 저장됩니다.</p></div>
    </div>`);
  viewEl().querySelectorAll('[data-check]').forEach((c) => c.addEventListener('change', () => {
    const cur = store.get(`checks.${S.current}`, {}); cur[c.dataset.check] = c.checked; store.set(`checks.${S.current}`, cur);
  }));
};

views.settings = async () => {
  const cfg = S.config;
  setView(`
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="panel stack"><h3>연결</h3>
        <div><label>GitHub 토큰 (Fine-grained, 프로젝트 저장소만)</label><input type="password" id="sToken" value="${esc(S.token)}" autocomplete="off"></div>
        <div><label>프로젝트 저장소 (한 줄에 하나, owner/repo)</label><textarea id="sProjects">${esc(S.projects.join('\n'))}</textarea></div>
        <div><label>새로고침 간격(초)</label><input type="number" id="sPoll" min="15" value="${S.pollSec}"></div>
        <div><button class="btn primary" data-act="saveConn">저장</button></div>
        <p class="muted">토큰은 이 기기의 브라우저에만 저장됩니다. 휴대폰과 PC에서 각각 한 번씩 입력하세요. 공용 기기에서는 쓰지 마세요.</p></div>
      <div class="panel stack"><h3>스튜디오 설정 ${S.current ? `· ${esc(S.current)}` : ''}</h3>
        <div class="row"><div><label>작업당 최대 협의</label><input type="number" id="cRounds" min="1" value="${cfg.maxRounds}"></div>
          <div><label>하루 최대 AI 인계</label><input type="number" id="cDaily" min="1" value="${cfg.maxHandoffsPerDay}"></div></div>
        <div class="row"><div><label>대규모 변경 기준(파일 수)</label><input type="number" id="cFiles" min="1" value="${cfg.maxChangedFiles}"></div>
          <div><label>정체 판단(시간)</label><input type="number" id="cStall" min="1" value="${cfg.stallHours}"></div></div>
        <div><label>반복 감지 민감도 (0.5~0.95, 낮을수록 민감)</label><input type="number" id="cRepeat" step="0.05" min="0.5" max="0.95" value="${cfg.repeatThreshold}"></div>
        <div><label>GPT(Codex) GitHub 계정명 (쉼표 구분)</label><input type="text" id="cGpt" value="${esc(cfg.gptLogins.join(', '))}"></div>
        <div class="row"><button class="btn primary" data-act="saveCfg">설정 저장</button><button class="btn" data-act="init">프로젝트 초기화·점검</button></div>
        <div id="initOut"></div></div>
    </div>`);
};

async function initProject() {
  const out = $('#initOut');
  const lines = [];
  const log = (s) => { lines.push(s); out.innerHTML = `<pre>${esc(lines.join('\n'))}</pre>`; };
  await loadRepo();
  log(`저장소: ${S.current} (${S.repoInfo.private ? '비공개' : '공개'}, 기본 브랜치 ${S.repoInfo.default_branch})`);
  const existing = await api('GET', `${R()}/labels?per_page=100`, null, { noCache: true });
  for (const [name, [color, description]] of Object.entries(LABEL_META)) {
    if (existing.some((l) => l.name === name)) continue;
    await api('POST', `${R()}/labels`, { name, color, description });
    log(`라벨 생성: ${name}`);
  }
  await loadControl();
  if (!S.control) {
    await api('POST', `${R()}/issues`, { title: '🎛️ AI 스튜디오 제어판', body: renderControlBody(DEFAULT_CONFIG), labels: [LABELS.control] });
    log('제어판 이슈 생성');
    await loadControl();
  } else log(`제어판 이슈 확인: #${S.control.number}`);
  for (const p of ['AGENTS.md', 'CLAUDE.md', 'studio/RULES.md', 'studio/prompts/claude-turn.md', '.github/workflows/studio-relay.yml', '.github/workflows/studio-guard.yml', '.github/workflows/studio-watchdog.yml', 'docs/memory/confirmed.md']) {
    const f = await api('GET', `${R()}/contents/${p}`, null, { allow: [404], noCache: true });
    log(`${f ? '✅' : '❌ 없음 —'} ${p}`);
  }
  log('완료. ❌ 항목이 있으면 프로젝트 템플릿 파일을 저장소에 올리세요.');
}

// ---------- 라우팅·이벤트 ----------
async function route() {
  const hash = location.hash.replace(/^#/, '') || 'home';
  const [path, query] = hash.split('?');
  const [name, arg] = path.split('/');
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === name || (name === 'task' && b.dataset.view === 'home')));
  const fn = views[name] || views.home;
  try { await fn(arg || query); }
  catch (e) { setView(`<div class="panel stack"><h2>불러오지 못했습니다</h2><p>${esc(e.message)}</p><a class="btn" href="#settings">설정 확인</a></div>`); }
  schedulePoll(fn);
}
function schedulePoll(fn) {
  clearInterval(S.timer);
  if (!fn.poll) return;
  S.timer = setInterval(() => {
    if (document.hidden) return;
    const typing = $('#msg') && ($('#msg').value || document.activeElement === $('#msg'));
    if (!typing) route();
  }, Math.max(15, Number(S.pollSec) || 30) * 1000);
}

function renderProjects() {
  const sel = $('#projectSelect');
  sel.innerHTML = S.projects.map((p) => `<option ${p === S.current ? 'selected' : ''}>${esc(p)}</option>`).join('') || '<option>프로젝트 없음</option>';
}

async function guarded(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(`실패: ${e.message}`, 6000); } finally { if (btn) btn.disabled = false; }
}

document.addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { location.hash = go.dataset.go; return; }
  const tab = e.target.closest('#tabs button');
  if (tab) { location.hash = tab.dataset.view; return; }
  const seg = e.target.closest('.seg button');
  if (seg) { seg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === seg)); return; }
  if (e.target.closest('[data-close-doc]')) { e.target.closest('.panel').remove(); return; }
  const doc = e.target.closest('[data-doc]');
  if (doc) { await showDoc(doc.dataset.doc, doc.dataset.ref, $(doc.dataset.target || '#docBox')); return; }
  const quick = e.target.closest('[data-quick]');
  if (quick) {
    const q = quick.dataset.quick;
    const label = { plan: 'GPT에게 기획 요청', review: 'GPT에게 검수 요청', claude: 'Claude에게 진행 요청' }[q];
    if (!confirm(`${label}을 보낼까요?`)) return;
    return guarded(quick, async () => {
      const pr = await api('GET', `${R()}/pulls/${quick.dataset.num}`, null, { noCache: true });
      const n = taskNo(pr);
      if (q === 'plan') await sendToAgent(pr, `기획 요청 — AGENTS.md의 "기획 요청을 받았을 때" 절차에 따라 docs/specs/TEMPLATE.md 형식으로 docs/specs/task-${n}.md를 작성해 이 PR 브랜치(${pr.head.ref})에 커밋하고, 한국어로 요약 댓글을 남겨 줘.`, 'gpt');
      else if (q === 'review') await sendToAgent(pr, `review docs/specs/task-${n}.md의 수용 기준과 docs/memory/confirmed.md 대비로 검수해 줘. 한국어로 답해 줘.`, 'gpt');
      else await sendToAgent(pr, 'studio/prompts/claude-turn.md 절차에 따라 지금 단계를 진행해 주세요.', 'claude');
      toast(`${label}을 보냈습니다.`);
      route();
    });
  }
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'create') return createTask();
  if (a === 'approve') return guarded(act, async () => { if (await approveAndMerge(Number(act.dataset.num))) route(); });
  if (a === 'reject') {
    $('#msg').value = '반려합니다. 수정할 점: ';
    document.querySelectorAll('#target button').forEach((b) => b.classList.toggle('on', b.dataset.t === 'claude'));
    $('#msg').focus();
    return;
  }
  if (a === 'close') return guarded(act, async () => {
    if (!confirm('이 작업을 취소하고 PR을 닫을까요? (브랜치와 기록은 남습니다)')) return;
    const pr = await api('GET', `${R()}/pulls/${act.dataset.num}`, null, { noCache: true });
    await removeLabels(pr, TURN_LABELS);
    await api('PATCH', `${R()}/pulls/${pr.number}`, { state: 'closed' });
    toast('작업을 취소했습니다.'); location.hash = 'home';
  });
  if (a === 'send') return guarded(act, async () => {
    const text = $('#msg').value.trim();
    if (!text) return toast('내용을 입력하세요.');
    const target = ($('#target .on') || {}).dataset?.t || 'none';
    const pr = await api('GET', `${R()}/pulls/${act.dataset.num}`, null, { noCache: true });
    await sendToAgent(pr, text, target);
    if ($('#asFeedback').checked) { toast('피드백을 공동 기억에 저장하는 중…', 60000); await memoryAppend('docs/memory/feedback.md', `- ${todayKST()} [task-${taskNo(pr)}] ${text.replace(/\n+/g, ' ')}`); }
    $('#msg').value = '';
    toast(target === 'none' ? '기록했습니다.' : `${target === 'gpt' ? 'GPT' : 'Claude'}에게 전달했습니다.`);
    route();
  });
  if (a === 'memory') return guarded(act, async () => {
    const text = $('#memText').value.trim();
    if (!text) return toast('내용을 입력하세요.');
    toast('기록하고 메인에 반영하는 중… (최대 90초)', 90000);
    await memoryAppend($('#memTarget').value, `- ${todayKST()} ${text.replace(/\n+/g, ' ')} (디렉터)`);
    $('#memText').value = '';
    toast('공동 기억에 반영했습니다.');
  });
  if (a === 'saveConn') {
    S.token = $('#sToken').value.trim();
    S.projects = $('#sProjects').value.split('\n').map((s) => s.trim()).filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s));
    S.pollSec = Math.max(15, Number($('#sPoll').value) || 30);
    if (!S.projects.includes(S.current)) S.current = S.projects[0] || '';
    store.set('token', S.token); store.set('projects', S.projects); store.set('current', S.current); store.set('pollSec', S.pollSec);
    S.me = null; etags.clear(); renderProjects();
    return guarded(act, async () => { await loadRepo(); await loadControl(); toast(`연결됨: ${S.me.login} · ${S.current}`); route(); });
  }
  if (a === 'saveCfg') return guarded(act, async () => {
    await saveConfig({
      maxRounds: Math.max(1, Number($('#cRounds').value)), maxHandoffsPerDay: Math.max(1, Number($('#cDaily').value)),
      maxChangedFiles: Math.max(1, Number($('#cFiles').value)), stallHours: Math.max(1, Number($('#cStall').value)),
      repeatThreshold: Math.min(0.95, Math.max(0.5, Number($('#cRepeat').value))),
      gptLogins: $('#cGpt').value.split(',').map((s) => s.trim()).filter(Boolean),
    });
    toast('스튜디오 설정을 저장했습니다.');
  });
  if (a === 'init') return guarded(act, initProject);
});

$('#projectSelect').addEventListener('change', (e) => { S.current = e.target.value; store.set('current', S.current); S.control = null; etags.clear(); route(); });
$('#btnResume').addEventListener('click', (e) => guarded(e.currentTarget, controlResume));
$('#btnPause').addEventListener('click', (e) => guarded(e.currentTarget, controlPause));
$('#btnStop').addEventListener('click', (e) => guarded(e.currentTarget, controlStop));
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (!document.hidden && views[(location.hash.replace('#', '') || 'home').split(/[/?]/)[0]]?.poll) route(); });

renderProjects();
route();
