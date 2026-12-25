// 期貨的計算，不碰畫面，用 node --test 測。
// 規則：期交所契約規格和期貨商風控說明，2026-12-25 查證。
export const LIMIT = 0.1;   // 一天最多漲跌 10%
export const CUT = 0.25;    // 風險指標低於 25%，日盤全部強制平倉。期貨商可以訂更高，不能更低
export const TAX = 0.00002; // 期貨交易稅，買賣各收一次
const IDX = { TMF: ['微台', '微型臺指', 10], MTX: ['小台', '小型臺指', 50], TX: ['大台', '臺股期貨', 200] };

/** 契約表：{代號: {k, name, unit 一點或一元值多少, im, mm}}。保證金寫成 [固定金額, 契約價值的比例]。 */
export function specs(f) {
  const out = {};
  for (const k in IDX) if (f.idx && f.idx[k]) { const v = f.idx[k], [name, full, unit] = IDX[k]; out[k] = { k, name, full, unit, idx: true, im: [v.im, 0], mm: [v.mm, 0], months: v.m }; }
  for (const k in f.stk || {}) { const v = f.stk[k]; out[k] = { k, name: v.n, full: v.n, unit: v.u, idx: false, code: v.c, im: [0, v.im / 100], mm: [0, v.mm / 100], months: v.m }; }
  return out;
}

const need = (g, s, p, n) => (g[0] + g[1] * p * s.unit) * n;
export const initial = (s, p, n) => need(s.im, s, p, n);
export const keep = (s, p, n) => need(s.mm, s, p, n);

/** 某個價格時的狀況。x = {s 契約, d 1 做多 -1 做空, n 口數, e 進場價, cash 放了多少錢} */
export function at(x, p) {
  const pl = x.d * (p - x.e) * x.s.unit * x.n;
  return judge(x.cash + pl, initial(x.s, p, x.n), keep(x.s, p, x.n), pl);
}
export function judge(equity, im, mm, pl) {
  const risk = im ? equity / im : null;
  const state = !im ? 'none' : equity < 0 ? 'debt' : risk < CUT ? 'cut' : equity < mm ? 'call' : equity < im ? 'low' : 'ok';
  return { pl, equity, im, mm, risk, state, add: equity < mm ? im - equity : 0 };
}

/** 碰到追繳、強制平倉、賠光的價格。做多是跌到，做空是漲到。 */
export function levels(x) {
  const hit = (c, r) => (c / x.s.unit - x.cash / (x.s.unit * x.n) + x.d * x.e) / (x.d - r);
  return { call: hit(...x.s.mm), cut: hit(x.s.im[0] * CUT, x.s.im[1] * CUT), zero: hit(0, 0), stop: x.e * (1 - x.d * LIMIT) };
}

/** 要放多少錢，才能撐過一根停板不被追繳 */
export function cushion(x) {
  const p = x.e * (1 - x.d * LIMIT);
  return Math.max(initial(x.s, x.e, x.n), keep(x.s, p, x.n) + x.e * LIMIT * x.s.unit * x.n);
}

/** 平倉損益，扣掉買賣各一次的交易稅和手續費 */
export const close = (s, d, n, e, p, fee = 0) => d * (p - e) * s.unit * n - (e + p) * s.unit * n * TAX - fee;

/** 整個帳戶：所有部位共用一筆錢。price(部位) 回傳現在的價格。 */
export function account(list, all, cash, price) {
  const l = list.filter(f => !f.exit && all[f.k]).map(f => ({ ...f, s: all[f.k], p: price(f) || f.e }));
  const sum = g => l.reduce((t, f) => t + g(f), 0);
  const pl = sum(f => f.d * (f.p - f.e) * f.s.unit * f.n), im = sum(f => initial(f.s, f.p, f.n)), mm = sum(f => keep(f.s, f.p, f.n));
  const r = judge(cash + pl, im, mm, pl);
  // 全部一起漲跌多少會碰到追繳線。往不利的方向算。
  const slope = sum(f => (f.d - f.s.mm[1]) * f.p * f.s.unit * f.n), move = slope ? (mm - r.equity) / slope : null;
  return { ...r, list: l, worth: sum(f => f.p * f.s.unit * f.n), move: move != null && Math.abs(move) < 1 ? move : null };
}

/* 日期：全部用 YYYY-MM-DD 字串，避免時區誤差 */
const day = s => new Date(s + 'T00:00:00Z'), str = d => d.toISOString().slice(0, 10), next = (s, n = 1) => str(new Date(day(s).getTime() + n * 864e5));
export const shut = (s, off) => [0, 6].includes(day(s).getUTCDay()) || off.has(s);
/** 結算日：契約月份的第三個星期三，遇到休市往後順延 */
export function settle(ym, off) {
  const first = `${ym.slice(0, 4)}-${ym.slice(4, 6)}-01`, w = day(first).getUTCDay();
  let s = next(first, (3 - w + 7) % 7 + 14);
  while (shut(s, off)) s = next(s);
  return s;
}
/** 從今天到那天，還有幾天、幾個交易日（不含今天，含那天） */
export function left(today, to, off) {
  const days = Math.round((day(to) - day(today)) / 864e5); let open = 0;
  for (let s = next(today); s <= to; s = next(s)) if (!shut(s, off)) open++;
  return { days, open };
}
/** 還沒結算的月份，由近到遠 */
export function coming(today, off, n = 3) {
  let y = +today.slice(0, 4), m = +today.slice(5, 7); const out = [];
  while (out.length < n) { const ym = `${y}${String(m).padStart(2, '0')}`, s = settle(ym, off); if (s >= today) out.push([ym, s]); if (++m > 12) { m = 1; y++; } }
  return out;
}
