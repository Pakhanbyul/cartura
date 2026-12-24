// 7일 버티기 — 화면. 말은 적게, 장면과 상태로 전한다.
import * as G from './game.js';
import { DAYS, FENCE_MAX, ANIMALS, W, FENCE_X, GROUND_Y, FARM } from './config.js';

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
      goTo('field');
      if (r.food) pop(`+${r.food} 🍖`, DAY.field.x + DAY.field.w / 2, DAY.field.y - 6, '#f2d48a');
      else if (r.planted || r.watered) pop(r.planted ? '🌱' : '💧', DAY.field.x + DAY.field.w / 2, DAY.field.y - 6);
    }
  } else if (a === 'fish') {
    const f = G.fish(g);
    if (f) { goTo('pond'); pop(f.food ? `${f.id === 'gold' ? '✨' : ''}+${f.food} 🐟` : '…', DAY.pond.x, DAY.pond.y - 14, f.id === 'gold' ? '#ffd76a' : '#cfe3ef'); }
  } else if (a === 'repair') {
    if (G.repair(g)) { goTo('fence'); pop('+40 🪵', DAY.fence.x, DAY.fence.y0 + 10); }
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

// ── 장면 ──
// 낮과 밤은 다른 화면이다. 낮은 마당을 가까이서(캐릭터 중심), 밤은 울타리 앞 전투 화면.
const VW = 360, VH = 220; // 캔버스 크기
const S = 3; // 낮 캐릭터 배율
const DAY = {
  house: { x: 0, y: 34 },
  field: { x: 70, y: 64, w: 136, h: 30 },
  fence: { x: 226, y0: 40, y1: 128 },
  pond: { x: 300, y: 88 },
  yard: { x0: 40, x1: 210, y0: 150, y1: 206 },
};
const spot = { field: { x: 140, y: 124 }, pond: { x: 262, y: 128 }, fence: { x: 212, y: 132 } };
// 밤 전투 화면: 게임 좌표(울타리 앞 ~ 숲)를 캔버스에 펼친다
const NX0 = FENCE_X - 24, NX1 = W + 16, NY0 = GROUND_Y[0] - 8, NY1 = GROUND_Y[1] + 4;
const nx = (x) => ((x - NX0) / (NX1 - NX0)) * VW;
const ny = (y) => 92 + ((y - NY0) / (NY1 - NY0)) * 118;

const lerp = (a, b, t) => a + (b - a) * t;
let fade = { from: '', t0: 0 };
let view = '';
const viewOf = () => (g.phase === 'night' ? 'night' : 'day');

function palette() {
  if (g.phase === 'dinner') return { top: '#3b2f4a', hor: '#d08a5c', ground: '#4a5636', ground2: '#3d4a2d', tint: '#ff9a5a18' };
  if (g.phase === 'dawn') return { top: '#2f3756', hor: '#a596b0', ground: '#3d4f3c', ground2: '#344433', tint: '#8fa0ff12' };
  if (g.phase === 'over') return { top: '#1a1a1f', hor: '#2a2a30', ground: '#262a24', ground2: '#20231f', tint: '#00000040' };
  return { top: '#86aac0', hor: '#d4e2dc', ground: '#5d7d4c', ground2: '#527044', tint: '' };
}

// ── 낮 화면 ──
function drawDay(t) {
  const P = palette();
  const sky = ctx.createLinearGradient(0, 0, 0, 40);
  sky.addColorStop(0, P.top); sky.addColorStop(1, P.hor);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, 40);
  // 먼 언덕 (배경은 얇게)
  ctx.fillStyle = g.phase === 'dinner' ? '#5a4a52' : '#7d9a86';
  ctx.beginPath(); ctx.moveTo(0, 40);
  for (let x = 0; x <= VW; x += 20) ctx.lineTo(x, 34 - Math.sin(x / 40) * 4);
  ctx.lineTo(VW, 40); ctx.fill();
  ctx.fillStyle = P.ground; ctx.fillRect(0, 40, VW, VH - 40);
  ctx.fillStyle = P.ground2;
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % VW, 44 + ((i * 53) % 170), 3, 1);
  // 집 (왼쪽 끝, 일부만)
  const hx = DAY.house.x, hy = DAY.house.y;
  ctx.fillStyle = '#5b4636'; ctx.fillRect(hx, hy + 18, 52, 50);
  ctx.fillStyle = '#7a4b3a';
  ctx.beginPath(); ctx.moveTo(hx - 6, hy + 20); ctx.lineTo(hx + 26, hy - 4); ctx.lineTo(hx + 60, hy + 20); ctx.fill();
  ctx.fillStyle = '#2c241e'; ctx.fillRect(hx + 30, hy + 40, 14, 28);
  ctx.fillStyle = g.phase === 'dinner' ? '#f0c060' : '#a8bcc6'; ctx.fillRect(hx + 8, hy + 30, 12, 10);
  // 음식 더미
  for (let i = 0; i < Math.min(g.food, 12); i++) {
    ctx.fillStyle = i % 2 ? '#d1a35a' : '#c47b4a';
    ctx.fillRect(hx + 4 + (i % 6) * 5, hy + 74 - Math.floor(i / 6) * 4, 4, 4);
  }
  // 밭
  const f = DAY.field, pw = f.w / FARM.plots;
  g.plots.forEach((p, i) => {
    const x = f.x + i * pw + 2, y = f.y;
    ctx.fillStyle = p.wateredToday ? '#3a2c1f' : '#5a4430'; ctx.fillRect(x, y, pw - 4, f.h);
    ctx.fillStyle = '#00000022'; for (let k = 0; k < 3; k++) ctx.fillRect(x + 2, y + 6 + k * 9, pw - 8, 1);
    const cx = x + (pw - 4) / 2;
    if (p.state === 'growing') {
      const h = 6 + p.water * 5;
      ctx.fillStyle = '#7fbf5a'; ctx.fillRect(cx - 1, y + f.h - 6 - h, 3, h);
      ctx.fillRect(cx - 6, y + f.h - 4 - h, 5, 3); ctx.fillRect(cx + 2, y + f.h - 8 - h, 5, 3);
    } else if (p.state === 'ripe') {
      const sw = Math.sin(t / 500 + i) * 1.2;
      ctx.fillStyle = '#7fbf5a'; ctx.fillRect(cx - 1, y + 6, 3, f.h - 10);
      ctx.fillRect(cx - 7, y + 14, 6, 3); ctx.fillRect(cx + 2, y + 10, 6, 3);
      ctx.fillStyle = '#e8b04a'; ctx.beginPath(); ctx.arc(cx + sw, y + 6, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#f6d47a'; ctx.fillRect(cx - 2 + sw, y + 3, 2, 2);
    }
  });
  // 울타리 (오른쪽, 바깥은 연못과 숲)
  const a = g.fence / FENCE_MAX;
  for (let y = DAY.fence.y0; y < DAY.fence.y1; y += 12) {
    const broken = a < 0.35 && Math.floor(y / 12) % 3 === 1;
    if (a <= 0 && Math.floor(y / 12) % 2) continue;
    ctx.fillStyle = a > 0 ? '#8a6a44' : '#4a3a2a';
    ctx.fillRect(DAY.fence.x - 2, y + (broken ? 6 : 0), 5, broken ? 5 : 11);
  }
  if (a > 0) { ctx.fillStyle = '#a07a4c'; ctx.fillRect(DAY.fence.x - 3, DAY.fence.y0 + 16, 7, 3); ctx.fillRect(DAY.fence.x - 3, DAY.fence.y0 + 60, 7, 3); }
  // 연못
  ctx.fillStyle = g.phase === 'dinner' ? '#6a6a8a' : '#5f8aa3';
  ctx.beginPath(); ctx.ellipse(DAY.pond.x, DAY.pond.y, 52, 16, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff33'; ctx.fillRect(DAY.pond.x - 20 + Math.sin(t / 900) * 8, DAY.pond.y - 2, 16, 1);
  ctx.fillRect(DAY.pond.x + 8 + Math.sin(t / 1200) * 6, DAY.pond.y + 5, 10, 1);
  // 숲 가장자리
  ctx.fillStyle = '#3e5a46';
  for (let i = 0; i < 6; i++) { const x = 250 + i * 22; ctx.beginPath(); ctx.moveTo(x - 12, 52); ctx.lineTo(x, 22 + (i % 3) * 4); ctx.lineTo(x + 12, 52); ctx.fill(); }

  // 캐릭터 (크게, 앞쪽)
  const list = [];
  G.alive(g).forEach((m, i) => { const p = dayPlace(m, i, t); list.push({ y: p.y, draw: () => drawUnit(m, p.x, p.y, t, p.left, S, true) }); });
  if (g.wild && (g.phase === 'day' || g.phase === 'dinner')) {
    const w = { type: g.wild.type, hungry: 0, down: false, name: `${g.wild.name}?`, alive: true, wild: true };
    const x = 300 + Math.sin(t / 1800) * 12;
    list.push({ y: 160, draw: () => { ctx.globalAlpha = 0.9; drawUnit(w, x, 168, t, true, S, true); ctx.globalAlpha = 1; } });
  }
  list.sort((p, q) => p.y - q.y).forEach((o) => o.draw());
  if (P.tint) { ctx.fillStyle = P.tint; ctx.fillRect(0, 0, VW, VH); }
}

// ── 밤 전투 화면 ──
function drawNight(t) {
  const sky = ctx.createLinearGradient(0, 0, 0, 70);
  sky.addColorStop(0, '#080c18'); sky.addColorStop(1, '#141c33');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, 70);
  ctx.fillStyle = '#e9e2d0';
  for (let i = 0; i < 30; i++) { ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t / 700 + i); ctx.fillRect((i * 137) % VW, (i * 41) % 60, 1, 1); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#efe6c8'; ctx.beginPath(); ctx.arc(306, 22, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#0c1222'; ctx.beginPath(); ctx.arc(311, 18, 10, 0, 7); ctx.fill();
  // 검은 숲 (적이 나오는 곳)
  ctx.fillStyle = '#0a1310';
  for (let i = 0; i < 14; i++) { const x = i * 28 + 6; ctx.beginPath(); ctx.moveTo(x - 18, 92); ctx.lineTo(x, 46 + ((i * 13) % 18)); ctx.lineTo(x + 18, 92); ctx.fill(); }
  ctx.fillStyle = '#151f1b'; ctx.fillRect(0, 88, VW, VH - 88);
  // 땅의 결
  ctx.fillStyle = '#1c2a24';
  for (let i = 0; i < 50; i++) ctx.fillRect((i * 89) % VW, 94 + ((i * 37) % 120), 4, 1);
  // 숲 속 붉은 눈 (아직 나오지 않은 그림자)
  if (g.spawns.length) {
    ctx.fillStyle = '#e05a5a';
    for (let i = 0; i < Math.min(g.spawns.length, 5); i++) {
      if (Math.sin(t / 400 + i * 2) < 0.2) continue;
      const x = VW - 30 + (i % 2) * 14, y = 70 + i * 6;
      ctx.fillRect(x, y, 2, 1); ctx.fillRect(x + 4, y, 2, 1);
    }
  }
  // 울타리 (왼쪽 앞, 크게) + 횃불
  const a = g.fence / FENCE_MAX, fx0 = nx(FENCE_X);
  for (let y = 88; y < VH; y += 14) {
    const broken = a < 0.35 && Math.floor(y / 14) % 3 === 1;
    if (a <= 0 && Math.floor(y / 14) % 2) continue;
    ctx.fillStyle = a > 0 ? '#5e4a32' : '#2e261c';
    ctx.fillRect(fx0 - 3, y + (broken ? 7 : 0), 7, broken ? 6 : 13);
  }
  if (a > 0) { ctx.fillStyle = '#6e5638'; ctx.fillRect(fx0 - 5, 104, 11, 3); ctx.fillRect(fx0 - 5, 160, 11, 3); }
  for (const ty of [96, 186]) {
    const fl = 1 + Math.sin(t / 90 + ty) * 0.3;
    const glow = ctx.createRadialGradient(fx0, ty, 1, fx0, ty, 40);
    glow.addColorStop(0, '#f0a04a55'); glow.addColorStop(1, '#f0a04a00');
    ctx.fillStyle = glow; ctx.fillRect(fx0 - 40, ty - 40, 80, 80);
    ctx.fillStyle = '#4a3a2a'; ctx.fillRect(fx0 + 6, ty - 2, 2, 10);
    ctx.fillStyle = '#f6c060'; ctx.fillRect(fx0 + 5, ty - 4 * fl, 4, 4 * fl);
  }
  // 싸움 (깊이 순서)
  const list = [];
  for (const m of G.alive(g)) list.push({ y: m.y, draw: () => drawUnit(m, nx(m.x), ny(m.y), t, m.left !== false, S * 0.9, false) });
  for (const e of g.monsters) if (e.alive && e.x > NX0 - 4) list.push({ y: e.y, draw: () => drawMonster(e, nx(e.x), ny(e.y), t, S * 0.9) });
  list.sort((p, q) => p.y - q.y).forEach((o) => o.draw());
  // 울타리를 넘어간 그림자: 왼쪽 가장자리 경고
  const inside = g.monsters.filter((e) => e.alive && e.state !== 'flee' && e.x <= NX0 - 4).length;
  if (inside) {
    ctx.fillStyle = `rgba(224,90,90,${0.35 + 0.25 * Math.sin(t / 150)})`;
    ctx.fillRect(0, 88, 6, VH - 88);
    ctx.font = 'bold 11px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#f0a0a0';
    ctx.fillText(`집 쪽으로 ${inside}`, 10, 102);
  }
  ctx.fillStyle = '#05081455'; ctx.fillRect(0, 0, VW, VH);
}

// 캐릭터 한 명: 배율 sc로 그린다. label이면 머리 위에 이름·배고픔
function drawUnit(m, x, y, t, left, sc, label) {
  const hungry = m.hungry > 0;
  const bob = m.down ? 0 : Math.sin(t / (hungry ? 520 : 260) + x) * (hungry ? 0.4 : 0.8);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = '#00000040'; ctx.beginPath(); ctx.ellipse(0, 1, 9 * sc, 2.4 * sc, 0, 0, 7); ctx.fill();
  ctx.translate(0, (bob + (hungry ? 1 : 0)) * sc);
  ctx.scale(sc * (left ? -1 : 1), sc);
  if (m.down) { ctx.rotate(Math.PI / 2); ctx.translate(-6, -4); ctx.globalAlpha *= 0.6; }
  drawBody(m.type);
  if (hungry && !m.down) { ctx.globalAlpha = 0.32; ctx.fillStyle = '#4a4f66'; ctx.fillRect(-14, -19, 28, 19); }
  ctx.restore();
  // 공격 순간 작은 번쩍임
  if (m.attackAt && g.phase === 'night' && g.clock - m.attackAt < 120) {
    ctx.fillStyle = '#fff6d0'; ctx.fillRect(x + (left ? -14 : 10) * sc / 2, y - 10 * sc, 3, 3);
  }
  if (!label) {
    if (m.base && m.hp < m.base.hp && !m.down) {
      const w = 12 * sc;
      ctx.fillStyle = '#00000088'; ctx.fillRect(x - w / 2, y - 21 * sc, w, 3);
      ctx.fillStyle = '#8fbf7a'; ctx.fillRect(x - w / 2, y - 21 * sc, w * Math.max(0, m.hp / m.base.hp), 3);
    }
    return;
  }
  ctx.font = 'bold 11px system-ui,sans-serif'; ctx.textAlign = 'center';
  const tag = m.wild ? '' : m.hungry === 0 ? '' : G.atRisk(m) ? ' 💀' : ' 😟';
  const ty = y - (m.type === 'player' ? 20 : 16) * sc;
  ctx.lineWidth = 3; ctx.strokeStyle = '#14161ccc';
  ctx.strokeText(`${m.name}${tag}`, x, ty);
  ctx.fillStyle = m.wild ? '#e9e2d0bb' : G.atRisk(m) && m.hungry ? '#f0a0a0' : '#f3ecd8';
  ctx.fillText(`${m.name}${tag}`, x, ty);
}

function drawBody(type) {
  if (type === 'player') {
    ctx.fillStyle = '#6b5a44'; ctx.fillRect(-3, -10, 6, 9);
    ctx.fillStyle = '#4a3f32'; ctx.fillRect(-3, -2, 2, 2); ctx.fillRect(1, -2, 2, 2);
    ctx.fillStyle = '#e8c9a0'; ctx.fillRect(-2, -15, 5, 5);
    ctx.fillStyle = '#222'; ctx.fillRect(1, -13, 1, 1);
    ctx.fillStyle = '#d8b860'; ctx.fillRect(-5, -16, 11, 2); ctx.fillRect(-2, -18, 5, 2);
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(3, -9, 1, 7);
    return;
  }
  const c = ANIMALS[type].color;
  ctx.fillStyle = c;
  if (type === 'owl') {
    ctx.beginPath(); ctx.ellipse(0, -6, 5, 6, 0, 0, 7); ctx.fill();
    ctx.fillRect(-5, -13, 2, 3); ctx.fillRect(3, -13, 2, 3);
    ctx.fillStyle = '#f5e9c0'; ctx.fillRect(-3, -9, 2, 2); ctx.fillRect(1, -9, 2, 2);
    ctx.fillStyle = '#222'; ctx.fillRect(-2, -8, 1, 1); ctx.fillRect(2, -8, 1, 1);
    ctx.fillStyle = '#e0a040'; ctx.fillRect(0, -7, 1, 2);
    return;
  }
  const big = type === 'boar' ? 1.2 : 1;
  ctx.beginPath(); ctx.ellipse(0, -5, 7 * big, 4.2 * big, 0, 0, 7); ctx.fill();
  ctx.fillRect(-5 * big, -2, 2, 3); ctx.fillRect(3 * big, -2, 2, 3);
  ctx.beginPath(); ctx.arc(7 * big, -8, 3.4 * big, 0, 7); ctx.fill();
  if (type !== 'boar') { ctx.fillRect(6 * big, -13, 2, 3); ctx.fillRect(9 * big - 1, -13, 2, 3); }
  else { ctx.fillRect(5, -12, 2, 2); }
  ctx.fillStyle = '#222'; ctx.fillRect(8 * big, -9, 1, 1);
  if (type === 'boar') { ctx.fillStyle = '#f2ecd8'; ctx.fillRect(9 * big, -6, 2, 1); }
  if (type === 'fox') { ctx.fillStyle = c; ctx.fillRect(-11, -7, 5, 3); ctx.fillStyle = '#f5efe0'; ctx.fillRect(-12, -7, 2, 3); }
  if (type === 'wolf') { ctx.fillStyle = c; ctx.fillRect(-11, -8, 5, 2); }
}

function drawMonster(e, x, y, t, sc) {
  const big = e.type === 'brute' ? 1.5 : 1;
  const wob = Math.sin(t / 160 + e.id) * 1.2;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(sc, sc);
  ctx.globalAlpha = e.state === 'flee' ? 0.45 : 0.92;
  ctx.fillStyle = '#00000050'; ctx.beginPath(); ctx.ellipse(0, 1, 7 * big, 2 * big, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#2a1d3a';
  ctx.beginPath(); ctx.ellipse(0, -7 * big, (6 + wob * 0.3) * big, (8 + wob * 0.4) * big, 0, 0, 7); ctx.fill();
  ctx.fillRect(-6 * big, -3 * big, 3, 3 * big); ctx.fillRect(3 * big, -3 * big, 3, 3 * big);
  ctx.fillStyle = '#e05a5a';
  ctx.fillRect(-4 * big, -10 * big, 2, 2); ctx.fillRect(0, -10 * big, 2, 2);
  ctx.restore();
  if (e.hp < e.maxHp) {
    const w = 12 * sc;
    ctx.fillStyle = '#00000088'; ctx.fillRect(x - w / 2, y - 18 * big * sc, w, 3);
    ctx.fillStyle = '#c05a5a'; ctx.fillRect(x - w / 2, y - 18 * big * sc, w * Math.max(0, e.hp / e.maxHp), 3);
  }
}

// 낮: 마당 앞쪽에서 어슬렁거린다. 일을 하면 '나'가 그 자리로 간다.
let errand = null; // { where, until }
function goTo(where) { errand = { where, until: performance.now() + 2600 }; }
function dayPlace(m, i, t) {
  const Y = DAY.yard;
  // 한 명씩 자기 자리(구역)에서만 움직여 겹치지 않게 한다
  const n = G.alive(g).length;
  const zw = (Y.x1 - Y.x0) / n, zx = Y.x0 + i * zw;
  const zy = Y.y0 + (i % 2) * 14;
  if (!dayPos.has(m.id)) dayPos.set(m.id, { x: zx + zw / 2, y: zy + 10, tx: zx + zw / 2, ty: zy + 10, next: 0 });
  const p = dayPos.get(m.id);
  if (m.isPlayer && errand && t < errand.until) { p.tx = spot[errand.where].x; p.ty = spot[errand.where].y; }
  else if (t > p.next || p.tx < zx - 4 || p.tx > zx + zw + 4) { p.tx = zx + 12 + Math.random() * Math.max(1, zw - 24); p.ty = zy + Math.random() * 26; p.next = t + 2500 + Math.random() * 3500; }
  const sp = m.isPlayer && errand && t < errand.until ? 0.06 : m.hungry ? 0.004 : 0.01;
  if (Math.abs(p.tx - p.x) > 1) p.left = p.tx < p.x;
  p.x = lerp(p.x, p.tx, sp); p.y = lerp(p.y, p.ty, sp);
  return p;
}

let last = performance.now();
function frame(t) {
  const dt = t - last; last = t;
  if (g.phase === 'night') G.advance(g, dt);
  if (g.phase !== shownPhase) render();
  const v = viewOf();
  if (v !== view) { fade = { t0: t }; view = v; }
  ctx.clearRect(0, 0, VW, VH);
  if (v === 'night') drawNight(t); else drawDay(t);
  // 떠오르는 글자
  fx = fx.filter((f) => t - f.t0 < 1400);
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px system-ui,sans-serif';
  for (const f of fx) {
    const k = (t - f.t0) / 1400;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - k * 18);
  }
  ctx.globalAlpha = 1;
  // 화면 전환: 검게 닫혔다 열린다
  const k = (t - fade.t0) / 700;
  if (k < 1) { ctx.fillStyle = `rgba(8,10,16,${1 - k})`; ctx.fillRect(0, 0, VW, VH); }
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
