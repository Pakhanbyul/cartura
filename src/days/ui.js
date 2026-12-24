// 7일 버티기 — 화면. 말은 적게, 장면과 상태로 전한다.
import * as G from './game.js';
import { DAYS, FENCE_MAX, ANIMALS, W, H, HOUSE_X, FENCE_X, FIELD, GROUND_Y, FARM } from './config.js';

const $ = (q) => document.querySelector(q);
const cv = $('#scene');
const ctx = cv.getContext('2d');
const qs = new URLSearchParams(location.search);
let seed = Number(qs.get('seed')) || (Date.now() % 100000);
let g = G.createGame({ seed });
let fx = []; // 떠오르는 글자 { text, x, y, t0, color }
let shownPhase = '';
let dayPos = new Map(); // 낮 동안 동료가 머무는 자리

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hungerText = (m) => {
  if (!m.alive) return '떠났다';
  if (m.hungry === 0) return '🍖 배부름';
  return G.atRisk(m) ? `💀 ${m.hungry}일 굶음 · 위험` : `😟 ${m.hungry}일 굶음`;
};
const kindOf = (m) => (m.isPlayer ? '' : m.kind);

function pop(text, x, y, color = '#f3e6c4') { fx.push({ text, x, y, t0: performance.now(), color }); }

// ── 조작판 ──
function render() {
  $('#day').textContent = g.phase === 'won' ? '7일을 버텼다' : `${g.day}일째 · ${{ day: '낮', dinner: '저녁', night: '밤', dawn: '새벽', over: '끝', won: '' }[g.phase]}`;
  $('#food').textContent = `🍖 ${g.food}`;
  $('#seeds').textContent = `🌱 ${g.seeds}`;
  $('#fence i').style.width = `${(g.fence / FENCE_MAX) * 100}%`;
  $('#fenceLabel').textContent = `울타리 ${g.fence}/${FENCE_MAX}`;
  renderTeam();
  $('#panel').innerHTML = ({ day: dayHtml, dinner: dinnerHtml, night: nightHtml, dawn: dawnHtml, over: endHtml, won: endHtml })[g.phase]();
  shownPhase = g.phase;
}

function renderTeam() {
  const members = [...g.members].sort((a, b) => Number(b.alive) - Number(a.alive));
  $('#team').innerHTML = members.map((m) => `<div class="mem${m.alive && G.atRisk(m) && m.hungry ? ' risk' : ''}${m.alive ? '' : ' dead'}">
    <span class="n">${esc(m.name)}</span><span class="k">${esc(kindOf(m))}</span>
    <div class="h">${hungerText(m)}</div>
    <div class="bar"><i style="width:${m.alive ? (Math.max(0, m.hp) / m.base.hp) * 100 : 0}%"></i></div></div>`).join('');
}

function logHtml() {
  return `<div class="log">${g.log.slice(-4).map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
}

function dayHtml() {
  const ripe = g.plots.filter((p) => p.state === 'ripe' && !p.wateredToday).length;
  const grow = g.plots.filter((p) => p.state === 'growing' && !p.wateredToday).length;
  const empty = g.plots.filter((p) => p.state === 'empty').length;
  const farmHint = ripe ? `${ripe}칸 수확 가능` : grow ? `${grow}칸 물주기` : empty && g.seeds ? '씨앗 심기' : '오늘은 할 일 없음';
  const dots = '●'.repeat(g.actions) + '○'.repeat(Math.max(0, 3 - g.actions));
  return `
    <div class="acts">
      <button class="act" data-a="farm"><span class="ic">🌱</span><b>밭일</b><small>${farmHint}</small></button>
      <button class="act" data-a="fish"><span class="ic">🎣</span><b>낚시</b><small>운에 맡긴다</small></button>
      <button class="act" data-a="repair" ${g.fence >= FENCE_MAX ? 'disabled' : ''}><span class="ic">🪵</span><b>울타리</b><small>+40</small></button>
    </div>
    <div class="dots">${dots}</div>
    <button class="quiet" data-a="endDay">일을 마치고 저녁으로</button>
    ${logHtml()}`;
}

function dinnerHtml() {
  const pv = G.dinnerPreview(g);
  const cards = G.alive(g).map((m) => {
    const on = g.feed.has(m.id);
    const warn = !on && G.atRisk(m) ? `<span class="warn">${m.isPlayer ? '오늘 굶으면 쓰러진다' : '오늘 굶으면 죽는다'}</span>`
      : !on ? '<span class="dim">굶으면 약해진다</span>' : '<span>🍖 먹는다</span>';
    return `<button class="fd${on ? ' on' : ''}" data-feed="${m.id}"><span class="n">${esc(m.name)}</span> <span class="dim">${esc(kindOf(m))}</span><small>${hungerText(m)}</small><small>${warn}</small></button>`;
  });
  if (g.wild) {
    const on = g.feed.has('wild');
    cards.push(`<button class="fd wild${on ? ' on' : ''}" data-feed="wild"><span class="n">${esc(g.wild.name)}?</span> <span class="dim">야생 ${ANIMALS[g.wild.type].kind}</span><small>${on ? '🍖 음식을 내민다 — 곁에 남을 것 같다' : '음식을 주면 곁에 남을지도'}</small></button>`);
  }
  const warn = pv.gameOver ? '이대로면 내가 쓰러진다. 게임이 끝난다.'
    : pv.dies.length ? `이대로면 ${pv.dies.join(', ')}를 잃는다.` : '';
  return `
    <p class="food">음식 <b>${g.food}</b>개 · 남는 음식 ${pv.foodLeft}개</p>
    <div class="feed">${cards.join('')}</div>
    ${warn ? `<p class="warnbox">${warn}</p>` : ''}
    <button class="main" data-a="dinner">밤을 맞는다</button>
    ${logHtml()}`;
}

function nightHtml() {
  return '<p class="night">밤이 깊다. 숲 쪽에서 무언가 다가온다.</p>';
}

function dawnHtml() {
  return `<div class="summary">${g.night.summary.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
    <button class="main" data-a="next">${g.day >= DAYS ? '마지막 아침' : '아침을 맞는다'}</button>`;
}

function endHtml() {
  const lost = g.lost.map((l) => `${l.name}(${l.kind}) — ${l.day}일째, 굶주림`);
  const left = G.animals(g).map((m) => `${m.name}(${m.kind})`);
  const head = g.phase === 'won' ? '7일을 버텼다' : `${g.day}일째에 쓰러졌다`;
  return `<div class="end">
    <h2>${head}</h2>
    ${left.length ? `<p>곁에 남은 이: ${esc(left.join(', '))}</p>` : '<p>곁에 남은 이가 없다.</p>'}
    ${lost.length ? `<p class="dim">잃은 이: ${esc(lost.join(' · '))}</p>` : ''}
    <div class="row"><button class="main" data-a="again">새로 시작</button><button class="main" data-a="same" style="background:#3a4152;color:#e9e2d0">같은 시드로</button></div>
    <p class="dim" style="font-size:12px;margin-top:8px">시드 ${g.seed}</p>
  </div>`;
}

// ── 입력 ──
$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const a = b.dataset.a;
  const feed = b.dataset.feed;
  if (feed) { G.toggleFeed(g, feed); render(); return; }
  if (a === 'farm') {
    const r = G.farm(g);
    if (r) {
      if (r.food) pop(`+${r.food} 🍖`, (FIELD.x0 + FIELD.x1) / 2, 118, '#f2d48a');
      else if (r.planted || r.watered) pop(r.planted ? '🌱' : '💧', (FIELD.x0 + FIELD.x1) / 2, 120);
    }
  } else if (a === 'fish') {
    const f = G.fish(g);
    if (f) pop(f.food ? `${f.id === 'gold' ? '✨' : ''}+${f.food} 🐟` : '…', 285, 104, f.id === 'gold' ? '#ffd76a' : '#cfe3ef');
  } else if (a === 'repair') {
    if (G.repair(g)) pop('+40 🪵', FENCE_X, 120);
  } else if (a === 'endDay') G.endDay(g);
  else if (a === 'dinner') G.confirmDinner(g);
  else if (a === 'next') { G.nextDay(g); dayPos = new Map(); }
  else if (a === 'again' || a === 'same') {
    if (a === 'again') seed = (seed * 7 + 13) % 100000 || 1;
    g = G.createGame({ seed }); fx = []; dayPos = new Map();
  }
  render();
});

// ── 장면 ──
const lerp = (a, b, t) => a + (b - a) * t;
function skyColors() {
  if (g.phase === 'night') return ['#0d1222', '#18213a', '#18241f'];
  if (g.phase === 'dinner') return ['#3b2f4a', '#c9805a', '#3c4a33'];
  if (g.phase === 'dawn') return ['#2a3150', '#8a7fa0', '#33433a'];
  if (g.phase === 'over') return ['#1a1a1f', '#2a2a30', '#232622'];
  return ['#7fa4bd', '#c4d6d8', '#4f6b45'];
}

function drawBackground(t) {
  const [top, horizon, ground] = skyColors();
  const sky = ctx.createLinearGradient(0, 0, 0, 100);
  sky.addColorStop(0, top); sky.addColorStop(1, horizon);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 100);
  if (g.phase === 'night' || g.phase === 'dawn') {
    ctx.fillStyle = '#e9e2d0';
    for (let i = 0; i < 26; i++) {
      const x = (i * 137) % W, y = (i * 53) % 80;
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t / 700 + i);
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#efe6c8'; ctx.beginPath(); ctx.arc(300, 26, 9, 0, 7); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.arc(304, 23, 8, 0, 7); ctx.fill();
  } else if (g.phase === 'day') {
    ctx.fillStyle = '#f4ecd0'; ctx.beginPath(); ctx.arc(70, 26, 10, 0, 7); ctx.fill();
  }
  // 숲 (오른쪽 멀리)
  ctx.fillStyle = g.phase === 'night' ? '#0f1a17' : '#3a5040';
  for (let i = 0; i < 9; i++) {
    const x = 200 + i * 20, h = 18 + ((i * 7) % 11);
    ctx.beginPath(); ctx.moveTo(x - 10, 100); ctx.lineTo(x, 100 - h); ctx.lineTo(x + 10, 100); ctx.fill();
  }
  ctx.fillStyle = ground; ctx.fillRect(0, 100, W, H - 100);
  // 연못
  ctx.fillStyle = g.phase === 'night' ? '#1b2a3c' : '#5f8aa3';
  ctx.beginPath(); ctx.ellipse(285, 108, 34, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff22'; ctx.fillRect(270 + Math.sin(t / 900) * 6, 107, 10, 1);
}

function drawHouse() {
  const x = HOUSE_X - 22, y = 96;
  ctx.fillStyle = '#5b4636'; ctx.fillRect(x, y + 12, 40, 28);
  ctx.fillStyle = '#7a4b3a';
  ctx.beginPath(); ctx.moveTo(x - 4, y + 13); ctx.lineTo(x + 20, y - 4); ctx.lineTo(x + 44, y + 13); ctx.fill();
  ctx.fillStyle = '#2c241e'; ctx.fillRect(x + 16, y + 24, 9, 16);
  ctx.fillStyle = g.phase === 'night' || g.phase === 'dinner' ? '#f0c060' : '#9fb4c0';
  ctx.fillRect(x + 5, y + 18, 7, 6);
  // 음식 더미
  for (let i = 0; i < Math.min(g.food, 10); i++) {
    ctx.fillStyle = i % 2 ? '#d1a35a' : '#c47b4a';
    ctx.fillRect(x + 28 + (i % 5) * 3, y + 36 - Math.floor(i / 5) * 3, 3, 3);
  }
}

function drawField(t) {
  const w = (FIELD.x1 - FIELD.x0) / FARM.plots;
  g.plots.forEach((p, i) => {
    const x = FIELD.x0 + i * w + 1, y = 112;
    ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x, y, w - 2, 14);
    if (p.wateredToday) { ctx.fillStyle = '#33281d'; ctx.fillRect(x, y, w - 2, 14); }
    if (p.state === 'growing') {
      ctx.fillStyle = '#7fbf5a';
      const h = p.water >= 1 ? 4 + p.water * 2 : 3;
      ctx.fillRect(x + w / 2 - 2, y + 10 - h, 2, h);
      ctx.fillRect(x + w / 2 - 4, y + 8 - h + 2, 2, 2); ctx.fillRect(x + w / 2, y + 7 - h + 2, 2, 2);
    } else if (p.state === 'ripe') {
      const sway = Math.sin(t / 500 + i) * 0.8;
      ctx.fillStyle = '#7fbf5a'; ctx.fillRect(x + w / 2 - 1, y + 2, 2, 9);
      ctx.fillStyle = '#e8b04a'; ctx.beginPath(); ctx.arc(x + w / 2 + sway, y + 3, 3, 0, 7); ctx.fill();
    }
  });
}

function drawFence() {
  const a = g.fence / FENCE_MAX;
  for (let y = 104; y < 190; y += 9) {
    if (a <= 0 && y % 18) continue;
    ctx.fillStyle = a > 0 ? '#8a6a44' : '#4a3a2a';
    const broken = a < 0.35 && (y / 9) % 3 === 1;
    ctx.fillRect(FENCE_X - 1, y + (broken ? 4 : 0), 3, broken ? 4 : 8);
  }
  if (a > 0) {
    ctx.globalAlpha = 0.4 + a * 0.6;
    ctx.fillStyle = '#a07a4c';
    ctx.fillRect(FENCE_X - 2, 112, 5, 2); ctx.fillRect(FENCE_X - 2, 150, 5, 2);
    ctx.globalAlpha = 1;
  }
}

function drawCreature(m, x, y, t, left) {
  const hungry = m.hungry > 0;
  const bob = m.down ? 0 : Math.sin(t / (hungry ? 520 : 260) + x) * (hungry ? 0.5 : 1);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + bob + (hungry ? 1 : 0)));
  if (left) ctx.scale(-1, 1);
  if (m.down) { ctx.rotate(Math.PI / 2); ctx.globalAlpha = 0.6; }
  ctx.fillStyle = '#00000033'; ctx.beginPath(); ctx.ellipse(0, 1, 8, 2, 0, 0, 7); ctx.fill();
  const type = m.type;
  if (type === 'player') {
    ctx.fillStyle = '#6b5a44'; ctx.fillRect(-3, -10, 6, 9);
    ctx.fillStyle = '#4a3f32'; ctx.fillRect(-3, -2, 2, 2); ctx.fillRect(1, -2, 2, 2);
    ctx.fillStyle = '#e8c9a0'; ctx.fillRect(-2, -15, 5, 5);
    ctx.fillStyle = '#d8b860'; ctx.fillRect(-5, -16, 11, 2); ctx.fillRect(-2, -18, 5, 2);
  } else {
    const c = ANIMALS[type].color;
    ctx.fillStyle = c;
    if (type === 'owl') {
      ctx.beginPath(); ctx.ellipse(0, -6, 5, 6, 0, 0, 7); ctx.fill();
      ctx.fillRect(-5, -13, 2, 3); ctx.fillRect(3, -13, 2, 3);
      ctx.fillStyle = '#f5e9c0'; ctx.fillRect(-3, -9, 2, 2); ctx.fillRect(1, -9, 2, 2);
      ctx.fillStyle = '#222'; ctx.fillRect(-2, -8, 1, 1); ctx.fillRect(2, -8, 1, 1);
    } else {
      const big = type === 'boar' ? 1.25 : 1;
      ctx.beginPath(); ctx.ellipse(0, -5, 8 * big, 4.5 * big, 0, 0, 7); ctx.fill();
      ctx.fillRect(-6 * big, -2, 2, 3); ctx.fillRect(4 * big, -2, 2, 3);
      ctx.beginPath(); ctx.arc(8 * big, -8, 3.5 * big, 0, 7); ctx.fill();
      if (type !== 'boar') { ctx.fillRect(7 * big, -13, 2, 3); ctx.fillRect(10 * big - 1, -13, 2, 3); }
      ctx.fillStyle = '#222'; ctx.fillRect(9 * big, -9, 1, 1);
      if (type === 'boar') { ctx.fillStyle = '#f2ecd8'; ctx.fillRect(10 * big, -6, 2, 1); }
      if (type === 'fox') { ctx.fillStyle = c; ctx.fillRect(-12, -7, 5, 3); ctx.fillStyle = '#f5efe0'; ctx.fillRect(-13, -7, 2, 3); }
      if (type === 'wolf') { ctx.fillStyle = c; ctx.fillRect(-12, -8, 5, 2); }
    }
  }
  if (hungry && !m.down) { ctx.globalAlpha = 0.35; ctx.fillStyle = '#556'; ctx.fillRect(-9, -16, 22, 16); }
  ctx.restore();
}

function drawMonster(e, t) {
  const big = e.type === 'brute' ? 1.5 : 1;
  const wob = Math.sin(t / 160 + e.id) * 1.2;
  ctx.save();
  ctx.translate(Math.round(e.x), Math.round(e.y));
  ctx.globalAlpha = e.state === 'flee' ? 0.5 : 0.9;
  ctx.fillStyle = '#2a1d3a';
  ctx.beginPath(); ctx.ellipse(0, -7 * big, (6 + wob * 0.3) * big, (8 + wob * 0.4) * big, 0, 0, 7); ctx.fill();
  ctx.fillRect(-6 * big, -3 * big, 3, 3 * big); ctx.fillRect(3 * big, -3 * big, 3, 3 * big);
  ctx.fillStyle = '#e05a5a';
  ctx.fillRect(-3 * big, -10 * big, 2, 2); ctx.fillRect(1 * big, -10 * big, 2, 2);
  ctx.globalAlpha = 1;
  if (e.hp < e.maxHp) {
    ctx.fillStyle = '#00000066'; ctx.fillRect(-7, -18 * big, 14, 2);
    ctx.fillStyle = '#c05a5a'; ctx.fillRect(-7, -18 * big, 14 * Math.max(0, e.hp / e.maxHp), 2);
  }
  ctx.restore();
}

function dayPlace(m, i, t) {
  if (!dayPos.has(m.id)) dayPos.set(m.id, { x: 60 + ((i * 23) % 80), y: 150 + ((i * 17) % 30), tx: 0, ty: 0, next: 0 });
  const p = dayPos.get(m.id);
  if (t > p.next) { p.tx = 55 + Math.random() * 85; p.ty = 140 + Math.random() * 42; p.next = t + 2500 + Math.random() * 3500; }
  const sp = m.hungry ? 0.004 : 0.01;
  p.left = p.tx < p.x;
  p.x = lerp(p.x, p.tx, sp); p.y = lerp(p.y, p.ty, sp);
  return p;
}

let last = performance.now();
function frame(t) {
  const dt = t - last; last = t;
  if (g.phase === 'night') G.advance(g, dt);
  if (g.phase !== shownPhase) render();
  ctx.clearRect(0, 0, W, H);
  drawBackground(t);
  drawHouse();
  drawField(t);
  drawFence();
  const list = [];
  G.alive(g).forEach((m, i) => {
    if (g.phase === 'night') list.push({ y: m.y, draw: () => drawCreature(m, m.x, m.y, t, m.left !== false) });
    else { const p = dayPlace(m, i, t); list.push({ y: p.y, draw: () => drawCreature(m, p.x, p.y, t, p.left) }); }
  });
  if (g.wild && (g.phase === 'day' || g.phase === 'dinner')) {
    const w = { type: g.wild.type, hungry: 0, down: false };
    const x = 200 + Math.sin(t / 1800) * 10;
    list.push({ y: 160, draw: () => { ctx.globalAlpha = 0.85; drawCreature(w, x, 160, t, true); ctx.globalAlpha = 1; } });
  }
  for (const e of g.monsters) if (e.alive) list.push({ y: e.y, draw: () => drawMonster(e, t) });
  list.sort((a, b) => a.y - b.y).forEach((o) => o.draw());
  if (g.phase === 'night') {
    ctx.fillStyle = '#0a0f2033'; ctx.fillRect(0, 0, W, H);
  }
  // 떠오르는 글자
  fx = fx.filter((f) => t - f.t0 < 1400);
  ctx.textAlign = 'center';
  ctx.font = 'bold 10px system-ui,sans-serif';
  for (const f of fx) {
    const k = (t - f.t0) / 1400;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - k * 18);
  }
  ctx.globalAlpha = 1;
  // 밤 동안 조작판 체력 표시 갱신 (가볍게)
  if (g.phase === 'night' && Math.floor(t / 250) !== Math.floor((t - dt) / 250)) {
    renderTeam();
    $('#fence i').style.width = `${(g.fence / FENCE_MAX) * 100}%`;
    $('#fenceLabel').textContent = `울타리 ${g.fence}/${FENCE_MAX}`;
    $('#food').textContent = `🍖 ${g.food}`;
  }
  requestAnimationFrame(frame);
}

render();
requestAnimationFrame(frame);
window.days = { get state() { return g; }, G };
