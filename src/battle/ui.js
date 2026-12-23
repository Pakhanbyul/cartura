// task-4 전투 시제품 화면. 판정은 battle.js가 하고 여기서는 그리기·입력만 담당한다.
import * as B from './battle.js';
import { HEROES, ADVANCE_MS, VICTORY_GOLD, REROLL_COST, SKILLS, SCENARIOS, INHERIT_CHANCE } from './config.js';
import { loadHeroes, drawHero } from '../../assets/heroes/sprites.js';

const W = 360, H = 216, GROUND = 150, WALK_DIST = 70;

const allyPos = (i) => ({ x: 128 - Math.floor(i / 2) * 34 + (i % 2) * 14, y: GROUND - 18 + (i % 2) * 36 });
const enemyPos = (i) => ({ x: 236 + (i % 2) * 40 + Math.floor(i / 2) * 26, y: GROUND - 14 + (i % 2) * 30 + Math.floor(i / 2) * 6 });

// 받침에 따라 조사 선택 (이/가, 을/를)
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c <= 11171 && c % 28 ? a : b); };
const skillText = (u) => u.skills.map((k) => `${SKILLS[k.id].name} Lv${k.level}`).join(', ') || '없음';
const kindText = (u) => (u.kind === 'mutant' ? '돌연변이 융합' : u.kind === 'fused' ? '융합' : '일반');

function heroCard(u, label) {
  const st = B.stats(u);
  return `<div class="hero">
    <small>${label}</small>
    <b>${u.name}</b>
    <span>체력 ${Math.round(u.hp)}/${u.maxHp} · 공격 ${st.atk}${u.heal ? ` · 회복 ${st.heal}` : ''}</span>
    <span>공용 ${u.skills.length}/${u.slots}: ${skillText(u)}</span>
    <span class="dim">고유: ${u.unique} (계승 불가)</span>
  </div>`;
}

export async function mount(root, { seed } = {}) {
  const $ = (sel) => root.querySelector(sel);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const sheet = await loadHeroes();
  let s = B.createBattle({ seed: seed ?? (Date.now() % 2 ** 31) });

  // ── 입력 ──
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    const { act, i, v } = btn.dataset;
    if (act === 'swap') B.swapCard(s, Number(i));
    else if (act === 'reroll') B.reroll(s);
    else if (act === 'fight') B.startBattle(s);
    else if (act === 'door') B.chooseDoor(s, Number(i));
    else if (act === 'retry') s = B.restart(s);
    else if (act === 'fuse') B.fuse(s);
    else if (act === 'absorb') B.absorb(s);
    else if (act === 'cancel') B.cancelSelection(s);
    else if (act === 'replace') B.resolveInherit(s, i === 'giveup' ? null : Number(i));
    else if (act === 'scenario') s = B.createBattle({ seed: Date.now() % 2 ** 31, scenario: v, test: s.test });
    else if (act === 'mutation' || act === 'inherit') s.test[act] = v;
    renderPanel();
  });

  // 전장 터치: 가장 가까운 살아 있는 아군을 고른다 (준비 중에만)
  canvas.addEventListener('click', (e) => {
    if (s.phase !== 'prep') return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    let best = null, bestD = 30;
    B.living(s.allies).forEach((u, idx) => {
      const p = allyPos(idx);
      const d = Math.hypot(p.x - x, p.y - 18 - y);
      if (d < bestD) { best = u; bestD = d; }
    });
    if (best && B.pickAlly(s, best.id)) renderPanel();
  });

  // ── 시간: 탭이 숨겨지면 멈추고, 돌아와도 밀린 시간을 한꺼번에 넣지 않는다 ──
  let last = null;
  document.addEventListener('visibilitychange', () => { last = null; });
  function frame(now) {
    if (document.hidden) last = null;
    else {
      const dt = last === null ? 0 : now - last;
      last = now;
      const before = s.phase + s.turn;
      B.advance(s, dt);
      if (before !== s.phase + s.turn) renderPanel();
      else updateTimer();
      draw();
    }
    requestAnimationFrame(frame);
  }

  // ── 아래 조작판 ──
  function renderPanel() {
    root.dataset.phase = s.phase;
    $('#turn').textContent = `턴 ${s.turn}`;
    $('#gold').textContent = `${s.gold} G`;
    updateTimer();
    const p = s.phase;
    const busy = !!(s.selection || s.pendingInherit);
    const prep = p === 'prep' && !busy;
    $('#hand').innerHTML = s.hand.map((c, i) => `
      <div class="card c${c}">
        <b>${c}</b><span>${HEROES[c].name}</span>
        <button data-act="swap" data-i="${i}" ${prep && s.swapsLeft > 0 ? '' : 'disabled'}>교체</button>
      </div>`).join('');
    const m = B.preview(s);
    $('#preview').textContent = m.summons.length
      ? `${HEROES[m.card].name} ${m.count}장 일치 → 1성 ${HEROES[m.card].name} ${m.summons.length}명 소환`
      : '일치 없음 → 추가 소환 없이 전투';
    $('#swaps').textContent = p === 'prep' ? `교체 ${s.swapsLeft}회 남음` : '';
    const rr = $('#reroll');
    rr.textContent = `전체 재추첨 · ${REROLL_COST}G`;
    rr.disabled = !B.canReroll(s);
    const fight = $('#fight');
    fight.disabled = !prep;
    fight.textContent = p === 'battle' ? '전투 중…' : '전투';

    let msg = {
      prep: '카드를 정하고 전투를 누르세요. 전장의 아군 두 명을 차례로 터치하면 융합·흡수를 고를 수 있습니다.',
      battle: '자동전투 중',
      advance: `승리! +${VICTORY_GOLD} 골드 · 문으로 전진 중…`,
      doors: '승리! 다음 목적지를 고르세요.',
      door: `${s.chosenDoor?.label} 문을 선택했습니다. (임시 표시)`,
      defeat: '패배했습니다.',
    }[p];
    if (p === 'prep' && s.picks.length === 1) {
      const u = B.findUnit(s, s.picks[0]);
      msg = `① ${u.name} 선택 (공용 ${u.skills.length}/${u.slots}: ${skillText(u)}) — 함께할 아군을 하나 더 터치하세요. 같은 영웅을 다시 누르면 해제.`;
    }
    $('#msg').textContent = msg;
    $('#result').innerHTML = resultHtml();
    $('#result').hidden = !s.lastResult;

    const end = $('#end');
    if (p === 'doors' || p === 'advance') {
      end.innerHTML = s.doors.map((d, i) =>
        `<button class="door ${d.type}" data-act="door" data-i="${i}" ${p === 'doors' ? '' : 'disabled'}>${d.type === 'shop' ? '🛒' : '❓'} ${d.label}</button>`).join('');
    } else if (p === 'door' || p === 'defeat') {
      end.innerHTML = `<button class="retry" data-act="retry">다시 시험</button>`;
    } else end.innerHTML = '';

    renderSheet();
    renderTools();
  }

  function resultHtml() {
    const r = s.lastResult;
    if (!r) return '';
    const u = B.findUnit(s, r.unitId);
    if (r.type === 'fuse') {
      return `<b>${r.mutant ? '✨ 돌연변이! ' : ''}${r.from.join(' + ')} → ${r.name}</b>
        <span>공용 ${u.skills.length}/${u.slots}: ${skillText(u)} · 고유: ${u.unique}</span>`;
    }
    const sk = r.skill ? SKILLS[r.skill].name : '';
    const out = {
      none: '계승 후보 없음 — 능력치만 상승',
      failed: `${sk} 계승 실패`,
      added: `${sk} 계승 성공 — Lv1 추가`,
      levelUp: `${sk} 계승 성공 — Lv${r.level}로 상승`,
      choose: `${sk} 계승 성공 — 칸이 가득 차 교체할 스킬을 고르세요`,
      replaced: `${sk} 계승 성공 — ${r.replaced ? SKILLS[r.replaced].name : ''} 자리에 교체`,
      gaveUp: `${sk} 계승 포기 (능력치 상승은 유지)`,
    }[r.outcome];
    return `<b>${josa(r.name, '이', '가')} ${josa(r.material, '을', '를')} 흡수 · 공격 +${r.gain.atk}, 최대 체력 +${r.gain.maxHp}</b>
      <span>${out}</span><span>공용 ${u.skills.length}/${u.slots}: ${skillText(u)}</span>`;
  }

  function renderSheet() {
    const el = $('#sheet');
    if (s.pendingInherit) {
      const u = B.findUnit(s, s.pendingInherit.unitId);
      const sk = SKILLS[s.pendingInherit.skill].name;
      el.innerHTML = `<h3>${sk} 계승 성공!</h3>
        <p>${u.name}의 공용 스킬 칸이 가득 찼습니다. 바꿀 스킬을 고르거나 포기하세요. 포기해도 능력치 상승은 유지됩니다.</p>
        <div class="row">${u.skills.map((k, i) => `<button data-act="replace" data-i="${i}">${SKILLS[k.id].name} Lv${k.level} → ${sk} Lv1</button>`).join('')}</div>
        <button class="ghost" data-act="replace" data-i="giveup">포기</button>`;
      el.hidden = false;
      return;
    }
    const pv = B.selectionPreview(s);
    if (!pv) { el.hidden = true; el.innerHTML = ''; return; }
    const ab = pv.absorb;
    el.innerHTML = `<h3>두 영웅을 어떻게 할까요?</h3>
      <div class="pair">${heroCard(pv.a, '① 첫 영웅')}${heroCard(pv.b, '② 둘째 영웅')}</div>
      <div class="opt">
        <b>융합</b>
        ${pv.fusion.possible ? '<span>새 직업 1명 → <em class="q">??</em> (실행 후 공개)</span>' : `<span class="warn">융합 불가: ${pv.fusion.reason}</span>`}
      </div>
      <div class="opt">
        <b>흡수</b>
        <span>${ab.kept.name} 유지, ${ab.material.name} 소모 · 공격 +${ab.gain.atk}, 최대 체력 +${ab.gain.maxHp} (확정)</span>
        <span>${ab.note}</span>
        ${ab.candidates.length ? `<span>후보: ${ab.candidates.map((c) => c.effect).join(' / ')} (각 ${INHERIT_CHANCE * 100}%)</span>` : ''}
      </div>
      <div class="row">
        <button class="fuse" data-act="fuse" ${pv.fusion.possible ? '' : 'disabled'}>융합</button>
        <button class="absorb" data-act="absorb">흡수</button>
        <button class="ghost" data-act="cancel">취소</button>
      </div>`;
    el.hidden = false;
  }

  function renderTools() {
    const opt = (act, cur, list) => list.map(([v, label]) =>
      `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${label}</button>`).join('');
    $('#tools').innerHTML = `
      <p>배치 (누르면 새 전투)</p><div class="row">${opt('scenario', s.scenario, Object.entries(SCENARIOS).map(([k, v]) => [k, v.name]))}</div>
      <p>돌연변이</p><div class="row">${opt('mutation', s.test.mutation, [['random', '무작위 10%'], ['on', '항상'], ['off', '없음']])}</div>
      <p>흡수 계승</p><div class="row">${opt('inherit', s.test.inherit, [['random', '무작위 50%'], ['on', '성공'], ['off', '실패']])}</div>`;
  }

  function updateTimer() {
    const left = B.segmentRemaining(s);
    $('#timer i').style.width = `${(left / s.segmentMs) * 100}%`;
    $('#timer span').textContent = s.phase === 'battle' ? `${(left / 1000).toFixed(1)}초` : s.phase === 'prep' ? '정지' : '';
  }

  // ── 전장 그리기 ──
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#2a2f4a'; ctx.fillRect(0, 0, W, GROUND - 40);
    ctx.fillStyle = '#3d5a3c'; ctx.fillRect(0, GROUND - 40, W, H);
    ctx.fillStyle = '#4a6b47';
    for (let x = 0; x < W; x += 24) ctx.fillRect(x + ((x / 24) % 2) * 8, GROUND + 40, 10, 3);

    const walking = s.phase === 'advance' || s.phase === 'doors' || s.phase === 'door';
    if (walking) drawDoors();
    const walkOffset = walking ? (s.advanceMs / ADVANCE_MS) * WALK_DIST : 0;
    const marks = s.selection ? [s.selection.a, s.selection.b] : s.picks;

    const units = [];
    B.living(s.allies).forEach((u, i) => units.push({ u, ...allyPos(i), ally: true }));
    if (!walking) s.enemies.forEach((u, i) => {
      if (u.alive || s.clock - u.diedAt < 400) units.push({ u, ...enemyPos(i), ally: false });
    });
    units.sort((a, b) => a.y - b.y);
    for (const { u, x, y, ally } of units) {
      if (ally) {
        const X = x + walkOffset;
        const action = walking ? (s.phase === 'advance' ? 'walk' : 'idle') : u.action;
        const t = walking ? s.advanceMs : s.clock - u.actionStartMs;
        if (u.kind !== 'normal') drawAura(u, X, y);
        drawShadow(X, y, 14);
        const mark = marks.indexOf(u.id);
        if (mark >= 0) drawPick(X, y, mark + 1);
        drawHero(ctx, sheet, u.hero, action, t, X, y, 1, false);
        if (!walking) drawHp(u, X, y - 40);
        if (u.kind !== 'normal') {
          ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = u.color;
          ctx.fillText(u.name, X, y - 44);
        }
      } else {
        drawEnemy(u, x, y);
      }
    }
  }

  function drawAura(u, x, y) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.25 * pulse;
    ctx.fillStyle = u.kind === 'mutant' ? `hsl(${(performance.now() / 8) % 360} 90% 70%)` : u.color;
    ctx.beginPath(); ctx.ellipse(x, y - 18, 20, 26, 0, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawPick(x, y, n) {
    ctx.strokeStyle = '#ffc762'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 18, 6, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffc762'; ctx.beginPath(); ctx.arc(x + 16, y - 36, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#171929'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(n), x + 16, y - 33);
  }

  function drawShadow(x, y, r) {
    ctx.fillStyle = '#0004';
    ctx.beginPath(); ctx.ellipse(x, y, r, 4, 0, 0, 7); ctx.fill();
  }

  function drawHp(u, x, y) {
    const w = 26;
    ctx.fillStyle = '#000a'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    ctx.fillStyle = u.side === 'ally' ? '#6ee07a' : '#ff6b6b';
    ctx.fillRect(x - w / 2, y, (w * u.hp) / u.maxHp, 3);
  }

  function drawEnemy(u, x, y) {
    const big = u.type === 'ogre';
    const r = big ? 20 : 13;
    const dead = !u.alive;
    ctx.globalAlpha = dead ? Math.max(0, 1 - (s.clock - u.diedAt) / 400) : 1;
    drawShadow(x, y, r);
    const t = s.clock - u.actionStartMs;
    const lunge = u.action === 'attack' && t < 320 ? -Math.sin((t / 320) * Math.PI) * 8 : 0;
    const shake = u.action === 'hit' && t < 240 ? Math.sin(t / 20) * 2 : 0;
    const bob = Math.sin(s.clock / 260 + u.id) * 1.5;
    ctx.fillStyle = u.action === 'hit' && t < 120 ? '#fff' : big ? '#8a5a9e' : '#6f9e4a';
    ctx.beginPath();
    ctx.ellipse(x + lunge + shake, y - r + bob, r, r * 0.9, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#1a1424';
    ctx.fillRect(x + lunge + shake - r * 0.5, y - r * 1.2 + bob, 3, 3);
    ctx.fillRect(x + lunge + shake - r * 0.1, y - r * 1.2 + bob, 3, 3);
    ctx.globalAlpha = 1;
    if (!dead) drawHp(u, x, y - r * 2 - 6);
  }

  function drawDoors() {
    s.doors.forEach((d, i) => {
      const x = 270 + i * 46, y = GROUND - 8;
      const lit = s.chosenDoor?.type === d.type;
      ctx.fillStyle = '#1b1626'; ctx.fillRect(x - 17, y - 56, 34, 56);
      ctx.fillStyle = d.type === 'shop' ? '#d9a441' : '#6a8be0';
      if (lit) ctx.fillStyle = '#ffe08a';
      ctx.fillRect(x - 14, y - 53, 28, 53);
      ctx.fillStyle = '#1b1626';
      ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(d.type === 'shop' ? '$' : '?', x, y - 22);
      ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#fff3d2';
      ctx.fillText(d.label, x, y - 60);
    });
  }

  renderPanel();
  draw();
  requestAnimationFrame(frame);
  // 브라우저 자동 점검용 읽기 창구
  window.cartura = { get state() { return s; } };
}
