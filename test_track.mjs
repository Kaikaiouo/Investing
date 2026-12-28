import test from 'node:test';
import assert from 'node:assert/strict';
import { step, live, gain, answer, todo, PLAN } from './track.mjs';
import { FEE } from './bt.js';
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), num = s => +s.replace(/-/g, ''), N = 120;
const E = { tw: { d: Array.from({ length: N }, (_, i) => num(day(i))), ix: Array(N).fill(100), fx: Array(N).fill(32) }, us: { d: Array.from({ length: N }, (_, i) => num(day(i))), sx: Array(N).fill(1), vx: Array(N).fill(15), sp: Array(N).fill(1) } };
// 0050 一直是 50 元；1101 第 80 天收盤急跌到 70，隔天 72 開盤，之後慢慢漲
const p1 = i => i < 80 ? 100 : 70 + (i - 80) * .8, row = (c, o = c, h = Math.max(o, c) * 1.001, l = Math.min(o, c) * .999) => [c, c, 1000, 0, 0, 0, o, h, l];
const days = Array.from({ length: N }, (_, i) => { const r = { '0050': row(50), 1101: row(p1(i), i === 81 ? 72 : p1(i)), 2330: row(500) }; return { day: day(i), r, c: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v[0]])) }; });
const quiet = { over: false, sets: {} }, hit = { over: false, sets: { dip20: [['1101', 1]] } }, near = (a, b, t = 1) => assert.ok(Math.abs(a - b) <= t, `${a} 應該是 ${b}`);
const play = (to, scans, D = days, adj = {}, from = 79) => { let st = {}; for (let i = from; i <= to; i++) st = step(st, D.slice(0, i + 1), E, adj, scans[i] || quiet); return st; };

test('第一天只記訊號，下一個交易日開盤才全部買 0050；沒有訊號就和一直抱一樣', () => {
  const a = play(79, {}); assert.deepEqual(a.acct.eq, []); assert.equal(a.start, day(79));
  const b = play(95, {}); assert.equal(b.acct.eq.length, 16); for (const [, x, y] of b.acct.eq) assert.equal(x, y); near(b.acct.eq[0][1], PLAN.money / (1 + FEE + PLAN.slip / 2));
});
test('收盤成立，隔天開盤用總資產的二十分之一買；碰到賣出條件，再隔天開盤賣', () => {
  const a = play(81, { 80: hit }), h = a.acct.hold[0]; assert.equal(h.c, '1101'); assert.equal(h.on, day(81)); assert.equal(h.pb, 72); near(h.q * 72 * (1 + FEE + PLAN.slip), PLAN.money / (1 + FEE + PLAN.slip / 2) / 20, .1);
  assert.deepEqual(a.sig, [[day(80), 'dip20', '1101', null, null, null, null]]); const z = play(119, { 80: hit }).acct; assert.equal(z.hold.length, 1); assert.equal(z.deals.length, 0);
  const D = structuredClone(days); for (let i = 104; i < N; i++) { D[i].r[1101] = row(80); D[i].c[1101] = 80; } // 漲過月線以後又跌破，隔天開盤賣
  const s = play(110, { 80: hit }, D).acct; assert.equal(s.hold.length, 0); assert.equal(s.deals.length, 1); assert.equal(s.deals[0][2], day(105)); assert.equal(s.deals[0][4], 80); near(s.deals[0][5], 80 * (1 - FEE - .003 - PLAN.slip) / (72 * (1 + FEE + PLAN.slip)) - 1, 1e-4);
});
test('大盤在年線上面不買；已經有的不重複買；開盤鎖漲停買不到', () => {
  assert.equal(play(82, { 80: { ...hit, over: true } }).acct.hold.length, 0); assert.equal(play(83, { 80: hit, 81: hit, 82: hit }).acct.hold.length, 1);
  const D = structuredClone(days); D[81].r[1101] = row(77, 77, 77, 77); D[81].c[1101] = 77; assert.equal(play(82, { 80: hit }, D).acct.hold.length, 0);
});
test('除息和分割不會讓帳戶憑空變多變少', () => {
  const D = structuredClone(days), cut = (c, i, f) => { for (let k = i; k < N; k++) { D[k].r[c] = D[k].r[c].map((v, j) => [0, 1, 6, 7, 8].includes(j) ? v * f : v); D[k].c[c] = D[k].r[c][0]; } };
  cut('0050', 90, .25); cut('1101', 95, .95); const adj = { '0050': [[num(day(90)), .25]], 1101: [[num(day(95)), .95]] }, a = play(100, { 80: hit }).acct.eq, b = play(100, { 80: hit }, D, adj).acct.eq;
  a.forEach((v, i) => { near(v[1], b[i][1]); near(v[2], b[i][2]); });
});
test('0050 停止交易那幾天：不買股票，賣掉的錢先留現金，恢復以後再買回來', () => {
  const D = structuredClone(days); for (const i of [85, 86, 87]) { delete D[i].r['0050']; delete D[i].c['0050']; }
  const a = play(86, { 84: hit }, D).acct, b = play(88, {}, D).acct; assert.equal(a.hold.length, 0); assert.equal(a.eq.at(-1)[1], a.eq.at(-3)[1]); assert.equal(b.cash, 0); assert.equal(b.eq.at(-1)[1], b.eq.at(-1)[2]);
});
test('0050 全部換成股票以後，拿來比的那 100 萬不能被重設', () => {
  const a = { cash: 0, unit: 0, base: 20000, z: 50, hold: [{ c: '2330', on: day(80), pb: 500, q: 2000, px: 500 }], deals: [], buy: [], eq: [[day(84), 1e6, 1e6]] }, b = live(a, days.slice(0, 86), E, {});
  assert.equal(b.base, 20000); assert.deepEqual(b.eq.at(-1), [day(85), 1e6, 1e6]);
});
test('對答案：隔天開盤買到第 20 天收盤，配息要還原；沒到的留白，之後補上就不再變', () => {
  assert.equal(gain('1101', 80, 20, days, {}), p1(100) / 72 - 1); assert.equal(gain('1101', 80, 39, days.slice(0, 100), {}), null);
  const D = structuredClone(days); for (let k = 90; k < N; k++) { D[k].r[1101] = D[k].r[1101].map((v, j) => [0, 1, 6, 7, 8].includes(j) ? v * .9 : v); D[k].c[1101] *= .9; }
  near(gain('1101', 80, 20, D, { 1101: [[num(day(90)), .9]] }), p1(100) / 72 - 1, 1e-9);
  const sig = [[day(80), 'dip20', '1101', null, null, null, null]], early = answer(sig, days.slice(0, 91), {}); assert.equal(early.sig[0][3], null); assert.equal(early.now.dip20[0], 1); near(early.now.dip20[1], p1(90) / 72 - 1, 1e-4);
  const done = answer(sig, days.slice(0, 101), {}); near(done.sig[0][3], p1(100) / 72 - 1, 1e-4); near(done.sig[0][4], (p1(100) / 72 - 1) / 2, 1e-4); assert.equal(done.sig[0][5], null); assert.deepEqual(done.now, {}); // 另一檔熱門股沒漲沒跌，平均是一半
  assert.deepEqual(answer(done.sig, days.slice(0, 110), {}).sig, done.sig);
});
test('兩個市場都齊、大盤也有的日子才處理，中間缺一天就停下來等', () => {
  const ok = { ok: { 上市: 1, 上櫃: 1 } }, half = { ok: { 上市: 1 } }, d = i => [day(i), {}];
  assert.deepEqual(todo(day(80), [d(81), d(82), d(83)], [[day(81), ok], [day(82), ok], [day(83), half]], E), [day(81), day(82)]); assert.deepEqual(todo(day(80), [d(81), d(82)], [[day(82), ok]], E), []);
  assert.deepEqual(todo(day(118), [], [[day(119), ok], [day(120), ok]], E), [day(119)]);
});
