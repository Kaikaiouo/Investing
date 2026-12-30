// 盤中即時價。證交所自己的即時網頁不讓別的網站讀，拿來公開轉播要付授權費，所以用富果的行情 API：
// 每個人用自己申請的免費金鑰，由自己的瀏覽器直接問，只給自己看。金鑰只存在這個瀏覽器，不會進備份，也不會傳到別的地方。
// 即時價只用來算「現在值多少、碰到賣出價沒」，不存起來，也不拿來判斷劇本和訊號，那些還是等收盤。
const API = 'https://api.fugle.tw/marketdata/v1.0/stock/intraday/', KEY = 'invest.live';
export const IX = 'IX0001', GAP = 15, PER = 50, MOST = 40; // 免費方案一分鐘 60 次，留 10 次給剛打開的個股

export const loadKey = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
export const saveKey = k => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); return true; } catch (e) { return false; } };

/** 台灣時間的日期、從零點算起第幾分鐘、星期幾 */
export const clock = now => { const t = new Date(now + 288e5); return { day: t.toISOString().slice(0, 10), min: t.getUTCHours() * 60 + t.getUTCMinutes(), wd: t.getUTCDay() }; };
/** 台股現在：shut 今天休市、pre 還沒開盤、open 盤中、done 收盤了 */
export const phase = (now, off = new Set()) => { const c = clock(now); return c.wd % 6 === 0 || off.has(c.day) ? 'shut' : c.min < 540 ? 'pre' : c.min < 811 ? 'open' : 'done'; };
/** 幾檔要多久問一輪，才不會超過一分鐘的次數 */
export const pace = n => Math.max(GAP, Math.ceil(n / PER * 60));
export const hm = t => new Date(t + 288e5).toISOString().slice(11, 16);

/**
 * 富果的報價 -> {day, t, p 成交價, ref 參考價, was 昨天的收盤價, d1 漲跌幅, hi, lo, k, end}。還沒成交是 null。
 * 除權息和分割當天，參考價和昨天的收盤價不一樣。k 是兩個的比例：成交價乘 k，就是還沒除權息的價格，才能和還沒換算的成本、股數、賣出價一起算。
 */
export function read(j) {
  const ref = +j.referencePrice || +j.previousClose, was = +j.previousClose || ref, p = +j.closePrice || +j.lastPrice; if (!(ref > 0) || !(p > 0) || !j.date) return null;
  const us = (j.lastTrade && j.lastTrade.time) || j.closeTime || j.lastUpdated;
  return { day: j.date, t: Math.round(us / 1000), p, ref, was, d1: Math.round((p / ref - 1) * 1000) / 10, hi: +j.highPrice || p, lo: +j.lowPrice || p, k: Math.abs(was / ref - 1) > .002 ? was / ref : 1, end: !!j.isClose };
}

/** 問一檔。金鑰放在標頭，不放網址 */
export async function quote(key, code, get = fetch) {
  const r = await get(API + 'quote/' + encodeURIComponent(code), { headers: { 'X-API-KEY': key }, cache: 'no-store' });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { code: r.status });
  return read(await r.json());
}
/** 富果的五分鐘資料 -> {day, open, l: [[幾分, 收, 高, 低, 量]]}。它標的是開始的時間，收盤價是那五分鐘結束時的，所以算在結束的時間。沒有成交是 null */
export function bars(j) {
  const rows = (j.data || []).filter(d => +d.close > 0), l = rows.map(d => [Math.min(810, d.date.slice(11, 13) * 60 + +d.date.slice(14, 16) + 5), +d.close, +d.high, +d.low, +d.volume || 0]).filter(r => r[0] > 540);
  return l.length ? { day: j.date, open: +rows[0].open || l[0][1], l } : null;
}
/** 走勢的每一點 [[幾分, 價格]]，最後接上現在的成交價。還沒走完的那五分鐘不會畫到未來 */
export function trend(b, v) {
  const l = [[540, b.open], ...b.l.map(r => [r[0], r[1]])]; if (!v || v.day !== b.day) return l;
  const m = Math.min(810, Math.max(541, clock(v.t).min)); return [...l.filter(r => r[0] < m), [m, v.p]];
}
/** 大盤的代號查不到時，從富果的指數清單找。報酬指數是另一個，不能拿來用 */
export async function findIndex(key, get = fetch) {
  const r = await get(API + 'tickers?type=INDEX&exchange=TWSE', { headers: { 'X-API-KEY': key }, cache: 'no-store' }); if (!r.ok) return '';
  const hit = ((await r.json()).data || []).find(d => /加權/.test(d.name) && !/報酬|未含|小型|電子|金融/.test(d.name)); return hit ? hit.symbol : '';
}
export const why = e => e.code === 401 || e.code === 403 ? '富果不接受這把金鑰。請確認複製完整，而且是「行情」的金鑰。' : e.code === 429 ? '這把金鑰一分鐘內問太多次了，等一分鐘再試。' : e.code ? `富果回覆錯誤（${e.code}），請稍後再試。` : '連不上富果。請檢查網路，再試一次。';

/**
 * 開始輪流問。codes() 給現在要看的代號，重要的排前面；say() 收到最新的一份 {q: {代號: 報價}, s: 狀態, at: 最後成功的時間, gap, n}。
 * 只有盤中、而且這個分頁正在看的時候才問。切到別的分頁時，只有 quiet() 給的（設了提醒的）一分鐘問一次。收盤後問到每一檔都有收盤價就停。
 */
export function start({ key, codes, say, off, quiet = () => [], get = (...a) => fetch(...a), now = () => Date.now(), see = () => document.visibilityState !== 'hidden' }) {
  const st = { q: {}, s: 'wait', at: 0, gap: GAP, n: 0 }, none = new Set(), late = {}; let ix = IX, timer = 0, alive = true, busy = false, asked = [], hold = 0;
  const room = () => (asked = asked.filter(t => now() - t < 6e4)).length, fin = c => { const v = st.q[c]; return none.has(c) || (late[c] || 0) >= 3 || v && v.end && v.day === clock(now()).day; };
  const todo = () => { const p = phase(now(), off), codes_ = see() ? codes : quiet; return p === 'open' ? codes_().filter(c => !none.has(c)).slice(0, MOST) : p === 'done' ? codes_().filter(c => !fin(c)).slice(0, MOST) : []; };
  const tell = () => { if (alive) say({ ...st, q: { ...st.q } }); };
  const some = async (list, cap) => {
    let ok = 0, err = null; const done = phase(now(), off) === 'done';
    const one = async c => { if (err || !alive || room() >= cap) return; asked.push(now());
      try { const v = await quote(key, c === IX ? ix : c, get); if (v) { v.at = now(); st.q[c] = v; ok++; } if (done) late[c] = (late[c] || 0) + 1; } catch (e) { if (e.code !== 404) err = e; else if (c === IX && ix === IX) { asked.push(now()); ix = await findIndex(key, get).catch(() => '') || ''; if (!ix) none.add(c); } else none.add(c); } };
    for (let i = 0; i < list.length && !err; i += 5) await Promise.all(list.slice(i, i + 5).map(one));
    if (ok) st.at = now(); if (err) { st.s = err.code === 401 || err.code === 403 ? 'bad' : err.code === 429 ? 'slow' : 'down'; if (st.s === 'slow') hold = now() + 6e4; if (st.s === 'bad') st.q = {}; } else if (ok || !list.length) st.s = 'on';
    tell();
  };
  const age = c => st.q[c] ? st.q[c].at : 0, plan = () => { const l = todo(); st.n = l.length; st.gap = Math.max(see() ? 0 : 60, pace(l.length)); return l; };
  const loop = async () => {
    clearTimeout(timer); if (!alive) return; if (busy) { timer = setTimeout(loop, 1000); return; } const list = plan().sort((a, b) => age(a) - age(b)); // 最久沒問的先問，次數不夠時才不會老是漏掉同樣幾檔
    if (list.length && now() >= hold) { busy = true; await some(list, PER); busy = false; }
    if (alive && st.s !== 'bad') timer = setTimeout(loop, list.length ? st.gap * 1000 : 3e4);
  };
  const wake = () => { if (see()) { const v = st.at; if (now() - v > st.gap * 1000) loop(); } };
  if (globalThis.document) document.addEventListener('visibilitychange', wake); loop();
  return { stop() { alive = false; clearTimeout(timer); if (globalThis.document) document.removeEventListener('visibilitychange', wake); },
    /** 今天的走勢。這一分鐘的次數用完了是 undefined，等一下再問 */
    async bars(c) {
      if (!alive || st.s === 'bad' || now() < hold || room() >= 60) return undefined; asked.push(now());
      try { const r = await get(`${API}candles/${encodeURIComponent(c === IX ? ix : c)}?timeframe=5`, { headers: { 'X-API-KEY': key }, cache: 'no-store' }); if (r.status === 429) hold = now() + 6e4; if (!r.ok) return r.status === 404 ? null : undefined; return bars(await r.json()); } catch (e) { return undefined; }
    },
    /** 剛打開或剛捲到的，還沒問過、或上次問是好幾輪以前，就馬上問，不等下一輪 */
    kick(list) {
      if (!alive || st.s === 'bad' || !see() || now() < hold) return; if (busy) { setTimeout(() => this.kick(list), 400); return; }
      const can = new Set(plan()), l = [].concat(list).filter(c => can.has(c) && now() - age(c) > st.gap * 1500); if (l.length) { busy = true; some(l, 60).then(() => { busy = false; }); }
    } };
}
