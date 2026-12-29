// 上線以後的實際成績。用法：node track.mjs，接在 scan.mjs 後面跑，結果寫回 data/track.json。
// 一、每天收盤後，把剛符合買法的股票記下來。20 天、60 天後自動對答案，和同一天的其他熱門股比。
// 二、一個公開的模擬帳戶：100 萬平常抱 0050，大盤在年線下面時，拿一部分去買急跌的股票。規則和 research/account.mjs 驗證的一樣。
// 只往後加，不回頭改。每天的結果都是一次 commit，事後改過看得出來。
import fs from 'node:fs';
import * as bt from './bt.js';
import { GOOD } from './sets.js';
import { read, iso, each, merge, series, scan, hot } from './scan.mjs';

export const PLAN = { set: 'dip20', n: 20, money: 1e6, slip: .001 };
const [, , , SELLRULE] = GOOD.find(s => s[0] === PLAN.set);
// 手續費沒打折，買賣再各多算 0.1% 的價差；ETF 的交易稅是千分之一，價差算一半
const BUY = bt.FEE + PLAN.slip, SELL = bt.FEE + .003 + PLAN.slip, BUY0 = bt.FEE + PLAN.slip / 2, SELL0 = bt.FEE + .001 + PLAN.slip / 2;
const num = d => +d.replace(/-/g, ''), r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;

/** 100 萬的帳戶過一天。days 的最後一天就是今天，a.buy 是昨天收盤後決定要買的。hold 裡 pb 是買進價、m 是花了多少錢、q 是幾股、px 是最近的收盤價 */
export function live(a, days, E, adj) {
  // 0050 分割那幾天會停止交易：不買，賣股票的錢先留現金，市值用上一次的收盤價
  const t = days.at(-1), today = num(t.day), z = t.r['0050'], open = z && (z[6] || z[0]), shut = z ? z[0] : a.z, cost = c => (adj[c] || []).filter(e => e[0] === today).reduce((s, e) => s / e[1], 1);
  // 除權息、分割：股數跟著換算，等於把股利再買回來
  let cash = a.cash, unit = a.unit * cost('0050'), base = a.base * cost('0050'), hold = a.hold.map(h => ({ ...h, q: h.q * cost(h.c) }));
  const deals = [...a.deals], S = c => series(c, days, E, adj[c]), had = a.eq.length ? a.eq.at(-1)[1] : cash;
  if (z && !base) { unit = base = cash / (open * (1 + BUY0)); cash = 0; }
  // 開盤買。每檔放總資產的 1/20，賣一部分 0050 去買。開盤就鎖漲停的買不到
  let free = z ? PLAN.n - hold.length : 0;
  for (const c of a.buy) {
    if (free <= 0) break;
    if (hold.some(h => h.c === c)) continue;
    const s = S(c); if (!s || s.d.at(-1) !== t.day || bt.locks(s).at(-1) === 1) continue;
    const size = had / PLAN.n, part = Math.min(unit, size / (open * (1 - SELL0))), got = part * open * (1 - SELL0); if (got < size * .5) break;
    unit -= part; free--; hold.push({ c, on: t.day, pb: s.o.at(-1), m: got, q: got / (s.o.at(-1) * (1 + BUY)) });
  }
  // 照規則賣：昨天收盤碰到賣出條件的，今天開盤賣
  hold = hold.filter(h => {
    const s = S(h.c); h.px = t.c[h.c] || h.px; if (!s || s.d.at(-1) !== t.day) return true;
    const e = s.d.indexOf(h.on), q = e < 0 ? { x: s.d.length - 1, ps: s.o.at(-1), why: 'gap' } : bt.trade(s, e, bt.plan(s, SELLRULE), bt.locks(s), { buy: 0, sell: 0 });
    if (q.why === 'open' || q.x !== s.d.length - 1) return true;
    cash += h.q * q.ps * (1 - SELL); deals.push([h.c, h.on, t.day, r2(h.pb), r2(q.ps), e < 0 ? null : r4(q.ps * (1 - SELL) / (q.pb * (1 + BUY)) - 1), q.why]); return false;
  });
  if (z && cash > 0) { unit += cash / (shut * (1 + BUY0)); cash = 0; }
  return { cash, unit, base, z: shut, hold: hold.map(h => ({ c: h.c, on: h.on, pb: h.pb, m: Math.round(h.m), q: h.q, px: h.px })), deals, buy: [], eq: [...a.eq, [t.day, Math.round(cash + unit * shut + hold.reduce((s, h) => s + h.q * h.px, 0)), Math.round(base * shut)]] };
}

/** 從第 i 天收盤的訊號，隔天開盤買，到第 i+h 天收盤賺多少。隔天沒開盤或鎖漲停是 null */
export function gain(code, i, h, days, adj) {
  const a = days[i + 1], b = days[i + h]; if (!a || !b || !a.r || !a.r[code] || !(a.r[code][6] > 0)) return null;
  const [c, , , , , , o, hi, lo] = a.r[code], from = num(a.day), to = num(b.day), first = (adj[code] || []).filter(e => e[0] === from).reduce((s, e) => s * e[1], 1);
  if (hi === lo && days[i].c[code] > 0 && c / (days[i].c[code] * first) - 1 >= .092) return null;
  let k = i + h; while (k > i && !(days[k].c[code] > 0)) k--; if (k <= i) return null;
  return days[k].c[code] / (o * (adj[code] || []).filter(e => e[0] > from && e[0] <= to).reduce((s, e) => s * e[1], 1)) - 1;
}

/** 對答案。每一筆是 [日期, 買法, 代號, 20 天, 同一天其他熱門股 20 天, 60 天, 其他熱門股 60 天]，還沒到的是 null。now 是還沒滿 20 天的目前平均 */
export function answer(sig, days, adj) {
  const at = new Map(days.map((d, i) => [d.day, i])), memo = {}, mean = l => l.length ? l.reduce((s, v) => s + v, 0) / l.length : null;
  const others = (i, h) => memo[i + '|' + h] = memo[i + '|' + h] || [mean((memo[i] = memo[i] || hot(days.slice(0, i + 1))).map(c => gain(c, i, h, days, adj)).filter(v => v != null))], now = {};
  const out = sig.map(s => {
    const o = [...s], i = at.get(s[0]), left = i == null ? -1 : days.length - 1 - i;
    for (const [k, h] of [[3, 20], [5, 60]]) if (o[k] == null && left >= h) { const g = gain(s[2], i, h, days, adj), b = others(i, h)[0]; if (g != null && b != null) { o[k] = r4(g); o[k + 1] = r4(b); } }
    if (left >= 1 && left < 20) { const g = gain(s[2], i, left, days, adj), b = others(i, left)[0]; if (g != null && b != null) (now[s[1]] = now[s[1]] || []).push([g, b]); }
    return o;
  });
  return { sig: out, now: Object.fromEntries(Object.entries(now).map(([k, l]) => [k, [l.length, r4(mean(l.map(v => v[0]))), r4(mean(l.map(v => v[1])))]])) };
}

/** 過一天：帳戶先照昨天的決定買賣，再記下今天收盤後剛成立的訊號 */
export function step(st, days, E, adj, scanned = scan(days, E, adj)) {
  const day = days.at(-1).day, acct = st.acct ? live(st.acct, days, E, adj) : { cash: PLAN.money, unit: 0, base: 0, hold: [], deals: [], buy: [], eq: [] };
  const fresh = GOOD.flatMap(([k]) => (scanned.sets[k] || []).filter(r => r[1] === 1).map(r => [day, k, r[0], null, null, null, null]));
  acct.buy = scanned.over === false ? fresh.filter(s => s[1] === PLAN.set).map(s => s[2]) : [];
  return { start: st.start || day, last: day, acct, sig: [...(st.sig || []), ...fresh] };
}

/** 還沒處理的日子。兩個市場的資料都要齊，大盤也要有那一天，中間不能跳過 */
export function todo(last, daily, chips, E) {
  const full = new Set(chips.filter(([, j]) => Object.keys(j.ok || {}).length === 2).map(c => c[0])), ix = E.tw.d.at(-1), out = [];
  for (const day of [...new Set([...daily, ...chips].map(d => d[0]))].filter(d => d > last).sort()) { if (!full.has(day) || num(day) > ix) break; out.push(day); }
  return out;
}

if (process.argv[1] && /(^|\/)track\.mjs$/.test(process.argv[1])) {
  const file = new URL('data/track.json', import.meta.url), daily = each('data/daily'), chips = each('data/chips'), E = read('data/env.json'), adj = read('data/adjust.json');
  const all = merge(daily, chips), upto = day => all.slice(0, all.findIndex(d => d.day === day) + 1);
  let st = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
  // 第一次跑，從最近一個資料齊全的日子開始
  const list = st.last ? todo(st.last, daily, chips, E) : todo('', [], chips, E).slice(-1);
  for (const day of list) { st = step(st, upto(day), E, adj); console.log(`${day} 新訊號 ${st.sig.filter(s => s[0] === day).length} 筆，帳戶 ${(st.acct.eq.at(-1) || [0, '下一個交易日開始'])[1]}`); }
  if (st.last) { fs.writeFileSync(file, JSON.stringify({ ...st, ...answer(st.sig, upto(st.last), adj) })); console.log(`記錄到 ${st.last}，共 ${st.sig.length} 筆訊號`); }
}
