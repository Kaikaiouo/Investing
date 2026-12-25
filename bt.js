// 回測：這個情況以前發生過幾次，照做的結果如何。不碰畫面，方便測試。
//
// 規矩（每一條都有測試）
//   1. 訊號只用當天收盤後就知道的資料，隔天開盤才買賣，不偷看未來。
//   2. 價格先把除權息、減資、分割還原，配息才不會被當成下跌。
//   3. 手續費和稅都扣掉。開盤就鎖漲停買不到、鎖跌停賣不掉，也照實算。
//   4. 每個結果都和「同一檔股票隨便挑一天買、用同樣方法賣」相比。贏不過隨便買，就不算有用。
//
// S（一檔股票的歷史）：d 日期、o h l c 還原後的開高低收、v 成交張數、f 外資買賣超、t 投信買賣超（張），
// fx 美元兌台幣、ix 大盤、vx VIX、sx 費半。都和 d 一樣長，不知道的放 NaN。

export const FEE = 0.001425;
export const LINES = { 5: '5 日線', 10: '10 日線', 20: '月線', 60: '季線', 120: '半年線', 240: '年線' };
const bad = Number.isNaN;

/** 移動平均 */
export function sma(a, n) {
  const out = new Float64Array(a.length).fill(NaN); let s = 0, k = 0; // k：連續有效的天數
  for (let i = 0; i < a.length; i++) {
    if (bad(a[i])) { s = 0; k = 0; continue; }
    s += a[i]; k++; if (k > n) { s -= a[i - n]; k = n; }
    if (k === n) out[i] = s / n;
  }
  return out;
}
/** 最近 n 天（含當天）的最大或最小 */
export function edge(a, n, big) {
  const out = new Float64Array(a.length).fill(NaN);
  for (let i = n - 1; i < a.length; i++) { let m = a[i]; for (let j = i - n + 1; j < i; j++) if (big ? a[j] > m : a[j] < m) m = a[j]; out[i] = m; }
  return out;
}
/** 連續買超或賣超幾天。買是正的，賣是負的。 */
export function streak(a) {
  const out = new Float64Array(a.length).fill(NaN);
  for (let i = 0; i < a.length; i++) { const s = Math.sign(a[i]); if (bad(s)) continue; out[i] = !s ? 0 : i && Math.sign(out[i - 1]) === s ? out[i - 1] + s : s; }
  return out;
}
/** 最近 5 天買賣超佔成交量的比例 */
function share(a, v) { const x = sma(a, 5), y = sma(v, 5); return x.map((n, i) => y[i] ? n / y[i] : NaN); }
/** KD（9,3,3） */
export function kd(S) {
  const hi = edge(S.h, 9, true), lo = edge(S.l, 9, false), n = S.c.length, K = new Float64Array(n).fill(NaN), D = K.slice(); let k = 50, d = 50;
  for (let i = 8; i < n; i++) { const r = hi[i] > lo[i] ? (S.c[i] - lo[i]) / (hi[i] - lo[i]) * 100 : 50; k = k * 2 / 3 + r / 3; d = d * 2 / 3 + k / 3; if (i >= 20) { K[i] = k; D[i] = d; } }
  return [K, D];
}
const back = (a, n) => a.map((v, i) => i >= n ? v / a[i - n] - 1 : NaN); // 和 n 天前比

const f2 = v => v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 100 ? v.toFixed(1) : v.toFixed(2);
const pc = (v, d = 1) => (Math.abs(v) * 100).toFixed(d) + '%';
const cmp = (v, w, up) => `收盤 ${f2(v)}，要${up ? '高於' : '低於'} ${f2(w)}`;
const LN = Object.keys(LINES).map(Number), PCT = [5, 10, 15, 20, 30, 40, 50];

// 每個條件：g 分類、t 名稱、p 可調的數字 [名稱, 選項, 預設, 單位]、val 每天的數值、ok 怎樣算成立、now 今天差多少
export const COND = {
  above: { g: '線', t: '收盤站上均線', p: [['n', LN, 60]], say: p => `收盤站上${LINES[p.n]}`, val: (S, p) => { const m = sma(S.c, p.n); return S.c.map((v, i) => v / m[i] - 1); }, ok: v => v > 0, now: (v, p, S) => cmp(S.c.at(-1), sma(S.c, p.n).at(-1), 1) },
  below: { g: '線', t: '收盤跌破均線', p: [['n', LN, 60]], say: p => `收盤跌破${LINES[p.n]}`, val: (S, p) => { const m = sma(S.c, p.n); return S.c.map((v, i) => v / m[i] - 1); }, ok: v => v < 0, now: (v, p, S) => cmp(S.c.at(-1), sma(S.c, p.n).at(-1), 0) },
  cross: { g: '線', t: '短均線在長均線上面', p: [['a', [5, 10, 20, 60], 20], ['b', [20, 60, 120, 240], 60]], say: p => `${LINES[p.a]}升到${LINES[p.b]}上面`, val: (S, p) => { const a = sma(S.c, p.a), b = sma(S.c, p.b); return a.map((v, i) => v / b[i] - 1); }, ok: v => v > 0, now: v => `現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  dead: { g: '線', t: '短均線在長均線下面', p: [['a', [5, 10, 20, 60], 20], ['b', [20, 60, 120, 240], 60]], say: p => `${LINES[p.a]}掉到${LINES[p.b]}下面`, val: (S, p) => { const a = sma(S.c, p.a), b = sma(S.c, p.b); return a.map((v, i) => v / b[i] - 1); }, ok: v => v < 0, now: v => `現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  high: { g: '線', t: '收盤創新高', p: [['n', [20, 60, 120, 240], 60, '天']], say: p => `收盤創 ${p.n} 天新高`, val: (S, p) => { const m = edge(S.c, p.n, true); return S.c.map((v, i) => v / m[i] - 1); }, ok: v => v >= 0, now: (v, p, S) => cmp(S.c.at(-1), edge(S.c, p.n, true).at(-1), 1) },
  low: { g: '線', t: '收盤創新低', p: [['n', [20, 60, 120, 240], 20, '天']], say: p => `收盤創 ${p.n} 天新低`, val: (S, p) => { const m = edge(S.c, p.n, false); return S.c.map((v, i) => v / m[i] - 1); }, ok: v => v <= 0, now: (v, p, S) => cmp(S.c.at(-1), edge(S.c, p.n, false).at(-1), 0) },
  drop: { g: '線', t: '從一年高點跌下來', p: [['x', PCT, 20, '%']], say: p => `從一年高點跌了 ${p.x}% 以上`, val: S => { const m = edge(S.c, 240, true); return S.c.map((v, i) => v / m[i] - 1); }, ok: (v, p) => v <= -p.x / 100, now: v => `現在離高點 ${pc(v)}` },
  over: { g: '線', t: '比均線高太多', p: [['n', LN, 20], ['x', PCT, 15, '%']], say: p => `收盤比${LINES[p.n]}高 ${p.x}% 以上`, val: (S, p) => { const m = sma(S.c, p.n); return S.c.map((v, i) => v / m[i] - 1); }, ok: (v, p) => v >= p.x / 100, now: v => `現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  under: { g: '線', t: '比均線低很多', p: [['n', LN, 20], ['x', PCT, 10, '%']], say: p => `收盤比${LINES[p.n]}低 ${p.x}% 以上`, val: (S, p) => { const m = sma(S.c, p.n); return S.c.map((v, i) => v / m[i] - 1); }, ok: (v, p) => v <= -p.x / 100, now: v => `現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  kdup: { g: '線', t: 'KD 低檔交叉向上', p: [['x', [20, 30, 50], 30]], say: p => `KD 在 ${p.x} 以下交叉向上`, val: (S, p) => { const [K, D] = kd(S); return K.map((k, i) => bad(k) ? NaN : D[i] <= p.x ? k - D[i] : -99); }, ok: v => v > 0, now: (v, p, S) => { const [K, D] = kd(S); return `K ${K.at(-1).toFixed(0)}，D ${D.at(-1).toFixed(0)}`; } },
  kddn: { g: '線', t: 'KD 高檔交叉向下', p: [['x', [50, 70, 80], 70]], say: p => `KD 在 ${p.x} 以上交叉向下`, val: (S, p) => { const [K, D] = kd(S); return K.map((k, i) => bad(k) ? NaN : D[i] >= p.x ? k - D[i] : 99); }, ok: v => v < 0, now: (v, p, S) => { const [K, D] = kd(S); return `K ${K.at(-1).toFixed(0)}，D ${D.at(-1).toFixed(0)}`; } },
  fbuy: { g: '籌碼', t: '外資連續買超', p: [['n', [1, 2, 3, 5, 8, 10], 3, '天']], say: p => `外資連買 ${p.n} 天`, val: S => streak(S.f), ok: (v, p) => v >= p.n, now: v => run_(v) },
  fsell: { g: '籌碼', t: '外資連續賣超', p: [['n', [1, 2, 3, 5, 8, 10], 3, '天']], say: p => `外資連賣 ${p.n} 天`, val: S => streak(S.f), ok: (v, p) => v <= -p.n, now: v => run_(v) },
  tbuy: { g: '籌碼', t: '投信連續買超', p: [['n', [1, 2, 3, 5, 8, 10], 3, '天']], say: p => `投信連買 ${p.n} 天`, val: S => streak(S.t), ok: (v, p) => v >= p.n, now: v => run_(v) },
  tsell: { g: '籌碼', t: '投信連續賣超', p: [['n', [1, 2, 3, 5, 8, 10], 3, '天']], say: p => `投信連賣 ${p.n} 天`, val: S => streak(S.t), ok: (v, p) => v <= -p.n, now: v => run_(v) },
  fbig: { g: '籌碼', t: '外資大買', p: [['x', [5, 10, 15, 20], 10, '%']], say: p => `外資 5 天買超佔成交量 ${p.x}% 以上`, val: S => share(S.f, S.v), ok: (v, p) => v >= p.x / 100, now: v => `現在${v < 0 ? '是賣超，佔' : '佔'} ${pc(v)}` },
  tbig: { g: '籌碼', t: '投信大買', p: [['x', [1, 2, 3, 5, 10], 3, '%']], say: p => `投信 5 天買超佔成交量 ${p.x}% 以上`, val: S => share(S.t, S.v), ok: (v, p) => v >= p.x / 100, now: v => `現在${v < 0 ? '是賣超，佔' : '佔'} ${pc(v)}` },
  twdup: { g: '匯率和大盤', t: '台幣升值', p: [['n', [5, 20, 60], 20, '天'], ['x', [0, 1, 2, 3], 1, '%']], say: p => `台幣比 ${p.n} 天前升值${p.x ? ` ${p.x}% 以上` : ''}`, val: (S, p) => back(S.fx, p.n), ok: (v, p) => p.x ? v <= -p.x / 100 : v < 0, now: (v, p) => `這 ${p.n} 天${v > 0 ? '貶' : '升'} ${pc(v)}` },
  twddn: { g: '匯率和大盤', t: '台幣貶值', p: [['n', [5, 20, 60], 20, '天'], ['x', [0, 1, 2, 3], 1, '%']], say: p => `台幣比 ${p.n} 天前貶值${p.x ? ` ${p.x}% 以上` : ''}`, val: (S, p) => back(S.fx, p.n), ok: (v, p) => p.x ? v >= p.x / 100 : v > 0, now: (v, p) => `這 ${p.n} 天${v > 0 ? '貶' : '升'} ${pc(v)}` },
  ixup: { g: '匯率和大盤', t: '大盤在均線上面', p: [['n', LN, 60]], say: p => `大盤在${LINES[p.n]}上面`, val: (S, p) => { const m = sma(S.ix, p.n); return S.ix.map((v, i) => v / m[i] - 1); }, ok: v => v > 0, now: v => `大盤現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  ixdn: { g: '匯率和大盤', t: '大盤在均線下面', p: [['n', LN, 60]], say: p => `大盤在${LINES[p.n]}下面`, val: (S, p) => { const m = sma(S.ix, p.n); return S.ix.map((v, i) => v / m[i] - 1); }, ok: v => v < 0, now: v => `大盤現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  vxup: { g: '匯率和大盤', t: 'VIX 恐慌指數偏高', p: [['x', [20, 25, 30, 40], 25]], say: p => `VIX 在 ${p.x} 以上`, val: S => S.vx, ok: (v, p) => v >= p.x, now: v => `現在 ${v.toFixed(1)}` },
  vxdn: { g: '匯率和大盤', t: 'VIX 恐慌指數偏低', p: [['x', [15, 20, 25, 30], 20]], say: p => `VIX 在 ${p.x} 以下`, val: S => S.vx, ok: (v, p) => v <= p.x, now: v => `現在 ${v.toFixed(1)}` },
  sxup: { g: '匯率和大盤', t: '費半在均線上面', p: [['n', LN, 60]], say: p => `費半在${LINES[p.n]}上面`, val: (S, p) => { const m = sma(S.sx, p.n); return S.sx.map((v, i) => v / m[i] - 1); }, ok: v => v > 0, now: v => `費半現在${v > 0 ? '高' : '低'} ${pc(v)}` },
  sxdn: { g: '匯率和大盤', t: '費半在均線下面', p: [['n', LN, 60]], say: p => `費半在${LINES[p.n]}下面`, val: (S, p) => { const m = sma(S.sx, p.n); return S.sx.map((v, i) => v / m[i] - 1); }, ok: v => v < 0, now: v => `費半現在${v > 0 ? '高' : '低'} ${pc(v)}` }
};
const run_ = v => bad(v) ? '今天的還沒公布' : !v ? '現在沒有連續買賣' : `現在連${v > 0 ? '買' : '賣'} ${Math.abs(v)} 天`;
// 只有賣出才有的規則
export const EXIT = {
  stop: { t: '停損', p: [['x', [3, 5, 7, 8, 10, 12, 15, 20], 8, '%']], say: p => `比買價跌 ${p.x}%，盤中碰到就賣` },
  take: { t: '停利', p: [['x', [5, 10, 15, 20, 30, 50, 100], 20, '%']], say: p => `比買價漲 ${p.x}%，盤中碰到就賣` },
  trail: { t: '移動停利', p: [['x', [5, 8, 10, 15, 20, 25], 10, '%']], say: p => `從買進後最高的收盤價回落 ${p.x}%` },
  days: { t: '抱滿天數', p: [['n', [5, 10, 20, 40, 60, 120, 240], 60, '天']], say: p => `抱滿 ${p.n} 個交易日` }
};
export const sayOf = c => (COND[c.k] || EXIT[c.k]).say(c);
export const fresh = k => Object.fromEntries([['k', k], ...(COND[k] || EXIT[k]).p.map(([n, , v]) => [n, v])]);

/** 每天成立沒有：1 成立、0 沒有、-1 還不知道（資料不夠或還沒公布） */
export function on(S, c) { const { val, ok } = COND[c.k], v = val(S, c), out = new Int8Array(S.d.length); for (let i = 0; i < out.length; i++) out[i] = bad(v[i]) ? -1 : ok(v[i], c) ? 1 : 0; return out; }

/** 除權息、減資、分割還原。ev: [[日期, 參考價÷前一天收盤], ...]，那一天以前的價格都乘上比例。 */
export function restore(d, cols, ev) {
  const k = new Float64Array(d.length).fill(1); let f = 1; const left = [...(ev || [])].sort((a, b) => a[0] < b[0] ? -1 : 1);
  for (let i = d.length - 1; i >= 0; i--) { while (left.length && left.at(-1)[0] > d[i]) f *= left.pop()[1]; k[i] = f; }
  return cols.map(a => Float64Array.from(a, (v, i) => v * k[i]));
}

/** 把另一個市場的數字對到每個交易日。same 為真代表當天收盤後就知道；假的只能用前一天以前的（例如台股收盤時，美股當天還沒開盤）。 */
export function align(d, days, vals, same) {
  const out = new Float64Array(d.length).fill(NaN); let j = -1;
  for (let i = 0; i < d.length; i++) { while (j + 1 < days.length && (same ? days[j + 1] <= d[i] : days[j + 1] < d[i])) j++; if (j >= 0) out[i] = vals[j] == null ? NaN : vals[j]; }
  return out;
}

const limitOf = d => d < '2015-06-01' ? .07 : .1;
/** 整天鎖在漲停（1）或跌停（-1）。整天只有一個價格，而且幾乎就是漲跌幅上限。 */
export function locks(S) {
  const out = new Int8Array(S.d.length); if (S.us) return out;
  for (let i = 1; i < out.length; i++) if (S.h[i] - S.l[i] < 1e-9 * S.h[i]) { const r = S.c[i] / S.c[i - 1] - 1, m = limitOf(S.d[i]) - .008; out[i] = r >= m ? 1 : r <= -m ? -1 : 0; }
  return out;
}

/** 從第 e 天開盤買進，照規則賣掉。回傳 {e, x, pb, ps, r, why, dip}；還沒賣就用最後收盤價估，why 是 'open'。 */
export function trade(S, e, P, lock, cost) {
  const n = S.d.length, pb = S.o[e], stop = P.stop ? pb * (1 - P.stop / 100) : 0, take = P.take ? pb * (1 + P.take / 100) : Infinity;
  let top = 0, low = pb, wait = null, x = -1, ps = 0, why = '';
  for (let k = e; k < n; k++) {
    const stuck = lock[k] === -1; // 鎖跌停，賣不掉
    if (k > e) {
      if (wait && !stuck) { x = k; ps = S.o[k]; why = wait; break; }
      if (!wait && S.l[k] <= stop) { if (stuck) wait = 'stop'; else { x = k; ps = Math.min(S.o[k], stop); why = 'stop'; break; } }
      if (!wait && S.h[k] >= take) { x = k; ps = Math.max(S.o[k], take); why = 'take'; break; }
    } else if (S.l[k] <= stop) wait = 'stop'; else if (S.h[k] >= take) wait = 'take'; // 買進當天碰到，隔天開盤才賣
    if (S.l[k] < low) low = S.l[k]; if (S.c[k] > top) top = S.c[k];
    if (wait) continue;
    if (P.trail && S.c[k] <= top * (1 - P.trail / 100)) wait = 'trail';
    else if (P.days && k - e + 1 >= P.days) wait = 'days';
    else for (let j = 0; j < P.on.length; j++) if (P.on[j][k] === 1) { wait = 'c' + j; break; }
  }
  if (x < 0) { x = n - 1; ps = S.c[x]; why = 'open'; }
  if (ps < low) low = ps;
  return { e, x, pb, ps, r: ps * (1 - (why === 'open' ? 0 : cost.sell)) / (pb * (1 + cost.buy)) - 1, why, dip: low / pb - 1 };
}

const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const mid = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export function fall(eq) { let top = -Infinity, m = 0; for (const v of eq) { if (v > top) top = v; if (v / top - 1 < m) m = v / top - 1; } return m; }
const yearly = (x, a, b) => { const y = (Date.parse(b) - Date.parse(a)) / 864e5 / 365.25; return y > 0 && x > 0 ? x ** (1 / y) - 1 : null; };

/** 出場規則整理成好算的樣子 */
export const plan = (S, sell) => ({ ...Object.fromEntries(sell.filter(c => EXIT[c.k]).map(c => [c.k, c.x || c.n])), on: sell.filter(c => COND[c.k]).map(c => on(S, c)) });
/** 每一天的進場條件是不是全部成立；第一個能判斷的日子 */
export function ready(S, buy) {
  const B = buy.map(c => on(S, c)), n = S.d.length, a = new Int8Array(n); let from = -1;
  for (let i = 0; i < n; i++) { a[i] = B.some(b => b[i] === -1) ? -1 : B.every(b => b[i] === 1) ? 1 : 0; if (from < 0 && a[i] >= 0) from = i; }
  return { a, from, each: B };
}

/**
 * 跑一次回測。rule {buy: [條件，全部成立], sell: [條件，任一成立]}，cost {buy, sell} 是買賣各要付的比例，since 只算這天以後。
 * 進場是「全部條件成立的第一天」的隔天開盤；手上有這檔時不重複買。
 */
export function run(S, rule, cost, since = '') {
  const n = S.d.length, { a, from: f0 } = ready(S, rule.buy); let from = f0;
  if (from >= 0 && since) while (from < n && S.d[from] < since) from++;
  if (from < 0 || from > n - 30) return null;
  const P = plan(S, rule.sell), lock = locks(S), sig = [], trades = []; let miss = 0, free = from;
  for (let i = from + 1; i < n; i++) if (a[i] === 1 && a[i - 1] === 0) sig.push(i);
  for (const i of sig) {
    if (i < free || i + 1 >= n) continue;
    if (lock[i + 1] === 1) { miss++; continue; }
    const t = trade(S, i + 1, P, lock, cost); trades.push({ i, ...t }); free = t.why === 'open' ? n : t.x;
  }
  // 隨便一天買、用同樣方法賣
  const R = new Float64Array(n).fill(NaN); let s = 0, win = 0, m = 0;
  for (let i = from; i < n - 1; i++) if (lock[i + 1] !== 1) { R[i] = trade(S, i + 1, P, lock, cost).r; s += R[i]; win += R[i] > 0; m++; }
  const any = { n: m, avg: s / m, win: win / m };
  // 資金變化：照做，和一直抱著
  const eq = new Float64Array(n - from).fill(1), hold = eq.slice(), pb0 = S.o[from + 1] * (1 + cost.buy); let cash = 1, at = 0, inside = 0;
  for (let k = from + 1; k < n; k++) {
    hold[k - from] = S.c[k] / pb0;
    while (at < trades.length && trades[at].x === k && trades[at].why !== 'open') cash *= 1 + trades[at++].r;
    const t = trades[at], live = t && k >= t.e; eq[k - from] = live ? cash * S.c[k] / (t.pb * (1 + cost.buy)) : cash; inside += live ? 1 : 0;
  }
  const done = trades.filter(t => t.why !== 'open'), r = done.map(t => t.r), up = r.filter(v => v > 0), dn = r.filter(v => v <= 0);
  let bad_ = 0, lose = 0; for (const v of r) { bad_ = v <= 0 ? bad_ + 1 : 0; if (bad_ > lose) lose = bad_; }
  const cut = from + Math.floor((n - from) / 2), half = [[from, cut], [cut, n]].map(([p, q]) => {
    const mine = done.filter(t => t.i >= p && t.i < q).map(t => t.r); let z = 0, c = 0; for (let i = p; i < q; i++) if (!bad(R[i])) { z += R[i]; c++; }
    return { a: S.d[p], b: S.d[q - 1], n: mine.length, avg: mean(mine), win: mine.length ? mine.filter(v => v > 0).length / mine.length : null, any: c ? z / c : null };
  });
  return {
    from, sig, trades, miss, any, half, eq, hold, luck: luck(R, from, n - 1, done.map(t => t.i)),
    n: done.length, open: trades.find(t => t.why === 'open') || null, win: r.length ? up.length / r.length : null, avg: mean(r), mid: mid(r), gain: mean(up), loss: mean(dn),
    best: r.length ? Math.max(...r) : null, worst: r.length ? Math.min(...r) : null, lose, days: mean(done.map(t => t.x - t.e)), dip: mean(done.map(t => t.dip)), deep: done.length ? Math.min(...done.map(t => t.dip)) : null,
    total: eq.at(-1) - 1, year: yearly(eq.at(-1), S.d[from], S.d[n - 1]), mdd: fall(eq), in: inside / (n - 1 - from),
    htotal: hold.at(-1) - 1, hyear: yearly(hold.at(-1), S.d[from], S.d[n - 1]), hmdd: fall(hold)
  };
}

/** 靠運氣的機率：把這些買點整組往後挪，看有多少次結果一樣好或更好。間隔不變，才不會忽略「訊號常常擠在一起」。 */
export function luck(R, from, to, idx) {
  const n = to - from, real = mean(idx.map(i => R[i]).filter(v => !bad(v))); if (idx.length < 3 || n < 60) return null;
  const step = Math.max(1, Math.floor(n / 1000)); let all = 0, good = 0;
  for (let s = step; s < n; s += step) { let z = 0, c = 0; for (const i of idx) { const v = R[from + (i - from + s) % n]; if (!bad(v)) { z += v; c++; } } if (c) { all++; if (z / c >= real) good++; } }
  return (good + 1) / (all + 1);
}

/** 訊號出現後 5、20、60 天，和平常任何一天比。不管賣出規則，單看進場點準不準。 */
export function after(S, R, days = [5, 20, 60]) {
  const n = S.d.length; return days.map(h => {
    const f = i => i + h < n ? S.c[i + h] / S.o[i + 1] - 1 : NaN, s = R.sig.map(f).filter(v => !bad(v)), b = []; for (let i = R.from; i < n - h; i++) b.push(f(i));
    return { h, n: s.length, avg: mean(s), up: s.length ? s.filter(v => v > 0).length / s.length : null, any: mean(b), anyUp: b.length ? b.filter(v => v > 0).length / b.length : null };
  });
}

/** 一句話的結論。few 次數太少、no 沒有比較好、flat 看不出差別、maybe 可能有幫助、good 過去有效 */
export function verdict(R) {
  if (!R || R.n < 10) return 'few';
  const edge_ = R.avg - R.any.avg; if (edge_ <= 0) return 'no';
  const both = R.half.every(h => h.n >= 3 && h.avg > h.any);
  return R.luck <= .05 && both && R.n >= 20 ? 'good' : R.luck <= .2 && both ? 'maybe' : 'flat';
}

/** 今天的狀態：每個進場條件成立沒有、差多少 */
export function state(S, list) { return list.map(c => { const v = COND[c.k].val(S, c).at(-1), known = !bad(v); return { c, known, ok: known && !!COND[c.k].ok(v, c), text: known ? COND[c.k].now(v, c, S) : '最新的資料還沒公布' }; }); }
