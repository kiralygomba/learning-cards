/* Bridzs kártyakövető – felület. A logika az engine.js-ben van. */
{
  'use strict';
  const E = window.BridgeEngine;
  const { SEATS, SUITS, RANKS, SYM } = E;
  const KEY = 'bridge-tracker-v1';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  let B = null;            // az aktuális leosztás
  let undoStack = [];      // korábbi állapotok (JSON)
  let sample = false;
  const ui = { mode: 'play', dist: null, confirm: null, keySuit: null };

  /* ---------- Ülések az én szemszögemből ---------- */
  const POS = ['me', 'left', 'top', 'right'];
  const POS_NAME = { me: 'Én', left: 'Bal', top: 'Szemben', right: 'Jobb' };
  const pos = s => POS[(SEATS.indexOf(s) - SEATS.indexOf(B.me) + 4) % 4];
  const who = s => POS_NAME[pos(s)];
  const others = () => ['left', 'top', 'right'].map(p => E.rot(B.me, POS.indexOf(p)));

  const cardHtml = c => `<span class="s-${c[0]}">${SYM[c[0]]}</span>${E.rankLabel(c[1])}`;

  /* ---------- Mentés ---------- */
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ board: B, undo: undoStack.slice(-100), sample })); } catch (e) { /* nincs tárhely: csak a munkamenetben él */ }
  }
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }

  function sampleBoard() {
    const b = E.newBoard('S');
    b.trump = 'S';
    b.held.S = 'SA SQ SJ S9 S4 H7 H3 DK DQ D5 CA CT C6'.split(' ');
    b.held.W = ['CQ'];
    b.est.W = { S: null, H: [6, 13], D: null, C: null };
    b.est.N = { S: [3, 4], H: null, D: [3, 5], C: null };
    b.est.E = { S: null, H: [2, 3], D: null, C: null };
    b.hcp = { N: [10, 12], E: [0, 6], S: null, W: [10, 16] };
    b.plays = ('W:HK N:H4 E:H2 S:H3 W:HA N:H8 E:H6 S:H7 W:HQ N:S3 E:HJ S:C6 ' +
      'N:S6 E:S2 S:SQ W:S7 S:SA W:D3 N:ST E:S5 S:SJ W:C3').split(' ').map(x => ({ s: x[0], c: x.slice(2) }));
    b.sel = E.nextSeat(b);
    return b;
  }

  /* ---------- Műveletek ---------- */
  function commit(fn) {
    undoStack.push(JSON.stringify(B));
    if (undoStack.length > 150) undoStack.shift();
    fn();
    ui.confirm = null;
    persist();
    render();
  }

  function undo() {
    const s = undoStack.pop();
    if (!s) return toast('Nincs mit visszavonni.');
    B = E.normalize(JSON.parse(s));
    ui.confirm = null;
    if (ui.dist === B.me) ui.dist = null;
    persist();
    render();
    toast('Visszavonva.');
  }

  function selectSeat(s) {
    B.sel = s;
    if (s !== B.me) ui.dist = s;
    ui.confirm = null;
    persist();
    render();
  }

  function tapCard(c) {
    const an = E.analyze(B);
    const seat = B.sel;
    if (ui.mode === 'hold') {
      const r = E.checkHold(B, an, seat, c);
      if (!r.ok) return toast(r.msg, true);
      commit(() => {
        if (r.remove) B.held[seat] = B.held[seat].filter(x => x !== c);
        else {
          if (r.moved) B.held[r.moved] = B.held[r.moved].filter(x => x !== c);
          B.held[seat].push(c);
        }
      });
      if (r.moved) toast(`${E.cardName(c)} áttéve: ${r.moved} → ${seat}.`);
      return;
    }
    const r = E.checkPlay(B, an, seat, c);
    if (!r.ok) return toast(r.msg, true);
    if (r.warn && ui.confirm !== c) {
      ui.confirm = c;
      render();
      return toast(r.warn + ' Koppints rá újra, ha így van.', true);
    }
    commit(() => {
      if (r.moved) B.held[r.moved] = B.held[r.moved].filter(x => x !== c);
      B.plays.push({ s: seat, c });
      B.sel = E.nextSeat(B);
    });
    if (r.moved) toast(`${E.cardName(c)}-t ${r.moved}-nél jelölted, de ${seat} hívta.`);
  }

  function setTrump(t) {
    commit(() => {
      B.trump = B.trump === t ? null : t;
      if (B.plays.length && B.plays.length % 4 === 0) B.sel = E.nextSeat(B);
    });
  }

  function tapChip(seat, suit, v) {
    commit(() => { B.est[seat][suit] = E.tapRange(B.est[seat][suit], v); });
  }

  function setHcp(seat, r) {
    const cur = B.hcp[seat];
    commit(() => { B.hcp[seat] = cur && cur[0] === r[0] && cur[1] === r[1] ? null : r; });
  }

  function stepHcp(seat, i, d) {
    const cur = B.hcp[seat];
    if (!cur) return;
    const r = cur.slice();
    if (i === 1 && r[1] >= E.MAX_HCP && d < 0) r[1] = Math.max(r[0], 24);
    else r[i] += d;
    r[0] = Math.max(0, Math.min(r[0], r[1]));
    r[1] = Math.min(E.MAX_HCP, Math.max(r[1], r[0]));
    if (r[0] === cur[0] && r[1] === cur[1]) return;
    commit(() => { B.hcp[seat] = r; });
  }

  function balanced(seat) {
    commit(() => SUITS.forEach(s => {
      const r = B.est[seat][s];
      const lo = Math.max(2, r ? r[0] : 2), hi = Math.min(5, r ? r[1] : 5);
      B.est[seat][s] = lo <= hi ? [lo, hi] : [2, 5];
    }));
  }

  function newBoard() {
    commit(() => { B = E.newBoard(B.me); });
    sample = false;
    ui.mode = 'play';
    ui.dist = null;
    persist();
    render();
    toast('Új leosztás. A Visszavonás visszahozza az előzőt.');
  }

  /* ---------- Megjelenítés ---------- */
  function rangeText(x, left) {
    const [a, b] = x.rem;
    if (a === 0 && b === 0) return { t: '—', cls: 'void' };
    if (a === b) return { t: String(a), cls: 'ex' };
    return { t: E.fmtRange([a, b], left), cls: '' };
  }

  const fmtH = r => E.fmtRange(r, E.MAX_HCP);

  function ptsHtml(s, an) {
    const h = an.seat[s].hcp;
    const parts = [`<span>kijátszott <b>${h.played}</b> p</span>`];
    const known = s === B.me ? an.myComplete : (h.est || h.range[1] - h.range[0] <= 6);
    if (known) parts.push(`<span>${s === B.me ? 'kézben' : 'még'} <b>${fmtH(h.rem)}</b> p</span>`);
    return `<span class="pts">${parts.join('')}</span>`;
  }

  function seatHtml(s, an) {
    const info = an.seat[s];
    const isMe = s === B.me;
    const lines = info.suits.map(x => {
      const cards = x.cards.map(k => `<span class="${k.played ? 'gone' : k.sure ? '' : 'prob'}">${E.rankLabel(k.c[1])}</span>`).join(' ');
      let n = '';
      if (isMe && an.myComplete) { if (!x.cards.some(k => !k.played)) n = '<b class="n void">—</b>'; }
      else {
        const r = rangeText(x, info.left);
        n = `<b class="n ${r.cls}" title="${x.void ? 'nem követett színt' : 'ennyi lap maradhatott még ebből a színből'}">${r.t}</b>`;
      }
      return `<span class="ln"><i class="sy s-${x.suit}">${SYM[x.suit]}</i><span class="cs">${cards}</span>${n}</span>`;
    }).join('');
    const on = s === B.sel;
    return `<button type="button" class="seat ${pos(s)}${on ? ' on' : ''}${info.conflict ? ' bad' : ''}" data-seat="${s}" aria-pressed="${on}">
      <span class="hd"><b>${who(s)}</b><small>${s}${info.conflict ? ' · ellentmondás' : ''}</small>${on ? `<em>${ui.mode === 'hold' ? 'jelölés' : 'hív'}</em>` : ''}</span>${ptsHtml(s, an)}${lines}</button>`;
  }

  function trickHtml(an) {
    const t = an.tricks[an.tricks.length - 1];
    let cards = '', cap;
    if (!t) cap = 'Válaszd ki, ki indít, aztán a lapot.';
    else {
      cards = t.cards.map(p => `<span class="mc ${pos(p.s)}${t.complete && t.winner === p.s ? ' win' : ''}"><i class="s-${p.c[0]}">${SYM[p.c[0]]}</i>${E.rankLabel(p.c[1])}</span>`).join('');
      cap = `${t.n + 1}. ütés`;
      if (t.complete) cap += t.winner ? `<br>${who(t.winner)} vitte` : '<br>ki vitte?';
    }
    if ((!t || !t.complete) && !an.done && !(t && t.cards.some(p => p.s === B.sel))) cards += `<span class="mc wait ${pos(B.sel)}" aria-hidden="true"></span>`;
    return `<div class="mid">${cards}<span class="cap">${cap}</span></div>`;
  }

  function renderTable(an) {
    $('table').innerHTML = SEATS.map(s => seatHtml(s, an)).join('') + trickHtml(an);
  }

  function renderBar(an) {
    document.querySelectorAll('#mode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === ui.mode)));
    document.querySelectorAll('#trump button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.trump === B.trump)));
    const s = B.sel;
    let h;
    if (ui.keySuit) h = `${SYM[ui.keySuit]} … milyen érték?`;
    else if (ui.mode === 'hold') h = s === B.me
      ? 'Koppints a <b>saját lapjaidra</b>. Újra koppintva leveszed.'
      : `Kinél van? Koppints a lapra, ami valószínűleg <b>${who(s)} (${s})</b> kezében van. Újra koppintva leveszed.`;
    else if (an.done) h = 'Mind az 52 lap lement.';
    else h = `<b>${who(s)} (${s})</b> hív: koppints a lapra. Másik ülésre koppintva válthatsz.`;
    $('hint').innerHTML = h;
    $('alerts').innerHTML = an.errors.map(e => `<p>${esc(e)}</p>`).join('');
    $('undo').disabled = !undoStack.length;
    $('me').value = B.me;
    $('sample').hidden = !sample;
  }

  function renderDeck(an) {
    const cur = an.tricks[an.tricks.length - 1];
    const inCur = new Set(cur ? cur.cards.map(p => p.c) : []);
    const deck = $('deck');
    deck.classList.toggle('hold', ui.mode === 'hold');
    deck.innerHTML = SUITS.map(s => `<div class="row"><span class="sy s-${s}" aria-hidden="true">${SYM[s]}</span><div class="cells">${RANKS.map(r => {
      const c = s + r;
      const pl = an.played.get(c), h = an.heldBy.get(c), g = an.loc.get(c);
      const cls = ['c'];
      let tag = '', label = E.cardName(c);
      if (pl) { cls.push('out'); tag = pl.s; label += `, lement: ${pl.s}, ${pl.t + 1}. ütés`; if (inCur.has(c)) cls.push('cur'); }
      else if (h) { cls.push(h === B.me ? 'mine' : 'held'); tag = h; label += h === B.me ? ', a te lapod' : `, valószínűleg ${h}-nél`; }
      else if (g) { cls.push('guess'); tag = g; label += `, csak ${g}-nél lehet`; }
      if (ui.mode === 'play' && !pl && h === B.me && B.sel !== B.me) cls.push('na');
      if (ui.confirm === c) cls.push('ask');
      return `<button type="button" class="${cls.join(' ')}" data-card="${c}" aria-label="${esc(label)}"><span class="r s-${s}">${E.rankLabel(r)}</span><span class="tg">${tag}</span></button>`;
    }).join('')}</div></div>`).join('');
  }

  const HCP_PRESETS = [[0, 5], [6, 9], [10, 12], [12, 14], [15, 17], [18, 19], [20, 21], [22, 37]];

  function hcpRowHtml(s, an) {
    const h = an.seat[s].hcp;
    const r = h.est;
    const presets = HCP_PRESETS.map(([a, b]) =>
      `<button type="button" data-hp="${a},${b}" aria-pressed="${!!r && r[0] === a && r[1] === b}">${fmtH([a, b])}</button>`).join('');
    const step = (i, label) => `<span class="st"><span>${label}</span>
      <button type="button" data-hs="${i},-1" aria-label="${label} eggyel kevesebb"${r ? '' : ' disabled'}>−</button>
      <b>${r ? (i === 1 && r[1] >= E.MAX_HCP ? '–' : r[i]) : '–'}</b>
      <button type="button" data-hs="${i},1" aria-label="${label} eggyel több"${r ? '' : ' disabled'}>+</button></span>`;
    const shown = an.playedBy[s].filter(c => E.hcpOf(c)).sort((a, b) => E.hcpOf(b) - E.hcpOf(a)).map(cardHtml).join(' ');
    const bits = [`kijátszott: <b>${h.played}</b> p${shown ? ` (${shown})` : ''}`];
    if (h.held) bits.push(`nála jelölve: <b>${h.held}</b> p`);
    bits.push(`még a kezében: <b>${fmtH(h.rem)}</b> p`);
    return `<div class="hrow"><div class="hh"><b>Pont (HCP)</b><span class="info">${bits.join(' · ')}</span></div>
      <div class="presets" role="group" aria-label="${who(s)} pontsávja">${presets}</div>
      <div class="steps">${step(0, 'legalább')}${step(1, 'legfeljebb')}</div>
      ${h.conflict ? '<p class="bad">Ez a pontsáv ellentmond a kijátszott vagy jelölt lapoknak, ezért most nem számít.</p>' : ''}</div>`;
  }

  function renderDist(an) {
    const list = others();
    if (!list.includes(ui.dist)) ui.dist = list.includes(B.sel) ? B.sel : list[0];
    const s = ui.dist;
    const info = an.seat[s];
    $('distTabs').innerHTML = list.map(x => `<button type="button" data-dist="${x}" aria-pressed="${x === s}">${who(x)}</button>`).join('');
    $('distSub').innerHTML = `<b>${who(s)} (${s})</b> a licit alapján. Hosszak: koppints egy számra; egy másodikkal tartomány lesz (pl. 5, aztán 7+ = „5+”).`;
    $('distRows').innerHTML = hcpRowHtml(s, an) + info.suits.map(x => {
      const r = x.est;
      const chips = [0, 1, 2, 3, 4, 5, 6, 7].map(v => {
        const on = r && (v >= 7 ? r[1] >= 7 : v >= r[0] && v <= r[1]);
        return `<button type="button" data-chip="${x.suit}" data-v="${v}" aria-pressed="${!!on}">${v === 7 ? '7+' : v}</button>`;
      }).join('');
      const rem = rangeText(x, info.left);
      const out = x.cards.filter(k => k.played).map(k => E.rankLabel(k.c[1])).join(' ');
      const bits = [`kijátszotta: <b class="s-${x.suit}">${out || '–'}</b>`];
      if (x.void) bits.push('<span class="warn">nem követett</span>');
      if (x.holding.length) bits.push(`nála: ${x.holding.map(cardHtml).join(' ')}`);
      bits.push(`maradt: <b>${rem.t === '—' ? '0' : rem.t}</b>`);
      return `<div class="srow"><span class="sy s-${x.suit}" aria-hidden="true">${SYM[x.suit]}</span>
        <div class="chips" role="group" aria-label="${who(s)} – ${SYM[x.suit]} hossza">${chips}</div>
        <div class="info">${bits.join(' · ')}</div></div>`;
    }).join('') + (info.lenConflict ? `<p class="bad">Ez az eloszlás ellentmond a kihívott lapoknak, ezért a „maradt” értékek most nem veszik figyelembe.</p>` : '');
  }

  function renderLog(an) {
    $('logCount').textContent = `${B.plays.length} / 52 lap`;
    $('logList').innerHTML = an.tricks.length ? an.tricks.map(t => `<li><span class="tn">${t.n + 1}.</span>${t.cards.map(p =>
      `<span class="lc${t.winner === p.s ? ' w' : ''}"><small>${p.s}</small>${cardHtml(p.c)}</span>`).join('')}${t.complete ? `<span class="to">${t.winner ? '→ ' + t.winner : '→ ?'}</span>` : ''}</li>`).reverse().join('')
      : '<li class="empty">Még nincs kihívott lap.</li>';
  }

  function render() {
    const an = E.analyze(B);
    renderTable(an);
    renderBar(an);
    renderDeck(an);
    renderDist(an);
    renderLog(an);
  }

  let toastTimer = 0;
  function toast(msg, err) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast' + (err ? ' err' : ''); }, err ? 3600 : 2400);
  }

  /* ---------- Események ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.seat) return selectSeat(el.dataset.seat);
    if (el.dataset.card) return tapCard(el.dataset.card);
    if (el.dataset.mode) { ui.mode = el.dataset.mode; ui.confirm = null; return render(); }
    if (el.dataset.trump) return setTrump(el.dataset.trump);
    if (el.dataset.dist) { ui.dist = el.dataset.dist; return render(); }
    if (el.dataset.chip) return tapChip(ui.dist, el.dataset.chip, +el.dataset.v);
    if (el.dataset.hp) return setHcp(ui.dist, el.dataset.hp.split(',').map(Number));
    if (el.dataset.hs) return stepHcp(ui.dist, ...el.dataset.hs.split(',').map(Number));
    if (el.id === 'undo') return undo();
    if (el.id === 'new') return newBoard();
    if (el.id === 'balanced') return balanced(ui.dist);
    if (el.id === 'clearEst') return commit(() => { SUITS.forEach(s => { B.est[ui.dist][s] = null; }); B.hcp[ui.dist] = null; });
  });

  $('me').addEventListener('change', e => {
    const v = e.target.value;
    commit(() => { B.me = v; });
  });

  const RANK_KEYS = { a: 'A', k: 'K', q: 'Q', j: 'J', t: 'T', 0: 'T', 1: 'T', 9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2' };
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'backspace') { e.preventDefault(); return undo(); }
    if (k === 'escape') { ui.keySuit = null; return render(); }
    if (ui.keySuit && RANK_KEYS[k]) { const c = ui.keySuit + RANK_KEYS[k]; ui.keySuit = null; return tapCard(c); }
    if ('shdc'.includes(k) && k.length === 1) { ui.keySuit = k.toUpperCase(); return render(); }
  });

  /* ---------- Indulás ---------- */
  function start(data) {
    const d = data && data.board ? data : loadSaved();
    if (d && d.board) {
      B = E.normalize(d.board);
      undoStack = Array.isArray(d.undo) ? d.undo.filter(x => typeof x === 'string') : [];
      sample = !!d.sample;
    } else {
      B = sampleBoard();
      sample = true;
    }
    render();
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ board: B, undo: undoStack.slice(-100), sample }));
  if (hot && hot.ready) hot.ready(start); else start(null);
}
