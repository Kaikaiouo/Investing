// 回測：這個情況以前發生過幾次，照做的結果如何。不碰畫面，方便測試。
//
// 規矩（每一條都有測試）
//   1. 訊號只用當天收盤後就知道的資料，隔天開盤才買賣，不偷看未來。
//   2. 價格先把除權息、減資、分割還原，配息才不會被當成下跌。
//   3. 手續費和稅都扣掉。開盤就鎖漲停買不到、鎖跌停賣不掉，也照實算。
//   4. 每個結果都和「同一檔股票隨便挑一天買、抱一樣久」相比。贏不過隨便買，就不算有用。
//   5. 還沒賣掉的也算，用最後的收盤價當成賣掉，不然只會看到賺的。
//
// S（一檔股票的歷史）：d 日期、o h l c 還原後的開高低收、v 成交張數、f 外資買賣超、t 投信買賣超（張），
// fx 美元兌台幣、ix 大盤、vx VIX、sx 費半。都和 d 一樣長，不知道的放 NaN。

export const FEE = 0.001425;
export const LINES = { 5: '5 日線', 10: '10 日線', 20: '月線', 60: '季線', 120: '半年線', 240: '年線' };
const bad = Number.isNaN, EPS = 1e-9; // 小數點的誤差。剛好碰到算碰到，剛好等於均線不算站上也不算跌破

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
/** 連續買超或賣超幾天。買是正的，賣是負的。資料剛開始的那一段，不知道之前連了幾天，要等方向變了才開始算。 */
export function streak(a) {
  const out = new Float64Array(a.length).fill(NaN); let open = 0; // 起點不明的那一段的方向
  for (let i = 0; i < a.length; i++) {
    const s = Math.sign(a[i]); if (bad(s)) { open = 0; continue; }
    if (i && bad(a[i - 1])) open = s || 0; else if (open && s !== open) open = 0;
    if (!open) out[i] = !s ? 0 : i && Math.sign(out[i - 1]) === s ? out[i - 1] + s : s;
  }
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
const pc = v => (Math.abs(v) * 100).toFixed(1) + '%', side = v => `${v > 0 ? '高' : '低'} ${pc(v)}`;
const LN = Object.keys(LINES).map(Number), PCT = [5, 10, 15, 20, 30, 40, 50], DAYS = [1, 2, 3, 5, 8, 10];
const over = (a, n) => { const m = sma(a, n); return a.map((v, i) => v / m[i] - 1); };
const against = (a, b) => a.map((v, i) => v / b[i] - 1);
const line = (S, p) => `收盤 ${f2(S.c.at(-1))}，${LINES[p.n]} ${f2(sma(S.c, p.n).at(-1))}`;
const KD = S => { const [K, D] = kd(S); return `K ${K.at(-1).toFixed(0)}，D ${D.at(-1).toFixed(0)}`; };
const runs = v => !v ? '現在沒有連續買賣' : `現在連${v > 0 ? '買' : '賣'} ${Math.abs(v)} 天`;
const part = v => v < 0 ? '現在是賣超' : `現在 ${pc(v)}`;
const won = (v, p) => `這 ${p.n} 天${v > 0 ? '貶值' : '升值'} ${pc(v)}`;

// 每個條件：g 分類、t 名稱、p 可調的數字 [代號, 選項, 預設]、w 造句（代號會換成數字）、val 每天的數值、ok 怎樣算成立、now 今天的狀況
export const COND = {
  above: { g: '線', t: '收盤站上均線', p: [['n', LN, 60]], w: ['收盤站上', 'n'], val: (S, p) => over(S.c, p.n), ok: v => v > EPS, now: (v, p, S) => line(S, p) },
  below: { g: '線', t: '收盤跌破均線', p: [['n', LN, 60]], w: ['收盤跌破', 'n'], val: (S, p) => over(S.c, p.n), ok: v => v < -EPS, now: (v, p, S) => line(S, p) },
  cross: { g: '線', t: '短均線在長均線上面', p: [['a', [5, 10, 20, 60], 20], ['b', [20, 60, 120, 240], 60]], w: ['a', '在', 'b', '上面'], val: (S, p) => against(sma(S.c, p.a), sma(S.c, p.b)), ok: v => v > EPS, now: v => `現在${side(v)}` },
  dead: { g: '線', t: '短均線在長均線下面', p: [['a', [5, 10, 20, 60], 20], ['b', [20, 60, 120, 240], 60]], w: ['a', '在', 'b', '下面'], val: (S, p) => against(sma(S.c, p.a), sma(S.c, p.b)), ok: v => v < -EPS, now: v => `現在${side(v)}` },
  high: { g: '線', t: '收盤創新高', p: [['n', [20, 60, 120, 240], 60]], w: ['收盤創', 'n', '天新高'], val: (S, p) => against(S.c, edge(S.c, p.n, true)), ok: v => v >= -EPS, now: v => v >= -EPS ? '現在就是最高' : `離最高還差 ${pc(v)}` },
  low: { g: '線', t: '收盤創新低', p: [['n', [20, 60, 120, 240], 20]], w: ['收盤創', 'n', '天新低'], val: (S, p) => against(S.c, edge(S.c, p.n, false)), ok: v => v <= EPS, now: v => v <= EPS ? '現在就是最低' : `比最低高 ${pc(v)}` },
  drop: { g: '線', t: '從一年高點跌下來', p: [['x', PCT, 20]], w: ['從一年高點跌了', 'x', '% 以上'], val: S => against(S.c, edge(S.c, 240, true)), ok: (v, p) => v <= -p.x / 100 + EPS, now: v => `現在離高點 ${pc(v)}` },
  over: { g: '線', t: '比均線高太多', p: [['n', LN, 20], ['x', PCT, 15]], w: ['收盤比', 'n', '高', 'x', '% 以上'], val: (S, p) => over(S.c, p.n), ok: (v, p) => v >= p.x / 100 - EPS, now: v => `現在${side(v)}` },
  under: { g: '線', t: '比均線低很多', p: [['n', LN, 20], ['x', PCT, 10]], w: ['收盤比', 'n', '低', 'x', '% 以上'], val: (S, p) => over(S.c, p.n), ok: (v, p) => v <= -p.x / 100 + EPS, now: v => `現在${side(v)}` },
  kdup: { g: '線', t: 'KD 低檔交叉向上', p: [['x', [20, 30, 50], 30]], w: ['KD 在', 'x', '以下交叉向上'], val: (S, p) => { const [K, D] = kd(S); return K.map((k, i) => bad(k) ? NaN : D[i] <= p.x ? k - D[i] : -99); }, ok: v => v > 0, now: (v, p, S) => KD(S) },
  kddn: { g: '線', t: 'KD 高檔交叉向下', p: [['x', [50, 70, 80], 70]], w: ['KD 在', 'x', '以上交叉向下'], val: (S, p) => { const [K, D] = kd(S); return K.map((k, i) => bad(k) ? NaN : D[i] >= p.x ? k - D[i] : 99); }, ok: v => v < 0, now: (v, p, S) => KD(S) },
  fbuy: { g: '籌碼', t: '外資連續買超', p: [['n', DAYS, 3]], w: ['外資連買', 'n', '天'], val: S => streak(S.f), ok: (v, p) => v >= p.n, now: runs },
  fsell: { g: '籌碼', t: '外資連續賣超', p: [['n', DAYS, 3]], w: ['外資連賣', 'n', '天'], val: S => streak(S.f), ok: (v, p) => v <= -p.n, now: runs },
  tbuy: { g: '籌碼', t: '投信連續買超', p: [['n', DAYS, 3]], w: ['投信連買', 'n', '天'], val: S => streak(S.t), ok: (v, p) => v >= p.n, now: runs },
  tsell: { g: '籌碼', t: '投信連續賣超', p: [['n', DAYS, 3]], w: ['投信連賣', 'n', '天'], val: S => streak(S.t), ok: (v, p) => v <= -p.n, now: runs },
  fbig: { g: '籌碼', t: '外資大買', p: [['x', [5, 10, 15, 20], 10]], w: ['外資 5 天買超佔成交量', 'x', '% 以上'], val: S => share(S.f, S.v), ok: (v, p) => v >= p.x / 100, now: part },
  tbig: { g: '籌碼', t: '投信大買', p: [['x', [1, 2, 3, 5, 10], 3]], w: ['投信 5 天買超佔成交量', 'x', '% 以上'], val: S => share(S.t, S.v), ok: (v, p) => v >= p.x / 100, now: part },
  twdup: { g: '匯率和大盤', t: '台幣升值', p: [['n', [5, 20, 60], 20], ['x', [.5, 1, 2, 3], 1]], w: ['台幣比', 'n', '天前升值', 'x', '% 以上'], val: (S, p) => back(S.fx, p.n), ok: (v, p) => v <= -p.x / 100, now: won },
  twddn: { g: '匯率和大盤', t: '台幣貶值', p: [['n', [5, 20, 60], 20], ['x', [.5, 1, 2, 3], 1]], w: ['台幣比', 'n', '天前貶值', 'x', '% 以上'], val: (S, p) => back(S.fx, p.n), ok: (v, p) => v >= p.x / 100, now: won },
  ixup: { g: '匯率和大盤', t: '大盤在均線上面', p: [['n', LN, 60]], w: ['大盤在', 'n', '上面'], val: (S, p) => over(S.ix, p.n), ok: v => v > 0, now: v => `大盤現在${side(v)}` },
  ixdn: { g: '匯率和大盤', t: '大盤在均線下面', p: [['n', LN, 60]], w: ['大盤在', 'n', '下面'], val: (S, p) => over(S.ix, p.n), ok: v => v < 0, now: v => `大盤現在${side(v)}` },
  vxup: { g: '匯率和大盤', t: 'VIX 恐慌指數偏高', p: [['x', [20, 25, 30, 40], 25]], w: ['VIX 在', 'x', '以上'], val: S => S.vx, ok: (v, p) => v >= p.x, now: v => `現在 ${v.toFixed(1)}` },
  vxdn: { g: '匯率和大盤', t: 'VIX 恐慌指數偏低', p: [['x', [15, 20, 25, 30], 20]], w: ['VIX 在', 'x', '以下'], val: S => S.vx, ok: (v, p) => v <= p.x, now: v => `現在 ${v.toFixed(1)}` },
  sxup: { g: '匯率和大盤', t: '費半在均線上面', p: [['n', LN, 60]], w: ['費半在', 'n', '上面'], val: (S, p) => over(S.sx, p.n), ok: v => v > 0, now: v => `費半現在${side(v)}` },
  sxdn: { g: '匯率和大盤', t: '費半在均線下面', p: [['n', LN, 60]], w: ['費半在', 'n', '下面'], val: (S, p) => over(S.sx, p.n), ok: v => v < 0, now: v => `費半現在${side(v)}` }
};
// 只有賣出才有的規則
export const EXIT = {
  stop: { t: '停損', p: [['x', [3, 5, 7, 8, 10, 12, 15, 20], 8]], w: ['比買價跌', 'x', '% 就停損'] },
  take: { t: '停利', p: [['x', [5, 10, 15, 20, 30, 50, 100], 20]], w: ['比買價漲', 'x', '% 就停利'] },
  trail: { t: '移動停利', p: [['x', [5, 8, 10, 15, 20, 25], 10]], w: ['從買進後最高的收盤價回落', 'x', '%'] },
  days: { t: '抱滿天數', p: [['n', [5, 10, 20, 40, 60, 120, 240], 60]], w: ['抱滿', 'n', '個交易日'] }
};
/** 選項顯示的字：均線用名稱，其他是數字 */
export const label = (c, k) => /above|below|cross|dead|over|under|ix|sx/.test(c.k) && k !== 'x' ? LINES[c[k]] : String(c[k]);
export const words = c => { const { w, p } = COND[c.k] || EXIT[c.k], ks = p.map(x => x[0]); return w.map(t => ks.includes(t) ? { k: t } : t); };
/** 整句話。數字和中文之間空一格。 */
export const sayOf = c => words(c).map(t => t.k ? label(c, t.k) : t).reduce((a, t) => a + (/[0-9A-Z]$/.test(a) && /^[^0-9A-Z%（]/.test(t) || /[^0-9A-Z）]$/.test(a) && /^[0-9]/.test(t) ? ' ' : '') + t, '');
export const fresh = k => Object.fromEntries([['k', k], ...(COND[k] || EXIT[k]).p.map(([n, , v]) => [n, v])]);

/** 每天成立沒有：1 成立、0 沒有、-1 還不知道（資料不夠或還沒公布） */
export function on(S, c) { const { val, ok } = COND[c.k], v = val(S, c), out = new Int8Array(S.d.length); for (let i = 0; i < out.length; i++) out[i] = bad(v[i]) ? -1 : ok(v[i], c) ? 1 : 0; return out; }

/** 除權息、減資、分割還原。ev: [[日期, 參考價÷前一天收盤], ...]，那一天以前的價格都乘上比例。 */
export function restore(d, cols, ev) {
  const k = new Float64Array(d.length).fill(1); let f = 1; const left = (ev || []).filter(e => e[0] <= d.at(-1)).sort((a, b) => a[0] < b[0] ? -1 : 1); // 還沒發生的不能先套用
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

/** 從第 e 天開盤買進，照規則賣掉。回傳 {e, x, pb, ps, r, why, dip}；還沒賣就當成用最後的收盤價賣掉，why 是 'open'。 */
export function trade(S, e, P, lock, cost) {
  const n = S.d.length, pb = S.o[e], stop = P.stop ? pb * (1 - P.stop / 100) : 0, take = P.take ? pb * (1 + P.take / 100) : Infinity, S1 = stop * (1 + EPS), T1 = take * (1 - EPS);
  let top = 0, low = pb, wait = null, x = -1, ps = 0, why = '';
  for (let k = e; k < n; k++) {
    const stuck = lock[k] === -1; // 鎖跌停，賣不掉
    if (k > e) {
      if (wait && !stuck) { x = k; ps = S.o[k]; why = wait; break; }
      if (!wait && S.l[k] <= S1) { if (stuck) wait = 'stop'; else { x = k; ps = Math.min(S.o[k], stop); why = 'stop'; break; } }
      if (!wait && S.h[k] >= T1) { x = k; ps = Math.max(S.o[k], take); why = 'take'; break; }
    } else if (S.l[k] <= S1) wait = 'stop'; else if (S.h[k] >= T1) wait = 'take'; // 買進當天碰到，隔天開盤才賣
    if (S.l[k] < low) low = S.l[k]; if (S.c[k] > top) top = S.c[k];
    if (wait) continue;
    if (P.trail && S.c[k] <= top * (1 - P.trail / 100) * (1 + EPS)) wait = 'trail';
    else if (P.days && k - e + 1 >= P.days) wait = 'days';
    else for (let j = 0; j < P.on.length; j++) if (P.on[j][k] === 1 && P.on[j][k - 1] === 0) { wait = 'c' + j; break; } // 買進後才成立的才算。買的時候本來就在季線下面，不算「跌破」
  }
  if (x < 0) { x = n - 1; ps = S.c[x]; why = 'open'; }
  if (ps < low) low = ps;
  return { e, x, pb, ps, r: ps * (1 - cost.sell) / (pb * (1 + cost.buy)) - 1, why, dip: low / pb - 1 };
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

/** 隨便挑一天的隔天開盤買、抱 h 個交易日，平均賺多少、賺的比例（扣掉費用）。p 到 q 是可以買的日子。 */
export function pace(S, cost, p, q) {
  const seen = {}, n = S.d.length, net = x => x * (1 - cost.sell) / (1 + cost.buy) - 1;
  return h => {
    if (seen[h]) return seen[h];
    let s = 0, w = 0, m = 0;
    for (let e = p + 1; e <= q && e + h < n; e++) { const r = net((h ? S.o[e + h] : S.c[e]) / S.o[e]); s += r; w += r > 0; m++; }
    if (!m) { const r = net((S.c[n - 1] / S.o[p + 1]) ** (h / (n - 1 - p))); return seen[h] = { avg: r, win: r > 0 ? 1 : 0 }; } // 抱得比整段資料還久，用平均速度推
    return seen[h] = { avg: s / m, win: w / m };
  };
}

/**
 * 跑一次回測。rule {buy: [條件，全部成立], sell: [條件，任一成立]}，cost {buy, sell} 是買賣各要付的比例，since 只算這天以後。
 * 進場是「全部條件成立的第一天」的隔天開盤；手上有這檔時不重複買。
 * 賣出條件要在買進以後才從不成立變成成立。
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
  // 每一筆都和「同一檔隨便挑一天買、抱一樣久」比。抱得越久本來就容易賺越多，不扣掉會冤枉抱得短的
  const M = pace(S, cost, from, n - 1), same = trades.map(t => M(t.x - t.e)), mean_ = f => mean(same.map(f));
  // 每一天都買一次、用同樣方法賣，再扣掉抱一樣久的平均。拿來看這些買點是不是碰巧
  const R = new Float64Array(n).fill(NaN), X = new Int32Array(n).fill(n); for (let i = from; i < n - 1; i++) if (lock[i + 1] !== 1) { const t = trade(S, i + 1, P, lock, cost); R[i] = t.r - M(t.x - t.e).avg; if (t.why !== 'open') X[i] = t.x; }
  // 資金變化：照做，和一直抱著
  const eq = new Float64Array(n - from).fill(1), hold = eq.slice(), pb0 = S.o[from + 1] * (1 + cost.buy); let cash = 1, at = 0, inside = 0;
  for (let k = from + 1; k < n; k++) {
    hold[k - from] = S.c[k] / pb0;
    while (at < trades.length && trades[at].x === k && trades[at].why !== 'open') cash *= 1 + trades[at++].r;
    const t = trades[at], live = t && k >= t.e; eq[k - from] = live ? cash * S.c[k] / (t.pb * (1 + cost.buy)) : cash; inside += live ? 1 : 0;
  }
  const r = trades.map(t => t.r), up = r.filter(v => v > 0), dn = r.filter(v => v <= 0);
  let bad_ = 0, lose = 0; for (const v of r) { bad_ = v <= 0 ? bad_ + 1 : 0; if (bad_ > lose) lose = bad_; }
  const cut = from + Math.floor((n - from) / 2), half = [[from, cut], [cut, n]].map(([p, q]) => {
    const mine = trades.filter(t => t.i >= p && t.i < q), H = pace(S, cost, p, Math.min(q, n - 1));
    return { a: S.d[p], b: S.d[q - 1], n: mine.length, avg: mean(mine.map(t => t.r)), any: mean(mine.map(t => H(t.x - t.e).avg)) };
  });
  return {
    from, sig, trades, miss, any: { avg: mean_(v => v.avg), win: mean_(v => v.win) }, half, eq, hold, luck: luck(R, X, from, n - 1, sig),
    n: trades.length, open: trades.find(t => t.why === 'open') || null, win: r.length ? up.length / r.length : null, avg: mean(r), mid: mid(r), gain: mean(up), loss: mean(dn),
    best: r.length ? Math.max(...r) : null, worst: r.length ? Math.min(...r) : null, lose, days: mean(trades.map(t => t.x - t.e)), dip: mean(trades.map(t => t.dip)), deep: r.length ? Math.min(...trades.map(t => t.dip)) : null,
    total: eq.at(-1) - 1, year: yearly(eq.at(-1), S.d[from], S.d[n - 1]), mdd: fall(eq), in: inside / (n - 1 - from),
    htotal: hold.at(-1) - 1, hyear: yearly(hold.at(-1), S.d[from], S.d[n - 1]), hmdd: fall(hold)
  };
}

/**
 * 碰巧的機率：把全部訊號整組往後挪，照同樣的規則（手上有就不再買）重走一遍，看有多少次結果一樣好或更好。
 * R 是每一天買進後比「抱一樣久」多賺多少，X 是那一筆在哪一天賣掉。訊號之間的間隔不變，才不會忽略「訊號常常擠在一起」。
 */
export function luck(R, X, from, to, sig) {
  const n = to - from; if (sig.length < 3 || n < 60) return null;
  const at = sig.map(i => i - from).filter(i => i >= 0 && i < n), walk = s => {
    let z = 0, c = 0, free = -1, k = at.findIndex(i => i + s >= n); if (k < 0) k = at.length;
    for (let u = 0; u < at.length; u++) { const i = from + (at[(k + u) % at.length] + s) % n; if (i < free || bad(R[i])) continue; z += R[i]; c++; free = X[i]; }
    return c ? z / c : null;
  };
  const real = walk(0), step = Math.max(1, Math.floor(n / 1000)); let all = 0, good = 0;
  for (let s = step; s < n; s += step) { const v = walk(s); if (v != null) { all++; if (v >= real) good++; } }
  return (good + 1) / (all + 1);
}

/** 幾個日子之後 5、20、60 天的漲跌，和平常任何一天比。at 是 [哪一天, 從什麼價格算起]，usual 是平常那天從什麼價格算起。err 是平均的誤差。 */
const ahead = (S, from, at, usual, days) => days.map(h => {
  const n = S.d.length, s = at.filter(([i]) => i + h < n).map(([i, p]) => S.c[i + h] / p - 1), b = []; for (let i = from; i < n - h; i++) b.push(S.c[i + h] / usual(i) - 1);
  const m = mean(s), up = l => l.length ? l.filter(v => v > 0).length / l.length : null;
  return { h, n: s.length, avg: m, up: up(s), any: mean(b), anyUp: up(b), err: s.length > 1 ? Math.sqrt(s.reduce((z, v) => z + (v - m) ** 2, 0) / (s.length - 1) / s.length) : null };
});
/** 訊號出現後的走勢。不管賣出規則，單看進場點準不準。 */
export const after = (S, R, days = [5, 20, 60]) => ahead(S, R.from, R.sig.filter(i => i + 1 < S.d.length).map(i => [i, S.o[i + 1]]), i => S.o[i + 1], days);
/** 賣掉以後的走勢，從賣價算起。看是不是常常賣在低點。 */
export const gone = (S, R, days = [5, 20, 60]) => ahead(S, R.from, R.trades.filter(t => t.why !== 'open').map(t => [t.x, t.ps]), i => S.c[i], days);

/**
 * 一句話的結論。few 次數太少、lose 照做會賠錢、no 比隨便買還差、flat 看不出差別、maybe 可能有幫助、good 過去有效。
 * 門檻訂得嚴：用打亂的股價測試，完全沒用的做法也常常看起來不錯，而且使用者會一直試到好看的為止。
 */
export function verdict(R) {
  if (!R || R.n < 10) return 'few';
  if (R.avg <= 0 || R.total <= 0) return 'lose';
  const edge_ = R.avg - R.any.avg, both = R.half.every(h => h.n >= 3 && h.avg > h.any && h.avg > 0);
  if (edge_ > 0 && both && R.luck <= .01 && R.n >= 20) return 'good';
  if (edge_ > 0 && both && R.luck <= .05) return 'maybe';
  return edge_ < 0 && R.luck >= .9 ? 'no' : 'flat';
}

/** 今天的狀態：每個進場條件成立沒有、差多少 */
export function state(S, list) { return list.map(c => { const v = COND[c.k].val(S, c).at(-1), known = !bad(v); return { c, known, ok: known && !!COND[c.k].ok(v, c), text: known ? COND[c.k].now(v, c, S) : '最新的資料還沒公布' }; }); }

/**
 * 已經買了的：買進以後最早在哪一天碰到賣出條件。回傳 [日期, 說明]，沒有就是 null。就算後來又漲回去，也要說。
 * l 是一筆持股 {date, cost, n, div, fx}。領過的配息等於成本降低，和還原過的股價才能比。
 * 停損停利從買進隔天開始看，因為買進當天的最低、最高價可能發生在買之前。
 */
export function leave(S, sell, l) {
  const e = S.d.findIndex(d => d >= l.date), n = S.d.length; if (e < 0) return null;
  const pb = l.cost - (l.div || 0) / l.n / (l.fx || 1), hits = [];
  for (const c of sell) {
    const v = COND[c.k] ? on(S, c) : null; let top = 0;
    for (let i = e; i < n; i++) {
      top = Math.max(top, S.c[i]);
      if (v ? i > 0 && v[i] === 1 && v[i - 1] === 0 : c.k === 'stop' ? i > e && S.l[i] <= pb * (1 - c.x / 100) * (1 + EPS) : c.k === 'take' ? i > e && S.h[i] >= pb * (1 + c.x / 100) * (1 - EPS) : c.k === 'trail' ? S.c[i] <= top * (1 - c.x / 100) * (1 + EPS) : i - e + 1 >= c.n) { hits.push([S.d[i], sayOf(c)]); break; }
    }
  }
  return hits.sort((x, y) => x[0] < y[0] ? -1 : 1)[0] || null;
}
