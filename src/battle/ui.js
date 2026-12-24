// task-4 1단계 시제품 화면. 판정은 battle.js가 하고 여기서는 그리기·입력만 담당한다.
// 조작: 카드를 다른 카드 위로 끌어 합성(사람+무기 → 직업 등), 직업 카드를 전장 빈 곳으로 끌어 배치,
//       영웅을 빈 곳으로 끌어 이동, 영웅을 영웅 위로 끌어 합성 창, 유닛 두 개를 차례로 탭해 위치 교환.
//       드래그가 어려우면 카드를 차례로 탭해도 같은 일을 할 수 있다.
import * as B from './battle.js';
import {
  W, H, GRID, CAPACITY, HEROES, HAND, SKILLS, SCENARIOS, PACKS, STORAGE_SIZE, SELL_PRICE, TRAITS, WEAPONS,
  ADVANCED_TRAITS, VICTORY_GOLD, BATTLE_LIMIT_MS, ADVANCE_MS, LANES, BATTLE_TYPE, INHERIT_CHANCE,
} from './config.js';
import { loadHeroes, drawHero } from '../../assets/heroes/sprites.js';

const WALK_DIST = 70;
const CMD = { w: 128, h: 72, fx: 46, fy: 69, scale: 0.72, rows: { idle: [0, 160], attack: [1, 70], hit: [2, 50] } };

const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c <= 11171 && c % 28 ? a : b); };
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const skillText = (u) => u.skills.map((k) => `${SKILLS[k.id].name} Lv${k.level}`).join(', ') || '없음';
const traitText = (t) => (t ? `${TRAITS[t].name}(${TRAITS[t].desc})` : '없음');
const gearText = (g) => (g ? `${B.gearLabel(g)}(${B.gearDesc(g)})` : '없음');
const kindName = { person: '사람', weapon: '무기', gear: '장비', job: '직업' };
const pct = (x) => `${Math.round(x * 100)}%`;
const sec = (ms) => (ms === null || ms === undefined ? '-' : `${(ms / 1000).toFixed(1)}초`);
function cardSub(c) {
  if (c.kind === 'person') return TRAITS[c.trait].desc + (c.gear ? ` · ${B.gearLabel(c.gear)}` : '');
  if (c.kind === 'weapon') return `→ ${HEROES[WEAPONS[c.weapon].card].name}`;
  if (c.kind === 'gear') return B.gearDesc(c);
  return TRAITS[c.trait].desc + (c.gear ? ` · ${B.gearLabel(c.gear)}` : '');
}

function heroCard(u, label) {
  const st = B.stats(u);
  return `<div class="hero">
    <small>${label}</small>
    <b>${esc(u.name)}</b>
    <span>체력 ${Math.round(u.hp)}/${u.maxHp} · 공격 ${st.atk}${u.heal ? ` · 회복 ${st.heal}` : ''}</span>
    <span>특성 ${traitText(u.trait)}</span><span>장비 ${gearText(u.gear)}</span>
    <span>공용 ${u.skills.length}/${u.slots}: ${skillText(u)}</span>
    <span class="dim">고유: ${esc(u.unique)} (계승 불가)</span>
  </div>`;
}

export async function mount(root, { seed } = {}) {
  const $ = (q) => root.querySelector(q);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const sheet = await loadHeroes();
  const cmdSheet = new Image();
  cmdSheet.src = new URL('../../assets/heroes/commander/battle-v3/battle.png', import.meta.url).href;
  await cmdSheet.decode();

  // 개선안(3장 맞추기·깃발·사람 보정·자동 판매·재료 주머니)을 기본으로 켠다. 시험 도구에서 끄면 이전 방식과 비교할 수 있다.
  let s = B.createBattle({ seed: seed ?? (Date.now() % 2 ** 31), test: { ...B.HAND_MODE } });
  let shownSummon = 0;
  let shownMerge = 0; // 연출을 보여 준 마지막 승급 번호
  let flash = new Map(); // 승급한 영웅 id → 반짝임 끝 시각
  let sel = []; // 탭으로 고른 카드
  let combo = null; // 카드 합성 창 { sac, inh }
  let note = ''; // 조작 결과 안내 (거부 사유 등)
  let drag = null; // { src:{card}|{unit}, x0, y0, on, cx, cy }
  let rec;
  const resetRec = () => { rec = { start: performance.now(), firstDeploy: null, prepMs: 0, prepFrom: performance.now() }; };
  resetRec();
  const newRun = (opts) => { s = B.createBattle({ test: s.test, ...opts }); sel = []; combo = null; note = ''; resetRec(); };
  const free = () => s.phase === 'prep' && !s.synth && !s.pendingInherit && !combo;
  const markDeploy = (u) => { if (u && rec.firstDeploy === null) rec.firstDeploy = performance.now() - rec.start; return u; };

  // ── 버튼 ──
  // 드래그 직후 짧은 시간 안의 탭은 브라우저가 click을 보내지 않는 경우가 있어,
  // 같은 버튼에서 누르고 뗀 순간에 처리하고 뒤따르는 click은 한 번 무시한다.
  // 손가락 아래에 새로 열린 창의 버튼이 뒤따르는 click으로 눌리는 일도 이렇게 막는다.
  let pressed = null;
  const buttonOf = (e) => { const b = e.target.closest?.('button'); return b && !b.disabled && !b.dataset.card && b.dataset.act ? b : null; };
  root.addEventListener('pointerdown', (e) => { pressed = buttonOf(e); }, true);
  root.addEventListener('pointerup', (e) => {
    const b = buttonOf(e);
    if (b && b === pressed) activate(b);
    pressed = null;
  }, true);
  root.addEventListener('click', (e) => {
    const b = buttonOf(e);
    if (b && e.detail === 0) activate(b); // 키보드 등 포인터가 아닌 입력만 click으로 처리
  });
  function activate(btn) {
    const { act, i, v } = btn.dataset;
    const id = Number(i);
    note = '';
    if (act === 'buy') { const cards = B.buyPack(s, v); sel = []; if (cards) reveal(cards); }
    else if (act === 'sell') { B.sell(s, id); sel = []; }
    else if (act === 'deploy') { if (!markDeploy(B.deploy(s, id))) note = '전장이 가득 찼습니다. 카드는 보존됩니다.'; sel = []; }
    else if (act === 'equip') { B.equip(s, sel[0], id); sel = []; }
    else if (act === 'unsel') sel = [];
    else if (act === 'combine') { if (combo) B.combine(s, combo.sac, combo.inh); combo = null; sel = []; }
    else if (act === 'uncombine') { combo = null; sel = []; }
    else if (act === 'fight') {
      if (B.startBattle(s)) { rec.prepMs += performance.now() - rec.prepFrom; sel = []; }
    } else if (act === 'door') B.chooseDoor(s, id);
    else if (act === 'next') { if (B.nextStage(s)) rec.prepFrom = performance.now(); }
    else if (act === 'retry') { s = B.restart(s); sel = []; resetRec(); }
    else if (act === 'again') newRun({ seed: s.seed, scenario: s.scenario });
    else if (act === 'synth') B.confirmSynth(s);
    else if (act === 'cancel') B.cancelSynth(s);
    else if (act === 'replace') B.resolveInherit(s, i === 'giveup' ? null : id);
    else if (act === 'scenario') newRun({ seed: Date.now() % 2 ** 31, scenario: v });
    else if (act === 'toggle') s.test[v] = !s.test[v];
    else if (act === 'deal') { B.deal(s); sel = []; }
    else if (act === 'swap') B.swapCard(s, Number(v));
    else if (act === 'mode') { s.test[v] = !s.test[v]; newRun({ seed: s.seed, scenario: s.scenario }); }
    else if (act === 'outcome' || act === 'inherit') s.test[act] = v;
    else if (act === 'unlock') s.test.unlocked = s.test.unlocked.length ? [] : [...ADVANCED_TRAITS];
    renderPanel();
  }

  // ── 드래그·탭 (카드와 전장 유닛 공통) ──
  const ghost = $('#ghost');
  const toCanvas = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((cx - r.left) / r.width) * W, y: ((cy - r.top) / r.height) * H };
  };
  function unitAt(x, y) {
    let best = null, bestD = 18;
    for (const u of B.living(s.allies)) {
      const d = Math.hypot(u.x - x, u.y - 16 - y);
      if (d < bestD) { best = u; bestD = d; }
    }
    return best;
  }

  root.addEventListener('pointerdown', (e) => {
    if (!free() || drag) return;
    const cardEl = e.target.closest('[data-card]');
    let src = null;
    if (cardEl && !cardEl.disabled) src = { card: Number(cardEl.dataset.card), label: cardEl.querySelector('b').textContent };
    else if (e.target === canvas) {
      const p = toCanvas(e.clientX, e.clientY);
      const u = unitAt(p.x, p.y);
      if (u) src = { unit: u.id, label: u.name };
    }
    if (!src) return;
    drag = { src, x0: e.clientX, y0: e.clientY, on: false, id: e.pointerId };
    try { e.target.releasePointerCapture?.(e.pointerId); } catch { /* 일부 브라우저 */ }
  });

  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8) {
      drag.on = true;
      ghost.textContent = drag.src.label;
      ghost.hidden = false;
    }
    if (drag.on) {
      drag.cx = e.clientX; drag.cy = e.clientY;
      ghost.style.transform = `translate(${e.clientX - 40}px, ${e.clientY - 44}px)`;
    }
  });

  const endDrag = () => { drag = null; ghost.hidden = true; };
  root.addEventListener('pointercancel', () => { endDrag(); renderPanel(); }); // 터치 중단은 원상복구
  root.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    endDrag();
    note = '';
    if (!d.on) tap(d.src);
    else drop(d.src, e.clientX, e.clientY);
    renderPanel();
  });

  function tap(src) {
    if (src.unit) { B.tapUnit(s, src.unit); sel = []; return; }
    const id = src.card;
    if (sel.includes(id)) { sel = sel.filter((x) => x !== id); return; }
    if (sel.length === 1) {
      const pv = B.combinePreview(s, sel[0], id);
      if (pv?.ok) { combo = { sac: sel[0], inh: id }; return; }
    }
    sel = [id];
  }

  function drop(src, cx, cy) {
    const el = document.elementFromPoint(cx, cy);
    const cardEl = el?.closest?.('[data-card]');
    if (src.card && cardEl) {
      const inh = Number(cardEl.dataset.card);
      const pv = B.combinePreview(s, src.card, inh);
      if (pv?.ok) combo = { sac: src.card, inh };
      else if (pv) note = pv.reason;
      sel = [];
      return;
    }
    if (el !== canvas) return; // 영역 밖 드롭은 원상복구
    const p = toCanvas(cx, cy);
    const target = unitAt(p.x, p.y);
    if (src.card) {
      const c = B.findCard(s, src.card);
      if (c.kind === 'gear' && target && !target.commander) { B.equip(s, c.id, target.id); sel = []; return; }
      if (c.kind === 'job' && !target) {
        const cell = B.nearestEmpty(s, p.x, p.y);
        if (!cell) { note = '아군 배치 영역 밖입니다.'; return; }
        if (!markDeploy(B.deploy(s, c.id, cell))) note = `전장이 가득 찼습니다 (${CAPACITY}명). 카드는 보존됩니다.`;
        sel = [];
        return;
      }
      note = target ? '1단계에서는 장비 카드만 영웅에게 줄 수 있습니다.' : '직업 카드만 전장에 배치할 수 있습니다.';
      return;
    }
    const u = B.findUnit(s, src.unit);
    if (target && target !== u) {
      if (!u.commander && !target.commander && s.test.synth) B.openSynth(s, u.id, target.id);
      else B.swapUnits(s, u.id, target.id);
      return;
    }
    const cell = B.nearestEmpty(s, p.x, p.y);
    if (cell) B.moveUnit(s, u.id, cell);
    else note = '아군 배치 영역 밖입니다.';
  }

  // ── 시간: 탭이 숨겨지면 멈추고, 돌아와도 밀린 시간을 한꺼번에 넣지 않는다 ──
  let last = null;
  document.addEventListener('visibilitychange', () => { last = null; });
  function frame(now) {
    if (document.hidden) last = null;
    else {
      const dt = last === null ? 0 : now - last;
      last = now;
      const before = s.phase;
      B.advance(s, dt);
      if (before !== s.phase) renderPanel();
      else updateTimer();
      draw();
    }
    requestAnimationFrame(frame);
  }

  // ── 아래 조작판 ──
  function renderPanel() {
    root.dataset.phase = s.phase;
    $('#stage').textContent = `스테이지 ${s.stage}`;
    $('#gold').textContent = `${s.gold} G`;
    updateTimer();
    const p = s.phase;
    renderCards(free());
    const fight = $('#fight');
    const clear = B.cardsToClear(s);
    fight.disabled = !B.canStart(s) || !!combo;
    fight.textContent = s.test.autoSell
      ? (s.waiting.length ? `전투 시작 (대기 ${s.waiting.length}장 자동 판매 +${s.waiting.length * SELL_PRICE}G)` : '전투 시작')
      : clear ? `카드 ${clear}장을 더 정리해 주세요` : '전투 시작';
    showSummon();
    showMerge();

    const pick = s.picks.length ? B.findUnit(s, s.picks[0]) : null;
    let msg = {
      prep: `${BATTLE_TYPE} · 적은 전투가 시작되면 오른쪽에서 몰려옵니다. ${s.test.hand ? '손패를 돌려 영웅을 소환하고 깃발을 지키세요.' : '카드를 끌어 합성·배치하고, 영웅을 끌어 자리를 옮기세요.'}`,
      battle: `자동전투 중 — 승패가 날 때까지 계속됩니다.${s.autoSold ? ` (대기 카드 ${s.autoSold}장 자동 판매 +${s.autoSold * SELL_PRICE}G)` : ''}`,
      return: `승리! +${VICTORY_GOLD} 골드 · 진형으로 돌아가는 중…`,
      advance: '문으로 전진 중…',
      doors: '다음 목적지를 고르세요.',
      door: `${s.chosenDoor?.label} 문을 선택했습니다. (상점·이벤트 내용은 3단계)`,
      defeat: { timeout: `전투 시간 ${BATTLE_LIMIT_MS / 1000}초 초과 — 시험용 패배입니다.`, flag: '깃발이 부러졌습니다. 패배!', wipe: '영웅이 모두 쓰러졌습니다. 패배!' }[s.defeatReason] ?? '지휘자가 쓰러졌습니다. 패배!',
    }[p];
    if (p === 'prep' && pick) msg = `${pick.name} 선택 — 다른 유닛을 누르면 자리를 바꿉니다. 다시 누르면 해제.`;
    $('#msg').textContent = msg;
    $('#note').textContent = note;
    $('#note').hidden = !note;
    $('#result').innerHTML = resultHtml();
    $('#result').hidden = !s.lastResult;

    const end = $('#end');
    if (p === 'doors' || p === 'advance' || p === 'return') {
      end.innerHTML = s.doors.map((d, i) =>
        `<button class="door ${d.type}" data-act="door" data-i="${i}" ${p === 'doors' ? '' : 'disabled'}>${d.type === 'shop' ? '🛒' : '❓'} ${d.label}</button>`).join('');
    } else if (p === 'door') end.innerHTML = '<button class="retry" data-act="next">다음 스테이지</button>';
    else if (p === 'defeat') end.innerHTML = '<button class="retry" data-act="retry">다시 시험</button>';
    else end.innerHTML = '';

    renderSheet();
    renderTools();
  }

  const JOB_ICON = { A: '🛡️', B: '✚', C: '🏹', D: '🗡️', E: '🔮' };
  let handSeen = { n: 0, swapped: false };
  function handHtml(prep) {
    const h = s.hand;
    const cost = B.dealCost(s);
    const freeLeft = Math.max(0, HAND.freeDeals - s.deals);
    const swapInfo = `<p class="swapInfo">교체 <b>${s.swapsLeft}/${HAND.swaps}</b> <span class="dim">(스테이지당 · 다음 스테이지에 다시 생김)</span></p>`;
    const dealBtn = `<button class="dealBtn" data-act="deal" ${B.canDeal(s) ? '' : 'disabled'}>${h ? '다시 ' : ''}돌리기 <b>${cost ? `${cost}G` : `무료 ${freeLeft}/${HAND.freeDeals}`}</b></button>`;
    if (!h) return `<div class="hand empty"><p>손패 3장을 돌려 <b>같은 직업 2장이면 1성</b>, <b>교체(스테이지당 1회)</b>로 3장이 되면 2성을 한 번 더 소환합니다. 다시 돌리면 또 노릴 수 있습니다.<br><span class="dim">직업 5종 · 🔮 마법사는 희귀(8%)</span></p></div>${swapInfo}${dealBtn}`;
    const best = B.handBest(h.cards);
    const fresh = h.n !== handSeen.n;
    const swapped = !fresh && h.swapped && !handSeen.swapped ? h.changed : -1;
    handSeen = { n: h.n, swapped: h.swapped };
    const cards = h.cards.map((c, i) => {
      const hit = best.count >= 2 && c === best.card ? (best.count >= 3 ? ' m3' : ' m2') : '';
      const anim = fresh ? ' deal' : i === swapped ? ' flip' : '';
      const can = prep && B.canSwap(s);
      return `<button class="hcard j-${c}${hit}${anim}" style="--i:${i}" data-act="swap" data-v="${i}" ${can ? '' : 'disabled'}><span class="ic">${JOB_ICON[c]}</span><b>${HEROES[c].name}</b>${can && !hit ? '<small>탭해서 교체</small>' : ''}</button>`;
    }).join('');
    const rare = HEROES[best.card].rare && best.count >= 2 ? '<b class="boom">희귀!</b> ' : '';
    const msg = rare + (h.triple ? `<b class="boom">${HEROES[best.card].name} 3장! ★★ 소환!</b>`
      : h.pair ? `${HEROES[best.card].name} 2장 → ★ 소환! ${s.swapsLeft ? '<br><span class="dim">남은 한 장을 교체하면 3장을 노릴 수 있습니다 (이번 스테이지 교체 1회뿐)</span>' : ''}`
      : s.swapsLeft ? '꽝! 교체를 지금 쓸까요, 아껴 둘까요? (이번 스테이지 1회뿐)' : '꽝! 다시 돌려 보세요');
    return `<div class="hand">${cards}</div>${swapInfo}<p class="handMsg${fresh || swapped >= 0 ? ' pop' : ''}">${msg}</p>${dealBtn}`;
  }

  function renderCards(prep) {
    const shop = Object.entries(PACKS).filter(([, pk]) => !pk.test || s.test.premium);
    $('#shop').innerHTML = s.test.hand ? handHtml(prep) : shop.map(([k, pk]) =>
      `<button data-act="buy" data-v="${k}" ${B.canBuy(s, k) ? '' : 'disabled'}>${pk.name} <b>${B.price(s, k)}G</b> · ${pk.size}장</button>`).join('');
    $('#shop').classList.toggle('handmode', !!s.test.hand);
    root.dataset.hand = s.test.hand && !s.storage.length && !s.waiting.length ? 'clean' : '';
    const fresh = new Set(s.lastPack ?? []);
    const cardBtn = (c, wait) => `<button class="cardx k-${c.kind}${sel.includes(c.id) ? ' on' : ''}${fresh.has(c.id) ? ' new' : ''}${wait ? ' wait' : ''}"
      data-card="${c.id}" ${prep ? '' : 'disabled'}><small>${kindName[c.kind]}</small><b>${esc(B.cardLabel(c))}</b><span>${esc(cardSub(c))}</span></button>`;
    const slots = s.storage.map((c) => cardBtn(c, false));
    while (slots.length < STORAGE_SIZE) slots.push('<div class="slot"></div>');
    $('#storage').innerHTML = slots.join('');
    $('#storeHead').textContent = `보관함 ${s.storage.length}/${STORAGE_SIZE} · 영웅 ${B.heroCount(s)}/${CAPACITY} (+${s.test.flag ? '깃발' : '지휘자'})`;
    // 3장 맞추기 진행도
    $('#progress').innerHTML = B.matchProgress(s).map((m) =>
      `<span class="chip${m.count === 2 ? ' hot' : ''}">${m.name} ${'★'.repeat(m.star)} <b>${m.count}/3</b></span>`).join('');
    // 재료 주머니: 같은 종류는 한 칸에 겹쳐 보인다
    const groups = new Map();
    for (const c of s.materials) {
      const key = B.cardLabel(c);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    $('#bag').innerHTML = s.test.bag
      ? `<p class="bagHead">재료 주머니 (칸 제한 없음 · 같은 무기 3개 → 직업 카드, 같은 장비 3개 → 등급 상승)</p><div class="bagRow">${[...groups].map(([label, list]) => {
        const c = list[0];
        return `<button class="mat k-${c.kind}${sel.includes(c.id) ? ' on' : ''}${list.some((x) => fresh.has(x.id)) ? ' new' : ''}" data-card="${c.id}" ${prep ? '' : 'disabled'}><b>${esc(label)}</b> <em>${list.length}/3</em><span>${esc(cardSub(c))}</span></button>`;
      }).join('') || '<span class="dim">비어 있음</span>'}</div>`
      : '';
    $('#waiting').innerHTML = s.waiting.length
      ? `<p>대기 ${s.waiting.length}장 — 보관함이 가득 찼습니다. 합성·배치·장착·판매로 칸을 비우면 자동으로 들어갑니다.</p><div class="grid">${s.waiting.map((c) => cardBtn(c, true)).join('')}</div>`
      : '';
    $('#act').innerHTML = prep ? actionHtml() : '';
  }

  function actionHtml() {
    sel = sel.filter((id) => B.findCard(s, id));
    if (!sel.length) return s.test.hand
      ? '<span class="dim">영웅을 끌어 자리를 옮기세요. 같은 영웅·같은 별 3명이면 자동 승급, 영웅을 다른 영웅 위로 끌면 확률 합성입니다.</span>'
      : '<span class="dim">카드를 다른 카드 위로 끌면 합성, 직업 카드를 전장으로 끌면 배치합니다. 차례로 탭해도 됩니다.</span>';
    const c = B.findCard(s, sel[0]);
    const sellBtn = `<button data-act="sell" data-i="${c.id}">판매 +${SELL_PRICE}G</button>`;
    const unsel = '<button class="ghost2" data-act="unsel">선택 해제</button>';
    const name = esc(B.cardLabel(c));
    if (c.kind === 'person') return `<span>${name}: 무기 카드를 누르면 직업, 장비 카드를 누르면 장비를 들려줍니다.</span><div class="row">${sellBtn}${unsel}</div>`;
    if (c.kind === 'weapon') return `<span>${name}: 사람 카드를 누르면 ${HEROES[WEAPONS[c.weapon].card].name} 카드가 됩니다.</span><div class="row">${sellBtn}${unsel}</div>`;
    if (c.kind === 'job') {
      const full = B.heroCount(s) >= CAPACITY;
      return `<span>${name}${full ? ' — 전장이 가득 차 배치할 수 없습니다. 카드는 보존됩니다.' : ' — 전장으로 끌어 원하는 칸에 놓거나, 버튼으로 앞쪽 빈칸에 배치'}</span>
        <div class="row"><button class="go" data-act="deploy" data-i="${c.id}" ${full ? 'disabled' : ''}>배치 (${B.heroCount(s)}/${CAPACITY})</button>${sellBtn}${unsel}</div>`;
    }
    const hs = B.heroes(s);
    return `<span>${name} (${B.gearDesc(c)}) — 장착할 영웅을 고르세요. 기존 장비는 보관함으로 돌아옵니다.</span>
      <div class="row">${hs.map((u) => `<button class="go" data-act="equip" data-i="${u.id}">${esc(u.name)}${u.gear ? `(${B.gearLabel(u.gear)})` : ''}</button>`).join('')}${sellBtn}${unsel}</div>`;
  }

  function resultHtml() {
    const r = s.lastResult;
    if (!r) return '';
    if (r.type === 'pack') return `<b>${r.pack} 개봉 (−${r.cost}G)</b><span>${r.cards.map(esc).join(' · ')}</span>`;
    if (r.type === 'craft') return `<b>${esc(r.card)} 제작</b><span>${esc(r.note)}</span>`;
    if (r.type === 'holdGear') return `<b>${esc(r.card)}</b><span>${esc(r.gear)}을(를) 지녔습니다${r.returned ? ` · ${esc(r.returned)}은(는) 보관함으로` : ''}</span>`;
    if (r.type === 'deploy') return `<b>${r.name} 배치</b><span>특성 ${traitText(r.trait)}</span>`;
    if (r.type === 'sell') return `<b>${esc(r.card)} 판매 +${r.gold}G</b>`;
    if (r.type === 'equip') return `<b>${r.name}에게 ${esc(r.gear)} 장착</b>${r.returned ? `<span>${esc(r.returned)}은(는) 보관함으로 돌아왔습니다</span>` : ''}`;
    const u = B.findUnit(s, r.unitId);
    if (!u) return '';
    if (r.type === 'fuse') {
      return `<b>${r.mutant ? '✨ 돌연변이! ' : '융합! '}${r.from.join(' + ')} → ${r.name}</b>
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
    return `<b>흡수! ${josa(r.name, '이', '가')} ${josa(r.material, '을', '를')} 흡수 · 공격 +${r.gain.atk}, 최대 체력 +${r.gain.maxHp}</b>
      <span>${out}</span><span>공용 ${u.skills.length}/${u.slots}: ${skillText(u)}</span>`;
  }

  function renderSheet() {
    const el = $('#sheet');
    if (combo) {
      const pv = B.combinePreview(s, combo.sac, combo.inh);
      if (!pv?.ok) { combo = null; el.hidden = true; return; }
      el.innerHTML = `<h3>카드 합성</h3>
        <div class="pair"><div class="hero"><small>계승자</small><b>${esc(B.cardLabel(pv.inheritor))}</b><span>${esc(cardSub(pv.inheritor))}</span></div>
        <div class="hero"><small>제물</small><b>${esc(B.cardLabel(pv.sacrifice))}</b><span>${esc(cardSub(pv.sacrifice))}</span></div></div>
        <div class="opt"><b>→ ${esc(pv.result)}</b><span>${esc(pv.note)}</span></div>
        <div class="row"><button class="fuse" data-act="combine">합성</button><button class="ghost" data-act="uncombine">취소</button></div>`;
      el.hidden = false;
      return;
    }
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
    const pv = B.synthPreview(s);
    if (!pv) { el.hidden = true; el.innerHTML = ''; return; }
    const o = pv.odds, ab = pv.absorb;
    el.innerHTML = `<h3>영웅 합성</h3>
      <p class="dim">${esc(pv.inheritor.name)}(계승자) ← ${esc(pv.sacrifice.name)}(제물)</p>
      <div class="pair">${heroCard(pv.inheritor, '계승자 (남음)')}${heroCard(pv.sacrifice, '제물 (소모)')}</div>
      <p class="keep">남는 특성: <b>${traitText(pv.keepTrait)}</b> · 유지 장비: ${gearText(pv.keepGear)}${pv.returnGear ? ` · 반환 장비: ${B.gearLabel(pv.returnGear)}${pv.returnOverflow ? ' (보관함이 가득 차 대기로 갑니다)' : ''}` : ''}</p>
      <div class="opt"><b>확정하면 아래 중 하나가 한 번 추첨됩니다</b>
        <span class="odds">흡수 <b>${o.absorb}%</b> · 융합 <b>${o.fuse}%</b> · 돌연변이 <b>${o.mutant}%</b></span>
        ${o.fuse || o.mutant ? '<span>융합·돌연변이: 새 직업 <em class="q">??</em> (실행 후 공개) · 공용 2/3, 돌연변이 2/4</span>' : '<span class="warn">같은 직업 또는 융합 영웅이라 흡수만 가능합니다</span>'}
        <span>흡수: ${esc(pv.inheritor.name)} 유지 · 공격 +${ab.gain.atk}, 최대 체력 +${ab.gain.maxHp} (확정) · ${ab.note}</span>
        ${ab.candidates.length ? `<span>계승 후보: ${ab.candidates.map((c) => c.effect).join(' / ')} (${INHERIT_CHANCE * 100}%)</span>` : ''}
      </div>
      <div class="row"><button class="fuse" data-act="synth">합성</button><button class="ghost" data-act="cancel">취소</button></div>`;
    el.hidden = false;
  }

  function renderTools() {
    const opt = (act, cur, list) => list.map(([v, label]) =>
      `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${label}</button>`).join('');
    const tog = (key, label) => `<button data-act="toggle" data-v="${key}" aria-pressed="${!!s.test[key]}">${label}</button>`;
    const L = s.log;
    const wins = L.battles.filter((b) => b.result === 'win').length;
    const lastB = L.battles.at(-1);
    const prepSec = (rec.prepMs + (s.phase === 'prep' ? performance.now() - rec.prepFrom : 0)) / 1000;
    $('#tools').innerHTML = `
      <p>배치 (누르면 새 원정)</p><div class="row">${opt('scenario', s.scenario, Object.entries(SCENARIOS).map(([k, v]) => [k, v.name]))}</div>
      <p>개선안 (누르면 같은 시드로 새 원정)</p><div class="row">${['hand:손패 소환', 'match:3장 맞추기', 'bag:재료 주머니', 'flag:깃발', 'pity:사람 보정', 'autoSell:대기 자동 판매'].map((x) => { const [k, l] = x.split(':'); return `<button data-act="mode" data-v="${k}" aria-pressed="${!!s.test[k]}">${l}</button>`; }).join('')}</div>
      <p>기능</p><div class="row">${tog('synth', '영웅 합성')}${tog('premium', '상위팩 판매')}${tog('personGuarantee', '팩마다 사람 1장')}${tog('showEntry', '적 진입 위치 표시')}
        <button data-act="unlock" aria-pressed="${s.test.unlocked.length > 0}">고급 특성 해금</button></div>
      <p>합성 결과</p><div class="row">${opt('outcome', s.test.outcome, [['random', '추첨'], ['absorb', '흡수'], ['fuse', '융합'], ['mutant', '돌연변이']])}</div>
      <p>흡수 계승</p><div class="row">${opt('inherit', s.test.inherit, [['random', '50%'], ['on', '성공'], ['off', '실패']])}</div>
      <p>같은 팩·적 순서로 처음부터 (시드 ${s.seed})</p><div class="row"><button data-act="again">처음부터 다시</button></div>
      <p>플레이 기록</p>
      <ul class="rec">
        <li>경제: 스테이지 시작 ${L.stageStartGold}G · 팩 소비 ${L.packGold}G · 판매 수익 ${L.sellGold}G · 팩을 살 수 없던 전투 ${L.cantAfford}회</li>
        <li>카드: 팩 ${L.packs}개 · 사람 없는 팩 ${L.packs ? pct(L.packsNoPerson / L.packs) : '-'} · 사람 연속 미등장 최대 ${L.maxNoPersonStreak}팩 · 첫 제작까지 ${L.firstCraftPack ?? '-'}팩 · 판매 ${L.sold}장(획득 ${L.cardsGot}장 중 ${L.cardsGot ? pct(L.sold / L.cardsGot) : '-'})</li>
        <li>조작: 제작 ${L.crafted} · 배치 ${L.deployed}(이번 스테이지 ${L.stageDeploys}) · 이동 ${L.moved} · 교환 ${L.swapped} · 장착 ${L.equipped} · 합성 ${L.synth.length}${L.synth.length ? ` (${L.synth.map((x) => ({ absorb: '흡수', fuse: '융합', mutant: '돌연변이' })[x.outcome]).join(', ')})` : ''}</li>
        <li>시간: 첫 배치까지 ${rec.firstDeploy === null ? '-' : sec(rec.firstDeploy)} · 준비(정리) 합계 ${prepSec.toFixed(0)}초</li>
        <li>전투: ${L.battles.length}회 ${wins}승${lastB ? ` · 최근 ${lastB.result === 'win' ? '승리' : lastB.reason === 'timeout' ? '시간 초과 패배' : '지휘자 사망 패배'} ${sec(lastB.timeMs)} · 지휘자 ${lastB.commanderHp}/${lastB.commanderMaxHp} · 생존 영웅 ${lastB.survivors}/${lastB.heroes} · 첫 영웅 사망 ${sec(lastB.firstDeathMs)} · 적 진입 완료 ${sec(lastB.entryDoneMs)}${lastB.commanderSoloMs ? ` · 지휘자 단독 ${sec(lastB.commanderSoloMs)}` : ''}` : ''}</li>
      </ul>`;
  }

  function updateTimer() {
    const t = s.phase === 'battle' ? s.clock : 0;
    $('#timer i').style.width = `${(t / BATTLE_LIMIT_MS) * 100}%`;
    $('#timer span').textContent = s.phase === 'battle' ? `전투 ${(s.clock / 1000).toFixed(1)}초` : s.phase === 'prep' ? '준비 (시간제한 없음)' : '';
  }

  // ── 전장 그리기 ──
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#2a2f4a'; ctx.fillRect(0, 0, W, 102);
    ctx.fillStyle = '#3d5a3c'; ctx.fillRect(0, 102, W, H);
    ctx.fillStyle = '#4a6b47';
    for (let x = 0; x < W; x += 24) ctx.fillRect(x + ((x / 24) % 2) * 8, 210, 10, 3);

    const walking = ['advance', 'doors', 'door'].includes(s.phase);
    if (walking) drawDoors();
    if (drag?.on && s.phase === 'prep') drawGrid();
    if (s.phase === 'prep' && s.test.showEntry) drawEntry();
    const walkOffset = s.phase === 'advance' ? (s.phaseMs / ADVANCE_MS) * WALK_DIST : walking ? WALK_DIST : 0;

    const list = [];
    for (const u of s.allies) {
      if (u.alive || (s.phase === 'battle' && s.clock - u.diedAt < 400)) list.push(u);
    }
    if (!walking && s.phase !== 'return') for (const u of s.enemies) if (u.alive || s.clock - u.diedAt < 400) list.push(u);
    list.sort((a, b) => a.y - b.y);
    for (const u of list) {
      if (u.side === 'enemy') { drawEnemy(u); continue; }
      const X = u.x + walkOffset;
      ctx.globalAlpha = u.alive ? 1 : Math.max(0, 1 - (s.clock - u.diedAt) / 400);
      if (u.kind === 'fused' || u.kind === 'mutant') drawAura(u, X, u.y);
      drawShadow(X, u.y, 12);
      if (s.picks.includes(u.id) || s.synth?.inheritor === u.id || s.synth?.sacrifice === u.id) drawPick(X, u.y);
      const { action, t } = pose(u, walking);
      if (u.flag) drawFlag(X, u.y);
      else if (u.commander) drawCommander(action, t, X, u.y, u.left);
      else {
        if (u.rare) drawAura(u, X, u.y);
        drawHero(ctx, sheet, u.hero, action, t, X, u.y, 1, u.left);
      }
      ctx.globalAlpha = 1;
      if (!walking) drawHp(u, X, u.y - (u.commander ? 50 : 42));
      if (u.flag) label(X, u.y - 54, '깃발', '#ffc762');
      else if (u.commander) label(X, u.y - 54, '지휘자', '#ffc762');
      if (u.star > 1) label(X, u.y - (u.kind !== 'normal' ? 54 : 46), '★'.repeat(u.star), '#ffe08a');
      const fl = flash.get(u.id);
      if (fl && performance.now() < fl) drawBurst(X, u.y - 18, Math.max(0, 1 - (fl - performance.now()) / 900));
      if (u.kind !== 'normal' || u.rare) label(X, u.y - (u.star > 1 ? 54 : 46), u.name, u.color);
    }
  }

  function pose(u, walking) {
    if (walking) return { action: s.phase === 'advance' ? 'walk' : 'idle', t: s.phaseMs };
    if (s.phase === 'return') return { action: 'walk', t: s.phaseMs };
    const t = s.clock - u.actionStartMs;
    if (s.phase === 'battle') {
      if (u.action === 'attack' && t < (u.commander ? 560 : 640)) return { action: 'attack', t };
      if (u.action === 'hit' && t < (u.commander ? 400 : 320)) return { action: 'hit', t };
      if (u.moving) return { action: 'walk', t: s.clock };
    }
    return { action: 'idle', t: s.phase === 'battle' ? s.clock : performance.now() };
  }

  // 지휘자 battle-v3 시트: 대기 160ms·공격 70ms·피격 50ms, 행마다 8칸. 걷기 행이 없어 이동 중에는 대기 동작.
  function drawCommander(action, t, x, y, left) {
    const key = CMD.rows[action] ? action : 'idle';
    let [row, ms] = CMD.rows[key];
    let frame = Math.floor(Math.max(0, t) / ms);
    if (key !== 'idle' && frame >= 8) { row = 0; frame = 0; }
    const sc = CMD.scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(left ? -sc : sc, sc);
    ctx.drawImage(cmdSheet, (frame % 8) * CMD.w, row * CMD.h, CMD.w, CMD.h, -CMD.fx, -CMD.fy, CMD.w, CMD.h);
    ctx.restore();
  }

  function drawFlag(x, y) {
    const wave = Math.sin(performance.now() / 180);
    ctx.fillStyle = '#5a4630'; ctx.fillRect(x - 1, y - 44, 3, 44);
    ctx.fillStyle = '#ffc762'; ctx.beginPath(); ctx.arc(x + 0.5, y - 45, 2.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#d94f4f';
    ctx.beginPath();
    ctx.moveTo(x + 2, y - 42);
    ctx.quadraticCurveTo(x + 10, y - 44 + wave * 2, x + 20, y - 40 + wave);
    ctx.lineTo(x + 20, y - 28 + wave);
    ctx.quadraticCurveTo(x + 10, y - 31 + wave * 2, x + 2, y - 29);
    ctx.fill();
    ctx.fillStyle = '#ffe08a'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('◆', x + 11, y - 32 + wave);
  }

  function drawBurst(x, y, t) {
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 8 + t * 26, 0, 7); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t;
      ctx.fillStyle = i % 2 ? '#ffc762' : '#fff3b0';
      ctx.fillRect(x + Math.cos(a) * (10 + t * 30), y + Math.sin(a) * (10 + t * 30), 3, 3);
    }
    ctx.restore();
  }

  // ── 팩 개봉·승급 연출 ──
  let revealTimer = null;
  function reveal(cards) {
    const el = $('#reveal');
    el.innerHTML = `<div class="rcards">${cards.map((c, i) => `<div class="rcard k-${c.kind}" style="--i:${i}"><small>${kindName[c.kind]}</small><b>${esc(c.label)}</b><span>${esc(cardSub(c))}</span></div>`).join('')}</div><div class="banner" id="rbanner"></div><p class="dim">탭하면 닫기</p>`;
    el.hidden = false;
    el.dataset.until = String(performance.now() + 1500);
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function showSummon() {
    const m = s.lastSummon;
    if (!m || m.seq === shownSummon) return;
    shownSummon = m.seq;
    for (const x of m.list) if (x.unitId) flash.set(x.unitId, performance.now() + (x.star > 1 ? 1400 : 900));
  }

  function showMerge() {
    const m = s.lastMerge;
    if (!m || m.seq === shownMerge) return;
    shownMerge = m.seq;
    for (const x of m.list) if (x.unitId) flash.set(x.unitId, performance.now() + 900);
    const text = m.list.map((x) => (x.type === 'job' ? `${x.name} ${'★'.repeat(x.star)} 승급!` : x.type === 'weapon' ? `${x.name}!` : `${x.name}로 강화!`)).join('<br>');
    const el = $('#reveal');
    if (el.hidden) {
      el.innerHTML = `<div class="banner big">${text}</div>`;
      el.hidden = false;
      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => { el.hidden = true; }, 1600);
    } else {
      // 개봉 카드가 다 뒤집힌 뒤에 터뜨린다
      setTimeout(() => { const b = $('#rbanner'); if (b) { b.innerHTML = text; b.classList.add('big'); } }, 900);
      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => { el.hidden = true; }, 3000);
    }
  }
  $('#reveal').addEventListener('pointerup', () => { $('#reveal').hidden = true; clearTimeout(revealTimer); });

  function drawGrid() {
    const p = drag.cx !== undefined ? toCanvas(drag.cx, drag.cy) : null;
    const target = p && !unitAt(p.x, p.y) ? B.nearestEmpty(s, p.x, p.y) : null;
    for (let r = 0; r < GRID.rows; r++) {
      for (let c = 0; c < GRID.cols; c++) {
        const { x, y } = B.cellPos({ c, r });
        const used = B.occupant(s, { c, r });
        const hot = target && target.c === c && target.r === r;
        ctx.fillStyle = hot ? '#ffc76288' : used ? '#0000' : '#ffffff18';
        ctx.strokeStyle = hot ? '#ffc762' : '#ffffff40';
        ctx.beginPath(); ctx.ellipse(x, y, 10, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
  }

  function drawEntry() {
    s.waveInfo.forEach((w, i) => {
      const [y0, y1] = LANES[w.lane].y;
      const y = (y0 + y1) / 2 + (i - 1) * 3;
      ctx.fillStyle = '#ff6b6b55';
      ctx.fillRect(W - 14, y0 - 8, 12, y1 - y0 + 8);
      ctx.fillStyle = '#ff9f8a';
      ctx.beginPath(); ctx.moveTo(W - 30, y - 12); ctx.lineTo(W - 44, y - 6); ctx.lineTo(W - 30, y); ctx.fill();
      ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(`${i + 1}`, W - 18, y - 4);
    });
  }

  function label(x, y, text, color) {
    ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawAura(u, x, y) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.save();
    ctx.globalAlpha = 0.3 + 0.2 * pulse;
    ctx.fillStyle = u.kind === 'mutant' ? `hsl(${(performance.now() / 8) % 360} 90% 70%)` : u.color;
    ctx.beginPath(); ctx.ellipse(x, y - 18, 18, 24, 0, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawPick(x, y) {
    ctx.strokeStyle = '#ffc762'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 16, 6, 0, 0, 7); ctx.stroke();
  }

  function drawShadow(x, y, r) {
    ctx.fillStyle = '#0004';
    ctx.beginPath(); ctx.ellipse(x, y, r, 4, 0, 0, 7); ctx.fill();
  }

  function drawHp(u, x, y) {
    const w = 24;
    ctx.fillStyle = '#000a'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    ctx.fillStyle = u.side === 'ally' ? (u.commander ? '#ffc762' : '#6ee07a') : '#ff6b6b';
    ctx.fillRect(x - w / 2, y, (w * Math.max(0, u.hp)) / u.maxHp, 3);
  }

  function drawEnemy(u) {
    const big = u.type === 'ogre';
    const r = big ? 15 : 10;
    const dead = !u.alive;
    ctx.globalAlpha = dead ? Math.max(0, 1 - (s.clock - u.diedAt) / 400) : 1;
    drawShadow(u.x, u.y, r);
    const t = s.clock - u.actionStartMs;
    const lunge = u.action === 'attack' && t < 320 ? -Math.sin((t / 320) * Math.PI) * 6 : 0;
    const shake = u.action === 'hit' && t < 240 ? Math.sin(t / 20) * 2 : 0;
    const bob = u.moving ? Math.abs(Math.sin(s.clock / 120 + u.id)) * -2 : Math.sin(s.clock / 260 + u.id);
    const x = u.x + lunge + shake;
    ctx.fillStyle = u.action === 'hit' && t < 120 ? '#fff' : big ? '#8a5a9e' : '#6f9e4a';
    ctx.beginPath(); ctx.ellipse(x, u.y - r + bob, r, r * 0.9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1a1424';
    ctx.fillRect(x - r * 0.5, u.y - r * 1.2 + bob, 2, 2);
    ctx.fillRect(x - r * 0.1, u.y - r * 1.2 + bob, 2, 2);
    ctx.globalAlpha = 1;
    if (!dead) drawHp(u, u.x, u.y - r * 2 - 5);
  }

  function drawDoors() {
    s.doors.forEach((d, i) => {
      const x = 260 + i * 50, y = 150;
      const lit = s.chosenDoor?.type === d.type;
      ctx.fillStyle = '#1b1626'; ctx.fillRect(x - 17, y - 56, 34, 56);
      ctx.fillStyle = lit ? '#ffe08a' : d.type === 'shop' ? '#d9a441' : '#6a8be0';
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
  window.cartura = { get state() { return s; }, B };
}
