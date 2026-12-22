// task-4 전투 시제품 화면. 판정은 battle.js가 하고 여기서는 그리기·입력만 담당한다.
import * as B from './battle.js';
import { HEROES, SEGMENT_MS, SEGMENT_CHOICES, ADVANCE_MS, VICTORY_GOLD } from './config.js';
import { loadHeroes, drawHero } from '../../assets/heroes/sprites.js';

const W = 360, H = 216, GROUND = 150, WALK_DIST = 70;

const allyPos = (i) => ({ x: 128 - Math.floor(i / 2) * 34 + (i % 2) * 14, y: GROUND - 18 + (i % 2) * 36 });
const enemyPos = (i) => ({ x: 236 + (i % 2) * 40 + Math.floor(i / 2) * 26, y: GROUND - 14 + (i % 2) * 30 + Math.floor(i / 2) * 6 });

export async function mount(root, { seed } = {}) {
  const $ = (sel) => root.querySelector(sel);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const sheet = await loadHeroes();
  let savedSeg;
  try { savedSeg = Number(localStorage.getItem('cartura.segmentMs')); } catch {}
  let s = B.createBattle({ seed: seed ?? (Date.now() % 2 ** 31), segmentMs: SEGMENT_CHOICES.includes(savedSeg) ? savedSeg : SEGMENT_MS });

  // ── 입력 ──
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    const act = btn.dataset.act;
    if (act === 'swap') B.swapCard(s, Number(btn.dataset.i));
    else if (act === 'fight') B.startBattle(s);
    else if (act === 'door') B.chooseDoor(s, Number(btn.dataset.i));
    else if (act === 'retry') s = B.restart(s);
    else if (act === 'seg' && B.setSegmentMs(s, Number(btn.dataset.ms))) {
      try { localStorage.setItem('cartura.segmentMs', btn.dataset.ms); } catch {}
    }
    renderPanel();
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
    const prep = p === 'prep';
    $('#hand').innerHTML = s.hand.map((c, i) => `
      <div class="card c${c}">
        <b>${c}</b><span>${HEROES[c].name}</span>
        <button data-act="swap" data-i="${i}" ${prep && s.swapsLeft > 0 ? '' : 'disabled'}>교체</button>
      </div>`).join('');
    $('#seg').innerHTML = '구간 ' + SEGMENT_CHOICES.map((ms) =>
      `<button data-act="seg" data-ms="${ms}" aria-pressed="${ms === s.segmentMs}" ${prep ? '' : 'disabled'}>${ms / 1000}초</button>`).join('');
    const m = B.preview(s);
    $('#preview').textContent = m.summons.length
      ? `${HEROES[m.card].name} ${m.count}장 일치 → 1성 ${HEROES[m.card].name} ${m.summons.length}명 소환`
      : '일치 없음 → 추가 소환 없이 전투';
    $('#swaps').textContent = prep ? `교체 ${s.swapsLeft}회 남음` : '';
    const fight = $('#fight');
    fight.disabled = !prep;
    fight.textContent = prep ? '전투' : p === 'battle' ? '전투 중…' : '전투';

    const msg = {
      prep: s.turn === 1 ? '카드를 확인하고 전투를 누르세요. 준비 시간은 제한이 없습니다.' : '전장이 멈췄습니다. 다음 카드를 준비하세요.',
      battle: '자동전투 중',
      advance: `승리! +${VICTORY_GOLD} 골드 · 문으로 전진 중…`,
      doors: '승리! 다음 목적지를 고르세요.',
      door: `${s.chosenDoor?.label} 문을 선택했습니다. (임시 표시)`,
      defeat: '패배했습니다.',
    }[p];
    $('#msg').textContent = msg;

    const end = $('#end');
    if (p === 'doors' || p === 'advance') {
      end.innerHTML = s.doors.map((d, i) =>
        `<button class="door ${d.type}" data-act="door" data-i="${i}" ${p === 'doors' ? '' : 'disabled'}>${d.type === 'shop' ? '🛒' : '❓'} ${d.label}</button>`).join('');
    } else if (p === 'door' || p === 'defeat') {
      end.innerHTML = `<button class="retry" data-act="retry">다시 시험</button>`;
    } else end.innerHTML = '';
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

    const units = [];
    B.living(s.allies).forEach((u, i) => units.push({ u, ...allyPos(i), ally: true }));
    if (!walking) s.enemies.forEach((u, i) => {
      if (u.alive || s.clock - u.diedAt < 400) units.push({ u, ...enemyPos(i), ally: false });
    });
    units.sort((a, b) => a.y - b.y);
    for (const { u, x, y, ally } of units) {
      if (ally) {
        const action = walking ? (s.phase === 'advance' ? 'walk' : 'idle') : u.action;
        const t = walking ? s.advanceMs : s.clock - u.actionStartMs;
        drawShadow(x + walkOffset, y, 14);
        drawHero(ctx, sheet, u.hero, action, t, x + walkOffset, y, 1, false);
        if (!walking) drawHp(u, x + walkOffset, y - 40);
      } else {
        drawEnemy(u, x, y);
      }
    }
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
  // 브라우저 자동 점검용 읽기 창구 (상태 변경 없음)
  window.cartura = { get state() { return s; } };
}
