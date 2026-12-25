import test from 'node:test';
import assert from 'node:assert/strict';
import * as bt from './bt.js';

const NO = { buy: 0, sell: 0 };
const day = i => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
/** 用收盤價做一檔假股票：開盤等於前一天收盤 */
function make(c, o = {}) {
  const n = c.length, S = { d: c.map((_, i) => day(i)), c: Float64Array.from(c), o: Float64Array.from(c, (_, i) => c[Math.max(0, i - 1)]) };
  S.h = Float64Array.from(c, (v, i) => Math.max(v, S.o[i])); S.l = Float64Array.from(c, (v, i) => Math.min(v, S.o[i]));
  for (const k of ['v', 'f', 't', 'fx', 'ix', 'vx', 'sx']) S[k] = new Float64Array(n).fill(k === 'v' ? 1000 : NaN);
  return Object.assign(S, o);
}
const wave = n => { let p = 100, s = 7; const c = []; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) % 2147483648; p *= 1 + (s / 2147483648 - .49) * .05; c.push(p); } return c; };
const flow = (n, k) => { let s = k; return Float64Array.from({ length: n }, () => { s = (s * 1103515245 + 12345) % 2147483648; return Math.round((s / 2147483648 - .5) * 2000); }); };
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} 應該是 ${b}`);

test('均線、創高、連買天數', () => {
  assert.deepEqual([...bt.sma([1, 2, 3, 4], 2)].slice(1), [1.5, 2.5, 3.5]); assert.ok(Number.isNaN(bt.sma([1, 2, 3], 2)[0]));
  assert.deepEqual([...bt.sma([1, NaN, 3, 5], 2)].map(v => Number.isNaN(v) ? null : v), [null, null, null, 4]);
  assert.deepEqual([...bt.edge([3, 1, 2, 5], 3, true)].slice(2), [3, 5]);
  assert.deepEqual([...bt.streak([5, 3, 0, -1, -2, 4, NaN, 1])].map(v => Number.isNaN(v) ? null : v), [1, 2, 0, -1, -2, 1, null, 1]);
});

test('除權息還原：配息不算下跌，一股變四股也接得起來', () => {
  const d = ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-06'], [c] = bt.restore(d, [[100, 95, 96, 24]], [['2025-01-02', .95], ['2025-01-06', .25]]);
  near(c[1] / c[0], 1); near(c[3] / c[2], 1); near(c[2] / c[1], 96 / 95); near(c[3], 24);
});

test('對齊美股：台股收盤時，當天的美股還沒開盤，只能用前一天的', () => {
  const d = ['2025-01-02', '2025-01-03', '2025-01-06'], us = ['2025-01-01', '2025-01-02', '2025-01-03'];
  assert.deepEqual([...bt.align(d, us, [1, 2, 3], false)], [1, 2, 3]); assert.deepEqual([...bt.align(d, us, [1, 2, 3], true)], [2, 3, 3]);
});

test('收盤成立、隔天開盤買；收盤跌破、隔天開盤賣；費用照扣', () => {
  const c = [...Array(30).fill(100), 90, 95, 110, 120, 130, 90, 80, ...Array(40).fill(80)], S = make(c); S.o[33] = 111; S.h[33] = 121; S.o[36] = 88;
  const R = bt.run(S, { buy: [{ k: 'above', n: 5 }], sell: [{ k: 'below', n: 5 }] }, { buy: .001, sell: .004 });
  assert.equal(R.trades.length, 1); const t = R.trades[0]; assert.equal(t.i, 32); assert.equal(t.e, 33); assert.equal(t.pb, 111); assert.equal(t.x, 36); assert.equal(t.ps, 88);
  near(t.r, 88 * .996 / (111 * 1.001) - 1); near(R.eq.at(-1), 1 + t.r);
});

test('停損：盤中碰到用停損價，跳空跌破用開盤價，買進當天碰到要等隔天', () => {
  const P = { stop: 10, on: [] }, S = make(Array(40).fill(100)), L = bt.locks(S);
  S.l[12] = 85; near(bt.trade(S, 10, P, L, NO).ps, 90); assert.equal(bt.trade(S, 10, P, L, NO).x, 12);
  S.o[12] = 87; near(bt.trade(S, 10, P, L, NO).ps, 87);
  const Q = make(Array(40).fill(100)); Q.l[10] = 80; Q.o[11] = 82; const t = bt.trade(Q, 10, P, bt.locks(Q), NO); assert.equal(t.x, 11); near(t.ps, 82); near(t.dip, -.2);
});

test('停利、移動停利、抱滿天數；同一天停損停利都碰到，算停損', () => {
  const S = make(Array(40).fill(100)), L = bt.locks(S); S.h[12] = 125; near(bt.trade(S, 10, { take: 20, on: [] }, L, NO).ps, 120);
  S.l[12] = 85; assert.equal(bt.trade(S, 10, { take: 20, stop: 10, on: [] }, L, NO).why, 'stop');
  const c = [...Array(10).fill(100), 100, 120, 130, 118, 116, ...Array(10).fill(116)], Q = make(c), t = bt.trade(Q, 10, { trail: 10, on: [] }, bt.locks(Q), NO);
  assert.equal(t.why, 'trail'); assert.equal(t.x, 15); near(t.ps, 116); // 118 只比 130 低 9.2%，116 才超過一成
  const z = bt.trade(make(Array(40).fill(100)), 10, { days: 5, on: [] }, L, NO); assert.equal(z.x - z.e, 5);
});

test('鎖漲停買不到就放棄；鎖跌停賣不掉要等到打開', () => {
  const c = [...Array(30).fill(100), 90, 95, 104, 114.4, 115, ...Array(40).fill(115)], S = make(c); S.o[33] = S.h[33] = S.l[33] = S.c[33] = 114.4;
  const R = bt.run(S, { buy: [{ k: 'above', n: 5 }], sell: [{ k: 'days', n: 5 }] }, NO); assert.equal(R.miss, 1); assert.equal(R.trades.length, 0);
  const Q = make([...Array(12).fill(100), 90, 81, 85, ...Array(20).fill(85)]); for (const k of [12, 13]) Q.o[k] = Q.h[k] = Q.l[k] = Q.c[k];
  const t = bt.trade(Q, 10, { stop: 5, on: [] }, bt.locks(Q), NO); assert.equal(t.x, 14); near(t.ps, 81);
});

test('資料還沒公布就不算成立，也不會誤觸', () => {
  const S = make(wave(60)); S.f = flow(60, 3); S.f[59] = NaN; const a = bt.on(S, { k: 'fbuy', n: 1 }); assert.equal(a[59], -1); assert.equal(bt.state(S, [{ k: 'fbuy', n: 1 }])[0].known, false);
});

test('不偷看未來：後面的資料切掉重算，前面已經結束的買賣要一模一樣', () => {
  const n = 900, c = wave(n), full = make(c, { f: flow(n, 11), t: flow(n, 23), fx: Float64Array.from(wave(n), v => 30 + v / 100), ix: Float64Array.from(wave(n + 50).slice(50)), vx: flow(n, 5).map(v => 15 + Math.abs(v) / 100), sx: Float64Array.from(wave(n + 90).slice(90)) });
  const cut = m => Object.fromEntries(Object.entries(full).map(([k, v]) => [k, v.slice(0, m)]));
  for (const k in bt.COND) for (const m of [500, 731]) {
    const x = bt.on(full, bt.fresh(k)), y = bt.on(cut(m), bt.fresh(k)); assert.deepEqual([...x.slice(0, m)], [...y], k);
    const rule = { buy: [bt.fresh(k)], sell: [{ k: 'stop', x: 8 }, { k: 'below', n: 20 }, { k: 'days', n: 40 }] }, A = bt.run(full, rule, NO), B = bt.run(cut(m), rule, NO); if (!B) continue;
    const done = B.trades.filter(t => t.why !== 'open'); assert.deepEqual(done, A.trades.slice(0, done.length), k);
  }
});

test('隨便一天買的平均，等於每一天都買一次的平均；結論不會把運氣說成有效', () => {
  const S = make(wave(700)), R = bt.run(S, { buy: [{ k: 'above', n: 20 }], sell: [{ k: 'days', n: 10 }] }, NO), all = [];
  for (let i = R.from; i < 699; i++) all.push(bt.trade(S, i + 1, { days: 10, on: [] }, bt.locks(S), NO).r); near(R.any.avg, all.reduce((a, b) => a + b, 0) / all.length); assert.equal(R.any.n, all.length);
  assert.ok(R.luck > 0 && R.luck <= 1); assert.equal(bt.verdict({ n: 5 }), 'few'); assert.equal(bt.verdict({ n: 30, avg: .01, any: { avg: .02 } }), 'no');
  const h = [{ n: 15, avg: .05, any: .01 }, { n: 15, avg: .05, any: .01 }]; assert.equal(bt.verdict({ n: 30, avg: .05, any: { avg: .01 }, luck: .02, half: h }), 'good'); assert.equal(bt.verdict({ n: 30, avg: .05, any: { avg: .01 }, luck: .02, half: [h[0], { n: 15, avg: 0, any: .01 }] }), 'flat'); assert.equal(bt.verdict({ n: 30, avg: .05, any: { avg: .01 }, luck: .15, half: h }), 'maybe');
});

test('亂數股票上，被判定「過去有效」的比例要很低', () => {
  let good = 0, all = 0; for (let s = 1; s <= 60; s++) { let p = 100, z = s * 7919; const c = []; for (let i = 0; i < 1500; i++) { z = (z * 1103515245 + 12345) % 2147483648; p *= 1 + (z / 2147483648 - .5) * .06; c.push(p); }
    for (const k of ['above', 'high', 'under']) { const R = bt.run(make(c), { buy: [{ ...bt.fresh(k), n: 20 }], sell: [{ k: 'days', n: 20 }] }, NO); if (R && R.n >= 10) { all++; good += bt.verdict(R) === 'good'; } } }
  assert.ok(all > 100); assert.ok(good / all < .06, `${good}/${all}`);
});

test('賣出條件要買進後才成立：買的時候本來就在均線下面，不算跌破', () => {
  const c = [...Array(30).fill(100), 70, 71, 72, 73, 74, 75, 95, 120, 125, 80, 80, ...Array(30).fill(80)], S = make(c), P = bt.plan(S, [{ k: 'below', n: 20 }]), t = bt.trade(S, 32, P, bt.locks(S), NO);
  assert.equal(bt.on(S, { k: 'below', n: 20 })[33], 1); assert.equal(t.x, 40); assert.equal(c[39], 80); // 37 天才站上，39 天收盤跌破，40 天開盤賣
});
