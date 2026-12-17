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

console.log(`\n${n} teszt rendben.`);
