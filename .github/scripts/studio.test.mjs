import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LABELS, DEFAULT_CONFIG, parseControlBody, renderControlBody, getRounds, setRounds,
  classify, decide, similarity, checkGuard, runRelay, runGuard, runWatchdog,
} from './studio.mjs';

const OWNER = 'director';
const CODEX = 'chatgpt-codex-connector[bot]';
const REPO = 'director/cartura';

// ---- 메모리 안의 가짜 GitHub ----
function fakeGitHub({ config = DEFAULT_CONFIG, prLabels = [LABELS.task, LABELS.turnGpt] } = {}) {
  const db = {
    control: { number: 1, body: renderControlBody(config), labels: [{ name: LABELS.control }] },
    pr: { number: 2, state: 'open', body: 'Closes #3', labels: prLabels.map((name) => ({ name })), head: { sha: 'abc', ref: 'studio/task-3' }, updated_at: new Date().toISOString() },
    comments: [],
    reviews: [],
    files: [],
    statuses: [],
  };
  const gh = async (method, path, body) => {
    const p = path.split('?')[0];
    if (method === 'GET' && p === `/repos/${REPO}/issues`) return [db.control];
    if (method === 'PATCH' && p === `/repos/${REPO}/issues/1`) { db.control.body = body.body; return db.control; }
    if (method === 'GET' && p === `/repos/${REPO}/pulls`) return [db.pr];
    if (method === 'GET' && p === `/repos/${REPO}/pulls/2`) return structuredClone(db.pr);
    if (method === 'PATCH' && p === `/repos/${REPO}/pulls/2`) { db.pr.body = body.body; return db.pr; }
    if (method === 'GET' && p === `/repos/${REPO}/issues/2/comments`) return db.comments;
    if (method === 'GET' && p === `/repos/${REPO}/pulls/2/reviews`) return db.reviews;
    if (method === 'GET' && p === `/repos/${REPO}/pulls/2/files`) return db.files;
    if (method === 'POST' && p === `/repos/${REPO}/issues/2/comments`) { db.comments.push({ user: { login: 'github-actions[bot]' }, body: body.body }); return {}; }
    if (method === 'POST' && p === `/repos/${REPO}/issues/2/labels`) {
      for (const l of body.labels) if (!db.pr.labels.some((x) => x.name === l)) db.pr.labels.push({ name: l });
      return db.pr.labels;
    }
    if (method === 'DELETE' && p.startsWith(`/repos/${REPO}/issues/2/labels/`)) {
      const name = decodeURIComponent(p.split('/labels/')[1]);
      db.pr.labels = db.pr.labels.filter((x) => x.name !== name);
      return null;
    }
    if (method === 'POST' && p === `/repos/${REPO}/statuses/abc`) { db.statuses.push(body); return {}; }
    throw new Error(`mock: 처리 안 된 요청 ${method} ${path}`);
  };
  const labels = () => db.pr.labels.map((l) => l.name);
  return { db, gh, labels };
}

const quiet = () => {};
const gptComment = (body) => ({ eventName: 'issue_comment', event: { issue: { number: 2, pull_request: {} }, comment: { user: { login: CODEX }, body } } });
const claudeComment = (handoff) => ({ eventName: 'issue_comment', event: { issue: { number: 2, pull_request: {} }, comment: { user: { login: OWNER }, body: `🛠️ Claude (개발)\n작업 완료\n<!-- studio:agent=claude handoff=${handoff} -->` } } });

// ---- 순수 함수 ----

test('제어판 본문을 쓰고 다시 읽을 수 있다', () => {
  const cfg = { ...DEFAULT_CONFIG, state: 'paused', maxRounds: 3 };
  const back = parseControlBody(renderControlBody(cfg));
  assert.equal(back.state, 'paused');
  assert.equal(back.maxRounds, 3);
});

test('라운드 표식 읽기·쓰기', () => {
  assert.equal(getRounds('본문'), 0);
  const b = setRounds('본문', 2);
  assert.equal(getRounds(b), 2);
  assert.equal(getRounds(setRounds(b, 3)), 3);
});

test('이벤트 분류: GPT, Claude 표식, 디렉터 일반 댓글', () => {
  const config = DEFAULT_CONFIG;
  assert.equal(classify({ actor: CODEX, body: 'x', owner: OWNER, config }), 'gpt-done');
  assert.equal(classify({ actor: OWNER, body: '<!-- studio:agent=claude handoff=gpt -->', owner: OWNER, config }), 'claude-to-gpt');
  assert.equal(classify({ actor: OWNER, body: '<!-- studio:agent=claude handoff=director -->', owner: OWNER, config }), 'claude-to-director');
  assert.equal(classify({ actor: OWNER, body: '그냥 디렉터 의견', owner: OWNER, config }), 'ignore');
  assert.equal(classify({ actor: OWNER, body: '🧭 GPT (기획·검수)\n기획안을 커밋했습니다.', owner: OWNER, config }), 'gpt-done');
  assert.equal(classify({ actor: OWNER, body: '요약\n<!-- studio:agent=gpt -->', owner: OWNER, config }), 'gpt-done');
  assert.equal(classify({ actor: 'stranger', body: '<!-- studio:agent=claude handoff=gpt -->', owner: OWNER, config }), 'ignore');
});

test('유사도: 같은 문장은 1, 다른 문장은 낮다', () => {
  const a = '카드 소환 확률 표에서 전설 등급 가중치가 기획서와 다릅니다 수정이 필요합니다';
  assert.equal(similarity(a, a), 1);
  assert.ok(similarity(a, '테스트가 모두 통과했고 추가 지적 사항은 없습니다') < 0.2);
});

test('일일 한도에 도달하면 보류한다', () => {
  const config = { ...DEFAULT_CONFIG, maxHandoffsPerDay: 2, counters: { date: '2026-12-21', handoffs: 2 } };
  const d = decide({ kind: 'gpt-done', config, labels: [LABELS.task, LABELS.turnGpt], rounds: 0, today: '2026-12-21' });
  assert.ok(d.add.includes(LABELS.held));
  assert.ok(!d.add.includes(LABELS.turnClaude));
});

test('날짜가 바뀌면 일일 카운터가 초기화된다', () => {
  const config = { ...DEFAULT_CONFIG, maxHandoffsPerDay: 2, counters: { date: '2026-12-20', handoffs: 2 } };
  const d = decide({ kind: 'gpt-done', config, labels: [LABELS.task, LABELS.turnGpt], rounds: 0, today: '2026-12-21' });
  assert.ok(d.add.includes(LABELS.turnClaude));
  assert.equal(d.config.counters.handoffs, 1);
});

test('보호 규칙: 삭제·보호 파일·대규모 변경 감지', () => {
  const v = checkGuard({
    config: { ...DEFAULT_CONFIG, maxChangedFiles: 2 },
    files: [
      { filename: 'src/a.js', status: 'modified' },
      { filename: 'assets/old.png', status: 'removed' },
      { filename: 'docs/memory/confirmed.md', status: 'modified' },
    ],
  });
  assert.equal(v.length, 3);
  assert.deepEqual(checkGuard({ config: DEFAULT_CONFIG, files: [{ filename: 'src/a.js', status: 'added' }] }), []);
});

// ---- 전체 흐름 시뮬레이션 ----

test('정상 흐름: GPT→Claude→GPT→Claude→디렉터 승인 대기', async () => {
  const { gh, labels, db } = fakeGitHub();
  const run = (e) => runRelay({ gh, repo: REPO, owner: OWNER, log: quiet, ...e });

  await run(gptComment('🧭 GPT (기획·검수)\n카드 소환 시스템 상세 기획안을 docs/specs/task-3.md 에 작성했습니다. 등급은 일반 희귀 영웅 전설 4단계입니다.'));
  assert.ok(labels().includes(LABELS.turnClaude));
  assert.ok(!labels().includes(LABELS.turnGpt));
  assert.equal(getRounds(db.pr.body), 1);

  // 같은 GPT 이벤트가 또 와도(푸시+댓글) 중복 처리하지 않는다
  await run({ eventName: 'pull_request_target', event: { pull_request: { number: 2 }, sender: { login: CODEX } } });
  assert.equal(getRounds(db.pr.body), 1);

  await run(claudeComment('gpt'));
  assert.ok(labels().includes(LABELS.turnGpt));
  assert.ok(!labels().includes(LABELS.turnClaude));

  await run({ eventName: 'pull_request_review', event: { pull_request: { number: 2 }, review: { user: { login: CODEX }, body: '수용 기준 AC-2 테스트가 없습니다. 천장 시스템 카운터 초기화 조건을 확인하세요.' } } });
  assert.ok(labels().includes(LABELS.turnClaude));
  assert.equal(getRounds(db.pr.body), 2);

  await run(claudeComment('director'));
  assert.ok(labels().includes(LABELS.awaiting));
  assert.ok(!labels().includes(LABELS.turnClaude));
  assert.equal(parseControlBody(db.control.body).counters.handoffs, 2);
});

test('협의 한도(5회) 도달 시 디렉터에게 넘긴다', async () => {
  const { gh, labels, db } = fakeGitHub();
  db.pr.body = setRounds('본문', 5);
  await runRelay({ gh, repo: REPO, owner: OWNER, log: quiet, ...gptComment('새로운 수정안입니다. 전설 확률을 0.5퍼센트로 조정하고 천장을 80회로 바꿨습니다.') });
  assert.ok(labels().includes(LABELS.needsDirector));
  assert.ok(!labels().includes(LABELS.turnClaude));
  assert.match(db.comments.at(-1).body, /협의 횟수 한도/);
});

test('같은 지적이 반복되면 멈춘다', async () => {
  const { gh, labels, db } = fakeGitHub();
  const body = '전설 등급 가중치가 기획서 표와 다릅니다. src/summon.js 의 상수를 기획서 값으로 수정해 주세요.';
  db.comments.push({ user: { login: CODEX }, body });
  await runRelay({ gh, repo: REPO, owner: OWNER, log: quiet, ...gptComment(body + ' ') });
  assert.ok(labels().includes(LABELS.needsDirector));
  assert.match(db.comments.at(-1).body, /반복/);
});

test('일시정지 중에는 Claude에게 넘기지 않고 보류한다', async () => {
  const { gh, labels } = fakeGitHub({ config: { ...DEFAULT_CONFIG, state: 'paused' } });
  await runRelay({ gh, repo: REPO, owner: OWNER, log: quiet, ...gptComment('기획안 작성 완료했습니다. 확인 부탁드립니다. 등급은 네 단계입니다.') });
  assert.ok(labels().includes(LABELS.held));
  assert.ok(!labels().includes(LABELS.turnClaude));
});

test('스튜디오 작업이 아닌 PR은 건드리지 않는다', async () => {
  const { gh, labels } = fakeGitHub({ prLabels: [LABELS.turnGpt] });
  await runRelay({ gh, repo: REPO, owner: OWNER, log: quiet, ...gptComment('아무 내용') });
  assert.deepEqual(labels(), [LABELS.turnGpt]);
});

test('가드: 보호 파일 수정 시 실패 상태 + 디렉터 대기, 승인 라벨이면 통과', async () => {
  const { gh, labels, db } = fakeGitHub({ prLabels: [LABELS.task, LABELS.turnClaude] });
  db.files = [{ filename: 'studio/RULES.md', status: 'modified' }];
  const r = await runGuard({ gh, repo: REPO, event: { pull_request: { number: 2 } }, log: quiet });
  assert.equal(r.ok, false);
  assert.equal(db.statuses.at(-1).state, 'failure');
  assert.ok(labels().includes(LABELS.needsDirector));
  assert.ok(!labels().includes(LABELS.turnClaude));
  // 같은 위반으로 다시 돌아도 댓글을 중복으로 달지 않는다
  const before = db.comments.length;
  await runGuard({ gh, repo: REPO, event: { pull_request: { number: 2 } }, log: quiet });
  assert.equal(db.comments.length, before);
  db.pr.labels.push({ name: LABELS.approved });
  const r2 = await runGuard({ gh, repo: REPO, event: { pull_request: { number: 2 } }, log: quiet });
  assert.equal(r2.ok, true);
  assert.equal(db.statuses.at(-1).state, 'success');
});

test('가드: 위반이 없어도 승인 전에는 병합 불가 상태', async () => {
  const { gh, db, labels } = fakeGitHub({ prLabels: [LABELS.task, LABELS.awaiting] });
  db.files = [{ filename: 'src/summon.js', status: 'added' }];
  const r = await runGuard({ gh, repo: REPO, event: { pull_request: { number: 2 } }, log: quiet });
  assert.equal(r.ok, false);
  assert.deepEqual(r.violations, []);
  assert.match(db.statuses.at(-1).description, /승인 대기/);
  assert.ok(!labels().includes(LABELS.needsDirector));
});

test('와치독: 오래 멈춘 작업에 정체 표시', async () => {
  const { gh, labels, db } = fakeGitHub();
  db.pr.updated_at = new Date(Date.now() - 10 * 3600e3).toISOString();
  const stalled = await runWatchdog({ gh, repo: REPO, log: quiet });
  assert.deepEqual(stalled, [2]);
  assert.ok(labels().includes(LABELS.stalled));
  assert.match(db.comments.at(-1).body, /추가 결제는 발생하지 않습니다/);
});
