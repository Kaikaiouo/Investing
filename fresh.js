// 每天的行情由 GitHub 整理，但它的排程常常晚好幾個小時。網站的收盤價比「應該有的日子」舊的時候，打開網頁就直接向來源補：
// 上市股票和大盤問證交所（官方，允許網頁直接讀），兩個請求就是整個市場，兩個各補各的（12/29 實測：14:21 兩個都有當天的，「每日市場成交資訊」那張還沒有）；上櫃和美股問 FinMind，只問持有、關注和劇本裡的。
// 補的只有收盤價和漲跌。籌碼、營收和全市場掃描，還是等每天的整理。
const TWSE = 'https://www.twse.com.tw/rwd/zh/', FIN = 'https://api.finmindtrade.com/api/v4/data', MOST = 15; // 波克夏 B 股我們叫 BRK.B，FinMind 叫 BRK-B
const iso = s => { const m = /^(\d{2,3})\/?(\d\d)\/?(\d\d)$/.exec(s); return m ? `${+m[1] + 1911}-${m[2]}-${m[3]}` : ''; }, num = s => { const v = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(v) ? v : null; };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length, r2 = v => Math.round(v * 100) / 100;

/** 現在應該要有哪一天的收盤。台股平日下午兩點以後是當天；美股收盤是台灣的隔天早上，七點以後才算。off 是台股休市的日子，沒給就問了才知道 */
export function want(now, us = false, off = null) {
  const t = new Date(now + 288e5), ready = t.getUTCHours() >= (us ? 7 : 14); let d = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - ((us ? 1 : 0) + (ready ? 0 : 1)) * 864e5;
  const day = () => new Date(d).toISOString().slice(0, 10); while ([0, 6].includes(new Date(d).getUTCDay()) || off && !us && off.has(day())) d -= 864e5;
  return day();
}

/** 證交所的全市場收盤（CSV）-> {day, rows: {代號: [收盤, 和參考價差多少]}} */
export function parse(csv) {
  const out = { day: '', rows: {} };
  for (const l of csv.split(/\r?\n/).slice(1)) { const c = l.replace(/^"|"$/g, '').split('","'); if (c.length < 10) continue; const px = num(c[8]); out.day = iso(c[0]) || out.day; if (px > 0) out.rows[c[1].trim()] = [px, num(c[9])]; }
  return out;
}
/** 大盤這個月每天的收盤 -> [[日期, 指數]] */
export const index = j => (j.data || []).map(r => [iso(r[0]), num(r[4])]).filter(r => r[0] && r[1] > 0);

/**
 * 把新的收盤接到一檔的行情後面。diff 是和參考價的差。除權息和分割當天，參考價不是昨天的收盤價，前面的價格要一起換算。
 * gap：中間缺了幾天，參考價和我們最後的收盤價本來就會差，只有差到四成以上才當成分割。
 */
export function add(q, day, close, diff, gap) {
  if (!q || q.date >= day || !(close > 0)) return q;
  const ref = diff == null ? q.close : close - diff, f = ref / q.close, k = (gap ? f < .6 || f > 1.67 : Math.abs(f - 1) > .002) ? f : 1, h = q.h ? [...q.h.map(v => r2(v * k)), close].slice(-60) : null, back = n => h && h.length > n ? r2((close / h.at(-1 - n) - 1) * 100) : null;
  // 沒有每天收盤價的，月線用估的，晚上會換成正式的
  const x = close / (f < .6 || f > 1.67 ? ref : q.close), pe = q.pe && q.pe.map((v, i) => v && i < 3 ? r2(i === 1 ? v / x : v * x) : v); // 本益比、殖利率、淨值比跟著新的股價換算
  return { ...q, date: day, close, ...(pe ? { pe } : {}), d1: Math.round((close / ref - 1) * 1000) / 10, h: h || undefined, h0: q.h && q.h.length >= 60 ? '' : q.h0, ma5: h && h.length > 4 ? r2(mean(h.slice(-5))) : null, ma20: h && h.length > 19 ? r2(mean(h.slice(-20))) : q.ma20 ? r2(q.ma20 * k + (close - q.ma20 * k) / 20) : null, d5: back(5), d20: back(20) };
}
/** 大盤一年走勢接上新的日子 */
export function extend(L, list) {
  const o = { d: [...L.d], c: [...L.c], m: [...L.m], stay: L.stay };
  for (const [day, v] of list) { const n = +day.replace(/-/g, ''); if (n <= o.d.at(-1)) continue; const was = o.c.at(-1) > o.m.at(-1); o.d.push(n); o.c.push(v); o.m.push(o.c.length >= 240 ? Math.round(mean(o.c.slice(-240)) * 10) / 10 : o.m.at(-1)); o.stay = (v > o.m.at(-1)) === was ? o.stay + 1 : 1; }
  return { ...o, d: o.d.slice(-250), c: o.c.slice(-250), m: o.m.slice(-250) };
}

/** 讀外面的資料。min 分鐘內重新整理就用剛才那一份，不重複問；剛失敗過也先不再問 */
const get = async (u, how, min) => {
  const k = 'net:' + u, keep = b => { try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), b })); } catch (e) {} }; let b;
  try { const s = JSON.parse(sessionStorage.getItem(k)); if (s && Date.now() - s.t < min * 6e4) b = s.b; } catch (e) {}
  if (b === undefined) { try { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); b = await r.text(); } catch (e) { keep(null); throw e; } keep(b); }
  if (b === null) throw new Error('剛失敗過'); return how === 'json' ? JSON.parse(b) : b;
};

/**
 * 檢查要不要補，要就補好放進 mkt。codes 是持有、關注和劇本裡的代號。網頁開著的時候每分鐘叫一次，問過的幾分鐘內不重複問。
 * 回傳 {tw: 補到哪一天, ix: [[日期, 大盤]], us: 補了幾檔美股, n: 這次有幾項是新的}，was 是上一次的，會接下去；沒有新的是 null。
 * from 是網站的大盤到哪一天。個股和大盤是前後兩批整理的，中間那幾分鐘日期會不一樣。
 */
export async function fresh(mkt, all, codes, now = Date.now(), was = null, off = null, from = '') {
  const base = from || (mkt.base = mkt.base || mkt.date), got = { tw: was ? was.tw : '', ix: was ? was.ix : [], us: was ? was.us : 0, n: 0 }, due = want(now, false, off), dueUS = want(now, true);
  if ((got.ix.length ? got.ix.at(-1)[0] : base) < due) try {
    const month = d => get(`${TWSE}TAIEX/MI_5MINS_HIST?date=${d.replace(/-/g, '')}&response=json`, 'json', 5).then(index);
    let l = await month(due); if (!l.length || l[0][0].slice(0, 7) > base.slice(0, 7)) l = [...await month(base), ...l]; l = l.filter(r => r[0] > base); if (l.length > got.ix.length) { got.ix = l; got.n++; }
  } catch (e) {}
  if (mkt.date < due) try {
    const last = mkt.date, all_ = parse(await get(`${TWSE}afterTrading/STOCK_DAY_ALL?response=json`, 'text', 5)); // 名字是 json，給的是 CSV
    if (all_.day > last) { const days = new Set([...got.ix.map(r => r[0]).filter(d => d > last), all_.day]).size; for (const c in all_.rows) if (mkt.tw[c]) mkt.tw[c] = add(mkt.tw[c], all_.day, ...all_.rows[c], days > 1); got.tw = mkt.date = all_.day; got.n++; }
  } catch (e) {}
  const mine = [...new Set(codes)].filter(c => all[c]), otc = got.tw ? mine.filter(c => !all[c].us && mkt.tw[c] && mkt.tw[c].date < got.tw) : [], us = mine.filter(c => all[c].us && mkt.us[c] && mkt.us[c].date < dueUS);
  const ask = (set, c, from) => get(`${FIN}?${new URLSearchParams({ dataset: set, data_id: c, start_date: from })}`, 'json', set === 'USStockPrice' ? 30 : 10).then(j => (j.data || []).sort((a, b) => a.date < b.date ? -1 : 1));
  for (const c of otc.slice(0, MOST)) try { const q = mkt.tw[c]; for (const r of await ask('TaiwanStockPrice', c, q.date)) mkt.tw[c] = add(mkt.tw[c], r.date, r.close, r.spread); if (mkt.tw[c] !== q) got.n++; } catch (e) { break; }
  if (us.length) for (const c of us.slice(0, MOST)) try { let old = null; for (const r of await ask('USStockPrice', c.replace('.', '-'), mkt.us[c].date)) { if (r.date > mkt.us[c].date) { mkt.us[c] = add(mkt.us[c], r.date, r.Close, old ? r.Close - old : null); got.us++; got.n++; } old = r.Close; } } catch (e) { break; }
  return got.n ? got : null;
}

/** 一串每日收盤價 -> 一檔的行情 */
export function quoteOf(rows) {
  const l = rows.filter(r => r[1] > 0), c = l.map(r => r[1]), n = c.length; if (n < 2) return null;
  const back = k => n > k ? r2((c[n - 1] / c[n - 1 - k] - 1) * 100) : null, ma = k => n >= k ? r2(mean(c.slice(-k))) : null, h = l.slice(-60);
  return { date: l[n - 1][0], close: c[n - 1], d1: Math.round((c[n - 1] / c[n - 2] - 1) * 1000) / 10, ma5: ma(5), ma20: ma(20), d5: back(5), d20: back(20), h: h.map(r => r[1]), h0: h[0][0] };
}
/** 打開一檔股票，它沒有價格或還是舊的時候，單獨補這一檔。上櫃接上新的幾天；美股整段重新拿，順便有走勢圖。補到了回傳 true */
export async function one(mkt, code, us) {
  const set = us ? mkt.us : mkt.tw, q = set[code]; if (!us && !q) return false;
  const from = us ? new Date(Date.now() - 110 * 864e5).toISOString().slice(0, 10) : q.date;
  try {
    const j = await get(`${FIN}?${new URLSearchParams({ dataset: us ? 'USStockPrice' : 'TaiwanStockPrice', data_id: us ? code.replace('.', '-') : code, start_date: from })}`, 'json', 5), rows = (j.data || []).sort((a, b) => a.date < b.date ? -1 : 1);
    if (us) { const n = quoteOf(rows.map(r => [r.date, r.Close])); if (n && (!q || n.date >= q.date)) set[code] = { ...q, ...n }; } else for (const r of rows) set[code] = add(set[code], r.date, r.close, r.spread);
  } catch (e) { return false; }
  return set[code] !== q;
}
