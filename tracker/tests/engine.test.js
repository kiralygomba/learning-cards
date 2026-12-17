// Futtatás: node tracker/tests/engine.test.js
'use strict';
const assert = require('assert');
const E = require('../engine.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };
const cards = s => s.split(/\s+/).filter(Boolean);

/* Mintaleosztás: én S vagyok, adu ♠, W indít. Lapok „ülés:lap” párokban. */
const SEQ = 'W:HK N:H4 E:H2 S:H3  W:HA N:H8 E:H6 S:H7  W:HQ N:S3 E:HJ S:C6  N:S6 E:S2 S:SQ W:S7  S:SA W:D3 N:ST E:S5';
const plays = cards(SEQ).map(x => ({ s: x[0], c: x.slice(2) }));
const MY = cards('SA SQ SJ S9 S4 H7 H3 DK DQ D5 CA CT C6');

function board(opts = {}) {
  const b = E.newBoard('S');
  b.trump = opts.trump === undefined ? 'S' : opts.trump;
  b.plays = (opts.plays || plays).slice();
  b.held.S = opts.my || MY.slice();
  return b;
}

test('ütés nyerője: adu, szan, ismeretlen adu', () => {
  const t = [{ s: 'W', c: 'HK' }, { s: 'N', c: 'S3' }, { s: 'E', c: 'HJ' }, { s: 'S', c: 'C6' }];
  assert.equal(E.trickWinner(t, 'S'), 'N');
  assert.equal(E.trickWinner(t, 'N'), 'W');
  assert.equal(E.trickWinner(t, null), null);
  assert.equal(E.trickWinner(t.map(p => ({ s: p.s, c: 'H' + p.c[1] })), null), 'W');
});

test('következő hívó: ütés közben balra, ütés végén a nyerő', () => {
  const b = board();
  assert.equal(E.nextSeat(b), 'S'); // az 5. ütést S vitte (♠A)
  b.plays.push({ s: 'S', c: 'SJ' });
  assert.equal(E.nextSeat(b), 'W');
});

test('színhiány felismerése és a hosszak szűkítése', () => {
  const an = E.analyze(board());
  assert.deepEqual(an.errors, []);
  assert.ok(an.showOut.W.S); assert.ok(an.showOut.N.H); assert.ok(an.showOut.S.H);
  // W-nek 1 pikkje volt: már nincs több
  assert.deepEqual(an.seat.W.suits[0].rem, [0, 0]);
  // N kőrje 2 volt (2-t hívott, aztán lopott)
  assert.deepEqual(an.seat.N.suits[1].orig, [2, 2]);
});

test('becslés: a szemben ülő 4+ pikk → a ♠8 helye kiderül', () => {
  const b = board();
  // ♠: én 5, W 1, N mutatott 3-at (♠3 ♠6 ♠10), E 2-t (♠2 ♠5). Kint: ♠K ♠8.
  b.est.N.S = [4, 4];
  b.est.E.S = [3, 3];
  const an = E.analyze(b);
  assert.deepEqual(an.conflicts, []);
  assert.deepEqual(an.seat.N.suits[0].rem, [1, 1]);
  assert.deepEqual(an.seat.E.suits[0].rem, [1, 1]);
});

test('becslés ütközése a tényekkel', () => {
  const b = board();
  b.est.W.S = [4, 13];      // W-nek „4+ pikkje van” – de már nem adott pikket
  b.est.W.H = [6, 13];
  const an = E.analyze(b);
  assert.deepEqual(an.conflicts, ['W']);
});

test('becslés: W 6+ kőr → E legfeljebb 3 kőr, és már egy sem maradt', () => {
  const b = board();
  b.est.W.H = [6, 13];
  const an = E.analyze(b);
  // kőr: én 2, N 2 → W+E = 9; E már 3-at hívott, W 6+
  assert.deepEqual(an.seat.E.suits[1].orig, [3, 3]);
  assert.deepEqual(an.seat.E.suits[1].rem, [0, 0]);
  assert.deepEqual(an.seat.W.suits[1].orig, [6, 6]);
});

test('„nála van”: feltételezett lap beszámít, és kihívásnál átkerül', () => {
  const b = board();
  b.held.W = ['CQ'];
  let an = E.analyze(b);
  assert.deepEqual(an.seat.W.suits[3].holding, ['CQ']);
  assert.ok(an.seat.W.suits[3].rem[0] >= 1);
  const r = E.checkPlay(b, an, 'E', 'CQ');
  assert.equal(r.ok, true); assert.equal(r.moved, 'W');
  assert.equal(E.checkHold(b, an, 'E', 'SA').ok, false); // az én lapom
});

test('ellenőrzés: lement lap, saját lap, színhiány', () => {
  const b = board();
  const an = E.analyze(b);
  assert.equal(E.checkPlay(b, an, 'W', 'HK').ok, false);
  assert.equal(E.checkPlay(b, an, 'W', 'SJ').ok, false);   // az enyém
  assert.equal(E.checkPlay(b, an, 'S', 'D2').ok, false);   // nincs a kezemben
  assert.ok(E.checkPlay(b, an, 'W', 'S8').warn);           // W már nem adott pikket
  assert.ok(!E.checkPlay(b, an, 'E', 'S8').warn);
});

test('tartomány koppintással', () => {
  let r = E.tapRange(null, 5); assert.deepEqual(r, [5, 5]);
  r = E.tapRange(r, 7); assert.deepEqual(r, [5, 13]);
  assert.equal(E.fmtRange(r), '5+');
  r = E.tapRange(r, 6); assert.deepEqual(r, [6, 6]);
  r = E.tapRange(r, 6); assert.equal(r, null);
  assert.equal(E.fmtRange([2, 3]), '2–3');
});

test('normalize: hibás adat kiszűrése', () => {
  const b = E.normalize({ me: 'X', plays: [{ s: 'N', c: 'SA' }, { s: 'E', c: 'SA' }, { s: 'Q', c: 'H2' }], est: { W: { S: [6, 2] } } });
  assert.equal(b.me, 'S');
  assert.equal(b.plays.length, 1);
  assert.equal(b.est.W.S, null);
});

test('ülésenkénti lapok: a kihívott lap az ülésnél marad, áthúzva', () => {
  const b = board();
  b.held.W = ['CQ'];
  const an = E.analyze(b);
  const wH = an.seat.W.suits[1].cards;
  assert.deepEqual(wH.map(x => x.c), ['HA', 'HK', 'HQ']);
  assert.ok(wH.every(x => x.played));
  assert.deepEqual(an.seat.W.suits[3].cards, [{ c: 'CQ', played: false, sure: false }]);
  const sS = an.seat.S.suits[0].cards;
  assert.deepEqual(sS.map(x => x.c + (x.played ? '-' : '')), ['SA-', 'SQ-', 'SJ', 'S9', 'S4']);
});

test('pontok: kihívott figurák, 40-es összeg, becslés', () => {
  const b = board();
  let an = E.analyze(b);
  // W hívott ♥AKQ = 9 pontot
  assert.equal(an.seat.W.hcp.played, 9);
  assert.equal(an.seat.W.hcp.range[0], 9);
  // én 16 pont vagyok; a 40-ből 24 van a többieknél
  assert.deepEqual(an.seat.S.hcp.range, [16, 16]);
  b.hcp.W = [10, 16];
  b.hcp.N = [6, 9];
  an = E.analyze(b);
  assert.deepEqual(an.seat.W.hcp.rem, [1, 7]);
  assert.deepEqual(an.hConflicts, []);
  // E: 40 - 16 - (W max 16) - (N max 9) = legalább -1 → 0; legfeljebb 40-16-10-6 = 8
  assert.equal(an.seat.E.hcp.range[1], 8);
  b.hcp.W = [0, 5];          // ellentmond: már 9 pontot hívott
  an = E.analyze(b);
  assert.deepEqual(an.hConflicts, ['W']);
});

test('pontok: ha a minimum csak egy figurával jön ki, az nála van', () => {
  // Én 31 pontot tartok; kint csak ♦A ♣A ♣J (9 pont). W legalább 9-et mutatott a licittel,
  // így mindhárom figurának nála kell lennie, pedig N és E pontjairól nem mondtunk semmit.
  const b = E.newBoard('S');
  b.held.S = 'SA SK SQ SJ HA HK HQ HJ DK DQ DJ CK CQ'.split(' ');
  b.hcp.W = [9, 12];
  const an = E.analyze(b);
  assert.equal(an.loc.get('DA'), 'W');
  assert.equal(an.loc.get('CA'), 'W');
  assert.equal(an.loc.get('CJ'), 'W');
  assert.equal(an.loc.get('C2'), null);
});

test('normalize: hibás pontsáv kiszűrése', () => {
  const b = E.normalize({ hcp: { W: [12, 14], N: [20, 10], E: [0, 99] } });
  assert.deepEqual(b.hcp.W, [12, 14]);
  assert.equal(b.hcp.N, null);
  assert.equal(b.hcp.E, null);
});

console.log(`\n${n} teszt rendben.`);
