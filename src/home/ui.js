// 2차 시제품: 숲가의 라쿤 — 화면 (가로 16:9, PC 기준)
import * as G from './game.js';
import { DAYS, DAY_START, DAY_END, STAMINA, ITEMS, DISHES, JOBS, ANIMALS, TEMPS, isCold, TILES, TILE_W, LANE, FENCE_MAX, FIRE } from './config.js';

const $ = (q) => document.querySelector(q);
const cv = $('#scene');
const ctx = cv.getContext('2d');
const VW = 640, VH = 360;
const qs = new URLSearchParams(location.search);
let seed = Number(qs.get('seed')) || (Date.now() % 100000);
let g = G.createGame({ seed });
let cookOpen = false;
let fx = [];
let shown = '';
let lastWork = 0;
let actors = new Map(); // 낮 동안 화면 속 위치 { x, y, tx, ty, next, left, busyUntil, icon }

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hh = (h) => `${String(Math.floor(h)).padStart(2, '0')}:00`;
const itemName = (c) => (c.startsWith('dish:') ? `${DISHES[c.slice(5)].icon} ${DISHES[c.slice(5)].name}` : `${ITEMS[c].icon} ${ITEMS[c].name}`);
const hunger = (m) => (m.hungry === 0 ? '배부름' : G.atRisk(m) ? `${m.hungry}일 굶음 · 위험` : `${m.hungry}일 굶음`);

// ── 조작판 ──
function render() {
  $('#day').textContent = g.phase === 'won' ? `${DAYS}일을 버텼다` : `${g.day}일째`;
  const phaseName = { day: '', dinner: '저녁', night: '밤', dawn: '새벽', over: '', won: '' }[g.phase];
  $('#clock').textContent = g.phase === 'day' ? `${hh(g.hour)} · 오늘 밤 ${TEMPS[g.day - 1]}` : `${phaseName}${g.phase === 'night' || g.phase === 'dinner' ? ` · ${TEMPS[g.day - 1]}` : ''}`;
  $('#stam .bar i').style.width = `${Math.min(100, (g.stamina / STAMINA) * 100)}%`;
  $('#stamN').textContent = `${g.stamina}`;
  const inv = Object.entries(ITEMS).map(([k, it]) => `<span title="${it.name}">${it.icon} ${g.inv[k]}</span>`);
  const dishes = Object.entries(DISHES).filter(([k]) => g.dishes[k]).map(([k, d]) => `<span class="dish" title="${d.name}: ${d.desc}">${d.icon} ${g.dishes[k]}</span>`);
  const fire = G.hasFire(g) ? [`<span title="모닥불 연료 (밤마다 ${FIRE.perNight})">🔥 ${g.fuel}</span>`] : [];
  $('#inv').innerHTML = [...inv, ...fire, `<span title="울타리">🧱 ${g.fence}</span>`, ...dishes].join('');
  renderTeam();
  $('#panel').innerHTML = { day: dayHtml, dinner: dinnerHtml, night: nightHtml, dawn: dawnHtml, over: endHtml, won: endHtml }[g.phase]();
  shown = g.phase + g.day;
}

function renderTeam() {
  $('#team').innerHTML = g.members.filter((m) => m.alive).map((m) => {
    const tags = [ANIMALS[m.type]?.cold ? '🥶추위에 약함' : '', m.chilled ? '❄️떨고 있음' : '', Object.keys(m.buff).length ? '✨요리 효과' : ''].filter(Boolean).join(' ');
    return `<div class="mem${m.hungry && G.atRisk(m) ? ' risk' : ''}"><span class="n">${esc(m.name)}</span><span class="k">${esc(m.kind)}</span>
      <div class="s">${hunger(m)}${tags ? ` · ${tags}` : ''}</div><div class="bar"><i style="width:${(Math.max(0, m.hp) / G.maxHp(m)) * 100}%"></i></div></div>`;
  }).join('') + (g.lost.length ? `<p class="dim" style="font-size:12px">잃은 식구: ${g.lost.map((l) => `${esc(l.name)}(${l.cause})`).join(', ')}</p>` : '');
  $('#wilds').innerHTML = g.wilds.map((w) => {
    const goal = w.how === 'rescue' ? `돌보기 ${w.progress}/${w.days} · 먹이고 따뜻하게 재우기` : w.progress ? `${DISHES[w.dish].name} ${w.progress}/${w.times}` : '좋아하는 것을 찾아보자';
    return `<div class="wild"><b>${esc(w.name)}?</b> <span class="dim">${ANIMALS[w.type].kind}${w.how === 'rescue' ? ' · 다침' : ''} · ${w.daysLeft}일 더 머묾</span><br>${esc(w.hint)}<br><span class="dim">${goal}</span></div>`;
  }).join('');
}

function jobBtn(k) {
  const j = G.jobCost(g, k);
  const why = G.canDo(g, k, k === 'cook' ? Object.keys(DISHES).find((d) => !G.canDo(g, 'cook', d)) : undefined);
  const cost = `${j.hours}시간 · 기력 ${j.stamina > 0 ? j.stamina : `+${-j.stamina}`}${j.wood ? ` · 목재 ${j.wood}` : ''}`;
  const dis = k === 'cook' ? (why && why !== '무엇을 만들지 고르자' ? 'disabled' : '') : (why ? 'disabled' : '');
  return `<button class="job" data-job="${k}" ${dis} title="${esc(why ?? '')}"><span class="ic">${j.icon}</span><b>${j.name}</b><small>${why && dis ? esc(why) : cost}</small></button>`;
}

function dayHtml() {
  const order = ['fish', 'forage', 'farm', 'hunt', 'cook', 'chop', 'till', 'den', 'fire', 'fuel', 'fence', 'rest'];
  const cook = cookOpen ? `<div class="dishes">${Object.entries(DISHES).map(([k, d]) => {
    const why = G.canDo(g, 'cook', k);
    return `<button class="dishbtn" data-dish="${k}" ${why ? 'disabled' : ''}>${d.icon} <b>${d.name}</b><small>${Object.entries(d.need).map(([i, n]) => `${ITEMS[i].icon}${n}`).join(' ')} · ${d.desc}</small></button>`;
  }).join('')}</div>` : '';
  return `<h3>할 일 — ${hh(g.hour)}, 해 지기까지 ${DAY_END - g.hour}시간</h3>
    <div class="jobs">${order.map(jobBtn).join('')}</div>${cook}
    <button class="quiet" data-a="end">일을 마치고 저녁으로</button>
    <div class="log">${g.log.slice(-5).map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
}

function dinnerHtml() {
  const opts = G.options(g);
  const sel = (id) => {
    const cur = g.plan[id];
    const list = [...new Set([...(cur ? [cur] : []), ...opts])];
    return `<select data-feed="${id}"><option value="">먹이지 않음</option>${list.map((c) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${itemName(c)}${c.startsWith('dish:') ? ` — ${DISHES[c.slice(5)].desc}` : ''}</option>`).join('')}</select>`;
  };
  const pv = G.dinnerPreview(g);
  const cards = G.alive(g).map((m) => {
    const p = G.portions(m);
    const warn = !g.plan[m.id] && G.atRisk(m) ? `<small class="warn">${m.isPlayer ? '오늘 굶으면 쓰러진다' : '오늘 굶으면 죽는다'}</small>` : '';
    return `<div class="fd"><span class="n">${esc(m.name)}</span> <span class="dim">${esc(m.kind)} · ${hunger(m)}${p > 1 ? ` · 재료 ${p}인분` : ''}</span>${sel(m.id)}${warn}</div>`;
  });
  for (const w of g.wilds) {
    const note = w.how === 'rescue' ? '다친 몸. 먹이지 않으면 떠난다.' : '좋아하는 것을 주면 마음을 연다. 다른 것은 먹기만 한다.';
    cards.push(`<div class="fd w"><span class="n">${esc(w.name)}?</span> <span class="dim">야생 ${ANIMALS[w.type].kind}</span>${sel(w.id)}<small>${note}</small></div>`);
  }
  const cold = isCold(g.day);
  const weak = G.alive(g).filter((m) => ANIMALS[m.type]?.cold).length + g.wilds.filter((w) => w.how === 'rescue').length;
  const warmSlots = G.dens(g) * 2 + (G.hasFire(g) && g.fuel >= FIRE.perNight ? FIRE.warmSlots : 0);
  const coldNote = cold && weak ? `<p class="${weak > warmSlots ? 'warnbox' : 'dim'}">오늘 밤은 ${TEMPS[g.day - 1]}. 추위에 약한 식구 ${weak} · 따뜻한 자리 ${warmSlots} (동물 집 2칸씩, 모닥불 곁 ${FIRE.warmSlots}칸 — 연료 ${FIRE.perNight} 필요)${weak > warmSlots ? ' — 스튜를 먹이면 견딜 수 있다' : ''}</p>` : '';
  const warn = pv.gameOver ? '이대로면 라쿤이 쓰러진다. 게임이 끝난다.' : pv.dies.length ? `이대로면 ${pv.dies.join(', ')}를 잃는다.` : '';
  return `<h3>저녁 — 누구에게 무엇을 줄까</h3><div class="feed">${cards.join('')}</div>${coldNote}${warn ? `<p class="warnbox">${warn}</p>` : ''}
    <button class="main" data-a="dinner">밤을 맞는다</button>`;
}

const nightHtml = () => `<h3>밤</h3><p class="dim">숲 끝에서 그림자들이 다가온다. 식구들이 울타리 앞을 지킨다.</p>`;
const dawnHtml = () => `<h3>새벽</h3><div class="summary">${g.night.summary.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
  <button class="main" data-a="next">${g.day >= DAYS ? '마지막 아침' : '아침을 맞는다'}</button>`;
function endHtml() {
  const left = G.alive(g).filter((m) => !m.isPlayer).map((m) => `${m.name}(${m.kind})`);
  return `<h3>${g.phase === 'won' ? `${DAYS}일을 버텼다` : `${g.day}일째에 쓰러졌다`}</h3>
    <p>${left.length ? `곁에 남은 식구: ${esc(left.join(', '))}` : '곁에 남은 식구가 없다.'}</p>
    ${g.lost.length ? `<p class="dim">잃은 식구: ${esc(g.lost.map((l) => `${l.name}(${l.kind}, ${l.day}일째 ${l.cause})`).join(' · '))}</p>` : ''}
    <p class="dim">넓힌 땅 ${G.cleared(g)}칸 · 밭 ${G.fields(g).length}칸 · 동물 집 ${G.dens(g)}채</p>
    <button class="main" data-a="again">새로 시작</button> <button class="quiet" data-a="same">같은 시드로 (${g.seed})</button>`;
}

// ── 입력 ──
$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.job) {
    if (b.dataset.job === 'cook') { cookOpen = !cookOpen; render(); return; }
    doWork(b.dataset.job);
  } else if (b.dataset.dish) { doWork('cook', b.dataset.dish); cookOpen = false; }
  else if (b.dataset.a === 'end') G.endDay(g);
  else if (b.dataset.a === 'dinner') G.confirmDinner(g);
  else if (b.dataset.a === 'next') { G.nextDay(g); actors = new Map(); }
  else if (b.dataset.a === 'again' || b.dataset.a === 'same') {
    if (b.dataset.a === 'again') seed = (seed * 7 + 13) % 100000 || 1;
    g = G.createGame({ seed }); actors = new Map(); fx = [];
  }
  render();
});
$('#panel').addEventListener('change', (e) => {
  const s = e.target.closest('select[data-feed]');
  if (!s) return;
  G.setPlan(g, s.dataset.feed, s.value || null);
  render();
});

function doWork(job, arg) {
  const r = G.work(g, job, arg);
  if (!r) return;
  const a = actors.get('player');
  if (a) {
    a.tx = r.at * TILE_W + TILE_W / 2; a.ty = 20; a.busyUntil = performance.now() + 1600; a.icon = JOBS[job].icon;
  }
  const text = Object.entries(r.got).map(([k, n]) => `+${n}${ITEMS[k].icon}`).join(' ') || (r.dish ? `${DISHES[r.dish].icon}` : r.hurt ? '아야!' : job === 'fish' ? '…' : '');
  if (text) fx.push({ text, wx: r.at * TILE_W + TILE_W / 2, y: 190, t0: performance.now() + 500 });
  lastWork = performance.now();
}

// ── 장면 ──
const groundY = (y) => 262 + y * 1.7; // 깊이 → 화면 y (발밑)
let camX = 0;

const KEYS = [ // 시각별 하늘 [위, 지평선, 땅]
  [6, '#c99aa0', '#f2cfae', '#5a6e48'], [9, '#7fa8cc', '#cfe0e6', '#5f7d4a'], [15, '#7fa8cc', '#d8e4e0', '#5f7d4a'],
  [18, '#c9805f', '#f0b070', '#56653f'], [20, '#3b2f50', '#b8705a', '#3e4a32'],
];
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
function skyAt(hour) {
  if (g.phase === 'night') return ['#070b18', '#121a30', '#141d1a'];
  if (g.phase === 'dawn') return ['#2a3150', '#9a8fb0', '#3a4a3a'];
  if (g.phase === 'over') return ['#18181c', '#26262c', '#1f221e'];
  const h = g.phase === 'dinner' ? 20 : hour;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [h0, ...c0] = KEYS[i], [h1, ...c1] = KEYS[i + 1];
    if (h <= h1) { const t = Math.max(0, (h - h0) / (h1 - h0)); return c0.map((c, k) => mix(c, c1[k], t)); }
  }
  return KEYS.at(-1).slice(1);
}

function drawWorld(t) {
  const [top, hor, ground] = skyAt(g.hour);
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, top); sky.addColorStop(1, hor);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, 215);
  const night = g.phase === 'night' || g.phase === 'dawn';
  if (night) {
    ctx.fillStyle = '#ece4d0';
    for (let i = 0; i < 40; i++) { ctx.globalAlpha = 0.25 + 0.3 * Math.sin(t / 800 + i); ctx.fillRect((i * 157) % VW, (i * 37) % 150, 1, 1); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#efe6c8'; ctx.beginPath(); ctx.arc(540, 50, 16, 0, 7); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.arc(548, 44, 15, 0, 7); ctx.fill();
  } else if (g.phase === 'day') {
    const k = (g.hour - DAY_START) / (DAY_END - DAY_START);
    ctx.fillStyle = '#fff2cc'; ctx.beginPath(); ctx.arc(60 + k * 520, 120 - Math.sin(k * Math.PI) * 90, 14, 0, 7); ctx.fill();
  }
  // 먼 산 (시차 0.3)
  ctx.fillStyle = night ? '#0e1424' : mix('#6d8a90', '#000000', g.phase === 'dinner' ? 0.4 : 0);
  ctx.beginPath(); ctx.moveTo(0, 215);
  for (let x = 0; x <= VW; x += 16) ctx.lineTo(x, 170 - Math.sin((x + camX * 0.3) / 70) * 18 - Math.sin((x + camX * 0.3) / 23) * 5);
  ctx.lineTo(VW, 215); ctx.fill();
  ctx.fillStyle = ground; ctx.fillRect(0, 210, VW, VH - 210);
  ctx.fillStyle = '#00000018';
  for (let i = 0; i < 60; i++) { const x = ((i * 97 - camX) % VW + VW) % VW; ctx.fillRect(x, 230 + ((i * 53) % 120), 4, 1); }
  ctx.save();
  ctx.translate(-Math.round(camX), 0);
  drawPond(t);
  // 칸 (뒤쪽 줄: 집·밭·건물·나무)
  for (const tile of g.tiles) drawTile(tile, t);
  drawFence(t);
  ctx.restore();
}

function drawPond(t) {
  const x = -110;
  ctx.fillStyle = g.phase === 'night' ? '#16243a' : '#5f8aa3';
  ctx.beginPath(); ctx.ellipse(x, 246, 70, 14, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff30'; ctx.fillRect(x - 30 + Math.sin(t / 900) * 10, 244, 22, 2); ctx.fillRect(x + 10 + Math.sin(t / 1300) * 8, 250, 14, 1);
  ctx.fillStyle = '#4c6a3c'; for (let i = 0; i < 5; i++) ctx.fillRect(x - 70 + i * 6, 236 - (i % 2) * 4, 2, 10);
}

function drawTile(tile, t) {
  const x = tile.i * TILE_W;
  if (tile.kind === 'house') {
    ctx.fillStyle = '#5b4636'; ctx.fillRect(x - 24, 150, 100, 92);
    ctx.fillStyle = '#7a4b3a'; ctx.beginPath(); ctx.moveTo(x - 34, 154); ctx.lineTo(x + 26, 104); ctx.lineTo(x + 86, 154); ctx.fill();
    ctx.fillStyle = '#4a3328'; for (let k = 0; k < 4; k++) ctx.fillRect(x - 24, 166 + k * 20, 100, 2);
    ctx.fillStyle = '#2c241e'; ctx.fillRect(x + 32, 196, 22, 46);
    const lit = g.phase !== 'day' || g.hour >= 18;
    ctx.fillStyle = lit ? '#f0c060' : '#a8bcc6'; ctx.fillRect(x - 10, 176, 22, 18);
    ctx.fillStyle = '#3a2a20'; ctx.fillRect(x, 176, 2, 18); ctx.fillRect(x - 10, 184, 22, 2);
    // 음식 상자
    const n = Math.min(G.foodCount(g), 14);
    ctx.fillStyle = '#6b4a30'; ctx.fillRect(x + 58, 226, 26, 16);
    for (let k = 0; k < n; k++) { ctx.fillStyle = ['#c47b4a', '#d1a35a', '#9a5aa0', '#c05050'][k % 4]; ctx.fillRect(x + 60 + (k % 7) * 3.4, 222 - Math.floor(k / 7) * 4, 3, 4); }
    return;
  }
  if (tile.kind === 'field') {
    ctx.fillStyle = tile.wateredToday ? '#3c2c1e' : '#5c4430'; ctx.fillRect(x + 4, 228, TILE_W - 8, 16);
    ctx.fillStyle = '#00000025'; ctx.fillRect(x + 4, 234, TILE_W - 8, 1); ctx.fillRect(x + 4, 239, TILE_W - 8, 1);
    for (let k = 0; k < 3; k++) {
      const cx = x + 12 + k * 18;
      if (tile.state === 'growing') { const h = 5 + tile.water * 5; ctx.fillStyle = '#7fbf5a'; ctx.fillRect(cx, 236 - h, 2, h); ctx.fillRect(cx - 3, 234 - h, 3, 2); ctx.fillRect(cx + 2, 232 - h, 3, 2); }
      if (tile.state === 'ripe') { const sw = Math.sin(t / 500 + k + tile.i) * 1; ctx.fillStyle = '#7fbf5a'; ctx.fillRect(cx, 222, 2, 14); ctx.fillStyle = '#e8823a'; ctx.fillRect(cx - 2 + sw, 218, 6, 6); ctx.fillStyle = '#5aa04a'; ctx.fillRect(cx + sw, 215, 2, 3); }
    }
    return;
  }
  if (tile.kind === 'den') {
    ctx.fillStyle = '#7a5a3a'; ctx.beginPath(); ctx.moveTo(x + 6, 244); ctx.lineTo(x + 30, 200); ctx.lineTo(x + 54, 244); ctx.fill();
    ctx.fillStyle = '#9a7a4a'; for (let k = 0; k < 4; k++) ctx.fillRect(x + 14 + k * 3, 212 + k * 8, 32 - k * 6, 2);
    ctx.fillStyle = '#2a1e14'; ctx.beginPath(); ctx.arc(x + 30, 244, 9, Math.PI, 0); ctx.fill();
    return;
  }
  if (tile.kind === 'fire') {
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(x + 18, 238, 24, 4); ctx.fillRect(x + 22, 234, 16, 4);
    if (g.fuel > 0 || g.phase === 'day') {
      const lit = g.phase !== 'day' || g.hour >= 17;
      if (lit && g.fuel > 0) {
        const gl = ctx.createRadialGradient(x + 30, 230, 2, x + 30, 230, 90);
        gl.addColorStop(0, '#ffb05a55'); gl.addColorStop(1, '#ffb05a00');
        ctx.fillStyle = gl; ctx.fillRect(x - 60, 140, 180, 180);
      }
      if (g.fuel > 0) {
        const f = 1 + Math.sin(t / 80) * 0.25;
        ctx.fillStyle = '#f08a3a'; ctx.fillRect(x + 24, 234 - 12 * f, 12, 12 * f);
        ctx.fillStyle = '#ffd060'; ctx.fillRect(x + 27, 234 - 7 * f, 6, 7 * f);
      }
    }
    return;
  }
  if (tile.kind === 'tree') {
    const deep = tile.i >= 10;
    const sway = Math.sin(t / 1400 + tile.i) * 1.5;
    ctx.fillStyle = '#4a3424'; ctx.fillRect(x + 25, 170, 10, 74);
    const c = g.phase === 'night' ? (deep ? '#0b1612' : '#102019') : deep ? '#2f4a36' : '#3e6244';
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.ellipse(x + 30 + sway, 150, 34, 44, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 18 + sway, 128, 22, 26, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff10'; ctx.beginPath(); ctx.ellipse(x + 22 + sway, 136, 10, 14, 0, 0, 7); ctx.fill();
    if (deep && g.phase !== 'night' && tile.i % 3 === 1) { ctx.fillStyle = '#e0a838'; ctx.fillRect(x + 36, 190, 6, 7); } // 벌집
  }
}

function drawFence(t) {
  const x = G.fenceX(g) - 6;
  const a = g.fence / FENCE_MAX;
  for (let y = 210; y < 345; y += 15) {
    const broken = a < 0.35 && Math.floor(y / 15) % 3 === 1;
    if (a <= 0 && Math.floor(y / 15) % 2) continue;
    ctx.fillStyle = a > 0 ? '#7a5a38' : '#3a2c1e';
    ctx.fillRect(x, y + (broken ? 7 : 0), 6, broken ? 6 : 13);
  }
  if (a > 0) { ctx.fillStyle = '#8f6c44'; ctx.fillRect(x - 3, 232, 12, 3); ctx.fillRect(x - 3, 300, 12, 3); }
  if (g.phase === 'night') for (const ty of [214, 330]) {
    const gl = ctx.createRadialGradient(x + 3, ty, 2, x + 3, ty, 60);
    gl.addColorStop(0, '#f0a04a50'); gl.addColorStop(1, '#f0a04a00');
    ctx.fillStyle = gl; ctx.fillRect(x - 60, ty - 60, 120, 120);
    ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x + 10, ty - 4, 3, 14);
    ctx.fillStyle = '#f6c060'; ctx.fillRect(x + 8, ty - 10 - Math.sin(t / 90 + ty) * 2, 7, 7);
  }
}

// ── 캐릭터 도트 (1단위 = 1픽셀, 배율 sc) ──
function R(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function drawBody(type, step) {
  const l1 = step ? 1 : 0, l2 = step ? 0 : 1;
  if (type === 'player') { // 라쿤
    // 꼬리 (줄무늬)
    R(-11, -11, 3, 3, '#5a5d63'); R(-9, -12, 3, 3, '#cfd2d6'); R(-7, -11, 3, 3, '#5a5d63'); R(-5, -10, 2, 3, '#cfd2d6');
    R(-12, -13, 2, 2, '#2a2b30');
    R(-3, -3 + l1, 2, 3, '#3a3b40'); R(1, -3 + l2, 2, 3, '#3a3b40');
    R(-4, -11, 8, 9, '#8a8f97'); R(-2, -9, 4, 6, '#d6d8dc');
    R(-5, -9, 1, 4, '#7a7f87'); R(4, -9, 1, 4, '#7a7f87');
    R(-4, -18, 9, 7, '#8a8f97');
    R(-4, -20, 2, 2, '#5a5d63'); R(3, -20, 2, 2, '#5a5d63'); R(-3, -19, 1, 1, '#d6a0a0'); R(4, -19, 1, 1, '#d6a0a0');
    R(-4, -16, 9, 1, '#e8eaee'); R(-4, -15, 9, 2, '#26272c'); R(-1, -15, 1, 1, '#ffffff'); R(3, -15, 1, 1, '#ffffff');
    R(-2, -13, 6, 2, '#e8eaee'); R(5, -13, 1, 1, '#1a1a1e');
    return;
  }
  const c = ANIMALS[type].color;
  if (type === 'owl') {
    R(-5, -13, 10, 12, c); R(-4, -15, 2, 2, c); R(2, -15, 2, 2, c);
    R(-3, -11, 3, 3, '#f5e9c0'); R(1, -11, 3, 3, '#f5e9c0'); R(-2, -10, 1, 1, '#222'); R(2, -10, 1, 1, '#222');
    R(0, -8, 1, 2, '#e0a040'); R(-6, -9, 1, 6, '#a8946a'); R(5, -9, 1, 6, '#a8946a');
    R(-3, -6, 6, 4, '#e8dcb8'); R(-2, -1, 1, 1, '#e0a040'); R(1, -1, 1, 1, '#e0a040');
    return;
  }
  if (type === 'hedgehog') {
    for (let i = 0; i < 6; i++) R(-7 + i * 2, -9 - (i % 2), 2, 3, '#5a4030');
    R(-7, -8, 12, 7, c); R(-6, -9, 10, 2, c);
    R(4, -6, 4, 4, '#e0c8a8'); R(7, -5, 1, 1, '#222'); R(6, -6, 1, 1, '#222');
    R(-5, -1 + l1, 2, 1, '#4a3424'); R(2, -1 + l2, 2, 1, '#4a3424');
    return;
  }
  const big = type === 'bear' ? 1.6 : 1;
  const bw = Math.round(14 * big), bh = Math.round(7 * big);
  R(-bw / 2, -bh - 3, bw, bh, c);
  R(-bw / 2 + 1, -3 + l1, 2, 3, c); R(-bw / 2 + 4, -3 + l2, 2, 3, c); R(bw / 2 - 3, -3 + l1, 2, 3, c); R(bw / 2 - 6, -3 + l2, 2, 3, c);
  const hx = bw / 2 - 1, hy = -bh - 5;
  R(hx, hy, Math.round(6 * big), Math.round(5 * big), c);
  if (type === 'bear') { R(hx, hy - 2, 3, 2, c); R(hx + 6, hy - 2, 3, 2, c); R(hx + 7, hy + 3, 3, 3, '#a07a5a'); R(hx + 9, hy + 3, 1, 1, '#1a1a1a'); R(hx + 5, hy + 1, 1, 1, '#111'); }
  else {
    R(hx, hy - 3, 2, 3, c); R(hx + 3, hy - 3, 2, 3, c); R(hx + 5, hy + 2, 3, 2, c); R(hx + 7, hy + 2, 1, 1, '#1a1a1a'); R(hx + 3, hy + 1, 1, 1, '#111');
  }
  if (type === 'fox') { R(-bw / 2 - 6, -bh - 2, 6, 3, c); R(-bw / 2 - 8, -bh - 2, 2, 3, '#f5efe0'); R(hx + 3, hy + 3, 3, 2, '#f5efe0'); R(-2, -5, 5, 2, '#f5efe0'); }
  if (type === 'wolf') { R(-bw / 2 - 6, -bh - 3, 6, 2, c); R(-bw / 2 - 7, -bh - 4, 2, 2, '#c0c6cc'); R(-3, -5, 6, 2, '#c0c6cc'); }
}

function drawUnit(m, x, y, t, left, sc, opts = {}) {
  const moving = opts.moving;
  const step = moving ? Math.floor(t / 140) % 2 === 0 : false;
  const hungry = m.hungry > 0;
  const bob = m.down || moving ? 0 : Math.round(Math.sin(t / (hungry ? 600 : 320) + x) * (hungry ? 0.4 : 0.7) * 2) / 2;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = '#00000045'; ctx.beginPath(); ctx.ellipse(0, 1, 9 * sc * (m.type === 'bear' ? 1.4 : 1), 2.2 * sc, 0, 0, 7); ctx.fill();
  ctx.translate(0, Math.round((bob + (hungry ? 1 : 0)) * sc));
  ctx.scale(sc * (left ? -1 : 1), sc);
  if (m.down) { ctx.rotate(Math.PI / 2); ctx.translate(-6, -4); ctx.globalAlpha *= 0.6; }
  if (opts.alpha) ctx.globalAlpha *= opts.alpha;
  drawBody(m.type, step);
  if (hungry && !m.down) { ctx.globalAlpha = 0.3; R(-14, -21, 28, 21, '#454a60'); }
  if (m.chilled) { ctx.globalAlpha = 0.5; R(-8, -22, 1, 1, '#cfe8ff'); R(6, -20, 1, 1, '#cfe8ff'); }
  ctx.restore();
  if (opts.label) {
    const top = y - (m.type === 'bear' ? 20 : m.type === 'player' ? 22 : 17) * sc - 6;
    ctx.font = 'bold 12px system-ui,sans-serif'; ctx.textAlign = 'center';
    const tag = opts.wild ? '?' : m.hungry ? (G.atRisk(m) ? ' 💀' : ' 😟') : '';
    ctx.lineWidth = 3; ctx.strokeStyle = '#121419cc'; ctx.strokeText(`${m.name}${tag}`, x, top);
    ctx.fillStyle = opts.wild ? '#ece4d0bb' : m.hungry && G.atRisk(m) ? '#f0a0a0' : '#f3ecd8'; ctx.fillText(`${m.name}${tag}`, x, top);
  }
  if (opts.icon) { ctx.font = '18px system-ui'; ctx.textAlign = 'center'; ctx.fillText(opts.icon, x, y - 24 * sc - 18 + Math.sin(t / 150) * 2); }
  if (opts.hpbar && m.hp < G.maxHp(m) && !m.down) {
    const w = 14 * sc;
    R(x - w / 2, y - 22 * sc, w, 4, '#000000aa'); R(x - w / 2, y - 22 * sc, w * Math.max(0, m.hp / G.maxHp(m)), 4, '#8fbf7a');
  }
}

function drawMonster(e, x, y, t, sc) {
  const big = e.type === 'brute' ? 1.5 : 1;
  const wob = Math.sin(t / 160 + e.id) * 1.2;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = '#00000055'; ctx.beginPath(); ctx.ellipse(0, 1, 8 * big * sc, 2 * sc, 0, 0, 7); ctx.fill();
  ctx.scale(sc, sc);
  ctx.globalAlpha = e.state === 'flee' ? 0.45 : 0.94;
  ctx.fillStyle = '#251a36';
  ctx.beginPath(); ctx.ellipse(0, -8 * big, (7 + wob * 0.3) * big, (9 + wob * 0.4) * big, 0, 0, 7); ctx.fill();
  R(-6 * big, -3 * big, 3, 3 * big, '#251a36'); R(3 * big, -3 * big, 3, 3 * big, '#251a36');
  R(-5 * big, -9 * big, 3, 2, '#ff5a5a'); R(0, -9 * big, 3, 2, '#ff5a5a');
  ctx.restore();
  if (e.hp < e.maxHp) { const w = 14 * sc; R(x - w / 2, y - 20 * big * sc, w, 4, '#000000aa'); R(x - w / 2, y - 20 * big * sc, w * Math.max(0, e.hp / e.maxHp), 4, '#d05a5a'); }
}

// 낮 위치: 동물은 마당에서 어슬렁, 라쿤은 일하러 간다
function actorFor(m, i, t) {
  const yardMax = Math.max(2, G.cleared(g)) * TILE_W - 40;
  if (!actors.has(m.id)) actors.set(m.id, { x: 70 + i * 50, y: 8 + (i % 3) * 14, tx: 70 + i * 50, ty: 8 + (i % 3) * 14, next: 0, left: false });
  const a = actors.get(m.id);
  const evening = g.phase !== 'day';
  if (evening) { // 저녁·새벽: 집 앞에 모인다
    const fire = g.tiles.find((x) => x.kind === 'fire');
    const cx = fire ? fire.i * TILE_W + 30 : 110;
    a.tx = cx - 60 + i * 34; a.ty = 10 + (i % 2) * 18;
  } else if (!(m.isPlayer && a.busyUntil > t) && t > a.next) {
    a.tx = 40 + Math.random() * (Math.min(yardMax, 520) - 40); a.ty = LANE[0] + Math.random() * (LANE[1] - LANE[0]); a.next = t + 2500 + Math.random() * 4000;
  }
  const dx = a.tx - a.x, dy = a.ty - a.y;
  const d = Math.hypot(dx, dy);
  const sp = (m.isPlayer && a.busyUntil > t ? 4 : m.hungry ? 0.5 : 1);
  a.moving = d > 2;
  if (a.moving) { a.x += (dx / d) * Math.min(d, sp); a.y += (dy / d) * Math.min(d, sp * 0.5); if (Math.abs(dx) > 1) a.left = dx < 0; }
  return a;
}

const S = 4; // 캐릭터 배율
let last = performance.now();
function frame(t) {
  const dt = t - last; last = t;
  if (g.phase === 'night') G.advance(g, dt);
  if (g.phase + g.day !== shown) render();
  // 카메라
  const p = actors.get('player');
  const want = g.phase === 'night' ? G.fenceX(g) - 360 : p ? Math.min(p.x - 240, Math.max(0, G.fenceX(g) - 520)) : 0;
  camX += (Math.max(-200, Math.min(TILES * TILE_W - VW, want)) - camX) * Math.min(1, dt / 300);
  ctx.clearRect(0, 0, VW, VH);
  drawWorld(t);
  const list = [];
  if (g.phase === 'night') {
    for (const m of G.alive(g)) list.push({ y: m.y, draw: () => drawUnit(m, m.x - camX, groundY(m.y), t, m.left !== false, S * 0.85, { hpbar: true, moving: false }) });
    for (const e of g.monsters) if (e.alive) list.push({ y: e.y, draw: () => drawMonster(e, e.x - camX, groundY(e.y), t, S * 0.85) });
  } else {
    G.alive(g).forEach((m, i) => {
      const a = actorFor(m, i, t);
      list.push({ y: a.y, draw: () => drawUnit(m, a.x - camX, groundY(a.y), t, a.left, S, { label: true, moving: a.moving, icon: m.isPlayer && a.busyUntil > t && !a.moving ? a.icon : null }) });
    });
    g.wilds.forEach((w, i) => {
      const x = (w.how === 'rescue' ? G.fenceX(g) - 40 : G.fenceX(g) + 30 + i * 40) + Math.sin(t / 2000 + i) * 6;
      const m = { type: w.type, name: w.name, hungry: 0, down: w.how === 'rescue' };
      list.push({ y: 30, draw: () => drawUnit(m, x - camX, groundY(30), t, true, S, { label: true, wild: true, alpha: 0.9 }) });
    });
  }
  list.sort((a, b) => a.y - b.y).forEach((o) => o.draw());
  if (g.phase === 'night') { ctx.fillStyle = '#050814' + '50'; ctx.fillRect(0, 0, VW, VH); }
  if (g.phase === 'dinner') { ctx.fillStyle = '#ff905a14'; ctx.fillRect(0, 0, VW, VH); }
  // 떠오르는 글자
  fx = fx.filter((f) => t - f.t0 < 1500);
  ctx.textAlign = 'center'; ctx.font = 'bold 16px system-ui,sans-serif';
  for (const f of fx) {
    const k = (t - f.t0) / 1500;
    if (k < 0) continue;
    ctx.globalAlpha = 1 - k; ctx.lineWidth = 3; ctx.strokeStyle = '#121419';
    ctx.strokeText(f.text, f.wx - camX, f.y - k * 24); ctx.fillStyle = '#fff2c8'; ctx.fillText(f.text, f.wx - camX, f.y - k * 24);
  }
  ctx.globalAlpha = 1;
  if (g.phase === 'night' && Math.floor(t / 300) !== Math.floor((t - dt) / 300)) { renderTeam(); $('#inv').querySelector('span[title="울타리"]')?.replaceChildren(`🧱 ${g.fence}`); }
  requestAnimationFrame(frame);
}

render();
requestAnimationFrame(frame);
window.home = { get state() { return g; }, G };
