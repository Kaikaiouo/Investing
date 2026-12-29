// 回測用的歷史。股價和法人買賣超，從使用者的瀏覽器直接向 FinMind 讀，當天讀過的留著不重複讀。
// 除權息、大盤、台幣、VIX、費半用這個網站每天整理的檔案。
import { DATA_URL } from './config.js';
import { align, restore } from './bt.js';

const API = 'https://api.finmindtrade.com/api/v4/data', FROM = '2008-01-01';
const iso = n => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6)}`;
/** index.html 在程式還沒載完的時候就先去拿資料，放在 early 裡。有就用那一份，用過就丟，之後照常重新讀 */
export const take = async (u, o) => { const e = globalThis.early && globalThis.early[u]; if (e) { delete globalThis.early[u]; const r = await e.catch(() => null); if (r && r.ok) return r; } return fetch(u, o); };
const read = async u => { const r = await take(u); if (!r.ok) throw new Error('net'); return r.json(); };
const own = {}; // 自己的檔案，一次就好
export const file = n => own[n] = own[n] || read(DATA_URL.replace('latest', n)).catch(() => read(`data/${n}.json`)).catch(e => { delete own[n]; throw e; });

/** 同一個市場、不是最新交易日的，可以刪。台股和美股的最新日期常常不同，不能互相刪 */
export const old = (url, dataset, end) => { const q = new URL(url).searchParams, us = s => s.startsWith('US'); return us(q.get('dataset')) === us(dataset) && q.get('end_date') !== end; };

async function ask(dataset, code, end) {
  const u = `${API}?${new URLSearchParams({ dataset, data_id: code, start_date: FROM, end_date: end })}`; let box = null;
  try { box = await caches.open('invest-bt'); const hit = await box.match(u); if (hit) return (await hit.json()).data; } catch (e) { box = null; }
  let r; try { r = await fetch(u); } catch (e) { throw new Error('net'); }
  if (r.status === 402 || r.status === 429) throw new Error('busy'); if (!r.ok) throw new Error('net');
  const keep = r.clone(), d = await r.json(); if (!Array.isArray(d.data)) throw new Error('net');
  // 當天的資料還沒出來就不留，下次再問一次
  if (box && d.data.length && d.data.at(-1).date >= end) try { for (const k of await box.keys()) if (old(k.url, dataset, end)) await box.delete(k); await box.put(u, keep); } catch (e) {}
  return d.data;
}

const done = {}; // 這次打開網頁以來算好的
/** 讀一檔的完整歷史。a 是股票資料，end 是最新的交易日。 */
export function load(a, end) {
  const key = a.code + end;
  return done[key] = done[key] || (async () => {
    const [E, A, px, fl] = await Promise.all([file('env'), a.us ? {} : file('adjust'), ask(a.us ? 'USStockPrice' : 'TaiwanStockPrice', a.us ? a.code.replace('.', '-') : a.code, end), a.us ? [] : ask('TaiwanStockInstitutionalInvestorsBuySell', a.code, end)]);
    const S = make(a, px, fl, E, A[a.code]); if (!S || S.d.at(-1) < end || !a.us && fl.length && fl.at(-1).date < end) delete done[key];
    return S;
  })().catch(e => { delete done[key]; throw e; });
}

/** 把原始資料整理成回測要的樣子 */
export function make(a, px, fl, E, ev) {
  const us = !!a.us, rows = px.map(r => us ? [r.date, r.Open, r.High, r.Low, r.Close, r.Volume, r.Adj_Close] : [r.date, r.open, r.max, r.min, r.close, r.Trading_Volume]).filter(r => r[4] > 0).sort((x, y) => x[0] < y[0] ? -1 : 1);
  if (!rows.length) return null;
  const d = rows.map(r => r[0]), raw = [1, 2, 3, 4].map(k => rows.map(r => r[k] > 0 ? r[k] : r[4])); // 那天沒有成交的，開高低用收盤價
  let [o, h, l, c] = us ? raw.map(v => Float64Array.from(v, (p, i) => p * (rows[i][6] > 0 ? rows[i][6] / rows[i][4] : 1))) : restore(d, raw, (ev || []).map(([t, f]) => [iso(t), f]));
  const k = c.map((v, i) => v / raw[3][i]); // 還原的比例，列出每一筆買賣時要換回當時看到的價格
  h = h.map((v, i) => Math.max(v, o[i], c[i])); l = l.map((v, i) => Math.min(v, o[i], c[i]));
  // 股價一天的變動不可能超過漲跌幅限制。超過代表少了除權息或減資資料，那天以前的不用，免得算錯。
  // 現金增資除權那天例外：漲停價是用還沒扣掉增資權值的價格算的，還原後會比 10% 多一點，不是資料有錯。
  let from = 0; if (!us && !a.etf) for (let i = 6; i < d.length; i++) { const m = d[i] < '2015-06-01' ? .07 : .1, r = c[i] / c[i - 1] - 1, f = k[i - 1] / k[i], up = f < .9999 && f >= .6 ? (1 + m) / f - 1 : m; if (r > up + .025 || r < -m - .025) from = i; }
  const S = { d, o, h, l, c, k, v: Float64Array.from(rows, r => r[5] / 1000) }, seen = {};
  for (const r of fl) { const k = r.name === 'Foreign_Investor' ? 0 : r.name === 'Investment_Trust' ? 1 : -1; if (k >= 0) (seen[r.date] = seen[r.date] || [0, 0])[k] += (r.buy - r.sell) / 1000; }
  const fd = Object.keys(seen).sort(), a0 = fd[0], a1 = fd.at(-1), flow = k => Float64Array.from(d, t => !fd.length || t < a0 || t > a1 ? NaN : seen[t] ? seen[t][k] : 0); // 中間沒有紀錄的日子是沒有買賣；最後還沒公布的不能當成 0
  S.f = flow(0); S.t = flow(1);
  const td = E.tw.d.map(iso), ud = E.us.d.map(iso);
  S.fx = align(d, td, E.tw.fx, true); S.ix = us ? align(d, ud, E.us.sp, true) : align(d, td, E.tw.ix, true); S.sx = align(d, ud, E.us.sx, us); S.vx = align(d, ud, E.us.vx, us);
  if (from) for (const k in S) S[k] = S[k].slice(from);
  return Object.assign(S, { code: a.code, us, etf: !!a.etf, cut: from ? d[from] : '' });
}
