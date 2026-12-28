// 每天收盤後，看成交最熱的股票有哪些剛好符合現成的買法。條件和網頁的回測是同一套（bt.js、sets.js 的 GOOD）。
// 用法：node scan.mjs 輸出檔。資料來自 data/daily（收盤價）、data/chips（成交量、外資、投信）、data/adjust.json、data/env.json。
import fs from 'node:fs';
import * as bt from './bt.js';
import { GOOD } from './sets.js';

const HOT = 300; // 只看最近 60 天平均成交金額最大的這幾檔，太冷門的買賣都不容易，驗證時也沒有用它們
export const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url))), iso = n => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6)}`;
export const each = dir => fs.readdirSync(new URL(dir, import.meta.url)).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, 10), read(`${dir}/${f}`)]);

/** 一檔的歷史。2026-12-28 以前只有收盤價，開高低用收盤代替，所以用到最高最低價的條件（KD）還不能用。 */
export function series(code, days, E, ev) {
  const rows = days.filter(x => x.c[code] > 0), d = rows.map(x => x.day); if (d.length < 2) return null;
  const px = k => rows.map(x => x.r && x.r[code] && x.r[code][k] || x.c[code]);
  let [c, o, h, l] = bt.restore(d, [px(0), px(6), px(7), px(8)], (ev || []).map(([t, f]) => [iso(t), f])), from = 0;
  for (let i = 1; i < d.length; i++) { const r = c[i] / c[i - 1] - 1; if (r > .125 || r < -.125) from = i; } // 和 history.js 一樣：說不通的跳空以前不用
  const get = k => Float64Array.from(rows, x => x.r ? (x.r[code] ? x.r[code][k] || 0 : 0) : NaN), td = E.tw.d.map(iso), ud = E.us.d.map(iso);
  const S = { d, c, o, h, l, v: get(2), f: get(3), t: get(4), ix: bt.align(d, td, E.tw.ix, true), fx: bt.align(d, td, E.tw.fx, true), sx: bt.align(d, ud, E.us.sx, false), vx: bt.align(d, ud, E.us.vx, false) };
  if (from) for (const k in S) S[k] = S[k].slice(from);
  return S;
}

/** 合併兩份資料：越新的日子有成交量和籌碼，較早的只有收盤價 */
export function merge(daily, chips) {
  const m = new Map(daily.map(([day, j]) => [day, { day, c: j.close, r: null }]));
  for (const [day, j] of chips) m.set(day, { day, c: Object.fromEntries(Object.entries(j.rows).map(([k, r]) => [k, r[0]])), r: j.rows });
  return [...m.values()].sort((a, b) => a.day < b.day ? -1 : 1);
}

/** 最近 60 天平均成交金額最大的 n 檔個股，大的在前面。ETF 是 00 開頭，不算：驗證出來的結果和個股不一樣 */
export function hot(days, n = HOT) {
  const last = days.at(-1), recent = days.slice(-60).filter(x => x.r), value = {};
  for (const x of recent) for (const k in x.r) if (/^[1-9]\d{3}$/.test(k)) value[k] = (value[k] || 0) + x.r[k][1] * x.r[k][2] / recent.length;
  return Object.keys(value).filter(k => last.c[k] > 0).sort((a, b) => value[b] - value[a]).slice(0, n);
}

export function scan(days, E, adj, sets = GOOD, most = HOT) {
  const last = days.at(-1), out = Object.fromEntries(sets.map(s => [s[0], []]));
  let n = 0;
  for (const code of hot(days, most)) {
    const S = series(code, days, E, adj[code]); if (!S || S.d.at(-1) !== last.day) continue; n++;
    for (const [key, , buy] of sets) { const { a } = bt.ready(S, buy); let k = 0; while (k < a.length && a[a.length - 1 - k] === 1) k++; if (k) out[key].push([code, k]); }
  }
  // 大盤在年線上面還是下面。資料不到一年就是 null，網頁不會提
  const ix = E.tw.ix.filter((v, i) => v > 0 && String(E.tw.d[i]).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3') <= last.day), over = ix.length < 240 ? null : ix.at(-1) > ix.slice(-240).reduce((s, v) => s + v, 0) / 240;
  return { date: last.day, days: days.length, n, over, sets: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.sort((a, b) => a[1] - b[1])])) };
}

if (process.argv[1] && /(^|\/)scan\.mjs$/.test(process.argv[1])) {
  const r = scan(merge(each('data/daily'), each('data/chips')), read('data/env.json'), read('data/adjust.json'));
  fs.writeFileSync(process.argv[2] || 'scan.json', JSON.stringify(r));
  console.log(`${r.date}，用 ${r.days} 天，看了 ${r.n} 檔：${Object.entries(r.sets).map(([k, v]) => `${k} ${v.length}（今天剛成立 ${v.filter(x => x[1] === 1).length}）`).join('，')}`);
}
