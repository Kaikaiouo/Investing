// 整個帳戶照做會怎樣：錢有限，同時最多抱 N 檔，扣手續費、交易稅和滑價，再和直接抱 0050、隨便挑股票比。
// 前面的研究只看「一次買賣」。一次買賣比較好，不代表整個帳戶會贏：訊號會擠在同一天、錢常常閒著、賣掉之後不一定有下一個可以買。
// 用法：node research/account.mjs，再跑 node research/account.mjs near（把撿急跌的門檻、均線、大盤條件、賣法換成一百多種，看是不是剛好挑到）。環境變數 RUNS 是抽幾次，SLIP 是買賣各多付多少，CUT 是手續費打幾折。結果存成 research/account.json 和 near.json
import fs from 'node:fs';
import * as bt from '../bt.js';
import { GOOD, COMMON } from '../sets.js';
import { codes, stock, years, R, E } from './stock.mjs';

const RUNS = +(process.env.RUNS || 200), SLIP = +(process.env.SLIP || .001), CUT = +(process.env.CUT || 1), FROM = '2012-01-01';
const BUY = bt.FEE * CUT + SLIP, SELL = bt.FEE * CUT + .003 + SLIP;
// ETF 的交易稅是千分之一，價差也比較小
const BUY0 = bt.FEE * CUT + SLIP / 2, SELL0 = bt.FEE * CUT + .001 + SLIP / 2;

const iso = n => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6)}`;
const all = E.tw.d.map(iso), open = all.map((d, i) => E.tw.ix[i] > 0), Z = stock('0050'), day = all.filter((d, i) => open[i] && d >= FROM && d <= Z.d.at(-1)), at = new Map(day.map((d, i) => [d, i])), T = day.length;
// 大盤那天收盤在不在年線上面。收盤才知道，所以隔天開盤才用
const ixd = all.filter((d, i) => open[i]), ix = E.tw.ix.filter((v, i) => open[i]), ma = bt.sma(ix, 240), bull = new Uint8Array(T);
ixd.forEach((d, i) => { if (at.has(d)) bull[at.get(d)] = ix[i] > ma[i] ? 1 : 0; });

const L = [];
for (const c of codes) {
  if (c.startsWith('00')) continue;
  const S = stock(c); if (!S || S.d.length < 300) continue;
  const g = Int32Array.from(S.d, d => at.has(d) ? at.get(d) : -1), px = new Float64Array(T).fill(NaN);
  S.d.forEach((d, i) => { if (g[i] >= 0) px[g[i]] = S.c[i]; });
  for (let t = 1; t < T; t++) if (px[t] !== px[t]) px[t] = px[t - 1];
  // gone：後來下市的。最後一天就要賣掉，不能一直算在帳戶裡
  L.push({ c, S, g, px, lock: bt.locks(S), y: years[c] || new Set(), gone: S.d.at(-1) < day[T - 15] });
}
const z = new Float64Array(T).fill(NaN), zo = new Float64Array(T).fill(NaN);
Z.d.forEach((d, i) => { if (at.has(d)) { z[at.get(d)] = Z.c[i]; zo[at.get(d)] = Z.o[i]; } });
for (let t = 1; t < T; t++) if (z[t] !== z[t]) z[t] = zo[t] = z[t - 1];
console.log(L.length, '檔，其中後來下市', L.filter(s => s.gone).length, '｜', T, '天', day[0], day[T - 1], '｜滑價', SLIP, '手續費', CUT, '折｜抽', RUNS, '次');

const NEVER = T + 9, done = (s, q) => q.why === 'open' && !s.gone ? NEVER : s.g[q.x];
/** 一種買法的所有機會，照買進那天排好。sky：1 只在大盤年線上面買，0 只在年線下面買 */
function chances([, , buy, sell], sky) {
  const out = Array.from({ length: T }, () => []);
  L.forEach((s, k) => {
    const { S, g, lock } = s, { a } = bt.ready(S, buy), P = bt.plan(S, sell);
    for (let i = 1; i + 1 < S.d.length; i++) {
      if (!(a[i] === 1 && a[i - 1] === 0) || S.d[i] < FROM || !s.y.has(+S.d[i].slice(0, 4)) || lock[i + 1] === 1 || g[i + 1] < 0 || (sky != null && bull[g[i]] !== sky)) continue;
      const q = bt.trade(S, i + 1, P, lock, { buy: 0, sell: 0 });
      let m = 0; for (let j = Math.max(0, i - 19); j <= i; j++) m += S.c[j] * S.v[j];
      out[g[i + 1]].push({ k, m, x: done(s, q), pb: q.pb, ps: q.ps });
    }
  });
  return out;
}
const both = (...X) => Array.from({ length: T }, (_, t) => X.flatMap(x => x[t]));

let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
// ORDER=code：不抽，照代號順序買，拿來和另一套獨立寫的程式對帳。ORDER=money：成交金額大的先買，公開的模擬帳戶用這個規則
let order = process.env.ORDER || '';
const shuffle = l => { if (order) return l.sort(order === 'money' ? (a, b) => b.m - a.m : (a, b) => L[a.k].c < L[b.k].c ? -1 : 1); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

// 隨便挑：空幾檔，就從當年的熱門股裡抽幾檔，用和「創一年新高」一樣的賣法
const P0 = GOOD[0][3], pool = {}, memo = new Map();
const rowOf = L.map(s => { const m = new Int32Array(T).fill(-1); s.g.forEach((g, i) => { if (g >= 0) m[g] = i; }); return m; });
function anyone(t, free, pos) {
  const y = +day[t].slice(0, 4), l = pool[y] = pool[y] || L.map((s, k) => k).filter(k => L[k].y.has(y)), out = [];
  for (let j = 0; j < free * 6 && out.length < free; j++) {
    const k = l[Math.floor(rnd() * l.length)], s = L[k], i = rowOf[k][t];
    if (i < 1 || pos.has(k) || s.lock[i] === 1 || out.some(o => o.k === k)) continue;
    const key = k * 1e5 + i; let v = memo.get(key);
    if (!v) { s.plan = s.plan || bt.plan(s.S, P0); const q = bt.trade(s.S, i, s.plan, s.lock, { buy: 0, sell: 0 }); memo.set(key, v = { k, x: done(s, q), pb: q.pb, ps: q.ps }); }
    out.push(v);
  }
  return out;
}

/**
 * 跑一次帳戶。CH 是每天可以買的（沒給就是隨便挑），N 是最多抱幾檔，每檔放總資產的 1/N。
 * core：沒買股票的錢放 0050，有訊號才賣掉一部分去買；沒有 core 就是放現金，不算利息。
 * 同一天的訊號比空位多，用抽的。賣掉的錢隔天才能再買。
 */
function run(CH, N, core) {
  let cash = core ? 0 : 1, unit = core ? 1 / (zo[0] * (1 + BUY0)) : 0, n = 0, used = 0;
  const pos = new Map(), eq = new Float64Array(T);
  for (let t = 0; t < T; t++) {
    const size = (t ? eq[t - 1] : 1) / N; let free = N - pos.size;
    if (free > 0) for (const o of CH ? shuffle(CH[t].filter(o => !pos.has(o.k))) : t ? anyone(t, free, pos) : []) {
      if (free <= 0) break;
      if (pos.has(o.k)) continue;
      if (core && cash < size) { const q = Math.min(unit, (size - cash) / (zo[t] * (1 - SELL0))); cash += q * zo[t] * (1 - SELL0); unit -= q; }
      const put = Math.min(size, cash); if (put < size * .5) break;
      pos.set(o.k, { ...o, q: put / (o.pb * (1 + BUY)) }); cash -= put; free--; n++;
    }
    let v = 0;
    for (const [k, p] of pos) if (p.x <= t) { cash += p.q * p.ps * (1 - SELL); pos.delete(k); } else v += p.q * L[k].px[t];
    if (core && cash > 0) { unit += cash / (z[t] * (1 + BUY0)); cash = 0; }
    eq[t] = cash + unit * z[t] + v; used += v / eq[t];
  }
  return { eq, n, used: used / T };
}

/** 只做 0050。want(t) 是第 t 天收盤後決定要抱幾成，隔天開盤調整 */
function solo(want) {
  let cash = 1, unit = 0, w = null, n = 0; const eq = new Float64Array(T);
  for (let t = 0; t < T; t++) {
    const go = want(Math.max(0, t - 1));
    if (go != null && go !== w) {
      const aim = (cash + unit * zo[t]) * go, has = unit * zo[t];
      if (aim > has) { const b = Math.min(cash, aim - has); unit += b / (zo[t] * (1 + BUY0)); cash -= b; } else { const q = (has - aim) / zo[t]; unit -= q; cash += q * zo[t] * (1 - SELL0); }
      if (w != null) n++; w = go;
    }
    eq[t] = cash + unit * z[t];
  }
  return { eq, n, used: null };
}

const span = (a, b) => (Date.parse(day[b]) - Date.parse(day[a])) / 864e5 / 365.25, H = day.findIndex(d => d >= '2020-01-01'), WHOLE = span(0, T - 1);
const cagr = (eq, a, b) => (eq[b] / (a ? eq[a - 1] : 1)) ** (1 / span(a ? a - 1 : 0, b)) - 1;
const ends = key => { const out = []; for (let t = 0; t < T; t++) if (t === T - 1 || key(day[t]) !== key(day[t + 1])) out.push(t); return out; };
const YE = ends(d => d.slice(0, 4)), ME = ends(d => d.slice(0, 7)), steps = (eq, E) => E.map((t, i) => eq[t] / (i ? eq[E[i - 1]] : 1) - 1);
const E50 = z.map(v => v / zo[0] / (1 + BUY0)), Y50 = steps(E50, YE), M50 = steps(E50, ME);
const mid = (a, p = .5) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
/** 每個月比 0050 多賺多少，這個差距大概是誤差的幾倍。2 以上才不太像運氣 */
const sure = eq => { const d = steps(eq, ME).map((v, i) => Math.log1p(v) - Math.log1p(M50[i])), m = d.reduce((s, v) => s + v, 0) / d.length, sd = Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (d.length - 1)); return m / (sd / Math.sqrt(d.length)); };
/** 任選連續三年（從每個月底開始），有幾成的時候贏 0050 */
const three = eq => { let w = 0, n = 0; for (let i = 0; i + 36 < ME.length; i++) { const a = ME[i], b = ME[i + 36]; n++; if (eq[b] / eq[a] > E50[b] / E50[a]) w++; } return w / n; };
const facts = s => ({ year: cagr(s.eq, 0, T - 1), a: cagr(s.eq, 0, H - 1), b: cagr(s.eq, H, T - 1), fall: bt.fall(s.eq), worst: Math.min(...steps(s.eq, YE)), beat: steps(s.eq, YE).filter((v, i) => v > Y50[i]).length, three: three(s.eq), t: sure(s.eq), n: s.n / WHOLE, used: s.used });

const p = v => v == null ? '     –' : (v * 100).toFixed(1).padStart(6), out = { from: day[0], to: day[T - 1], runs: RUNS, slip: SLIP, cut: CUT, years: YE.length, rows: [] };
const base = facts({ eq: E50, n: 0, used: null });
function keep(id, name, N, X) {
  const o = { id, name, N, n: X.length };
  for (const k of ['year', 'a', 'b', 'fall', 'worst', 'beat', 'three', 't', 'n', 'used']) o[k === 'n' ? 'trades' : k] = X[0][k] == null ? null : mid(X.map(x => x[k]));
  o.lo = mid(X.map(x => x.year), .1); o.hi = mid(X.map(x => x.year), .9); o.win = X.filter(x => x.year > base.year).length / X.length;
  out.rows.push(o);
  console.log((name + (N ? ` ${N} 檔` : '')).padEnd(30), '年', p(o.year), N ? `(${p(o.lo)} ~${p(o.hi)})` : '', '前', p(o.a), '後', p(o.b), '最多跌', p(o.fall), '最差一年', p(o.worst), '贏的年', o.beat, '/', YE.length, '任選三年', p(o.three), 't', o.t == null || o.t !== o.t ? '–' : o.t.toFixed(1), '一年', o.trades.toFixed(1), '次', '投入', p(o.used));
}
keep('hold', '直接抱 0050', 0, [base]);
if (process.argv[2] === 'near') { near(); process.exit(); }

/** 把「大盤跌破年線後撿急跌」的每個設定都換一換 */
function near() {
  const C = (k, o) => ({ ...bt.fresh(k), ...o }), m120 = bt.sma(ix, 120), top = ix.map((v, i) => Math.max(...ix.slice(Math.max(0, i - 239), i + 1))), own = bull.slice();
  const SKY = { 年線下面: i => ix[i] <= ma[i], 半年線下面: i => ix[i] <= m120[i], '離一年高點 15% 以上': i => ix[i] / top[i] <= .85, 不看大盤: () => true };
  const OUT = { '跌破月線或 60 天': [C('days', { n: 60 }), C('below', { n: 20 })], '20 天': [C('days', { n: 20 })], '60 天': [C('days', { n: 60 })], 跌破季線: [C('below', { n: 60 })] }, res = [];
  for (const n of [20, 60]) for (const x of n === 20 ? [15, 20, 25, 30] : [20, 25, 30]) for (const sk in SKY) for (const so in OUT) {
    ixd.forEach((d, i) => { if (at.has(d)) bull[at.get(d)] = SKY[sk](i) ? 1 : 0; });
    const CH = chances([, , [C('under', { n, x })], OUT[so]], 1), X = []; for (let r = 0; r < RUNS; r++) { seed = r * 7919 + 17; X.push(facts(run(CH, 20, true))); }
    const v = k => mid(X.map(o => o[k])); res.push([n, x, sk, so, v('year'), v('a'), v('b'), v('fall'), v('t')]);
    console.log(`比${bt.LINES[n]}低 ${x}%，${sk}，${so}賣`.padEnd(40), '年', p(v('year')), '前', p(v('a')), '後', p(v('b')), '最多跌', p(v('fall')), 't', v('t').toFixed(1));
  }
  bull.set(own); const win = res.filter(r => r[4] > base.year).length, two = res.filter(r => r[5] > base.a && r[6] > base.b).length;
  console.log(res.length, '種設定，贏 0050 的', win, '種，前後兩段時間都贏的', two, '種'); fs.writeFileSync(R + 'near.json', JSON.stringify({ n: res.length, win, two, res }));
}

const zi = new Map(Z.d.map((d, i) => [d, i])), M = Object.fromEntries([20, 60, 120, 240].map(n => [n, bt.sma(Z.c, n)])), gap = (t, n) => { const i = zi.get(day[t]); return i == null ? NaN : Z.c[i] / M[n][i] - 1; };
for (const n of [60, 120, 240]) keep('sell' + n, `0050 跌破${bt.LINES[n]}就全賣，站回再買`, 0, [facts(solo(t => gap(t, n) > 0 ? 1 : gap(t, n) < 0 ? 0 : t ? null : 1))]);
const dip = (x, n, back) => { let on = false; return t => { if (gap(t, n) <= -x) on = true; else if (on && gap(t, back) > 0) on = false; return on ? 1 : .7; }; };
keep('etf10', '0050 平常七成，比月線低 10% 才加滿', 0, [facts(solo(dip(.1, 20, 60)))]);
keep('etf20', '0050 平常七成，比年線低 20% 才加滿', 0, [facts(solo(dip(.2, 240, 240)))]);

// 波動是平常的幾倍，算法和 macro.py 的 shake 一樣：20 天漲跌的標準差，除以過去 750 天的中位數
const move = ix.map((v, i) => i ? v / ix[i - 1] - 1 : NaN), sd20 = move.map((_, i) => { if (i < 20) return NaN; const a = move.slice(i - 19, i + 1), m = a.reduce((s, v) => s + v, 0) / 20; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / 19); });
const wild = new Float64Array(T).fill(NaN); ixd.forEach((d, i) => { if (at.has(d) && i >= 270) wild[at.get(d)] = sd20[i] / mid(sd20.slice(Math.max(20, i - 749), i + 1)); });
const cut = f => { let last = 1; return t => { const w = wild[t] > 0 ? f(wild[t]) : 1; if (Math.abs(w - last) >= .199) last = w; return last; }; };
keep('calm', '0050 波動越大抱越少，讓起伏和平常一樣', 0, [facts(solo(cut(x => Math.min(1, Math.round(10 / x) / 10))))]);
keep('calm4', '0050 波動 2.2 倍以上就減到四成', 0, [facts(solo(t => wild[t] >= 2.2 ? .4 : 1))]);
console.log('最後一天波動是平常的', wild[T - 1].toFixed(2), '倍');

const S = Object.fromEntries([...GOOD, ...COMMON].map(s => [s[0], s])), ch = {};
for (const id in S) ch[id] = chances(S[id]);
const up = { year: chances(S.year, 1), trust240: chances(S.trust240, 1) }, low = chances(S.dip20, 0);
const go = (id, name, CH, N, core) => { const X = []; for (let r = 0; r < RUNS; r++) { seed = r * 7919 + 17; X.push(facts(run(CH, N, core))); } keep(id, name, N, X); };
for (const N of [5, 10, 20]) {
  for (const id in S) go(id, S[id][1], ch[id], N);
  go('any', '隨便挑熱門股', null, N);
  for (const id of ['year', 'trust240', 'dip20']) go('core-' + id, '閒錢抱 0050，' + S[id][1], ch[id], N, true);
  go('core-low', '閒錢抱 0050，大盤年線下面才撿急跌', low, N, true);
  go('sky', '年線上面買投信＋新高，下面撿急跌', both(up.trust240, low), N);
  go('core-sky', '閒錢抱 0050，上面投信＋新高、下面急跌', both(up.trust240, low), N, true);
}
// 公開的模擬帳戶用的規則：同一天太多檔就先買成交金額大的，不抽
order = 'money'; for (const N of [10, 20]) keep('paper', '閒錢抱 0050，大盤年線下面才撿急跌（先買成交大的）', N, [facts(run(low, N, true))]);
const best = run(low, 20, true).eq, yr = YE.map((t, i) => [day[t].slice(0, 4), +(steps(best, YE)[i] * 100).toFixed(1), +(Y50[i] * 100).toFixed(1)]);
out.byYear = yr; out.curve = ME.map(t => [day[t], +best[t].toFixed(3), +E50[t].toFixed(3)]);
console.log('每年：', yr.map(([y, a, b]) => `${y} ${a}% / 0050 ${b}%`).join('，'));
fs.writeFileSync(R + 'account.json', JSON.stringify(out));
