// AI 스튜디오 자동화 스크립트 (외부 패키지 없음, Node 20+)
// 사용법: node .github/scripts/studio.mjs <relay|guard|watchdog>
// GitHub Actions의 GITHUB_TOKEN만 사용한다. AI API 키는 쓰지 않는다.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LABELS = {
  task: 'studio:task',
  control: 'studio:control',
  turnGpt: 'turn:gpt',
  turnClaude: 'turn:claude',
  needsDirector: 'studio:needs-director',
  awaiting: 'studio:awaiting-approval',
  held: 'studio:held',
  stopped: 'studio:stopped',
  stalled: 'studio:stalled',
  approved: 'director-approved',
};

export const DEFAULT_CONFIG = {
  state: 'running',
  maxRounds: 5,
  maxHandoffsPerDay: 30,
  maxChangedFiles: 25,
  stallHours: 6,
  repeatThreshold: 0.85,
  gptLogins: ['chatgpt-codex-connector[bot]', 'chatgpt-codex-connector'],
  protectedPaths: ['.github/', 'studio/', 'AGENTS.md', 'CLAUDE.md', 'docs/memory/confirmed.md'],
  counters: { date: '', handoffs: 0 },
};

// ---------- 순수 함수 (테스트 대상) ----------

export function todayKST(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

export function parseControlBody(body = '') {
  const m = body.match(/```json\s*([\s\S]*?)```/);
  if (!m) return { ...DEFAULT_CONFIG };
  try {
    const parsed = JSON.parse(m[1]);
    return { ...DEFAULT_CONFIG, ...parsed, counters: { ...DEFAULT_CONFIG.counters, ...(parsed.counters || {}) } };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function renderControlBody(config) {
  return [
    '이 이슈는 AI 스튜디오 제어판입니다. 대시보드가 아래 설정을 읽고 씁니다. 닫거나 지우지 마세요.',
    '',
    '- state: running(진행) / paused(일시정지) / stopped(강제 종료)',
    '- maxRounds: 작업 1건당 GPT→Claude 인계 최대 횟수',
    '- maxHandoffsPerDay: 하루 전체 AI 인계 최대 횟수 (구독 사용량 보호)',
    '',
    '```json',
    JSON.stringify(config, null, 2),
    '```',
  ].join('\n');
}

export function getRounds(prBody = '') {
  const m = prBody.match(/<!--\s*studio:rounds=(\d+)\s*-->/);
  return m ? Number(m[1]) : 0;
}

export function setRounds(prBody = '', n) {
  const marker = `<!-- studio:rounds=${n} -->`;
  if (/<!--\s*studio:rounds=\d+\s*-->/.test(prBody)) return prBody.replace(/<!--\s*studio:rounds=\d+\s*-->/, marker);
  return `${prBody}\n\n${marker}`;
}

export function parseClaudeMarker(body = '') {
  const m = body.match(/<!--\s*studio:agent=claude\s+handoff=(gpt|director|blocked)\s*-->/);
  return m ? m[1] : null;
}

function shingles(text, n = 3) {
  const words = text
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const set = new Set();
  for (let i = 0; i + n <= words.length; i++) set.add(words.slice(i, i + n).join(' '));
  if (set.size === 0 && words.length) set.add(words.join(' '));
  return set;
}

export function similarity(a, b) {
  const A = shingles(a);
  const B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const s of A) if (B.has(s)) inter++;
  return inter / (A.size + B.size - inter);
}

export function isGptBody(body = '') {
  return /^\s*🧭\s*GPT/.test(body) || /<!--\s*studio:agent=gpt\s*-->/.test(body);
}

// 이벤트를 분류한다: 누가 차례를 끝냈는가
export function classify({ actor, body, owner, config }) {
  const logins = (config.gptLogins || []).map((s) => s.toLowerCase());
  if (actor && logins.includes(actor.toLowerCase())) return 'gpt-done';
  if (actor && owner && actor.toLowerCase() === owner.toLowerCase()) {
    // Codex가 디렉터 계정 이름으로 댓글을 다는 경우: 첫 줄 머리표나 표식으로 GPT를 구분한다
    if (isGptBody(body)) return 'gpt-done';
    const h = parseClaudeMarker(body);
    if (h === 'gpt') return 'claude-to-gpt';
    if (h === 'director') return 'claude-to-director';
    if (h === 'blocked') return 'claude-blocked';
  }
  return 'ignore';
}

// 다음 상태를 결정한다 (부작용 없음)
export function decide({ kind, config, labels, rounds, body = '', prevGptBodies = [], today }) {
  const out = { add: [], remove: [], comment: null, rounds, config: structuredClone(config) };
  const has = (l) => labels.includes(l);
  const counters = out.config.counters || { date: '', handoffs: 0 };
  if (counters.date !== today) {
    counters.date = today;
    counters.handoffs = 0;
  }
  out.config.counters = counters;

  if (kind === 'ignore') return out;

  if (kind === 'claude-to-gpt') {
    out.remove.push(LABELS.turnClaude);
    out.add.push(LABELS.turnGpt);
    return out;
  }
  if (kind === 'claude-to-director') {
    out.remove.push(LABELS.turnClaude, LABELS.turnGpt);
    out.add.push(LABELS.awaiting);
    return out;
  }
  if (kind === 'claude-blocked') {
    out.remove.push(LABELS.turnClaude, LABELS.turnGpt);
    out.add.push(LABELS.needsDirector);
    return out;
  }

  // kind === 'gpt-done' → Claude에게 넘길지 판단
  if (has(LABELS.turnClaude) || has(LABELS.needsDirector) || has(LABELS.awaiting)) return out; // 중복·대기 중
  if (config.state === 'stopped') {
    out.remove.push(LABELS.turnGpt);
    out.add.push(LABELS.stopped);
    return out;
  }
  if (config.state === 'paused') {
    out.remove.push(LABELS.turnGpt);
    out.add.push(LABELS.held);
    out.comment = '⏸️ 스튜디오가 일시정지 상태라 Claude에게 넘기지 않고 보류했습니다. 대시보드에서 재개하면 이어서 진행합니다.';
    return out;
  }
  if (rounds >= config.maxRounds) {
    out.remove.push(LABELS.turnGpt);
    out.add.push(LABELS.needsDirector);
    out.comment = `🛑 협의 횟수 한도(${config.maxRounds}회)에 도달해 자동 진행을 멈췄습니다. 디렉터 판단이 필요합니다.`;
    return out;
  }
  if (counters.handoffs >= config.maxHandoffsPerDay) {
    out.remove.push(LABELS.turnGpt);
    out.add.push(LABELS.held);
    out.comment = `⏸️ 오늘의 AI 인계 한도(${config.maxHandoffsPerDay}회)에 도달해 보류했습니다. 구독 사용량을 보호하기 위한 조치입니다. 내일 대시보드에서 재개하거나 한도를 조정하세요.`;
    return out;
  }
  if (body && body.length > 40) {
    const maxSim = Math.max(0, ...prevGptBodies.map((p) => similarity(body, p)));
    if (maxSim >= config.repeatThreshold) {
      out.remove.push(LABELS.turnGpt);
      out.add.push(LABELS.needsDirector);
      out.comment = `🔁 GPT의 직전 의견과 거의 같은 내용이 반복됐습니다(유사도 ${(maxSim * 100).toFixed(0)}%). 무한 반복을 막기 위해 멈췄습니다. 디렉터 판단이 필요합니다.`;
      return out;
    }
  }
  out.remove.push(LABELS.turnGpt, LABELS.held, LABELS.stalled);
  out.add.push(LABELS.turnClaude);
  out.rounds = rounds + 1;
  counters.handoffs += 1;
  return out;
}

// 보호 규칙 검사 (부작용 없음)
export function checkGuard({ files, config }) {
  const violations = [];
  const prot = config.protectedPaths || [];
  for (const f of files) {
    if (f.status === 'removed') violations.push(`파일 삭제: ${f.filename}`);
    const hit = prot.find((p) => (p.endsWith('/') ? f.filename.startsWith(p) : f.filename === p));
    if (hit) violations.push(`보호 대상 수정: ${f.filename}`);
  }
  if (files.length > config.maxChangedFiles) violations.push(`대규모 변경: 파일 ${files.length}개 (한도 ${config.maxChangedFiles}개)`);
  return [...new Set(violations)];
}

// ---------- GitHub API ----------

export function makeGh({ token, apiUrl = 'https://api.github.com', fetchImpl = fetch }) {
  return async function gh(method, path, body) {
    const res = await fetchImpl(`${apiUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok && !(method === 'DELETE' && res.status === 404)) {
      throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
    }
    return data;
  };
}

async function loadControl(gh, repo) {
  const issues = await gh('GET', `/repos/${repo}/issues?labels=${encodeURIComponent(LABELS.control)}&state=open&per_page=5`);
  const issue = issues && issues[0];
  return { issue, config: issue ? parseControlBody(issue.body) : { ...DEFAULT_CONFIG } };
}

async function applyLabels(gh, repo, num, labels, add, remove) {
  for (const l of remove) {
    if (labels.includes(l)) await gh('DELETE', `/repos/${repo}/issues/${num}/labels/${encodeURIComponent(l)}`);
  }
  const toAdd = add.filter((l) => !labels.includes(l) || remove.includes(l));
  if (toAdd.length) await gh('POST', `/repos/${repo}/issues/${num}/labels`, { labels: toAdd });
}

export async function runRelay({ gh, repo, owner, eventName, event, now = new Date(), log = console.log }) {
  let prNumber;
  let actor;
  let body = '';
  if (eventName === 'issue_comment') {
    if (!event.issue?.pull_request) return log('PR 댓글이 아니라 무시');
    prNumber = event.issue.number;
    actor = event.comment.user.login;
    body = event.comment.body || '';
  } else if (eventName === 'pull_request_review') {
    prNumber = event.pull_request.number;
    actor = event.review.user.login;
    body = event.review.body || '';
  } else if (eventName === 'pull_request' || eventName === 'pull_request_target') {
    prNumber = event.pull_request.number;
    actor = event.sender.login;
  } else {
    return log(`처리하지 않는 이벤트: ${eventName}`);
  }

  const pr = await gh('GET', `/repos/${repo}/pulls/${prNumber}`);
  const labels = (pr.labels || []).map((l) => l.name);
  if (!labels.includes(LABELS.task)) return log('스튜디오 작업 PR이 아니라 무시');
  if (pr.state !== 'open') return log('닫힌 PR이라 무시');

  const { issue: control, config } = await loadControl(gh, repo);
  const kind = classify({ actor, body, owner, config });
  log(`분류: ${kind} (actor=${actor})`);
  if (kind === 'ignore') return;

  let prevGptBodies = [];
  if (kind === 'gpt-done' && body) {
    const logins = config.gptLogins.map((s) => s.toLowerCase());
    const comments = await gh('GET', `/repos/${repo}/issues/${prNumber}/comments?per_page=100`);
    const reviews = await gh('GET', `/repos/${repo}/pulls/${prNumber}/reviews?per_page=100`);
    prevGptBodies = [...comments, ...reviews]
      .filter((c) => logins.includes((c.user?.login || '').toLowerCase()) || isGptBody(c.body || ''))
      .map((c) => c.body || '')
      .filter((b) => b && b !== body);
  }

  const rounds = getRounds(pr.body || '');
  const d = decide({ kind, config, labels, rounds, body, prevGptBodies, today: todayKST(now) });
  await applyLabels(gh, repo, prNumber, labels, d.add, d.remove);
  if (d.rounds !== rounds) await gh('PATCH', `/repos/${repo}/pulls/${prNumber}`, { body: setRounds(pr.body || '', d.rounds) });
  if (d.comment) await gh('POST', `/repos/${repo}/issues/${prNumber}/comments`, { body: `🤖 스튜디오 자동화\n\n${d.comment}` });
  if (control && JSON.stringify(d.config.counters) !== JSON.stringify(config.counters)) {
    await gh('PATCH', `/repos/${repo}/issues/${control.number}`, { body: renderControlBody(d.config) });
  }
  log(`적용: +${d.add.join(',')} -${d.remove.join(',')} rounds=${d.rounds}`);
  return d;
}

export async function runGuard({ gh, repo, event, log = console.log }) {
  const prEvt = event.pull_request;
  const pr = await gh('GET', `/repos/${repo}/pulls/${prEvt.number}`);
  const labels = (pr.labels || []).map((l) => l.name);
  const isStudio = labels.includes(LABELS.task) || /^(studio|claude|codex)\//.test(pr.head.ref);
  if (!isStudio) return log('스튜디오 PR이 아니라 검사 생략');
  const { config } = await loadControl(gh, repo);
  const files = await gh('GET', `/repos/${repo}/pulls/${pr.number}/files?per_page=100`);
  const violations = checkGuard({ files, config });
  // 메인 반영은 항상 디렉터 승인 필수: director-approved 라벨이 있을 때만 통과(병합 가능)
  const approved = labels.includes(LABELS.approved);
  const ok = approved;
  await gh('POST', `/repos/${repo}/statuses/${pr.head.sha}`, {
    state: ok ? 'success' : 'failure',
    context: 'studio/guard',
    description: ok
      ? '디렉터 승인됨'
      : violations.length ? `디렉터 승인 대기 · 주의 항목 ${violations.length}건` : '디렉터 승인 대기',
  });
  if (violations.length && !approved) {
    const sig = `<!-- studio:guard=${Buffer.from(violations.join('|')).toString('base64').slice(0, 40)} -->`;
    const comments = await gh('GET', `/repos/${repo}/issues/${pr.number}/comments?per_page=100`);
    if (!comments.some((c) => (c.body || '').includes(sig))) {
      await applyLabels(gh, repo, pr.number, labels, [LABELS.needsDirector], [LABELS.turnClaude, LABELS.turnGpt]);
      await gh('POST', `/repos/${repo}/issues/${pr.number}/comments`, {
        body: `🤖 스튜디오 자동화 — 🔒 디렉터 승인이 필요한 변경이 감지돼 자동 진행을 멈췄습니다.\n\n${violations.map((v) => `- ${v}`).join('\n')}\n\n문제가 없으면 대시보드에서 승인하세요.\n${sig}`,
      });
    }
  }
  log(`가드: ${ok ? '통과' : '차단'} ${violations.join(' / ')}`);
  return { ok, violations };
}

export async function runWatchdog({ gh, repo, now = new Date(), log = console.log }) {
  const { config } = await loadControl(gh, repo);
  const prs = await gh('GET', `/repos/${repo}/pulls?state=open&per_page=100`);
  const stalled = [];
  for (const pr of prs) {
    const labels = (pr.labels || []).map((l) => l.name);
    if (!labels.includes(LABELS.task)) continue;
    const turn = labels.find((l) => l === LABELS.turnGpt || l === LABELS.turnClaude);
    if (!turn || labels.includes(LABELS.stalled)) continue;
    const hours = (now - new Date(pr.updated_at)) / 3600e3;
    if (hours < config.stallHours) continue;
    const who = turn === LABELS.turnGpt ? 'GPT(Codex)' : 'Claude';
    await applyLabels(gh, repo, pr.number, labels, [LABELS.stalled], []);
    await gh('POST', `/repos/${repo}/issues/${pr.number}/comments`, {
      body: `🤖 스튜디오 자동화 — ⏳ ${who} 차례에서 ${Math.floor(hours)}시간 동안 진행이 없습니다.\n\n가능한 원인: 구독 사용량 소진(초기화 시각까지 대기), 일시적 오류, 트리거 누락. 추가 결제는 발생하지 않습니다. 대시보드에서 다시 전달하거나 ${who} 앱에서 실행 기록을 확인하세요.`,
    });
    stalled.push(pr.number);
  }
  log(`정체 감지: ${stalled.join(', ') || '없음'}`);
  return stalled;
}

// ---------- 진입점 ----------

async function main() {
  const cmd = process.argv[2];
  const repo = process.env.GITHUB_REPOSITORY;
  const owner = process.env.GITHUB_REPOSITORY_OWNER;
  const gh = makeGh({ token: process.env.GITHUB_TOKEN, apiUrl: process.env.GITHUB_API_URL || 'https://api.github.com' });
  const eventName = process.env.GITHUB_EVENT_NAME;
  const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : {};
  if (cmd === 'relay') await runRelay({ gh, repo, owner, eventName, event });
  else if (cmd === 'guard') await runGuard({ gh, repo, event });
  else if (cmd === 'watchdog') await runWatchdog({ gh, repo });
  else throw new Error(`알 수 없는 명령: ${cmd}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
