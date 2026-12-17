/*
 * Bridzs kártyakövető – logika, felület nélkül.
 * Böngészőben: window.BridgeEngine; Node-ban: require('./engine.js').
 *
 * Jelölések
 *   ülések: N E S W (óramutató járása szerint)
 *   színek: S H D C (pikk, kőr, káró, treff); adunál "N" = szan
 *   lapok:  szín + érték, pl. "SA" = ♠A, "HT" = ♥10, "C2" = ♣2
 *
 * Leosztás (board)
 *   me     – az én ülésem
 *   sel    – kié a következő hívás (aktív ülés)
 *   trump  – adu (S/H/D/C/N) vagy null; csak az ütés nyerőjének kitalálásához kell
 *   plays  – kihívott lapok sorrendben: [{s: ülés, c: lap}]; négyesével egy-egy ütés
 *   held   – „nála van”: lapok, amelyeket valakinél tudunk vagy feltételezünk
 *            (a saját ülésemnél ez a saját kezem, tehát biztos)
 *   est    – valószínű eloszlás ülésenként és színenként: [min, max] vagy null
 *   hcp    – valószínű pontsáv (HCP) ülésenként: [min, max] vagy null
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BridgeEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SEATS = ['N', 'E', 'S', 'W'];
  const SUITS = ['S', 'H', 'D', 'C'];
  const RANKS = 'AKQJT98765432'.split('');
  const SYM = { S: '♠', H: '♥', D: '♦', C: '♣', N: 'NT' };
  const ALL_CARDS = SUITS.flatMap(s => RANKS.map(r => s + r));
  const HCP = { A: 4, K: 3, Q: 2, J: 1 };
  const MAX_HCP = 37;

  const seatIdx = s => SEATS.indexOf(s);
  const rot = (s, k) => SEATS[(seatIdx(s) + k + 400) % 4];
  const partner = s => rot(s, 2);
  const lho = s => rot(s, 1);
  const rho = s => rot(s, 3);
  const suitOf = c => c[0];
  const rankVal = r => 14 - RANKS.indexOf(r);
  const rankLabel = r => (r === 'T' ? '10' : r);
  const cardName = c => SYM[c[0]] + rankLabel(c[1]);
  const hcpOf = c => HCP[c[1]] || 0;
  const sum = a => a.reduce((x, y) => x + y, 0);
  const isCard = c => typeof c === 'string' && ALL_CARDS.includes(c);

  const emptyEst = () => ({ S: null, H: null, D: null, C: null });

  function newBoard(me = 'S') {
    return {
      v: 1, me, sel: lho(me), trump: null, plays: [],
      held: { N: [], E: [], S: [], W: [] },
      est: { N: emptyEst(), E: emptyEst(), S: emptyEst(), W: emptyEst() },
      hcp: { N: null, E: null, S: null, W: null },
    };
  }

  function validRange(r, max = 13) {
    if (!Array.isArray(r) || r.length !== 2) return null;
    const lo = parseInt(r[0], 10), hi = parseInt(r[1], 10);
    if (isNaN(lo) || isNaN(hi) || lo < 0 || hi > max || lo > hi) return null;
    return [lo, hi];
  }

  /* Mentett vagy kézzel szerkesztett adat kiegészítése, hibás elemek kiszűrése. */
  function normalize(b) {
    const out = newBoard(b && SEATS.includes(b.me) ? b.me : 'S');
    if (!b || typeof b !== 'object') return out;
    if (SEATS.includes(b.sel)) out.sel = b.sel;
    if (['S', 'H', 'D', 'C', 'N'].includes(b.trump)) out.trump = b.trump;
    const seen = new Set();
    out.plays = (Array.isArray(b.plays) ? b.plays : [])
      .filter(p => p && SEATS.includes(p.s) && isCard(p.c) && !seen.has(p.c) && seen.add(p.c))
      .map(p => ({ s: p.s, c: p.c }));
    const owned = new Set();
    SEATS.forEach(s => {
      const h = b.held && Array.isArray(b.held[s]) ? b.held[s] : [];
      out.held[s] = h.filter(c => isCard(c) && !owned.has(c) && owned.add(c));
      const e = (b.est && b.est[s]) || {};
      SUITS.forEach(x => { out.est[s][x] = validRange(e[x]); });
      out.hcp[s] = validRange(b.hcp && b.hcp[s], MAX_HCP);
    });
    return out;
  }

  /* ---------- Ütések ---------- */

  /* Az ütés nyerője; null, ha adu nélkül nem dönthető el (valaki nem követett színt). */
  function trickWinner(cards, trump) {
    const led = suitOf(cards[0].c);
    const offSuit = cards.some(p => suitOf(p.c) !== led);
    if (!trump && offSuit) return null;
    const t = trump && trump !== 'N' ? trump : null;
    let best = cards[0];
    for (const p of cards.slice(1)) {
      const s = suitOf(p.c), bs = suitOf(best.c);
      if (s === bs) { if (rankVal(p.c[1]) > rankVal(best.c[1])) best = p; }
      else if (s === t) best = p;
    }
    return best.s;
  }

  function tricksOf(board) {
    const tricks = [];
    for (let i = 0; i < board.plays.length; i += 4) {
      const cards = board.plays.slice(i, i + 4);
      const complete = cards.length === 4;
      tricks.push({ n: i / 4, cards, led: suitOf(cards[0].c), complete, winner: complete ? trickWinner(cards, board.trump) : null });
    }
    return tricks;
  }

  /* Ki következik egy hívás után: az ütés közben a bal oldali szomszéd, az ütés végén a nyerő. */
  function nextSeat(board) {
    const tricks = tricksOf(board);
    const last = tricks[tricks.length - 1];
    if (!last) return board.sel;
    const lastPlay = last.cards[last.cards.length - 1];
    if (!last.complete) return lho(lastPlay.s);
    return last.winner || lho(lastPlay.s);
  }

  /* ---------- Következtetés ---------- */

  const clone2 = m => m.map(r => r.slice());

  /* 4×4 hossz-mátrix (ülés × szín) intervallumainak szűkítése:
     minden kéz 13 lapos, minden színből 13 lap van. */
  function propagate(lo0, hi0) {
    const lo = clone2(lo0), hi = clone2(hi0);
    for (let guard = 0; guard < 60; guard++) {
      let changed = false;
      for (let p = 0; p < 4; p++) for (let s = 0; s < 4; s++) {
        let rowHi = 0, rowLo = 0, colHi = 0, colLo = 0;
        for (let t = 0; t < 4; t++) if (t !== s) { rowHi += hi[p][t]; rowLo += lo[p][t]; }
        for (let q = 0; q < 4; q++) if (q !== p) { colHi += hi[q][s]; colLo += lo[q][s]; }
        const nlo = Math.max(lo[p][s], 13 - rowHi, 13 - colHi);
        const nhi = Math.min(hi[p][s], 13 - rowLo, 13 - colLo);
        if (nlo > nhi) return { ok: false, lo, hi };
        if (nlo !== lo[p][s] || nhi !== hi[p][s]) { lo[p][s] = nlo; hi[p][s] = nhi; changed = true; }
      }
      if (!changed) break;
    }
    return { ok: true, lo, hi };
  }

  /* Egydimenziós változat: a négy kéz pontjainak összege adott (40). */
  function propagateSum(lo0, hi0, total) {
    const lo = lo0.slice(), hi = hi0.slice();
    for (let guard = 0; guard < 20; guard++) {
      let changed = false;
      for (let p = 0; p < 4; p++) {
        let oHi = 0, oLo = 0;
        for (let q = 0; q < 4; q++) if (q !== p) { oHi += hi[q]; oLo += lo[q]; }
        const nlo = Math.max(lo[p], total - oHi), nhi = Math.min(hi[p], total - oLo);
        if (nlo > nhi) return { ok: false, lo, hi };
        if (nlo !== lo[p] || nhi !== hi[p]) { lo[p] = nlo; hi[p] = nhi; changed = true; }
      }
      if (!changed) break;
    }
    return { ok: true, lo, hi };
  }

  function analyze(board) {
    const me = board.me;
    const tricks = tricksOf(board);
    const played = new Map();
    const playedBy = { N: [], E: [], S: [], W: [] };
    const showOut = {};
    SEATS.forEach(p => { showOut[p] = { S: false, H: false, D: false, C: false }; });
    tricks.forEach(t => t.cards.forEach((p, k) => {
      played.set(p.c, { s: p.s, t: t.n });
      playedBy[p.s].push(p.c);
      if (k > 0 && suitOf(p.c) !== t.led) showOut[p.s][t.led] = true;
    }));

    const heldBy = new Map();
    SEATS.forEach(p => board.held[p].forEach(c => heldBy.set(c, p)));
    const cnt = (arr, s) => arr.filter(c => suitOf(c) === s).length;
    const holding = {};      // még kézben lévő, „nála van” lapok
    SEATS.forEach(p => { holding[p] = board.held[p].filter(c => !played.has(c)); });
    const myKnown = new Set([...board.held[me], ...playedBy[me]]);
    const myComplete = myKnown.size >= 13;

    const playedLen = SEATS.map(p => SUITS.map(s => cnt(playedBy[p], s)));
    const holdLen = SEATS.map(p => SUITS.map(s => cnt(holding[p], s)));

    // Tények: kihívott lapok, színhiány, a saját kezem
    const fLo = [], fHi = [];
    SEATS.forEach((p, i) => {
      fLo[i] = []; fHi[i] = [];
      SUITS.forEach((s, j) => {
        const k = p === me ? cnt([...myKnown], s) : playedLen[i][j];
        const exact = showOut[p][s] || (p === me && myComplete);
        fLo[i][j] = k; fHi[i][j] = exact ? k : 13;
      });
    });
    const facts = propagate(fLo, fHi);
    const factsOk = facts.ok;
    const F = factsOk ? facts : { lo: fLo, hi: fHi };

    // Becslés: a megadott eloszlás és a „nála van” lapok (másoknál feltételezés)
    const estOf = i => {
      const p = SEATS[i];
      if (p === me) return [];
      return SUITS.map((s, j) => {
        const r = board.est[p][s];
        const minHeld = playedLen[i][j] + holdLen[i][j];
        if (!r && !holdLen[i][j]) return null;
        return [j, [Math.max(r ? r[0] : 0, minHeld), r ? r[1] : 13]];
      }).filter(Boolean);
    };
    const apply = seats => {
      const lo = clone2(F.lo), hi = clone2(F.hi);
      for (const i of seats) for (const [j, r] of estOf(i)) {
        lo[i][j] = Math.max(lo[i][j], r[0]); hi[i][j] = Math.min(hi[i][j], r[1]);
        if (lo[i][j] > hi[i][j]) return { ok: false };
      }
      return propagate(lo, hi);
    };
    const withEst = [0, 1, 2, 3].filter(i => estOf(i).length);
    const conflicts = factsOk ? withEst.filter(i => !apply([i]).ok).map(i => SEATS[i]) : [];
    let est = factsOk ? apply(withEst.filter(i => !conflicts.includes(SEATS[i]))) : { ok: false };
    const together = est.ok;
    if (!est.ok) est = F;

    // Pontok (HCP): a négy kéz összesen 40 pontos
    const unseen = ALL_CARDS.filter(c => !played.has(c) && !heldBy.has(c));
    const room = (i, j) => est.hi[i][j] - playedLen[i][j] - holdLen[i][j];
    const canHold = (i, c) => !(SEATS[i] === me && myComplete) && room(i, SUITS.indexOf(suitOf(c))) > 0;
    const hSum = arr => sum(arr.map(hcpOf));
    const hPlayed = SEATS.map(p => hSum(playedBy[p]));
    const hHeld = SEATS.map(p => hSum(holding[p]));
    const hLo = SEATS.map((p, i) => hPlayed[i] + hHeld[i]);
    const hPool = SEATS.map((p, i) => hLo[i] + hSum(unseen.filter(c => canHold(i, c))));
    let hBase = propagateSum(hLo, SEATS.map((p, i) => (p === me && myComplete ? hLo[i] : hPool[i])), 40);
    if (!hBase.ok) hBase = { lo: hLo, hi: hPool };
    const applyH = seats => {
      const lo = hBase.lo.slice(), hi = hBase.hi.slice();
      for (const i of seats) {
        const r = board.hcp[SEATS[i]];
        lo[i] = Math.max(lo[i], r[0]); hi[i] = Math.min(hi[i], r[1]);
        if (lo[i] > hi[i]) return { ok: false };
      }
      return propagateSum(lo, hi, 40);
    };
    const withH = [0, 1, 2, 3].filter(i => SEATS[i] !== me && board.hcp[SEATS[i]]);
    const hConflicts = withH.filter(i => !applyH([i]).ok).map(i => SEATS[i]);
    let H = applyH(withH.filter(i => !hConflicts.includes(SEATS[i])));
    const hTogether = H.ok;
    if (!H.ok) H = hBase;

    // Hol lehet egy még ismeretlen helyű lap? Színhossz és pontok alapján.
    const loc = new Map();
    for (const c of unseen) {
      const v = hcpOf(c);
      let can = SEATS.filter((p, i) => canHold(i, c) && v <= H.hi[i] - hLo[i]);
      // ha valakinek ez a figura nélkül nem jönne ki a minimális pontja, nála kell lennie
      const must = can.filter(p => { const i = seatIdx(p); return v > 0 && hPool[i] - v < H.lo[i]; });
      if (must.length === 1) can = must;
      loc.set(c, can.length === 1 ? can[0] : null);
    }

    // Ülésenként: ismert lapok, színenként mennyi maradhatott, pontok
    const seat = {};
    SEATS.forEach((p, i) => {
      const left = 13 - playedBy[p].length;
      const mine = new Set([...playedBy[p], ...board.held[p]]);
      seat[p] = {
        left,
        conflict: conflicts.includes(p) || hConflicts.includes(p),
        lenConflict: conflicts.includes(p),
        suits: SUITS.map((s, j) => ({
          suit: s,
          est: board.est[p][s],
          played: playedLen[i][j],
          void: showOut[p][s],
          holding: holding[p].filter(c => suitOf(c) === s),
          cards: [...mine].filter(c => suitOf(c) === s)
            .sort((a, b) => rankVal(b[1]) - rankVal(a[1]))
            .map(c => ({ c, played: played.has(c), sure: p === me })),
          rem: [Math.max(0, est.lo[i][j] - playedLen[i][j]), Math.max(0, est.hi[i][j] - playedLen[i][j])],
          orig: [est.lo[i][j], est.hi[i][j]],
        })),
        hcp: {
          est: board.hcp[p],
          played: hPlayed[i],
          held: hHeld[i],
          range: [H.lo[i], H.hi[i]],
          rem: [Math.max(0, H.lo[i] - hPlayed[i]), Math.max(0, H.hi[i] - hPlayed[i])],
          conflict: hConflicts.includes(p),
        },
      };
    });

    const errors = [];
    if (!factsOk) errors.push('A kihívott lapok ellentmondanak egymásnak (pl. valaki színt adott, miután korábban nem követett). Nézd át, és vonj vissza, ha elírás.');
    if (factsOk && !together && conflicts.length === 0) errors.push('A becsült eloszlások együtt nem jönnek ki 13 lapra színenként, ezért most csak a biztos adatok számítanak.');
    if (!hTogether && hConflicts.length === 0) errors.push('A becsült pontok együtt nem jönnek ki 40-re, ezért a pontbecslések most nem számítanak.');

    const last = tricks[tricks.length - 1];
    return {
      tricks, current: last && !last.complete ? last : last || null,
      played, playedBy, showOut, heldBy, holding, myComplete, unseen, loc, seat, conflicts, hConflicts, errors,
      done: board.plays.length >= 52,
    };
  }

  /* ---------- Ellenőrzés bevitelkor ---------- */
  /* {ok:false, msg} – nem lehet; {ok:true, warn} – lehet, de gyanús (második koppintással megerősíthető). */
  function checkPlay(board, an, seat, card) {
    if (an.done) return { ok: false, msg: 'Mind az 52 lap lement.' };
    const pl = an.played.get(card);
    if (pl) return { ok: false, msg: `${cardName(card)} már lement (${pl.t + 1}. ütés, ${pl.s}).` };
    const h = an.heldBy.get(card);
    if (h === board.me && seat !== board.me) return { ok: false, msg: `${cardName(card)} a te lapod.` };
    if (seat === board.me && an.myComplete && h !== board.me) return { ok: false, msg: `${cardName(card)} nincs a kezedben.` };
    const t = an.tricks[an.tricks.length - 1];
    if (t && !t.complete) {
      if (t.cards.some(p => p.s === seat)) return { ok: true, warn: `${seat} már hívott ebben az ütésben.` };
      if (suitOf(card) !== t.led && an.holding[seat].some(c => suitOf(c) === t.led))
        return { ok: true, warn: `${seat}-nél még van ${SYM[t.led]} (jelölted). Biztosan nem követ színt?` };
    }
    if (an.showOut[seat][suitOf(card)]) return { ok: true, warn: `${seat} korábban nem adott ${SYM[suitOf(card)]}-t. Biztosan?` };
    return { ok: true, moved: h && h !== seat ? h : null };
  }

  function checkHold(board, an, seat, card) {
    if (board.held[seat].includes(card)) return { ok: true, remove: true };
    const pl = an.played.get(card);
    if (pl) return { ok: false, msg: `${cardName(card)} már lement (${pl.s}).` };
    const h = an.heldBy.get(card);
    if (h === board.me) return { ok: false, msg: `${cardName(card)} a te lapod.` };
    if (seat === board.me && an.myComplete) return { ok: false, msg: 'A kezedben már 13 lap van.' };
    return { ok: true, moved: h || null };
  }

  /* ---------- Eloszlás-bevitel segédek ---------- */

  /* Koppintás a 0…7+ értékekre: első koppintás egy érték, a második kiterjeszti tartománnyá,
     ugyanarra újra koppintva törli. A „7+” = 7–13. */
  function tapRange(cur, v) {
    const val = v >= 7 ? [7, 13] : [v, v];
    if (!cur) return val;
    if (cur[0] === val[0] && cur[1] === val[1]) return null;
    if (val[1] < cur[0]) return [val[0], cur[1]];
    if (val[0] > cur[1]) return [cur[0], val[1]];
    return val;
  }

  function fmtRange(r, cap = 13) {
    if (!r) return '–';
    const [a, b] = r;
    if (a === b) return String(a);
    if (b >= cap) return a === 0 ? '?' : a + '+';
    return a + '–' + b;
  }

  return {
    SEATS, SUITS, RANKS, SYM, ALL_CARDS, MAX_HCP,
    rot, hcpOf, partner, lho, rho, suitOf, rankVal, rankLabel, cardName,
    newBoard, normalize, trickWinner, tricksOf, nextSeat, propagate, propagateSum, analyze,
    checkPlay, checkHold, tapRange, fmtRange,
  };
});
