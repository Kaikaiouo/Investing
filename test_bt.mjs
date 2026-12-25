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
  assert.deepEqual([...bt.streak([5, 3, 0, -1, -2, 4, NaN, 1])].map(v => Number.isNaN(v) ? null : v), [1, 2, 0, -1, -2, 1, null, null]);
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

test('比較的對象是「隨便挑一天買、抱一樣久」', () => {
  const S = make(wave(700)), R = bt.run(S, { buy: [{ k: 'above', n: 20 }], sell: [{ k: 'days', n: 10 }] }, NO), all = [];
  for (let e = R.from + 1; e <= 699 && e + 10 < 700; e++) all.push(S.o[e + 10] / S.o[e] - 1); near(bt.pace(S, NO, R.from, 699)(10).avg, all.reduce((a, b) => a + b, 0) / all.length);
  const done = R.trades.filter(t => t.why !== 'open'); assert.ok(done.every(t => t.x - t.e === 10)); near(R.any.avg, R.trades.reduce((s, t) => s + bt.pace(S, NO, R.from, 699)(t.x - t.e).avg, 0) / R.trades.length);
  const up = make(Array.from({ length: 400 }, (_, i) => 100 * 1.001 ** i)), Q = bt.run(up, { buy: [{ k: 'twdup', n: 5, x: 1 }], sell: [{ k: 'days', n: 20 }] }, NO); assert.equal(Q, null);
});

test('穩定上漲的股票，抱得短的買點不會因為賺得少就被說沒用', () => {
  const c = Array.from({ length: 900 }, (_, i) => 100 * 1.001 ** i), S = make(c), M = bt.pace(S, NO, 0, 899); near(M(5).avg, 1.001 ** 5 - 1, 1e-9); near(M(50).avg, 1.001 ** 50 - 1, 1e-9); near(M(2000).avg, 1.001 ** 2000 * 1.001 ** (2000 / 899) - 1, .02);
});

test('還沒賣掉的虧損也要算進平均', () => {
  const c = [...Array(30).fill(100), 90, 95, 110, 121, 118, 60, 55, 50, ...Array(40).fill(50)], S = make(c), R = bt.run(S, { buy: [{ k: 'above', n: 5 }], sell: [{ k: 'take', x: 60 }] }, { buy: 0, sell: .004 });
  assert.equal(R.trades.length, 1); assert.equal(R.trades[0].why, 'open'); assert.equal(R.n, 1); near(R.avg, 50 * .996 / R.trades[0].pb - 1); assert.ok(R.avg < -.5); assert.equal(R.win, 0);
});

test('結論：會賠錢的不能說有效，門檻要嚴', () => {
  const h = [{ n: 15, avg: .05, any: .01 }, { n: 15, avg: .05, any: .01 }], X = { n: 30, avg: .05, total: 1, any: { avg: .01 }, luck: .005, half: h };
  assert.equal(bt.verdict({ n: 5 }), 'few'); assert.equal(bt.verdict(X), 'good'); assert.equal(bt.verdict({ ...X, avg: -.01, any: { avg: -.05 } }), 'lose'); assert.equal(bt.verdict({ ...X, total: -.2 }), 'lose');
  assert.equal(bt.verdict({ ...X, luck: .03 }), 'maybe'); assert.equal(bt.verdict({ ...X, luck: .2 }), 'flat'); assert.equal(bt.verdict({ ...X, half: [h[0], { n: 15, avg: .005, any: .01 }] }), 'flat'); assert.equal(bt.verdict({ ...X, avg: .001, any: { avg: .02 }, luck: .97 }), 'no'); assert.equal(bt.verdict({ ...X, avg: .015, any: { avg: .02 }, luck: .6 }), 'flat');
});

test('剛好碰到停損價算碰到，剛好等於均線不算站上；連買的起點不知道就先不算', () => {
  const S = make(Array(40).fill(72)); S.l[12] = 68.4; assert.equal(bt.trade(S, 10, { stop: 5, on: [] }, bt.locks(S), NO).x, 12);
  const Q = make(Array(80).fill(0).map((_, i) => 10.1)); assert.equal(bt.on(Q, { k: 'above', n: 60 }).filter(v => v === 1).length, 0); assert.equal(bt.on(Q, { k: 'below', n: 60 }).filter(v => v === 1).length, 0);
  assert.deepEqual([...bt.streak([NaN, 5, 6, -1, -2, 3])].map(v => Number.isNaN(v) ? null : v), [null, null, null, -1, -2, 1]); assert.deepEqual([...bt.streak([5, 6])], [1, 2]);
});

test('打亂的股價上，被說「有效」和「可能有幫助」的比例要很低', () => {
  const seen = { good: 0, maybe: 0, all: 0 }; for (let s = 1; s <= 80; s++) { let p = 100, z = s * 7919; const c = [], u = () => { z = z + 0x6D2B79F5 | 0; let q = Math.imul(z ^ z >>> 15, 1 | z); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; }; for (let i = 0; i < 2500; i++) { p *= 1 + .0005 + .02 * Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.2831853 * u()); c.push(p); }
    const S = make(c); for (const [buy, sell] of [[{ k: 'above', n: 60 }, [{ k: 'stop', x: 8 }, { k: 'below', n: 60 }]], [{ k: 'high', n: 60 }, [{ k: 'take', x: 10 }]], [{ k: 'under', n: 20, x: 5 }, [{ k: 'days', n: 20 }]]]) { const v = bt.verdict(bt.run(S, { buy: [buy], sell }, { buy: .0014, sell: .0044 })); seen.all++; if (v in seen) seen[v]++; } }
  assert.ok(seen.good / seen.all <= .03, JSON.stringify(seen)); assert.ok(seen.maybe / seen.all <= .05, JSON.stringify(seen));
});

test('賣出條件要買進後才成立：買的時候本來就在均線下面，不算跌破', () => {
  const c = [...Array(30).fill(100), 70, 71, 72, 73, 74, 75, 95, 120, 125, 80, 80, ...Array(30).fill(80)], S = make(c), P = bt.plan(S, [{ k: 'below', n: 20 }]), t = bt.trade(S, 32, P, bt.locks(S), NO);
  assert.equal(bt.on(S, { k: 'below', n: 20 })[33], 1); assert.equal(t.x, 40); assert.equal(c[39], 80); // 37 天才站上，39 天收盤跌破，40 天開盤賣
});

test('買進後和賣掉後的走勢：從買價和賣價算起，和平常的每一天比', () => {
  const c = [...Array(30).fill(100), 90, 95, 110, 121, 118, 100, 98, 96, 97, 99, 101, 103, 105, ...Array(60).fill(110)], S = make(c), rule = { buy: [{ k: 'above', n: 5 }], sell: [{ k: 'stop', x: 10 }] }, R = bt.run(S, rule, NO), t = R.trades[0], A = bt.after(S, R, [5]), G = bt.gone(S, R, [5]);
  assert.equal(t.why, 'stop'); near(A[0].avg, R.sig.filter(i => i + 5 < c.length).map(i => S.c[i + 5] / S.o[i + 1] - 1).reduce((a, v, _, l) => a + v / l.length, 0)); near(G[0].avg, S.c[t.x + 5] / t.ps - 1); assert.equal(G[0].n, 1); assert.equal(G[0].err, null);
  const all = []; for (let i = R.from; i < c.length - 5; i++) all.push(S.c[i + 5] / S.c[i] - 1); near(G[0].any, all.reduce((a, v) => a + v, 0) / all.length);
});

test('劇本的賣出提醒：從買進後開始看，取最早碰到的那一天', () => {
  const c = [...Array(30).fill(100), 104, 106, 108, 107, 95, 94, 99, 103, 105, 112, 111, ...Array(10).fill(111)], S = make(c), day = i => S.d[i], lot = { date: day(31), cost: 106, n: 1000 };
  assert.deepEqual(bt.leave(S, [{ k: 'stop', x: 10 }], lot), [day(34), '比買價跌 10% 就停損']); // 95.4 元，34 天收 95。之後漲回去也要說
  assert.equal(bt.leave(S, [{ k: 'stop', x: 15 }], lot), null);
  assert.deepEqual(bt.leave(S, [{ k: 'stop', x: 10 }, { k: 'below', n: 20 }], lot)[0], day(34)); assert.equal(bt.leave(S, [{ k: 'below', n: 20 }], lot)[0], day(34));
  assert.equal(bt.leave(S, [{ k: 'take', x: 5 }], lot)[0], day(39)); assert.equal(bt.leave(S, [{ k: 'days', n: 5 }], lot)[0], day(35)); assert.equal(bt.leave(S, [{ k: 'trail', x: 10 }], lot)[0], day(34)); // 最高 108，回落 10% 是 97.2
  const T = make(c); T.l[31] = 90; T.h[31] = 130; assert.equal(bt.leave(T, [{ k: 'stop', x: 15 }], lot), null); assert.equal(bt.leave(T, [{ k: 'take', x: 20 }], lot), null); // 買進當天的高低點不算
  assert.equal(bt.leave(S, [{ k: 'stop', x: 10 }], { ...lot, div: 2000 }), null); // 每股領過 2 元，停損價變 93.6
  assert.equal(bt.leave(S, [{ k: 'stop', x: 10 }], { ...lot, date: '2999-01-01' }), null);
});

test('已經公布但還沒到的分割，不能先套用在現在的價格上', () => {
  const d = ['2026-12-23', '2026-12-24'], c = [540, 531]; assert.deepEqual([...bt.restore(d, [c], [['2026-12-28', .25]])[0]], [540, 531]);
  assert.deepEqual([...bt.restore([...d, '2026-12-28'], [[...c, 133]], [['2026-12-28', .25]])[0]], [135, 132.75, 133]);
});
