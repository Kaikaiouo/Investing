import { NAME, DATA_URL, RULES } from './config.js';
import * as core from './core.js';
import * as fut from './fut.js';
import { Test, Fits, Hits, useProof } from './test.js';
import { Score } from './acct.js';
import { fresh, one, want, add } from './fresh.js';
import * as live from './live.js';
import { Market, News } from './market.js';
import { Day, Watch, Alert, Bells, view, noteOn, ring } from './day.js';
import { html, render, useState, useEffect, useRef, f0, fp, pct, p0, p1, signed, tone, Pill, md, today, kept, useKept, useChip, Chips, json, Term, Gloss, useData } from './ui.js';

const KEY = 'invest.v1';
const TIP = {
  資安: '先分清楚賺的是哪一種錢。資安服務靠續約，代理靠賣別人的產品，晶片和設備靠換機。說自己做後量子密碼的，看公司有沒有公布實際訂單。',
  機器人: '多數公司的主要收入還是工具機、半導體設備或工廠自動化。看機器人占營收多少，再看有沒有重複訂單。',
  光通訊與矽光子: '先分清楚，是現在就有營收的光模組，還是還在等量產的矽光子。看客戶是不是太集中，以及擴產以後的毛利率。',
  半導體: '設計、製造、設備的循環不一樣。設備看客戶的資本支出，記憶體看報價，AI 晶片看少數幾家雲端客戶的訂單。',
  'AI 雲端與軟體': '雲端公司花很多錢蓋資料中心。看資本支出有沒有換到營收成長，以及折舊會不會壓低獲利。'
};
const TIP_US = {
  資安: '多半是訂閱制軟體。看年度經常性收入的成長、客戶續約率，以及獲利有沒有靠大量發股票給員工撐起來。',
  機器人: '特斯拉的營收主要還是汽車，不要只看機器人的消息。工廠自動化公司看訂單和製造業景氣。',
  光通訊與矽光子: '客戶集中在少數雲端公司。看它們的資本支出，以及新規格的光模組有沒有如期出貨。'
};
const TIP_ETF = {
  台股市值: '比內扣費用和成分股。大盤型常有很大一部分是台積電，買了它再買半導體股，會重複。',
  高股息: '看含息總報酬，不要只看殖利率。也要看配息有沒有用到收益平準金或本金。',
  台股產業: '一次買進同一個產業，比單一股票分散，但還是會一起漲跌。所以算進題材上限。',
  主動式: '由經理人選股。比內扣費用、換股頻率，以及和大盤相比的成績。很多檔成立不久，紀錄還短。',
  海外股票: '除了股價，還有匯率和折溢價。看追蹤的指數和交易時差。',
  債券: '年期越長，利率變動時漲跌越大。多數有匯率風險，非投資等級還有違約風險。',
  原物料與匯率: '多半買的是期貨，換約會有成本，長期報酬可能和現貨差很多。',
  槓桿與反向: '倍數只對單日有效。抱得越久，結果和你想的可能差越多。不適合長期持有。',
  '新上市 ETF': '上市不久，還沒有歸類。先看它追蹤什麼、內扣費用多少，以及規模夠不夠大。',
  平衡型: '同時有股票和債券。看兩邊的比例，以及配息來源。',
  美股大盤: '同一個指數有好幾檔，比內扣費用就好。前幾大科技股占的比重很高，再另外買科技股會重複。',
  產業與主題: '一次買進同一個產業，還是會一起漲跌，所以算進題材上限。',
  全球與區域: '先看美國占多少。全世界股市型的 ETF，美國通常占一半以上。',
  黃金與加密貨幣: '沒有獲利也沒有配息，只靠價格漲跌。比特幣的波動比股票大很多。'
};
const PLAIN = '先看月營收和近四季獲利有沒有成長、營業現金流是不是正的，再看現在的股價離月線多遠。';

let evs = {}, bench = {}, all, cat, mkt, newest, news = {}, futs = {}, spec = {}, off = new Set();
// 開著的網頁每五分鐘看一次有沒有剛整理好的新資料。沒在操作、也沒填過東西就自己換上，不然先問
let idleAt = Date.now(), typed = false, verAt = Date.now(), macroAt = '';
for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, () => { idleAt = Date.now(); }, { passive: true });
addEventListener('input', () => { typed = true; });
const reload = () => { try { sessionStorage.setItem('invest.y', JSON.stringify([location.hash, scrollY, Date.now()])); } catch (e) {} location.reload(); };
async function newer() {
  if (Date.now() - verAt < 3e5) return false; verAt = Date.now();
  try {
    const r = await fetch(DATA_URL.replace('latest', 'ver'), { cache: 'no-cache' }), { t, m } = await r.json(); if (!(Date.parse(t) > Date.parse(mkt.updated) || macroAt && Date.parse(m) > Date.parse(macroAt))) return false;
    const was = JSON.parse(sessionStorage.getItem('invest.ver') || 'null'), k = t + m, n = was && was.k === k ? was.n : 0; if (n > 1) return false; // 檔案還沒同步好，重新整理也沒用
    if (typed || Date.now() - idleAt < 45e3) return true;
    sessionStorage.setItem('invest.ver', JSON.stringify({ k, n: n + 1 })); reload();
  } catch (e) {} return false;
}
/** 台股和美股的行情各到哪一天。美股用最多檔的那一天，不然現查一檔比較新的，其他的就全變成舊的 */
const latestOf = () => { const n = {}; for (const q of Object.values(mkt.us)) n[q.date] = (n[q.date] || 0) + 1; return { tw: mkt.date, us: Object.keys(n).sort((p, q) => n[q] - n[p])[0] || '' }; };
// 美股的走勢佔很大，用到的時候才讀。兩個檔案不是同一次整理的就不接，之後會單獨現查
let hist = null;
const usHist = () => hist = hist || part('us-h', {}).then(h => { for (const c in h) { const q = mkt.us[c]; if (q && !q.h && h[c][1].at(-1) === q.close) Object.assign(q, { h0: h[c][0], h: h[c][1] }); } });
const quote = c => (all[c] && all[c].us ? mkt.us : mkt.tw)[c];
const stale = a => { const q = quote(a.code); return q && q.date < newest[a.us ? 'us' : 'tw'] ? md(q.date) : ''; };
const tipOf = a => { const T = a.themes[0], theme = T && (a.us && TIP_US[T] || TIP[T]); // 題材只是其中一部分生意，產業有說明的話先講產業
  if (a.etf) return (theme || '') + TIP_ETF[a.g]; if (!theme) return TIP[a.g] || PLAIN; return !a.us && TIP[a.g] && a.g !== T ? `${TIP[a.g]}它也算在「${T}」題材：${theme}` : theme; };
const clsOf = a => [a.mk, a.g, ...a.themes.map(t => t + '題材')].join('，');
const money = (a, v) => (a && a.us ? '$' : '') + fp(v);

function load() {
  try { const t = localStorage.getItem(KEY); return { s: t ? core.restore(JSON.parse(t)) : { ...core.EMPTY }, ok: true }; }
  catch (e) { return { s: { ...core.EMPTY }, ok: false }; }
}
// 下方四個分頁，每個裡面再分子分頁。網址沿用原本的，舊的書籤還能用。
const TABS = [
  ['today', '今日', [['today', '大盤'], ['news', '消息'], ['map', '個股分布']], 'M4 20V11M9 20V6M14 20v-6M19 20V9'],
  ['cat', '選股', [['cat', ''], ['stock', '']], 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20.5 20.5'],
  ['test', '試算', [['test', '回測'], ['score', '成績單'], ['calc', '股票'], ['fut', '期貨']], 'M6 3.5h12v17H6zM9 7.5h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01'],
  ['hold', '我的', [['hold', '股票'], ['myfut', '期貨'], ['log', '紀錄與備份'], ['live', '']], 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6']
];
const VIEWS = TABS.flatMap(t => t[2].map(v => v[0]));
const route = () => { const [v, code] = decodeURIComponent(location.hash.slice(1)).split('/'); return { v: VIEWS.includes(v) ? v : 'today', code: v !== 'fut' && all[code] ? code : null, k: v === 'fut' && spec[code] ? code : null }; };
const go = (v, code) => { location.hash = code ? `${v}/${encodeURIComponent(code)}` : v; };

function App() {
  const first = useRef(null); if (!first.current) first.current = load();
  const [st, setSt] = useState(first.current.s);
  const [saveOk, setSaveOk] = useState(first.current.ok);
  const [r, setR] = useState(route());
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  const flip = () => { const t = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('invest.theme', t); } catch (e) {} setDark(!dark); };
  const last = useRef(r.code || '2330'); if (r.code) last.current = r.code;
  // 點連結到新的一頁就回到最上面；按上一頁則回到原本捲到的地方
  const steps = useRef(0);
  useEffect(() => {
    history.scrollRestoration = 'manual'; let me = history.state && history.state.n || 0, top = 0; const spot = {};
    if (!history.state) history.replaceState({ n: 0 }, ''); steps.current = me;
    const s = () => { top = scrollY; }, f = () => { spot[me] = top; const old = history.state && history.state.n != null, y = old ? spot[history.state.n] || 0 : 0;
      if (!old) history.replaceState({ n: me + 1 }, ''); me = history.state.n; steps.current = me; setR(route()); requestAnimationFrame(() => requestAnimationFrame(() => { scrollTo(0, y); top = y; })); };
    addEventListener('scroll', s, { passive: true }); addEventListener('hashchange', f); return () => { removeEventListener('scroll', s); removeEventListener('hashchange', f); };
  }, []);
  const put = o => setSt(old => {
    const n = { ...old, ...(typeof o === 'function' ? o(old) : o) };
    try { localStorage.setItem(KEY, JSON.stringify(n)); setSaveOk(true); } catch (e) { setSaveOk(false); }
    return n;
  });
  // 有紀錄就請瀏覽器不要自動清掉。Firefox 會跳出視窗問，所以不主動要求
  const kept = st.logs.length + st.futs.length + st.plays.length > 0;
  useEffect(() => { if (kept && navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(() => {}); }, [kept]);
  // 網站的行情比較舊的時候，直接向交易所補今天的收盤
  const [now, setNow] = useState(null), [, setTick] = useState(0), busy = useRef(false), seen = useRef(null), ixAt = useRef('');
  const mineCodes = [...new Set([...st.logs.filter(l => !l.exit).map(l => l.code), ...st.alerts.filter(a => !a.hit).map(a => a.code), ...st.stars, ...(st.plays || []).map(p => p.code)])].filter(c => all[c]);
  const more = useRef(null); more.current = () => { if (busy.current) return; busy.current = true; (mineCodes.some(c => all[c].us) ? usHist() : Promise.resolve()).then(() => fresh(mkt, all, mineCodes, Date.now(), seen.current, off, ixAt.current)).then(r => { if (r) { newest = latestOf(); seen.current = r; setNow(r); } }, () => {}).then(() => { busy.current = false; }); };
  // 網頁開著的時候每分鐘看一次，切回這個分頁時也看。問過的幾分鐘內不會重複問
  const [ready, setReady] = useState(false), [ph, setPh] = useState(() => live.phase(Date.now(), off));
  useEffect(() => { const run = () => { if (document.visibilityState === 'hidden') return; setPh(live.phase(Date.now(), off)); more.current(); newer().then(v => v && setReady(true)); }; more.current(); const t = setInterval(run, 6e4); document.addEventListener('visibilitychange', run); return () => { clearInterval(t); document.removeEventListener('visibilitychange', run); }; }, []);
  // 盤中即時價：有金鑰才問，只問看得到的。官方收盤價到了就不再用
  const [key, setKey] = useState(live.loadKey), [lv, setLv] = useState(null), ask = useRef(null), poll = useRef(null), viewT = useRef(0), keen = useRef([]), rang = useRef({}), [hush, setHush] = useState({});
  const liveOf = c => { const v = lv && lv.q[c], q = quote(c); return v && all[c] && !all[c].us && (!q || v.day > q.date) ? v : null; };
  useEffect(() => { const q = mkt.tw['0050']; if (q) put(o => ({ bench: core.drawdown(o.bench, q.close, evs['0050'], q.date), logs: o.logs.map(stamp) })); }, [now]);

  const fx = st.fx || (mkt.fx ? mkt.fx.usd : 32);
  // px 是現在的成交價；price 用來算持股值多少，除權息當天會換回還沒除的價格，才能和還沒換算的成本一起算；shut 只看收盤
  const shut = c => quote(c) ? quote(c).close : st.px[c] || 0, px = c => (liveOf(c) || { p: shut(c) }).p, price = c => { const v = liveOf(c); return v ? v.p * v.k : shut(c); };
  const rate = c => all[c] && all[c].us ? fx : 1;
  const line = st.line || RULES.line, mrate = st.mrate == null ? RULES.rate : st.mrate;
  // 開始使用前就有的股票不知道是哪天買的，所以記下現在的 0050，從這一天開始比
  const stamp = l => { const q = mkt.tw['0050'], a = core.adjust(l, evs[l.code], newest.tw), p = shut(l.code); return q && p ? core.mark(l, q.date, q.close, core.worth(a, a.n * p * rate(l.code), mrate, today()) + (a.div || 0)) : l; };
  const logs = st.logs.map(l => core.adjust(l, evs[l.code], newest.tw)), sum = core.summary({ ...st, logs }, price, rate, c => core.groupOf(all[c]), mrate, today());
  const acct = core.account(sum.open, sum.val, line);
  const vs = core.versus(logs, evs['0050'], close50, l => shut(l.code) ? core.realized(l, l.n, shut(l.code), rate(l.code), all[l.code], mrate, today()) : null, (mkt.tw['0050'] || {}).date);
  const code = r.code || last.current;
  const x = { all, go, quote, newest, now, more: c => one(mkt, c, all[c].us).then(ok => { if (ok) { newest = latestOf(); setTick(n => n + 1); } }), dark, k: r.k, st, put, fx, price, px, liveOf, lv, ph, key, setKey, rate, sum, vs, stamp, acct, line, mrate, code, a: all[code], q: quote(code), held: c => sum.open.some(l => l.code === c) };
  const own1 = code && (r.v === 'stock' || r.v === 'calc') && !all[code].us ? [code] : [], ixDay = now && now.ix.length ? now.ix.at(-1)[0] : ixAt.current || mkt.date;
  ask.current = () => { const d = live.clock(Date.now()).day; return [...new Set([...own1, ...mineCodes.filter(c => !all[c].us)])].filter(c => !quote(c) || quote(c).date < d).concat(ixDay < d ? [live.IX] : []).sort((a, b) => (b === live.IX) - (a === live.IX)).concat([...view].filter(c => all[c] && !all[c].us && !own1.includes(c) && !mineCodes.includes(c) && (!quote(c) || quote(c).date < d))); };
  x.seen = () => { clearTimeout(viewT.current); viewT.current = setTimeout(() => poll.current && poll.current.kick(ask.current()), 400); };
  useEffect(() => { if (!key) { setLv(null); return; } const p = poll.current = live.start({ key, off, codes: () => ask.current(), quiet: () => noteOn() ? keen.current : [], say: setLv }); return () => { p.stop(); poll.current = null; }; }, [key]);
  useEffect(() => { if (poll.current && own1.length) poll.current.kick(code); }, [r.v, code]);
  x.mine = html`<${Mine} x=${x} />`; x.pulse = html`<${Pulse} x=${x} />`; x.said = html`<${Notices} x=${x} />`;
  // 到價提醒：設的價格會跟著除權息和分割換算。盤中用即時價，不然用收盤價
  x.alertAt = a => core.adjust({ code: a.code, n: 1e6, cost: 1, fx: 1, stop: a.p, date: a.day }, evs[a.code], newest.tw).stop;
  x.bars = c => poll.current ? poll.current.bars(c) : Promise.resolve(undefined);
  const today_ = live.clock(Date.now()).day; keen.current = [...new Set([...st.alerts.filter(a => !a.hit).map(a => a.code), ...sum.open.map(l => l.code)])].filter(c => all[c] && !all[c].us && (!quote(c) || quote(c).date < today_));
  useEffect(() => {
    const hits = {}; for (const a of st.alerts) { if (a.hit || !all[a.code]) continue; const v = liveOf(a.code), q = quote(a.code), w = x.alertAt(a), now_ = v ? { day: v.day, p: v.p * v.k, hi: v.hi * v.k, lo: v.lo * v.k } : q && q.date > a.day ? { day: q.date, p: q.close, hi: q.close, lo: q.close } : null; if (now_ && core.reached(a, now_, w)) hits[a.id] = { day: now_.day, t: v && !v.end ? live.hm(v.t) : '', p: v ? v.p : q.close, want: w, ext: v && !(a.d === 'up' ? now_.p >= w : now_.p <= w) ? (a.d === 'up' ? v.hi : v.lo) : 0 }; }
    if (Object.keys(hits).length) { put(o => ({ alerts: o.alerts.map(a => hits[a.id] ? { ...a, hit: hits[a.id] } : a) })); for (const a of st.alerts) if (hits[a.id]) ring(`${all[a.code].name}${a.d === 'up' ? '漲' : '跌'}到 ${fp(hits[a.id].want)}`, `${hits[a.id].t || '收盤'} 是 ${fp(hits[a.id].p)}`, a.code); }
  }, [lv, now, st.alerts]);
  const stops = sum.open.filter(l => liveOf(l.code) && hitStop(l, price(l.code)) && hush[l.id] !== today_).map(l => { const v = liveOf(l.code); return [l, v.p, v.end ? '今天收盤' : `盤中 ${live.hm(v.t)}`]; });
  useEffect(() => { for (const [l, p] of stops) if (rang.current[l.id] !== today_) { rang.current[l.id] = today_; ring(`${all[l.code].name}碰到${l.kind === 's' ? '回補價' : '賣出價'}`, `現在 ${fp(p)}，你設的是 ${fp(l.stop)}`, l.code); } }, [lv]);
  const tab = TABS.find(t => t[2].some(v => v[0] === r.v)), fc = futAcct(st);
  const todo = (acct && acct.called ? 1 : 0) + (['call', 'cut', 'debt'].includes(fc.state) ? 1 : 0) + sum.open.filter(l => price(l.code) && hitStop(l, price(l.code))).length;
  const [us, setUs] = useState(false), one1 = r.v === 'stock' || r.v === 'calc', needUs = one1 ? !!(all[code] && all[code].us) : r.v === 'cat' || r.v === 'map';
  useEffect(() => { if (needUs && !us) usHist().then(() => setUs(true)); }, [needUs]); x.us = us;
  x.macro = useData('macro'); // 下面每一頁是普通函式，裡面不能用 use 開頭的，不然換頁時順序會亂掉、整頁壞掉
  if (x.macro && x.macro.line) { ixAt.current = String(x.macro.line.d.at(-1)).replace(/(....)(..)(..)/, '$1-$2-$3'); macroAt = x.macro.updated; }
  useEffect(() => { if (x.macro) more.current(); }, [!!x.macro]);
  const [title, sub, body] = { today: Market, news: News, map: Today, cat: Cat, stock: Stock, test: Test, score: Score, calc: Calc, fut: Fut, hold: Hold, myfut: MyFut, log: Log, live: Live }[r.v](x);
  useEffect(() => { document.title = `${title} ${NAME}`; }, [title]);
  // 打開個股或試算時，這一檔沒有價格或還是舊的，就單獨現查
  useEffect(() => { const a = all[code], q = quote(code); if (one1 && a && (a.us ? us && (!q || !q.h || q.date < want(Date.now(), true)) : now && now.tw && stale(a))) x.more(code); }, [r.v, code, now, us]);
  const age = (Date.now() - new Date(mkt.date + 'T00:00:00+08:00')) / 864e5, stop = (/停在 (\d{4}-\d\d-\d\d)/.exec((mkt.errors || {})['美股收盤'] || '') || [])[1], bad = Object.keys(mkt.errors || {}).filter(k => !(stop && k === '美股收盤'));
  return html`<div class="app">
    <div class="rail"><a class="name" href="#today">${NAME}</a>
      <nav aria-label="主選單">${TABS.map(([v, t, subs, icon]) => html`<a href=${'#' + v} aria-current=${t === tab[1] ? 'page' : null}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon} /></svg><span>${t}</span>${v === 'hold' && todo > 0 && html`<i class="dot"><span class="sr">有 ${todo} 件事要處理</span></i>`}</a>`)}</nav>
      <div class="state">${lv && lv.s === 'on' && lv.at && Object.keys(lv.q).some(c => c === live.IX || liveOf(c)) ? html`台股即時 <b>${live.hm(lv.at)}</b>` : html`台股收盤 <b>${md(newest.tw)}</b>`}<br />美股收盤 <b>${md(newest.us)}</b><br />美元 <b>${fx}</b></div></div>
    <div class="col">
      <div class="top"><${Find} view=${r.v} /><button type="button" class="mode" onClick=${flip}>${dark ? '淺色' : '深色'}</button></div>
      <main key=${r.v}>
        ${ready && html`<p class="hint line"><span>有剛整理好的新資料。</span><button type="button" class="btn sm" onClick=${reload}>換上新的</button></p>`}
        <${Bells} x=${x} stops=${stops} hush=${id => setHush({ ...hush, [id]: today_ })} />
        ${age > 5 && html`<p class="warn">行情停在 ${md(mkt.date)}，已經超過五天沒有更新。遇到長假是正常的，不然請到 GitHub 的 Actions 看哪裡出錯。</p>`}
        ${!saveOk && html`<p class="warn">這個瀏覽器目前沒辦法儲存或讀取紀錄。重要的紀錄請先另外記下來。</p>`}
        ${tab[2].some(v => v[1]) && html`<div class="sub">${tab[2].filter(v => v[1]).map(([v, t]) => html`<a href=${'#' + v} aria-current=${r.v === v ? 'page' : null}>${t}</a>`)}</div>`}
        ${r.v === 'stock' && html`<button type="button" class="back" onClick=${() => steps.current > 0 ? history.back() : go('cat')}>返回</button>`}
        ${sub && html`<div class="head"><h1>${title}</h1><p>${sub}</p></div>`}
        ${body}
      </main>
      <footer>${now && now.tw ? html`<p>這個網站的每日整理還沒跑完，所以收盤價是剛剛直接向證交所拿的，到 ${md(now.tw)}。上櫃股票只更新你持有、關注和劇本裡的。籌碼、營收和全市場掃描要等晚上。</p>` : ''}${bad.length || stop ? html`<p class="oc">${bad.length ? `這次沒有更新完整：${bad.join('、')}。` : ''}${stop ? `美股每天整理的有 ${Object.keys(mkt.us).length} 檔，其他的點進去會現查。` : ''}</p>` : ''}<p>題材是人工整理，可能有遺漏或分錯。你的持股和紀錄只存在這個瀏覽器裡。內容不是投資建議，下單前請以券商和交易所的資料為準。</p><${Sources} x=${x} /></footer>
    </div><${Gloss} /></div>`;
}

/** 每項資料的來源和日期，讓人可以自己去對 */
function Sources({ x }) {
  const us = Object.values(mkt.us).reduce((o, v) => (o[v.date] = (o[v.date] || 0) + 1, o), {}), rv = Object.values(mkt.tw).reduce((m, v) => v.rv && v.rv[0] > m ? v.rv[0] : m, '');
  const rows = [['台股收盤、漲跌', '證交所、櫃買中心', md(mkt.date), '官方。漲跌幅每天和官方公布的價差核對，不同就用官方的'],
    ['盤中即時股價', '富果', x.lv && x.lv.at ? live.hm(x.lv.at) : x.key ? '開盤後' : '沒有開啟', '證交所和櫃買中心授權。用你自己申請的金鑰，只給你自己看'],
    ['除權息、減資、分割', '證交所、櫃買中心公布的參考價和預告', md(mkt.date), '官方。持股的股數和成本會跟著換算。美股分割不會自動換算，要自己改'],
    ['外資、投信、融資', '證交所、櫃買中心', '每天晚上', '官方。成本是用這些推估的，不是官方數字'],
    ['大戶持股', '集保結算所', '每週一次', '官方。成本是推估的'],
    ['注意股、處置股', '證交所、櫃買中心', md(Object.values(mkt.seen || {}).sort()[0]), '官方。還差幾次是自己算的，再和官方預警名單核對'],
    ['月營收、本益比、公告', '證交所、櫃買中心', rv ? ym(rv) + '營收' : '', '官方，公司自己申報'],
    ['期貨保證金、結算價', '期交所', md(futs.date), '官方最低標準，期貨商可能收更多'],
    ['美股收盤', 'FinMind', Object.entries(us).sort().slice(-2).map(([d, n]) => `${md(d)} ${f0(n)} 檔`).join('，'), '第三方整理，不是交易所直接提供'],
    ['美元匯率', 'FinMind', md(mkt.fx && mkt.fx.date), '第三方整理的銀行牌價，換匯以你的銀行為準'],
    ['回測的歷史股價和籌碼', 'FinMind，除權息用交易所公布的', '每次現查', '第三方整理。抽查 10 個歷史日期，開高低收、外資和投信買賣超都和交易所一致。籌碼從 2012 年 5 月開始'],
    ['大盤估值', '證交所每月公布', '每月', '官方。月中是照指數漲跌推算的'],
    ['國外指數、利率、油價', 'FinMind', '每天', '第三方整理。外國市場用美國掛牌的 ETF 代表'],
    ['消息和行事曆', '各國央行、中央社等', '', '人工挑選，附原始連結。有沒有反應是公式算的'],
    ['題材分類', '人工整理', '', '不是官方資料，可能有錯'],
    ['融資融券規定', '金管會、證交所公告', md(RULES.checked) + ' 查證', '暫時措施隨時可能改']];
  return html`<details><summary>資料從哪裡來，準不準</summary><div class="tbl"><table class="src"><thead><tr><th scope="col">資料</th><th scope="col">來源</th><th scope="col">到哪一天</th><th scope="col">說明</th></tr></thead><tbody>${rows.map(r => html`<tr><th scope="row">${r[0]}</th>${r.slice(1).map(v => html`<td>${v}</td>`)}</tr>`)}</tbody></table></div></details>`;
}

function Find({ view }) {
  const [q, setQ] = useState(''), hits = core.search(all, q);
  const open = a => { setQ(''); go(view === 'calc' || view === 'test' ? view : 'stock', a.code); };
  return html`<div class="find" onKeyDown=${e => e.key === 'Escape' && setQ('')}>
    <input id="find" type="search" aria-label="找股票或 ETF" placeholder="找台股、美股或 ETF" autocomplete="off" value=${q} onInput=${e => setQ(e.target.value)} onKeyDown=${e => e.key === 'Enter' && hits[0] && open(hits[0])} />
    ${q.trim() && html`<div class="hits">${hits.map(a => html`<button type="button" onClick=${() => open(a)}><span><b>${a.code}</b> ${a.name}</span><small>${a.us ? '美股 ' : ''}${a.g}</small></button>`)}
      ${!hits.length && html`<p>找不到。不含興櫃，也不含市值 20 億美元以下的美股。</p>`}</div>`}
  </div>`;
}


const WHO = { f: '外資', t: '投信', b: '大戶' };
const lot = n => `${f0(Math.abs(n) < 10 ? +n.toFixed(1) : Math.round(n))} 張`;
const slot = n => (n > 0 ? '+' : n < 0 ? '−' : '') + lot(Math.abs(n));
/** 三種人的欄位順序不同，整理成一樣的 */
const chipOf = (v, k) => !v || !v[k] ? null : k === 'b' ? { cost: v.b[4], pos: v.b[5], part: v.b[6], run: v.b[8], weeks: v.b[7], lv: v.b[0], hold: v.b[1], d1: v.b[2], d4: v.b[3], unit: '週' }
  : { cost: v[k][0], pos: v[k][1], part: v[k][2], run: v[k][3], n1: v[k][4], n5: v[k][5], n20: v[k][6], net: v[k][8], unit: '天' };
const runOf = c => !c.run ? '' : `連${c.run > 0 ? '買' : '賣'} ${Math.abs(c.run)} ${c.unit}`;
// 估計值不要寫得太精細
const est = v => v >= 100 ? f0(Math.round(v)) : v.toFixed(v >= 10 ? 1 : 2);
// 只剩一點點的持股，算出來的成本沒有代表性
const solid = c => c && c.cost && c.part >= .1;

/* 今日 */
const dev = a => { const q = quote(a.code); return q && q.ma20 ? q.close / q.ma20 - 1 : null; };
/** 漲多，但最近一個月營收比去年同月少 */
const thin = q => !!(q && q.rv && q.rv[2] != null && q.rv[2] < 0 && ((q.ma20 && q.close / q.ma20 > 1.2) || q.d20 >= 30));
const ym = v => +v.slice(5) + ' 月';
// 處置中、再一次就可能處置、注意，取最要緊的那個
/** 已經公告、還沒到的除權息。x 是 [日期, 每股現金, 每股配幾股, 每股可以認幾股]，沒公告金額是 null。days 是幾天內才說 */
const exOf = (q, days = 99) => { const v = q && q.x; if (!v || v[0] < today() || Date.parse(v[0]) - Date.parse(today()) > days * 864e5) return null; const [d, cash, stock, buy] = v;
  return { d, cash, t: `${md(d)} 除${cash !== 0 ? '息' : ''}${stock || buy ? '權' : ''}`, s: [cash === null ? '金額還沒公告' : cash ? `每股 ${fp(+cash.toFixed(3))} 元` : '', stock ? `每千股配 ${fp(Math.round(stock * 1e4) / 10)} 股` : '', buy ? '有現金增資' : ''].filter(Boolean).join('，') }; };
/** 紀錄只在瀏覽器裡。Safari 會清掉七天沒互動的網站存的東西，加到主畫面的不會（WebKit 的規定） */
const alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches, safari = !alone && /Apple/.test(navigator.vendor) && /Version\/[\d.]+.*Safari/.test(navigator.userAgent);
const sinceSave = st => st.saved ? Math.floor((Date.parse(today()) - Date.parse(st.saved)) / 864e5) : null;
/** 0050 那天的收盤，休市就往前找。不給日期是最新的 */
const close50 = day => { const q = mkt.tw['0050']; if (!day || q && day >= q.date) return q ? q.close : null; const d = Object.keys(bench).filter(k => k <= day).pop(); return d ? bench[d] : null; };
/** 你和 0050 差多少，一句話 */
const gapOf = v => { const d = v.mine - v.base; return Math.abs(d) < 1 ? '和 0050 一樣' : `${d > 0 ? '贏' : '輸'} 0050 ${f0(Math.abs(d))} 元`; };
const mark = q => { const t = !q ? '' : q.p ? '處置' : q.w && q.w.k === 1 ? '快處置' : q.flag || ''; return t ? html` <span class="oc">${t}</span>` : ''; };
const FROM = -30, TO = 70;

function Today(x) { return ['個股分布', '', html`<${Board} x=${x} />`]; }
/** 當天全市場漲跌家數 */
function Breadth({ list, day }) {
  const d = list.map(a => quote(a.code).d1).filter(v => v != null), up = d.filter(v => v > 0).length, dn = d.filter(v => v < 0).length, flat = d.length - up - dn;
  return html`<div class="breadth"><div class="line"><span class="up">${day} 上漲 <b>${f0(up)}</b> 檔</span><small>平盤 ${f0(flat)} 檔</small><span class="dn">下跌 <b>${f0(dn)}</b> 檔</span></div><div class="bar" aria-hidden="true"><i class="up" style=${`flex:${up}`}></i><i style=${`flex:${flat}`}></i><i class="dn" style=${`flex:${dn}`}></i></div></div>`;
}
function Board({ x }) {
  const [f, setF] = useKept('f', '資安'), [jaw, setJaw] = useKept('jaw', 20);
  const us = f === 'us', live = useRef(null);
  if (!live.current) live.current = {};
  const field = live.current[us] || (live.current[us] = Object.values(all).filter(a => a.us === us && !a.etf && dev(a) != null && !stale(a)));
  const is = {
    held: a => x.held(a.code), star: a => x.st.stars.includes(a.code), us: a => a.us && a.themes.length > 0,
    jail: a => { const q = quote(a.code); return !a.us && q && (q.p || q.w && q.w.k === 1); }, thin: a => !a.us && thin(quote(a.code))
  }, inPool = k => is[k] || (a => !a.us && a.themes.includes(k));
  const items = [['資安', '資安'], ['機器人', '機器人'], ['光通訊與矽光子', '光通訊'], ['us', '美股'], ['jail', '處置'], ['thin', '營收退'], ['held', '持有'], ['star', '關注']].map(([k, t]) => [k, t, Object.values(all).filter(inPool(k)).length]);
  const label = f === 'thin' ? '漲多但營收退' : items.find(i => i[0] === f)[1], pool = Object.values(all).filter(inPool(f));
  const past = a => jaw >= 0 ? dev(a) * 100 >= jaw : dev(a) * 100 <= jaw;
  const n = field.filter(past).length, m = pool.filter(a => dev(a) != null && past(a)).length;
  return html`<div class="head" style="padding-bottom:18px"><h1>${f0(n)} 檔${jaw === 0 ? '在月線之上' : `離月線 ${pct(jaw, 0)} 以${jaw > 0 ? '上' : '下'}`}</h1>
      <p>${us ? `美股 ${md(newest.us)} 收盤，有月線的 ${field.length} 檔` : `台股 ${md(mkt.date)} 收盤，${x.now && x.now.tw ? `上市 ${f0(field.length)} 檔（上櫃的晚上才更新）` : `全部 ${f0(field.length)} 檔`}`}，一點是一檔。貼著尺的大點是你在下面選的類別，紅的當天漲，綠的當天跌。</p></div>
    <${Breadth} list=${field} day=${md(us ? newest.us : mkt.date)} />
    <div class="board"><${Field} list=${field} lit=${inPool(f)} jaw=${jaw} setJaw=${setJaw} dark=${x.dark} key=${us} /></div>
    <${Chips} big label="篩選" on=${f} pick=${setF} items=${items} />
    <div class="cols" style="margin-top:34px"><${Rulers} x=${x} pool=${pool} f=${f} label=${label} jaw=${jaw} m=${m} key=${f} /></div>`;
}

/** 全市場量尺：一點是一檔，橫軸是離月線多遠。貼著尺的大點是你選的類別，當天漲是紅、跌是綠。 */
function Field({ list, lit, jaw, setJaw, dark }) {
  const box = useRef(null), cv = useRef(null), dots = useRef([]), [w, setW] = useState(0), [on, setOn] = useState(null), [ready, setReady] = useState(0);
  const H = w < 600 ? 260 : 360, T = 46, L = w < 600 ? 64 : 92; // L 是貼著尺、專門放所選類別的那一段
  useEffect(() => { const ro = new ResizeObserver(() => box.current && setW(box.current.clientWidth)); ro.observe(box.current); if (document.fonts) document.fonts.load('700 14px Rubik').then(() => setReady(1), () => {}); return () => ro.disconnect(); }, []);
  const X = v => (Math.max(FROM, Math.min(TO, v)) - FROM) / (TO - FROM) * w;
  useEffect(() => {
    if (!w) return;
    const c = cv.current, k = devicePixelRatio || 1; c.width = w * k; c.height = (H + T) * k; c.style.height = H + T + 'px';
    const g = c.getContext('2d'); g.scale(k, k);
    const css = getComputedStyle(document.documentElement), C = n => css.getPropertyValue('--' + n).trim(), box2 = (x, y, a, b, q) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, a, b, Math.min(q, a / 2, b / 2)) : g.rect(x, y, a, b); g.fill(); };
    const step = w < 600 ? 4 : 7, cols = Math.floor(w / step), size = w / cols, bins = Array.from({ length: cols }, () => []);
    for (const a of list) bins[Math.min(cols - 1, Math.floor(X(dev(a) * 100) / size))].push(a);
    const most = Math.max(...bins.map(b => b.length)), rh = Math.min(size, (H - L - 12) / most), dh = Math.max(1, rh - (rh > 3 ? 1.5 : .6));
    g.strokeStyle = C('hair'); g.lineWidth = 1;
    for (let v = FROM; v <= TO; v += 10) { g.beginPath(); g.moveTo(Math.round(X(v)) + .5, 0); g.lineTo(Math.round(X(v)) + .5, H); g.stroke(); }
    dots.current = [];
    const beyond = a => jaw >= 0 ? dev(a) * 100 >= jaw : dev(a) * 100 <= jaw;
    bins.forEach((b, i) => { b.sort((p, q) => lit(q) - lit(p)); b.forEach((a, j) => {
      const y = H - L - (j + 1) * rh; g.fillStyle = beyond(a) ? C('dot2') : C('dot');
      g.fillRect(i * size + .75, y, size - 1.5, dh); if (!lit(a)) dots.current.push([i * size, y, size, rh, a]); }); });
    // 所選類別：同一把尺，點畫大一點
    const mine = list.filter(lit), big = w < 600 ? 9 : 12, lanes = Math.max(1, Math.floor(w / big)), bw = w / lanes, stack = Array.from({ length: lanes }, () => []);
    for (const a of mine) stack[Math.min(lanes - 1, Math.floor(X(dev(a) * 100) / bw))].push(a);
    const bh = Math.min(bw, (L - 10) / Math.max(1, ...stack.map(b => b.length)));
    stack.forEach((b, i) => b.forEach((a, j) => { const y = H - (j + 1) * bh; g.fillStyle = C(tone(quote(a.code).d1) || 'edge'); box2(i * bw + 1, y, bw - 2, Math.max(1.5, bh - 2), 4); dots.current.push([i * bw, y, bw, bh, a]); }));
    // 最遠的幾檔直接寫名字
    g.font = `500 ${w < 600 ? 13 : 14}px Rubik, 'Noto Sans TC', sans-serif`; g.fillStyle = C('ink'); g.textBaseline = 'alphabetic'; let free = w + 4;
    [...mine].sort((p, q) => dev(q) - dev(p)).slice(0, w < 600 ? 2 : 4).forEach(a => { const d = dots.current.find(z => z[4] === a), tw = g.measureText(a.name).width, x = Math.min(w - tw, Math.max(0, d[0] + d[2] / 2 - tw / 2)); if (x + tw + 10 <= free && dev(a) > .12) { g.textAlign = 'left'; g.fillText(a.name, x, H - stack[Math.min(lanes - 1, Math.floor(X(dev(a) * 100) / bw))].length * bh - 8); free = x; } });
    // 捲尺
    g.fillStyle = C('pop'); box2(0, H, w, T, 4); g.fillStyle = C('on-pop'); g.font = `700 ${w < 600 ? 12 : 14}px Rubik, 'Noto Sans TC', sans-serif`; g.textBaseline = 'alphabetic';
    for (let v = FROM + 1; v < TO; v++) { const t = v % 10 === 0 ? 18 : v % 5 === 0 ? 12 : 7; if (w < 600 && v % 5 && v % 2) continue; g.fillRect(X(v) - (v % 10 ? .5 : 1), H, v % 10 ? 1 : 2, t); }
    for (let v = FROM + 10; v < TO; v += w < 600 ? 20 : 10) { g.textAlign = 'center'; g.fillText(v === 0 ? '月線' : v > 0 ? '+' + v : '−' + -v, X(v), H + 37); }
    g.fillStyle = C('ink'); g.fillRect(X(jaw) - 1.5, 0, 3, H + 2);
    if (on) { const d = dots.current.find(z => z[4] === on); if (d) { g.strokeStyle = C('ink'); g.lineWidth = 2.5; g.strokeRect(d[0] - 2.5, d[1] - 3, d[2] + 5, d[3] + 5); } }
  }, [w, list, lit, jaw, on, ready, dark]);
  const find = e => { const b = cv.current.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; if (py > H) return null;
    let best = null, far = 900; for (const [x0, y, ww, rh, a] of dots.current) { const d = (x0 + ww / 2 - px) ** 2 + (y + rh / 2 - py) ** 2; if (d < far) { far = d; best = a; } } return best; };
  const q = on && quote(on.code);
  return html`<div><div class="field" ref=${box}><canvas ref=${cv} role="img" aria-label="全部股票離月線的分布，下方游標可以用方向鍵移動" onPointerMove=${e => { if (e.pointerType === 'mouse') { const a = find(e); if (a !== on) setOn(a); } }} onClick=${e => { const a = find(e); if (a && a === on && matchMedia('(hover:hover)').matches) go('stock', a.code); else setOn(a); }}></canvas>
    <input id="jaw" type="range" min=${FROM} max=${TO} step="1" value=${jaw} aria-label="離月線多遠（%）" onInput=${e => setJaw(+e.target.value)} /></div>
    <p class="probe">${on ? html`<button type="button" onClick=${() => go('stock', on.code)}><b>${on.name}</b> ${on.code}</button><span>離月線 <b class="ref">${pct(dev(on) * 100)}</b></span>${q.d1 != null && html`<span>當天 <${Pill} v=${q.d1} /></span>`}${mark(q)}` : '點一個點，看是哪一檔。'}</p></div>`;
}

const Spark = ({ h }) => { if (!h) return html`<span></span>`; const lo = Math.min(...h), hi = Math.max(...h), d = h.map((v, i) => `${i ? 'L' : 'M'}${(i / (h.length - 1) * 114 + 1).toFixed(1)} ${(31 - (v - lo) / (hi - lo || 1) * 28).toFixed(1)}`).join(''); return html`<svg viewBox="0 0 116 34" aria-hidden="true"><path d=${d} fill="none" stroke="var(--mute)" stroke-width="1.5" /></svg>`; };

function Rulers({ x, pool, f, label, jaw, m }) {
  const [by, setBy] = useKept('by', 'dev'), [more, setMore] = useKept('more' + f, false);
  const ok = pool.filter(a => dev(a) != null), val = { dev: a => dev(a) * 100, d1: a => quote(a.code).d1, rev: a => quote(a.code).rv ? quote(a.code).rv[2] : null }[by];
  const key = a => { const v = val(a); return v == null ? -1e9 : v; };
  ok.sort((a, b) => key(b) - key(a));
  const lo = Math.min(-.1, ...ok.map(dev)), hi = Math.max(.3, ...ok.map(dev)), X = v => (v - lo) / (hi - lo) * 100, show = more ? ok : ok.slice(0, 12);
  const say = v => v == null ? '沒有' : pct(v, Math.abs(v) >= 100 ? 0 : 1);
  return html`<section class="main"><div class="line" style="margin-bottom:12px"><h2 style="margin:0">${label}${ok.length ? `，${m} 檔在游標${jaw >= 0 ? '以上' : '以下'}` : ''}</h2><label class="sort s">排序<select id="sort" value=${by} onChange=${e => setBy(e.target.value)}><option value="dev">離月線</option><option value="d1">當天漲跌</option><option value="rev">營收年增</option></select></label></div>
    ${ok.length > 0 && html`<div class="rows"><div class="rule cap" data-by=${by}><span>股票</span><span class="spark xtra">60 天</span><span>離月線的位置</span><span class="dev">離月線</span><span class="d1">當天</span><span class="rev">營收年增</span></div>
    ${show.map(a => { const q = quote(a.code), d = dev(a), far = jaw >= 0 ? d * 100 >= jaw : d * 100 <= jaw; return html`<button type="button" class="row rule" data-by=${by} onClick=${() => go('stock', a.code)}>
        <span><span class="nm">${a.name}</span><small>${a.code}${x.held(a.code) ? ' 持有' : ''}${mark(q)}</small></span>
        <span class="spark xtra"><${Spark} h=${q.h} /></span>
        <span class="trk"><i style=${`left:${X(Math.min(0, d))}%;width:${X(Math.max(0, d)) - X(Math.min(0, d))}%;top:0;height:14px;background:${far ? 'var(--ink)' : 'var(--dot2)'}`}></i><i style=${`left:${X(0)}%;top:-6px;bottom:-6px;border-left:2px solid var(--ink)`}></i></span>
        <b class="dev">${say(d * 100)}</b><span class="d1">${q.d1 == null ? '沒有' : html`<${Pill} v=${q.d1} />`}</span><span class=${'rev ' + tone(q.rv && q.rv[2])}>${a.us ? '' : q.rv ? say(q.rv[2]) : '沒有'}</span></button>`; })}</div>`}
    ${!ok.length && html`<p class="edge" style="padding:18px 0">${f === 'star' ? '還沒有關注的股票。在個股頁按「加入關注」。' : f === 'held' ? '還沒有持股。到「試算」記一筆，或在「我的」加入你已經有的。' : '今天沒有符合的股票。'}</p>`}
    ${ok.length > show.length && html`<button type="button" class="btn alt" style="margin-top:16px" onClick=${() => setMore(true)}>再看 ${ok.length - show.length} 檔</button>`}
    <p class="s" style="margin-top:14px">${f === 'jail' ? '這裡是處置中，以及再被列一次注意就可能處置的股票。' : f === 'thin' ? '這裡是離月線超過兩成，或 20 天漲超過三成，但最近一個月營收比去年同月少的股票。單月營收常有起伏，請到個股頁看今年累計。' : '顏色最重的長條，是已經超過游標的股票。離月線越遠，回檔時跌得可能越深。'}</p></section>`;
}

/** 價格是幾點幾分的。沒有金鑰的話，盤中才提醒可以開；always 是持股頁，平常也留一個入口 */
function Pulse({ x, always }) {
  const { key, ph } = x, lv = x.lv || { q: {}, s: 'wait' }, say = (t, go) => html`<p class="pulse">${t}${go && html`<a href="#live">${go}</a>`}</p>`;
  if (!key) return ph === 'open' ? say(`現在是盤中，這裡還是 ${md(newest.tw)} 的收盤。`, '開啟即時股價') : always ? say('', '開啟盤中即時股價') : null;
  const some = Object.values(lv.q).length > 0;
  if (lv.s === 'bad') return say('富果不接受你的金鑰，所以沒有即時價。', '重新設定');
  if (ph === 'open' && lv.s === 'slow') return say(`這把金鑰一分鐘內問太多次，一分鐘後再試。${some ? `先顯示 ${live.hm(lv.at)} 的價格。` : ''}`);
  if (ph === 'open' && lv.s === 'down') return say(`連不上富果，會自己再試。${some ? `先顯示 ${live.hm(lv.at)} 的價格。` : ''}`);
  if (ph === 'open' && lv.at) return html`<p class="pulse"><i></i>即時，${live.hm(lv.at)} 更新，每 ${lv.gap} 秒一次</p>`;
  if (ph === 'done' && some && Object.keys(lv.q).some(c => c !== live.IX && x.liveOf(c))) return say('今天收盤了。官方的收盤價大約兩點多會補上。');
  return always && (ph === 'pre' || ph === 'shut') ? say('開盤後會自動更新，不用重新整理。') : null;
}

/** 即時股價的設定。金鑰由使用者自己申請、自己貼上，只存在這個瀏覽器 */
function Live(x) { return ['盤中即時股價', '開盤時間自動更新，不用重新整理。', html`<${LiveBody} x=${x} />`]; }
function LiveBody({ x }) {
  const [v, setV] = useState(''), [msg, setMsg] = useState(''), [wait, setWait] = useState(false), n = Object.keys(x.lv ? x.lv.q : {}).filter(c => c !== live.IX).length;
  const on = async () => {
    const k = v.trim(); if (!k) return setMsg('先貼上金鑰。'); setWait(true); setMsg('正在試這把金鑰…');
    try { const q = await live.quote(k, '2330'); setV(''); setMsg(`可以用了。${q ? `台積電 ${md(q.day)} ${live.hm(q.t)} 的價格是 ${fp(q.p)} 元。` : ''}${live.saveKey(k) ? '' : '但這個瀏覽器不讓網站存資料，關掉以後要重新貼。'}`); x.setKey(k); }
    catch (e) { setMsg(live.why(e)); } setWait(false);
  };
  const out = () => { live.saveKey(''); x.setKey(''); setMsg('已經移除。股價回到每天收盤更新。'); };
  return html`<div class="cols"><section class="half">
    ${x.key ? html`<h2>已經開啟</h2><p>${x.ph === 'open' ? (x.lv && x.lv.at ? `正在更新 ${n} 檔，每 ${x.lv.gap} 秒一次。` : '正在連線。') : '現在不是開盤時間，開盤後會自動開始。'}</p>${x.ph === 'open' && x.lv && ['bad', 'slow', 'down'].includes(x.lv.s) && x.pulse}<p style="margin-top:16px"><button type="button" class="btn alt" onClick=${out}>移除金鑰</button></p>`
    : html`<h2>第一次要做的事</h2><ol class="steps"><li>到<a href="https://developer.fugle.tw/account/keys" target="_blank" rel="noopener">富果的金鑰申請頁</a>，註冊並登入。免費方案就夠用。</li><li>新增一把「行情」的金鑰，複製起來。不要用下單交易的金鑰。</li><li>貼到下面。</li></ol>
      <label class="f" style="margin-top:18px"><span>富果的行情金鑰</span><input id="lkey" type="password" autocomplete="off" spellcheck="false" value=${v} onInput=${e => { setV(e.target.value); setMsg(''); }} onKeyDown=${e => e.key === 'Enter' && on()} /></label>
      <p style="margin-top:14px"><button type="button" class="btn" disabled=${wait} onClick=${on}>開始使用</button></p>`}
    <p class="msg" role="status" style="margin-top:12px">${msg}</p></section>
  <section class="half wash"><h2>會即時更新的</h2><p>大盤、你持有和關注的台股、劇本裡的、你正在看的那一檔，還有「選股」裡畫面上看得到的。一次最多 ${live.MOST} 檔。你的賺賠、離賣出價多遠、信用帳戶的維持率也會跟著算。</p><p style="margin-top:8px">個股和大盤也看得到今天的走勢圖。到價提醒和碰到賣出價，會在每一頁最上面告訴你。</p>
    <h2 style="margin-top:22px">不會的</h2><p>美股、期貨、籌碼和全市場的分布圖。劇本和訊號也照舊看收盤價，盤中碰到不算。</p>
    <h2 style="margin-top:22px">金鑰放在哪裡</h2><p>只存在這個瀏覽器，只傳給富果，不會放進備份檔。換一支手機要再貼一次。富果規定一個人一個帳號，資料也不能轉給別人，所以朋友要用，請他申請自己的。</p></section></div>`;
}

/** 今日頁右邊：持股的提醒，和還能再買多少 */
function Mine({ x }) {
  const ch = useChip(x.sum.open.length ? 'chips.json' : null);
  const top = x.sum.top;
  return html`<div><h2>你的股票</h2><div class="edge">
    ${x.acct && x.acct.called && html`<a class="row" href="#hold"><b class="oc">整戶維持率 ${p0(x.acct.ratio)}，低於追繳線 ${p0(x.line)}</b><br />請馬上和券商確認要補多少。</a>`}
    ${x.sum.open.map(l => { const p = x.price(l.code) || l.cost, q = quote(l.code), v = x.liveOf(l.code) || q, a = all[l.code], hit = hitStop(l, p), out = l.kind === 's' ? '回補價' : '賣出價'; return html`<button type="button" class="row" onClick=${() => go('stock', l.code)}><b>${a ? a.name : l.code}</b>${l.kind ? html` <small>${core.KIND[l.kind]}</small>` : ''} ${v && v.d1 != null && html`<${Pill} v=${v.d1} />`}<br />${hit ? html`<span class="oc">已經${l.kind === 's' ? '漲' : '跌'}到你設的${out} ${money(a, l.stop)}。</span>` : `離你設的${out}還有 ${p1(Math.abs(1 - l.stop / p))}。`}${warnOf(l, q)}${(e => e ? html`<b>${e.t}，${e.s}${e.cash && !l.kind ? `，${f0(l.n)} 股約領 ${f0(l.n * e.cash)} 元` : ''}。</b>` : '')(exOf(q, 14))}${ch && ['f', 't'].map(k => { const c = chipOf(ch.tw[l.code], k); return c && Math.abs(c.run) >= 3 ? `${WHO[k]}${runOf(c)}。` : ''; })}</button>`; })}
    ${x.st.stars.filter(c => all[c] && !x.held(c) && (x.liveOf(c) || quote(c))).slice(0, 12).map(c => { const v = x.liveOf(c) || quote(c); return html`<button type="button" class="row" onClick=${() => go('stock', c)}><b>${all[c].name}</b> <small>關注</small> <${Pill} v=${v.d1} /><br />${x.liveOf(c) && !v.end ? '現在' : `${md(v.day || v.date)} 收盤`} ${money(all[c], x.px(c))}</button>`; })}
    ${x.st.alerts.filter(r => !r.hit && all[r.code]).map(r => { const p = x.px(r.code), w = x.alertAt(r); return html`<button type="button" class="row" onClick=${() => go('stock', r.code)}><b>${all[r.code].name}</b> <small>到價提醒</small><br />${r.d === 'up' ? '漲' : '跌'}到 ${money(all[r.code], w)} 時提醒${p ? `，現在 ${fp(p)}，還要${r.d === 'up' ? '漲' : '跌'} ${p1(Math.abs(w / p - 1))}` : ''}</button>`; })}
    <${FutNote} x=${x} />
    ${!x.sum.open.length && html`<p style="padding:14px 0">還沒有持股。先到「試算」看可以買幾股，或在「我的」加入你已經有的。</p>`}</div>
    <div class="wash" style="margin-top:26px;padding:20px 22px"><div>${top ? top[0] + '還能再買' : '單一題材最多買'}</div><div style="font-size:36px;line-height:1.3"><b>${f0(Math.max(0, Math.min(top ? x.sum.room(top[0]) : x.sum.cap, x.sum.cash)))}</b> 元</div><div class="s">${top ? `目前佔總資產 ${p1(top[1] / x.sum.total)}，` : ''}你設的上限是 ${x.st.limit}%${x.sum.cash < (top ? x.sum.room(top[0]) : x.sum.cap) ? `，但現金只剩 ${f0(Math.max(0, x.sum.cash))} 元` : ''}</div></div>
  </div>`;
}
/** 持有、關注和題材股的重大訊息 */
function Notices({ x }) {
  const mine = new Set([...x.sum.open.map(l => l.code), ...x.st.stars]);
  const said = Object.entries(news.items || {}).filter(([c]) => all[c] && (mine.has(c) || all[c].themes.length)).flatMap(([c, v]) => v.map(n => [c, ...n])).sort((a, b) => mine.has(b[0]) - mine.has(a[0]) || (b[1] + b[2]).localeCompare(a[1] + a[2])).slice(0, 10);
  return said.length > 0 && html`<h2 style="margin-top:34px">公司自己的公告</h2><div class="edge">${said.map(([c, d, t, s, why]) => html`<button type="button" class="row" onClick=${() => go('stock', c)}><b>${all[c].name}</b> <small>${md(d)} ${t}</small>${why != null && html` <span class="tag">回應媒體</span>`}<br />${s}</button>`)}</div><p class="s" style="margin-top:10px">持有和關注的排前面，其他是題材股。</p>`;
}
const hitStop = (l, p) => l.kind === 's' ? p >= l.stop : p <= l.stop;
/** 持股旁邊的提醒：處置、快處置、停止融券 */
function warnOf(l, q) {
  if (!q) return '';
  const t = [q.p ? `處置到 ${md(q.p.t)}。` : q.w && q.w.k === 1 ? '再被列一次注意就可能處置。' : q.flag ? `已列為${q.flag}股。` : '',
    l.kind === 's' && q.st ? `${md(q.st[0])} 起停止融券，可能要先回補。` : ''].join('');
  return t ? html`<span class="oc">${t}</span>` : '';
}

/* 分類 */
function Cat(x) {
  const n = t => Object.values(all).filter(a => t(a) && (a.us || quote(a.code))).length;
  return ['選股', `台股 ${f0(n(a => !a.us && !a.etf))} 檔，美股 ${f0(n(a => a.us && !a.etf))} 檔，ETF ${n(a => a.etf)} 檔。`, html`<${Browse} x=${x} />`];
}
const count = (lens, v) => lens === 'ind' ? v[0].length + v[1].length : lens === 'etf' ? v.length : Object.values(v).flat().length;
function Browse({ x }) {
  const [m, setM] = useKept('m', 'tw'), [lens, setLens] = useKept('lens', 'fit'), [pick, setPick] = useKept('pick', '資安');
  const us = m === 'us', first = l => l === 'theme' ? '資安' : l === 'ind' ? (us ? '資訊科技' : '半導體') : us ? '美股大盤' : '台股市值';
  const head = html`<div class="mk" role="group" aria-label="市場">${[['tw', '台股'], ['us', '美股']].map(([k, t]) => html`<button type="button" aria-pressed=${String(m === k)} onClick=${() => { setM(k); setLens(k === 'tw' ? 'fit' : 'theme'); setPick('資安'); }}>${t}</button>`)}</div>
    <${Chips} row label="分類方式" on=${lens} pick=${k => { setLens(k); setPick(first(k)); }} items=${[...(m === 'tw' ? [['fit', '符合買法']] : []), ['theme', '題材'], ['ind', '產業'], ['etf', 'ETF'], ...(m === 'tw' ? [['chip', '籌碼']] : [])]} />`, hits = useChip(lens === 'fit' ? 'scan.json' : null);
  if (lens === 'chip') return html`${head}<${ChipList} x=${x} />`;
  if (lens === 'fit') return html`${head}<${Fits} x=${x} d=${hits} />`;
  const D = cat[m][lens];
  const g = D[pick] ? pick : Object.keys(D)[0];
  const groups = Object.entries(D).map(([k, v]) => [k, count(lens, v)]); if (lens === 'ind') groups.sort((a, b) => b[1] - a[1]);
  const parts = (lens === 'ind' ? D[g].map((l, i) => [us ? (i ? '其他，市值 20 億美元以上' : 'S&P 500 成分股') : g === '創新板' ? '創新板' : i ? '上櫃' : '上市', l.map(p => p[0])]) : lens === 'etf' ? [[g, D[g].map(p => p[0])]] : Object.entries(D[g])).filter(p => p[1].length);
  const tip = g === '新上市櫃' ? '分類表整理以後才上市櫃的公司，還沒有歸到產業。上市不久的股票，歷史資料少，波動通常也比較大。' : lens === 'theme' ? (us && TIP_US[g] || TIP[g]) + '題材是人工挑選的，不是官方分類，買之前請確認公司實際做什麼。' : lens === 'etf' ? TIP_ETF[g] : us ? 'S&P 500 名單是 2026 年 3 月底的，之後的更換沒有反映。成分股用 GICS 分類，其他公司用那斯達克的分類，兩邊標準不同。' : '證交所和櫃買中心的官方產業別。同一產業裡，公司做的事可能差很多。';
  const live = us && Object.keys(mkt.us).length;
  return html`${head}
    ${us && html`<p class="warn" style="margin:18px 0 0">美股目前有 ${f0(live)} 檔有一週內的收盤價，主要是題材股、常見 ETF 和 S&P 500。其他的點進去會現查。</p>`}
    <div class="map">${groups.map(([k, c]) => html`<button type="button" aria-pressed=${String(g === k)} style=${`flex:${c} 1 ${Math.max(k.length * 15 + 24, Math.min(c, 220) * 1.1)}px`} onClick=${() => setPick(k)}><span>${k}</span><b>${c}</b></button>`)}</div>
    <section style="margin-top:32px"><h2 class="show big2" style="margin-bottom:6px">${g}</h2><p style="max-width:46em">${tip}</p><${When} x=${x} us=${us} n=${parts.reduce((s, p) => s + p[1].length, 0)} />
    ${parts.map(([k, l]) => html`<h3 class="part">${k} <small>${l.length} 檔</small></h3><${Cells} list=${l} x=${x} />`)}</section>`;
}
/** 全部台股，看誰在買、股價和他們的成本差多少 */
function ChipList({ x }) {
  const ev = useProof(), d = useChip('chips.json'), [who, setWho] = useKept('who', 't'), [what, setWhat] = useKept('what', 'buy'), [area, setArea] = useKept('area', ''), [more, setMore] = useState(20);
  if (!d) return html`<p class="edge" style="margin-top:28px;padding-top:18px">${d === false ? '讀不到籌碼資料，請稍後重新整理。' : '正在讀取籌碼…'}</p>`;
  const big = who === 'b', rows = [];
  for (const [code, v] of Object.entries(d.tw)) {
    const a = all[code], q = a && quote(code), c = chipOf(v, who);
    if (!a || a.etf || !q || !c || (area && !a.themes.includes(area))) continue;
    const gap = solid(c) ? (q.close / c.cost - 1) * 100 : null, flow = big ? (c.d1 == null ? null : c.d1) : c.n5 * q.close / 1e5; // 一張一千股，換成億元
    const back = c.net < 0; // 合計是賣超的，成本只代表最近一小波
    const ok = what === 'buy' ? flow > 0 && c.run > 0 : what === 'sell' ? flow < 0 && c.run < 0 : gap == null || back ? false : what === 'under' ? gap < 0 : Math.abs(gap) <= 3;
    if (ok) rows.push({ a, q, c, gap, flow, key: what === 'buy' ? flow : what === 'sell' ? -flow : c.pos * c.cost });
  }
  rows.sort((p, q) => q.key - p.key);
  const N = WHO[who], tip = { buy: `${N}最近${big ? '一週持股增加' : '五天買超，而且還在連買'}，${big ? '增加' : '金額'}多的排前面。`, sell: `${N}最近${big ? '一週持股減少' : '五天賣超，而且還在連賣'}，${big ? '減少' : '金額'}多的排前面。`,
    under: `股價比${N}的估計成本還低，他們這一波買的正在賠錢。這不代表股價會漲回去，也可能認賠賣出。從 ${md(d.from)} 算起合計是賣超的不列。`, near: `股價在${N}估計成本的上下 3% 以內，持有金額大的排前面。` }[what];
  const thinB = big && !rows.length, z = !big && ev && ev.cost && ev.cost[who][what], proof = what !== 'under' && what !== 'near' ? '' : big ? '大戶的歷史資料不夠長，還沒辦法驗證這樣買好不好。' : z ? `用 ${ev.cost.n} 檔熱門股、${ev.from} 年以來的資料驗證：股價比${N}成本${what === 'under' ? '低 3% 到 20%' : '高低不到 3%'}的時候，之後 20 天平均比同一天的其他熱門股${z.x20[0] < 0 ? '少' : '多'} ${Math.abs(z.x20[0]).toFixed(1)}%，60 天${z.x60[0] < 0 ? '少' : '多'} ${Math.abs(z.x60[0]).toFixed(1)}%。${z.x60[0] < 0 ? '所以不是撿便宜的訊號。' : ''}` : '';
  return html`<section style="margin-top:28px"><${Chips} label="看誰" on=${who} pick=${k => { setWho(k); setMore(20); }} items=${Object.entries(WHO)} />
    <div style="height:10px"></div><${Chips} label="看什麼" on=${what} pick=${k => { setWhat(k); setMore(20); }} items=${[['buy', '正在買'], ['sell', '正在賣'], ['under', '股價低於成本'], ['near', '股價在成本附近']]} />
    <div class="line" style="margin:26px 0 12px"><h2 style="margin:0">${{ buy: `${N}正在買`, sell: `${N}正在賣`, under: `股價低於${N}成本`, near: `股價在${N}成本附近` }[what]}，${f0(rows.length)} 檔</h2><label class="sort s">範圍<select id="area" value=${area} onChange=${e => setArea(e.target.value)}><option value="">全部上市櫃</option>${Object.keys(cat.tw.theme).map(k => html`<option value=${k}>${k}</option>`)}</select></label></div>
    <p class="s" style="max-width:46em;margin-bottom:14px">${tip}${who === 't' ? '投信的買賣包含 ETF 換股，整批買進不一定是看好這家公司。' : ''}</p>${proof && html`<p style="max-width:46em;margin-bottom:14px"><b>${proof}</b></p>`}
    <${When} x=${x} n=${rows.length} />
    ${rows.length > 0 && html`<div class="chiprow cap"><span>股票</span><span>股價</span><span>估計成本</span><span>股價比成本</span><span>${big ? '一週增減' : '五天買賣'}</span><span class="wide">${big ? '持股比例' : '連續'}</span></div>
      <${Watch} x=${x} dep=${rows.slice(0, more).map(r => r.a.code).join()}>${rows.slice(0, more).map(({ a, q, c, gap: g0, flow }) => { const v = x.liveOf(a.code), gap = v && g0 != null ? (v.p * v.k / c.cost - 1) * 100 : g0; return html`<button type="button" class="row chiprow" data-c=${a.code} onClick=${() => go('stock', a.code)}><span><span class="nm">${a.name}</span><small>${a.code}${x.held(a.code) ? ' 持有' : ''}${mark(q)}</small></span>
        <span>${money(a, v ? v.p : q.close)}<small class=${tone(v ? v.d1 : q.d1)}>${!v && x.key && x.ph === 'open' ? md(q.date) + ' ' : ''}${(v ? v.d1 : q.d1) == null ? '' : pct(v ? v.d1 : q.d1)}</small></span><b>${solid(c) ? est(c.cost) : html`<small>估不出來</small>`}</b><span>${gap == null ? '' : html`<${Pill} v=${gap} />`}</span>
        <span><b class=${tone(flow)}>${big ? pct(flow, 2) : `${flow > 0 ? '+' : '−'}${Math.abs(flow) >= 100 ? f0(Math.abs(flow)) : Math.abs(flow) >= 1 ? Math.abs(flow).toFixed(1) : Math.abs(flow).toFixed(2)} 億`}</b></span><span class="wide">${big ? p1(c.hold / 100) : runOf(c)}</span></button>`; })}<//>`}
    ${!rows.length && html`<p class="edge" style="padding:18px 0">${thinB ? `大戶資料每週更新一次，要有兩週以上才看得出增減，要有買進才估得出成本。目前先補了題材股，其他股票從 ${md(d.week)} 開始累積。` : '目前沒有符合的股票。'}</p>`}
    ${rows.length > more && html`<button type="button" class="btn alt" style="margin-top:16px" onClick=${() => setMore(more + 40)}>再看 ${Math.min(40, rows.length - more)} 檔</button>`}
    <${HowCost} d=${d} /></section>`;
}
const HowCost = ({ d }) => html`<details><summary>成本是怎麼估的</summary><div class="s" style="max-width:48em"><p>交易所只公布每天買賣超幾張，不公布成本，所以這是估計值，不是他們真正的成本。</p>
  <ul class="plain" style="margin-top:8px"><li>用 ${md(d.from)} 到 ${md(d.date)} 共 ${d.n} 個交易日計算。</li><li>買超的那天，當成用當天的成交均價買進，和前面的平均起來。</li><li>賣超就減少張數，成本不變。賣到比買的還多，就當這一波結束，下次買進重新算。</li><li>大戶是持有 400 張以上的人，股價不到 50 元改看 1,000 張以上。集保每週公布一次，用每週增減配那一週的均價。裡面也包含董監事、外資和投信，不是另外一群人。</li><li>只算得到這段期間買進的部分，更早以前就有的持股算不到。除權息已經還原。</li><li>清單裡的五天買賣金額，是張數乘上現在的股價。</li></ul></div></details>`;
/** 這一頁的價格是什麼時候的 */
const When = ({ x, us, n }) => us ? html`<p class="pulse">${newest.us ? `${md(newest.us)} 的收盤價。` : ''}美股沒有即時價。</p>` : x.ph === 'open' ? html`${x.pulse}${x.key && n > live.MOST - 1 && html`<p class="s">一次最多更新 ${live.MOST} 檔，捲到哪裡就更新哪裡。標日期的還是那天的收盤。</p>`}` : html`<p class="pulse">${Object.keys(x.lv ? x.lv.q : {}).some(c => x.liveOf(c)) ? '今天的收盤價，標日期的除外。' : `${md(newest.tw)} 的收盤價。${x.key ? '開盤後看得到的會自動更新。' : ''}`}</p>`;
function Cells({ list, x }) {
  const some = x.ph !== 'shut' && x.ph !== 'pre' && list.some(c => x.liveOf(c));
  const wide = Math.max(4, ...list.map(c => c.length)); // 代號占一樣寬，後面的名字才會對齊
  return html`<${Watch} x=${x} dep=${list.join()} cls="grid">${list.map(c => all[c]).filter(Boolean).map(a => { const q = quote(a.code), v = x.liveOf(a.code); return html`<button type="button" class="row cell" data-c=${a.us ? null : a.code} onClick=${() => go('stock', a.code)}><small style=${`display:inline-block;min-width:${(wide * (a.us ? .72 : .62)).toFixed(2)}em`}>${a.code}</small> ${a.name}${x.held(a.code) ? html`<small> 持有</small>` : ''}${mark(q)}<span class="p">${v ? html`<span>${money(a, v.p)}</span><${Pill} v=${v.d1} />` : q ? html`<span>${money(a, q.close)}</span>${stale(a) ? html`<small>${stale(a)} 的價格</small>` : some ? html`<small>${md(q.date)}</small>` : html`<${Pill} v=${q.d1} />`}` : html`<small>沒有行情</small>`}</span></button>`; })}<//>`;
}

/* 個股 */
function Stock(x) {
  const { a, q } = x;
  return [`${a.name} ${a.code}`, (a.en && a.en !== a.name ? a.en + '。' : '') + clsOf(a) + '。', html`<${StockBody} key=${a.code} x=${x} />`];
}
function StockBody({ x }) {
  const deep = useChip(x.a.us ? null : `c/${x.a.code.slice(2, 4)}.json`), chipAll = useChip(x.a.us ? null : 'chips.json'), chip = deep && deep[x.a.code], sums = chipAll && chipAll.tw[x.a.code];
  const { a, st, put } = x, star = st.stars.includes(a.code), mine = x.sum.open.filter(l => l.code === a.code);
  let q = x.q; const g = a.themes[0], peers = Object.values(all).filter(o => o !== a && o.us === a.us && (g ? o.themes.includes(g) : o.g === a.g && o.etf === a.etf)).slice(0, 12).map(o => o.code);
  // 成本線要和走勢對齊同一天。收盤價剛直接補過、籌碼還沒更新的那幾天，成本用上一次的
  const n = chip && chipAll && q && q.date > chipAll.date ? x.now ? Math.max(1, x.now.ix.filter(r => r[0] > chipAll.date).length) : 9 : 0, own = q && q.h && (!chip || q.h.length >= chip.c.length), last = chip && chip.c.at(-1), ref = n === 1 && q.d1 != null ? q.close / (1 + q.d1 / 100) / last : 1, cut = Math.abs(ref - 1) > .004 ? ref : 1, // 今天剛好除權息：前面的價格一起換算，走勢才不會像大跌
    H = own ? q.h : chip ? [...chip.c.map(v => v && v * cut), ...(n ? [q.close] : [])] : null;
  const fit = v => { if (!v) return v; const l = [...v, ...Array(own ? n : n ? 1 : 0).fill(v.at(-1))]; return l.length >= H.length ? l.slice(-H.length) : [...Array(H.length - l.length).fill(null), ...l]; };
  const line = chip && chipAll && n < 4 && (!q || q.date >= chipAll.date) ? { h: H, h0: own ? q.h0 : chip.d0, date: q ? q.date : chipAll.date, lines: Object.fromEntries(Object.keys(WHO).map(k => [k, sums && !solid(chipOf(sums, k)) ? null : fit(chip[k + 'c'])])) } : q && q.h ? q : null;
  // 剛補收盤價的，漲跌幅用走勢自己算；連走勢都不夠長，才是新上市
  const back = k => line && line.h.length > k && line.h.at(-1 - k) ? Math.round((line.h.at(-1) / line.h.at(-1 - k) - 1) * 1000) / 10 : null; if (q && !a.us && n) q = { ...q, d5: q.d5 ?? back(5), d20: q.d20 ?? back(20) };
  const [ask, setAsk] = useState(false), [span, setSpan] = useKept('span', '');
  const ex = exOf(q), v = x.liveOf(a.code), nowQ = v && q ? add(q, v.day, v.p, v.p - v.ref, Math.abs(v.was / q.close - 1) > .001) : q; // 盤中先當成今天就收在這裡，五日、二十日、月線才會和股價對得上
  const can = !!x.key && !a.us, short = can && (span || (x.ph === 'open' || v ? 'day' : 'long')) === 'day'; // 有金鑰才有今天的走勢，盤中先看今天
  const base = k => v && v.day === k ? v.ref : q && q.date === k ? line && line.date === k && line.h.at(-2) || q.close / (1 + (q.d1 || 0) / 100) : null;
  const pe = nowQ && nowQ.pe, d = nowQ && nowQ.ma20 ? nowQ.close / nowQ.ma20 - 1 : null;
  const facts = q ? [['5 日', nowQ.d5, 1], ['20 日', nowQ.d20, 1], [html`<${Term} w="月線" t="離月線" />`, d == null ? null : d * 100, 2], ...(pe ? [[html`<${Term} w="本益比" />`, pe[0] ? fp(pe[0]) : '虧損或沒有'], [html`<${Term} w="股價淨值比" />`, pe[2] ? fp(pe[2]) : '沒有'], [html`<${Term} w="殖利率" t=${pe[3] ? '殖利率（含配股）' : '殖利率'} />`, pe[1] != null ? pe[1] + '%' : '沒有']] : [])] : [];
  return html`
    <div class=${'quote ' + (nowQ && nowQ.d1 > 0 ? 'u' : nowQ && nowQ.d1 < 0 ? 'd' : '')}><div>
      ${q ? html`<div class="price">${money(a, x.px(a.code))}<${Pill} v=${v ? v.d1 : q.d1} /></div><div class="s" style="margin-top:10px">${v ? `${v.end ? '今天收盤' : '盤中 ' + live.hm(v.t)}，最高 ${fp(v.hi)}，最低 ${fp(v.lo)}。${md(q.date)} 收 ${fp(q.close)}` : `${md(q.date)} 收盤`}${a.us ? `，約 ${f0(q.close * x.fx)} 元台幣` : ''}${ex ? html`<br /><b>${ex.t}，${ex.s}。</b>當天股價會先扣掉，不是下跌。` : ''}${!v && x.ph === 'open' && !a.us ? x.pulse : ''}${!v && stale(a) ? html`<br /><span class="oc">${x.now && x.now.tw && !a.us ? '今天的收盤價還沒整理到。' : '這是舊價格，之後沒有新的。'}算部位前請自己查現價。</span>` : ''}</div>` : html`<${ManualPx} x=${x} />`}</div>
      ${q && html`<div class="stats">${facts.map(([k, v, t]) => html`<div><span class="s">${k}</span><b class=${t === 2 ? 'ref' : t ? tone(v) : ''}>${v == null ? !a.us && !deep ? '讀取中' : '累積中' : t ? pct(v) : v}</b></div>`)}</div>`}
    </div>
    <div class="chips" style="margin:0 0 30px;gap:8px"><button type="button" class="btn" onClick=${() => go('calc', a.code)}>算可以買幾股</button><button type="button" class="btn alt" onClick=${() => go('test', a.code)}>回測</button>
      <button type="button" class="btn alt" aria-pressed=${String(star)} onClick=${() => put(o => ({ stars: star ? o.stars.filter(c => c !== a.code) : [...o.stars, a.code] }))}>${star ? '取消關注' : '加入關注'}</button><button type="button" class="btn alt" aria-expanded=${String(ask)} onClick=${() => setAsk(!ask)}>到價提醒${st.alerts.some(r => r.code === a.code && !r.hit) ? '（有）' : ''}</button>${Object.values(spec).filter(v => v.code === a.code).slice(-1).map(v => html`<button type="button" class="btn alt" onClick=${() => go('fut', v.k)}>看個股期貨</button>`)}</div>
    ${ask && html`<${Alert} x=${x} a=${a} now=${x.px(a.code)} />`}
    <${Hits} x=${x} a=${a} />
    ${can && html`<div style="margin-bottom:14px"><${Chips} label="看多久的走勢" on=${short ? 'day' : 'long'} pick=${setSpan} items=${[['day', '今天'], ['long', line ? `最近 ${line.h.length} 天` : '最近']]} /></div>`}
    ${short ? html`<section><${Day} key=${a.code} x=${x} code=${a.code} base=${base} marks=${mine.length ? [['成本', mine[0].cost], [mine[0].kind === 's' ? '回補價' : '賣出價', mine[0].stop]] : []} /></section>` : line ? html`<${Chart} q=${line} a=${a} mine=${mine} />` : (a.us ? !x.us : deep === null) ? html`<p style="height:360px" class="s">正在讀取走勢…</p>` : q && html`<p class="wash">這檔沒有走勢圖。${a.us ? '價格是現查的，免費的來源一小時最多查 300 次，查不到的話過一陣子再試。' : ''}</p>`}
    ${sums && html`<${Holders} a=${a} q=${q} v=${sums} s=${chip} d=${chipAll} />`}
    ${q && q.rv && html`<${Revenue} q=${q} />`}
    ${q && !a.us && html`<${Jail} q=${q} a=${a} />`}
    <div class="cols" style="margin-top:40px">
      ${!a.us && !a.etf && html`<${Said} a=${a} />`}
      <section class="half"><h2>買之前先看</h2><p>${tipOf(a)}</p>
        ${a.us && html`<h2 style="margin-top:20px">買美股還要知道</h2><p>沒有漲跌幅限制，一天可能跌很多。配息通常先扣 30% 稅。你賺的還要看美元匯率，所以台幣報酬會和股價漲跌不同。</p>`}</section>
    </div>
    <h3 class="part" style="margin-top:36px">同一類的還有</h3><${Cells} list=${peers} x=${x} />`;
}
/** 股價漲多少，和營收成長多少，放在同一把尺上比 */
function Revenue({ q }) {
  const [m, amt, y, mom, cum] = q.rv, bad = thin(q), rows = [['股價 20 日', q.d20], [`${ym(m)}營收年增`, y], ['今年累計年增', cum]], mx = Math.max(20, ...rows.map(r => Math.abs(r[1] || 0))), neg = rows.some(r => r[1] < 0), zero = neg ? 50 : 0, k = (100 - zero) / mx;
  return html`<section class=${bad ? 'wash hot' : 'part0'} style="margin-top:36px;width:100%"><h2>${bad ? `漲多了，但 ${ym(m)}營收比去年少` : y == null ? `${ym(m)}營收沒有去年同月可以比` : `${ym(m)}營收${y >= 0 ? '比去年多' : '比去年少'} ${Math.abs(y).toFixed(1)}%`}</h2>
    ${rows.map(([t, v]) => html`<div class="inst wide"><span>${t}</span><span><i style=${`left:${zero}%;top:0;height:28px;background:none;border-left:1px solid var(--mute)`}></i><i class=${tone(v)} style=${v == null ? 'display:none' : `left:${v < 0 ? zero + v * k : zero}%;width:${Math.abs(v) * k}%`}></i></span><b class=${tone(v)}>${v == null ? '沒有' : pct(v, Math.abs(v) >= 100 ? 0 : 1)}</b></div>`)}
    <p class="s" style="margin-top:12px">${ym(m)}營收約 ${amt >= 1e5 ? fp(Math.round(amt / 1e4) / 10) + ' 億元' : f0(amt / 10) + ' 萬元'}${mom != null ? `，比上個月${mom >= 0 ? '多' : '少'} ${Math.abs(mom).toFixed(1)}%` : ''}。${bad ? '股價可能是在反映還沒發生的事，請找出漲的理由是什麼。' : ''}單月營收會受工作天數和出貨時間影響，1、2 月還有農曆年，看累計比較準。</p></section>`;
}
function Said({ a }) {
  const l = (news.items || {})[a.code] || [];
  return html`<section class="half"><h2>公司自己的公告</h2>${l.slice(0, 6).map(([d, t, s, why]) => html`<div class="said"><small>${md(d)} ${t}</small>${why != null && html` <span class="tag">回應媒體</span>`}<div>${s}</div>${why && html`<q>${why}</q>`}</div>`)}
    ${!l.length && html`<p>${news.items ? '最近 14 天沒有收到重大訊息。從 12/24 開始累積，更早的請到公開資訊觀測站查。' : '這次沒有讀到公告。'}</p>`}
    <p style="margin-top:12px"><a href=${`https://mops.twse.com.tw/mops/#/web/t146sb05?companyId=${a.code}`} target="_blank" rel="noopener">到公開資訊觀測站看全文</a></p></section>`;
}
function Jail({ q, a }) {
  const p = q.p, w = q.w, seen = mkt.seen || {}, ok = seen[a.mk] || (seen.上市 && seen.上櫃);
  const wait = p && p.f > mkt.date, tr = q.tr || [];
  const head = p ? `${wait ? md(p.f) + ' 起' : '目前'}處置，到 ${md(p.t)} 結束` : w && w.k === 1 ? '再被列一次注意，就可能處置' : w && (w.c || w.on === ok) ? `最快再 ${w.k} 天可能處置` : '目前沒有處置的跡象';
  const bars = w ? [['第 1 款連續', w.a, 3], ['第 1 到 8 款連續', w.b, 5], ['最近 10 天', w.c, 6], ['最近 30 天', w.d, 12]] : [];
  return html`<section class=${p || w && w.k === 1 ? 'wash hot' : 'part0'} style="margin-top:32px"><h2>${ok ? head : '處置資料沒有抓到'}</h2>
    ${!ok && html`<p>這次沒有讀到${a.mk === '上市' ? '證交所' : a.mk === '上櫃' ? '櫃買中心' : '交易所'}的注意公告，不代表這檔沒事。請到交易所網站確認。${w && w.at ? `上次讀到的是 ${md(w.at)}，下面的天數只算到那天。` : ''}</p>`}
    ${p && html`<ul class="plain"><li>${p.m ? `盤中約每 ${p.m} 分鐘撮合一次` : '改成分盤撮合，間隔請看公告'}，不能現股當沖。</li><li>${p.full ? '每一筆委託都要先繳足款項或股票。' : '單筆 10 張，或當天累計 30 張以上，要先繳足款項或股票。'}</li><li>融資要先收足自備款，融券要先收足保證金。</li>${p.again && html`<li>這是最近 30 個營業日內再次處置。</li>`}</ul>`}
    ${bars.length > 0 && html`<div class="jail">${bars.map(([t, v, m]) => html`<div><span class="line"><span>${t}</span><b>${v} / ${m} 天</b></span><div class="pips">${Array.from({ length: m }, (_, i) => html`<i class=${i < v ? 'on' : ''}></i>`)}</div></div>`)}</div>`}
    ${w && w.why && html`<p class="s" style="margin-top:12px">${md(w.on)} 的公告：${w.why}${w.why.length >= 160 ? '…' : ''}</p>`}
    ${ok && (tr[0] || tr[1]) && html`<p style="margin-top:12px">${tr[0] ? html`下個交易日收在約 <b>${fp(tr[0])}</b> 以上` : ''}${tr[0] && tr[1] ? '，或' : ''}${tr[1] ? html`收在約 <b>${fp(tr[1])}</b> 以下` : ''}，可能會被列入第 1 款。</p>`}
    ${ok && w && w.k === 1 && !tr[0] && !tr[1] && html`<p style="margin-top:12px">下個交易日就算漲停或跌停，估計也碰不到第 1 款。但成交量、周轉率等其他款還是可能讓它被列入。</p>`}
    ${ok && (w || p || tr[0] || tr[1]) && html`<details><summary>怎麼算的</summary><p>四項裡任何一項滿了，原則上就會處置。12/18 起，交易所可以決議暫緩或調整。處置公布後重新計算。第 1 款是 6 天漲跌幅相加超過 35%，而且比大盤和同類股的平均都多 30 個百分點。價格是假設大盤和同類股平盤估出來的，實際以交易所公告為準。</p></details>`}
    ${q.cr === 0 && html`<p style="margin-top:12px">這檔目前不能融資融券。</p>`}${q.adj && html`<p style="margin-top:12px">這檔的融資成數被調降過，能借多少請問券商。</p>`}${q.st && html`<p style="margin-top:12px">${md(q.st[0])} 到 ${md(q.st[1])} 停止融券賣出。已經融券的通常要在這之前回補，日期以券商通知為準。</p>`}
  </section>`;
}
function ManualPx({ x }) {
  const { a, st, put } = x, [v, setV] = useState(st.px[a.code] || '');
  return html`<label class="f"><span>這檔沒有行情，請輸入現在的價格（${a.us ? '美元' : '元'}）</span><input id="mpx" type="number" inputmode="decimal" min="0" step="any" value=${v} onInput=${e => { setV(e.target.value); const n = parseFloat(e.target.value); put(o => ({ px: { ...o.px, [a.code]: n > 0 ? n : 0 } })); }} /></label>`;
}
/** 外資、投信、大戶各一列：成本、和股價差多少、最近買賣 */
function Holders({ a, q, v, s, d }) {
  const rows = ['f', 't', 'b'].map(k => [k, chipOf(v, k)]).filter(r => r[1]), px = q ? q.close : null;
  const best = rows.filter(([, c]) => solid(c)), m = v.m;
  const title = best.length ? best.map(([k, c]) => `${WHO[k]}約 ${est(c.cost)}`).join('，') : '最近沒有人持續買進';
  return html`<section class="part0" style="margin-top:36px"><h2>${best.length ? '估計成本：' : '籌碼：'}${title}</h2>
    ${rows.map(([k, c]) => { const ok = solid(c), gap = ok && px ? (px / c.cost - 1) * 100 : null; return html`<div class="who"><div><h3><${Term} w=${WHO[k]} /></h3><small>${k === 'b' ? `持有 ${f0(c.lv)} 張以上` : runOf(c) || '沒有連續買賣'}</small></div>
      <div>${ok ? html`<small>估計成本</small><b class="n">${est(c.cost)}</b>` : html`<small>估計成本</small><b>估不出來</b>`}</div>
      <div>${gap == null ? '' : html`<small>股價比成本</small><${Pill} v=${gap} />`}</div>
      <div class="flow">${s && (k === 'b' ? s.b && s.b.length > 1 && html`<${Flow} v=${s.b.slice(1).map((r, i) => r[1] - s.b[i][1])} label="大戶每週持股增減" />` : html`<${Flow} v=${s[k]} label=${WHO[k] + '每天買賣超'} />`)}</div>
      <div class="nums">${k === 'b' ? html`<span>持股比例 <b>${c.hold.toFixed(1)}%</b></span>${c.d1 != null && html`<span>一週 <b class=${tone(c.d1)}>${pct(c.d1, 2)}</b></span>`}${c.d4 != null && html`<span>四週 <b class=${tone(c.d4)}>${pct(c.d4, 2)}</b></span>`}` : [['一天', c.n1], ['五天', c.n5], ['二十天', c.n20]].map(([t, n]) => html`<span>${t} <b class=${tone(n)}>${slot(n)}</b></span>`)}</div>
      <p class="s">${say(k, c, gap, d)}</p></div>`; })}
    ${m && html`<p style="margin-top:16px">融資餘額 <b>${f0(m[0])}</b> 張${m[1] != null ? html`，五天<b class=${tone(m[1])}>${m[1] < 0 ? '減少' : '增加'} ${f0(Math.abs(m[1]))}</b> 張` : ''}。<span class="s">這是借錢買股票的部分，通常是散戶。</span></p>`}
    <${HowCost} d=${d} /></section>`;
}
function say(k, c, gap, d) {
  if (k === 'b' && c.weeks < 2) return `集保每週公布一次，這檔從 ${md(d.week)} 開始記錄，累積幾週才看得出增減和成本。`;
  const N = WHO[k];
  if (k !== 'b' && !c.net && !c.cost && !c.n20) return `${md(d.from)} 以來${N}幾乎沒有買賣這檔。`;
  if (gap == null) return c.cost ? `這一波只留下 ${lot(c.pos)}，太少，估出來的成本沒有參考價值。` : `${k === 'b' ? `最近 ${c.weeks} 週` : `${md(d.from)} 以來`}${N}賣的比買的多，沒有留下來的買進可以估。`;
  const has = `這一波還留著約 ${lot(c.pos)}，佔${k === 'b' ? '集保' : ''}總張數 ${c.part.toFixed(1)}%。`;
  if (k !== 'b' && c.net < 0) return `${md(d.from)} 以來合計是賣超 ${lot(-c.net)}。上面的成本只代表最近回頭買的 ${lot(c.pos)}，不能當成${N}整體的成本。`;
  return has + (gap >= 20 ? `目前賺了不少。` : gap >= 3 ? '目前是賺的。' : gap > -3 ? '股價就在他們的成本附近。' : '目前是賠的，可能繼續攤平，也可能認賠賣出，看不出會往哪邊走。');
}
/** 每天（或每週）買賣的小長條，紅買綠賣 */
function Flow({ v, label }) {
  const mx = Math.max(...v.map(Math.abs)) || 1, w = 300 / v.length;
  return html`<svg viewBox="0 0 300 56" preserveAspectRatio="none" role="img" aria-label=${label}><path d="M0 28H300" stroke="var(--edge)" vector-effect="non-scaling-stroke" />${v.map((n, i) => n ? html`<rect x=${i * w + w * .12} width=${w * .76} y=${n > 0 ? 28 - n / mx * 27 : 28} height=${Math.max(.8, Math.abs(n) / mx * 27)} fill=${n > 0 ? 'var(--upf)' : 'var(--dnf)'} />` : '')}</svg><small>${label}</small>`;
}
const DASH = { f: '9 5', t: '2 4', b: '14 4 2 4' };
function Chart({ q, a, mine }) {
  const ref = useRef(null), [w, setW] = useState(640), [at, setAt] = useState(null);
  useEffect(() => { const ro = new ResizeObserver(() => ref.current && setW(ref.current.clientWidth)); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  const h = q.h, m = core.ma(h, 20), H = w < 700 ? 300 : 360, R = w < 700 ? 90 : 104, B = 28, l = mine[0], n = h.length - 1;
  const marks = l ? [['成本', l.cost, 'var(--mute)'], [l.kind === 's' ? '回補價' : '賣出價', l.stop, 'var(--ink)']] : [];
  const [show, setShow] = useKept('lines', { f: true, t: true, b: true });
  // 離股價太遠的成本線會把圖壓扁，就不畫
  const h1 = Math.min(...h), h2 = Math.max(...h), costs = Object.keys(WHO).map(k => [k, (q.lines && q.lines[k] || []).map(v => v && v > h1 * .6 && v < h2 * 1.4 ? v : null)]).filter(([, s]) => s.some(v => v)), drawn = costs.filter(([k]) => show[k]);
  const vals = [...h, ...m.filter(v => v != null), ...marks.map(k => k[1]), ...drawn.flatMap(([, s]) => s.filter(v => v))], lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || hi * .02) * .08;
  // 橫格線挑整數價位
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), gap = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw), grid = []; for (let v = Math.ceil(lo / gap) * gap; v <= hi + pad; v += gap) grid.push(v);
  const L = Math.max(...grid.map(v => fp(+v.toPrecision(6)).length)) * 7.4 + 10, X = i => L + i / Math.max(1, n) * (w - R - L), Y = v => 12 + (hi + pad - v) / (hi - lo + pad * 2 || 1) * (H - B - 12);
  const path = s => s.map((v, i) => v == null ? '' : `${i && s[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const i = at == null ? n : at, move = e => { const b = ref.current.getBoundingClientRect(); setAt(Math.max(0, Math.min(n, Math.round((e.clientX - b.left - L) / (w - R - L) * n)))); };
  // 右邊的標籤彼此至少隔 18px
  const end = m[n], tags = [['收盤', h[n], 'var(--ink)'], ...(end != null ? [['月線', end, 'var(--mute)']] : []), ...marks, ...drawn.filter(([, s]) => s[n]).map(([k, s]) => [WHO[k] + '成本', s[n], 'var(--ink)'])].map(([k, v, c]) => ({ k, c, y: Y(v) })).sort((p, r) => p.y - r.y);
  tags.forEach((t, j) => { if (j) t.y = Math.max(t.y, tags[j - 1].y + 18); });
  const spill = tags[tags.length - 1].y - (H - B); if (spill > 0) tags.forEach(t => { t.y -= spill; });
  // 卡尺：量最後一天的收盤和月線差多少
  const g = end != null ? { x: w - R + 14, a: Y(h[n]), b: Y(end), d: (h[n] / end - 1) * 100 } : null, tall = g && Math.abs(g.a - g.b) > 46;
  return html`<section><div class="line"><h2 style="margin:0">最近 ${h.length} 個交易日</h2><span>${i === n ? md(q.date) : `${n - i} 個交易日前`}　收盤 <b class=${tone(i ? h[i] - h[i - 1] : 0)}>${money(a, h[i])}</b>${m[i] != null ? html`　<span style="color:var(--mute)">月線 ${money(a, m[i])}</span>` : ''}</span></div>
    ${costs.length > 0 && html`<div class="legend" role="group" aria-label="成本線">${costs.map(([k]) => html`<button type="button" aria-pressed=${String(!!show[k])} onClick=${() => setShow({ ...show, [k]: !show[k] })}><svg viewBox="0 0 34 8" aria-hidden="true"><path d="M0 4H34" stroke="currentColor" stroke-width="2" stroke-dasharray=${DASH[k]} /></svg>${WHO[k]}成本</button>`)}</div>`}
    <svg ref=${ref} class="chart" style=${`height:${H}px`} role="img" aria-label=${`收盤價走勢，最低 ${fp(Math.min(...h))}，最高 ${fp(Math.max(...h))}，現在 ${fp(h[n])}`} onPointerMove=${move} onPointerDown=${move} onPointerLeave=${() => setAt(null)}>
      ${grid.map(v => html`<line x1=${L} x2=${w - R} y1=${Y(v)} y2=${Y(v)} stroke="var(--hair)" /><text x="0" y=${Y(v) + 4.5} font-size="13" fill="var(--mute)">${fp(+v.toPrecision(6))}</text>`)}
      ${marks.map(([k, v, c]) => html`<line x1=${L} x2=${w - R} y1=${Y(v)} y2=${Y(v)} stroke=${c} stroke-dasharray="5 5" />`)}
      <path d=${path(m)} fill="none" stroke="var(--edge)" stroke-width="2" />${drawn.map(([k, s]) => html`<path d=${path(s)} fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-dasharray=${DASH[k]} />`)}<path d=${path(h)} fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" />
      ${at != null && html`<line x1=${X(i)} x2=${X(i)} y1="6" y2=${H - B} stroke="var(--mute)" />`}<circle cx=${X(i)} cy=${Y(h[i])} r="6" fill=${`var(--${tone(i ? h[i] - h[i - 1] : 0) || 'ink'})`} stroke="var(--bg)" stroke-width="2" />
      ${g && html`<path d=${`M${g.x - 7} ${g.a}h14M${g.x - 7} ${g.b}h14M${g.x} ${g.a}V${g.b}`} fill="none" stroke="var(--key)" stroke-width="2" />${tall && !tags.some(t => Math.abs(t.y - (g.a + g.b) / 2) < 19) && html`<text x=${g.x + 12} y=${(g.a + g.b) / 2 + 6} font-size="17" font-weight="700" fill="var(--key)">${pct(g.d, 0)}</text>`}`}
      ${tags.map(t => html`<text x=${w - R + 27} y=${t.y + 5} font-size="14" fill=${t.c}>${t.k}</text>`)}
      <text x=${L} y=${H - 7} font-size="13" fill="var(--mute)">${md(q.h0)}</text><text x=${w - R} y=${H - 7} font-size="13" text-anchor="end" fill="var(--mute)">${md(q.date)}</text>
    </svg>${!a.us && html`<p class="s">走勢、月線和漲跌幅都還原了除權息，所以剛配息的股票，數字會和沒有還原的看盤軟體不同。</p>`}</section>`;
}

/* 算部位 */
function Calc(x) { return ['先決定賠多少，再決定買多少', '幾個限制裡最緊的那一個，就是你能買的上限。', html`<${CalcBody} key=${x.code + (x.q ? '' : '?')} x=${x} />`]; }
const Kinds = ({ on, pick }) => html`<div class="chips seg3" role="group" aria-label="怎麼買">${[['', '現股'], ['m', '融資'], ['s', '融券']].map(([k, t]) => html`<button type="button" aria-pressed=${String(on === k)} onClick=${() => pick(k)}>${t}</button>`)}</div>`;
const RuleNote = () => html`<small>規定查證到 ${md(RULES.checked)}：融資最高 ${p0(RULES.margin)}，融券保證金最少 ${p0(RULES.short)}，追繳線 ${p0(RULES.line)}。後兩項是股市大跌時的暫時措施，隨時可能改回來，實際成數以券商為準。</small>`;
function CalcBody({ x }) {
  const { a, q, st, put, sum, line } = x, now = x.px(a.code), lq = x.liveOf(a.code), can = !a.us;
  const [kind, setKind] = useState(''), [rs, setRs] = useState({ m: String(RULES.margin * 100), s: String(RULES.short * 100) });
  const plan = kept.size && kept.size.code === a.code ? kept.size : null; // 從回測頁的劇本過來，停損和理由先帶入
  const [px, setPx] = useState(now ? String(now) : ''), [own, setOwn] = useState(''), [k, setK] = useState(plan && plan.stop ? 'plan' : q && q.ma20 && q.ma20 < q.close ? 'ma' : 'p10'), [why, setWhy] = useState(plan ? plan.why : ''), [msg, setMsg] = useState('');
  const P = parseFloat(px) || 0, S = {}, short = kind === 's', last = q && q.h ? q.h.slice(-20) : [];
  if (short) { S.p10 = ['漲 10%', P * 1.1]; S.p20 = ['漲 20%', P * 1.2]; if (q && q.ma20 > P) S.ma = ['漲回月線', q.ma20]; if (last.length && Math.max(...last) > P) S.low = ['漲過近 20 日最高收盤', Math.max(...last)]; }
  else { if (plan && plan.stop) S.plan = [`劇本的停損，跌 ${plan.stop}%`, P * (1 - plan.stop / 100)]; S.p10 = ['跌 10%', P * .9]; S.p20 = ['跌 20%', P * .8]; if (q && q.ma20 < P) S.ma = ['跌破月線', q.ma20]; if (last.length && Math.min(...last) < P) S.low = ['跌破近 20 日最低收盤', Math.min(...last)]; }
  const key = k === 'own' || S[k] ? k : 'p10', stop = key === 'own' ? parseFloat(own) || 0 : Math.round(S[key][1] * 100) / 100, g = core.groupOf(a), rate = x.rate(a.code), R = kind ? (parseFloat(rs[kind]) || 0) / 100 : undefined;
  const r = core.size({ price: P, stop, risk: st.risk, room: sum.room(g), cash: sum.cash, rate, kind: kind || undefined, r: R, line, low: RULES.short }), mx = Math.max(1, ...r.caps.map(c => c[1]));
  const note = r.bad || (r.n ? `卡在${r.bind}。${r.bind === '題材額度' && sum.sums[g] ? `你已經有不少${g}了。` : ''}` : kind ? `${r.bind}不夠一張。融資融券要整張（1,000 股）才能做，零股只能用現股。` : `${r.bind}不夠買一股，這檔先不要買。`);
  const act = short ? '賣出' : '買進', out = short ? '回補' : '賣';
  const add = () => {
    if (!r.n) return setMsg(r.bad || '額度是 0 股，沒有加入。');
    if (!why.trim()) return setMsg(`先寫下為什麼${short ? '放空' : '買'}，再加入。`);
    const b = quote('0050');
    put(o => ({ logs: [{ id: String(Date.now()), code: a.code, n: r.n, cost: P, stop, fx: rate, why: why.trim(), date: today(), bench: b ? b.close : null, ...(kind ? { kind, r: R } : {}) }, ...o.logs], px: q ? o.px : { ...o.px, [a.code]: P } }));
    setWhy(''); setMsg(`已加入 ${a.name}${kind ? core.KIND[kind] : ''} ${f0(r.n)} 股。這裡只是記錄，下單還是要到券商。`);
  };
  return html`<div class="cols"><section class="half stack">
    <div><b>哪一檔</b><div style="font-size:24px;line-height:1.4"><b>${a.name}</b> <small>${a.code}</small></div><small>${clsOf(a)}。要換一檔，用最上面的搜尋。</small>${q && (q.p || q.w && q.w.k === 1 || q.flag) && html`<p><span class="tag">${q.p ? `處置到 ${md(q.p.t)}` : q.w && q.w.k === 1 ? '再一次注意就可能處置' : q.flag + '股'}</span></p>`}</div>
    ${can && html`<div><${Kinds} on=${kind} pick=${v => { setKind(v); setK('p10'); setMsg(''); }} />
      ${kind && html`<div class="two" style="margin-top:12px"><label class="f"><span>${kind === 'm' ? '融資成數' : '保證金成數'}（%）</span><input id="rr" type="number" inputmode="decimal" min="1" step="any" value=${rs[kind]} onInput=${e => setRs({ ...rs, [kind]: e.target.value })} /></label></div><${RuleNote} />`}
      ${kind && q && q.cr === 0 && html`<p class="warn" style="margin:10px 0 0">這檔目前不在可以融資融券的名單裡。</p>`}${kind === 'm' && q && q.adj && html`<p class="warn" style="margin:10px 0 0">這檔的融資成數被調降過，請先問券商能借幾成。</p>`}
      ${short && html`<p class="warn" style="margin:10px 0 0">目前禁止在平盤以下放空，賣出價不能低於前一天收盤${now ? `（${fp(lq ? lq.ref : now)}）` : ''}。${q && q.st ? `而且 ${md(q.st[0])} 到 ${md(q.st[1])} 停止融券。` : ''}股價可以一直漲，所以融券的虧損沒有上限。</p>`}</div>`}
    <label class="f"><span>${act}價格（${a.us ? '美元' : '元'}）</span>${lq ? html`<small>先帶入 ${live.hm(lq.t)} 的成交價。${String(lq.p) !== px ? html`現在是 ${fp(lq.p)}。` : ''}</small>` : stale(a) && html`<small class="oc">先帶入的是 ${stale(a)} 的舊價格，請改成現價。</small>`}<input id="px" type="number" inputmode="decimal" min="0" step="any" value=${px} onInput=${e => { setPx(e.target.value); setMsg(''); }} /></label>
    ${a.us && html`<label class="f"><span>1 美元換多少台幣</span><input id="fx" type="number" inputmode="decimal" min="0" step="any" value=${x.fx} onChange=${e => { const n = parseFloat(e.target.value); put({ fx: n > 0 ? n : null }); }} /><small>${mkt.fx ? `${md(mkt.fx.date)} 的匯率是 ${mkt.fx.usd}。清空就會用每天更新的匯率。` : ''}</small></label>`}
    <div><div class="line"><label for="risk"><b>這一筆最多賠多少</b></label><b>${f0(st.risk)} 元</b></div><input id="risk" type="range" min="1000" max=${Math.max(30000, Math.round(st.capital / 10000) * 1000)} step="1000" value=${st.risk} onInput=${e => put({ risk: +e.target.value })} /><small>約是本金的 ${p1(st.risk / st.capital)}</small></div>
    <div><b>${short ? '漲' : '跌'}到哪裡就${out}</b><div class="two pick" role="group" aria-label=${out + '價'} style="margin-top:6px">${Object.entries(S).map(([i, [t, v]]) => html`<button type="button" aria-pressed=${String(key === i)} onClick=${() => { setK(i); setMsg(''); }}><span>${t}</span><b>${P || i === 'ma' || i === 'low' ? money(a, v) : '先輸入價格'}</b></button>`)}</div>
      <label class="f" style="margin-top:10px"><span style="font-weight:400">或自己填</span><input id="own" type="number" inputmode="decimal" min="0" step="any" value=${own} onFocus=${() => setK('own')} onInput=${e => { setOwn(e.target.value); setK('own'); setMsg(''); }} /></label></div>
    <label class="f"><span>為什麼${short ? '放空' : '買'}</span><input id="why" type="text" maxlength="200" value=${why} placeholder="例如：營收連三個月成長" onInput=${e => { setWhy(e.target.value); setMsg(''); }} /></label>
  </section>
  <section class="half wash"><div>最多${short ? '放空' : '買'}</div><div class="big">${f0(r.n)}<span>股</span></div><p style="margin:6px 0 20px">${note}</p>
    ${r.caps.map(([t, v]) => html`<div class="meter"><span class="line" style="height:auto;background:none"><span>${t}</span><b>${f0(v)} 股</b></span><div><i style=${`width:${v / mx * 100}%;background:${t === r.bind ? 'var(--ink)' : 'var(--dot2)'}`}></i></div></div>`)}
    <div class="two" style="margin:14px 0 20px"><div><small>${kind === 'm' ? '自備款' : short ? '保證金' : '要花（台幣）'}</small><br /><b style="font-size:22px">${f0(r.cost || 0)} 元</b></div><div><small>照計畫${out}會賠（台幣）</small><br /><b style="font-size:22px">${f0(r.loss || 0)} 元</b></div>
      ${kind && !r.bad && html`<div><small>${kind === 'm' ? '向券商借' : '放空的市值'}</small><br /><b style="font-size:22px">${f0(kind === 'm' ? r.whole * R : r.whole)} 元</b></div><div><small>${kind === 'm' ? '跌' : '漲'}到這裡會追繳</small><br /><b style="font-size:22px">${fp(r.call)} 元</b></div>`}</div>
    ${kind && !r.bad && r.early && html`<p class="warn">還沒到你設的${out}價，就會先被追繳。請把${out}價設得近一點，或改用現股。</p>`}
    <button type="button" class="btn wide" onClick=${add}>記成持股</button><p class="msg" role="status" style="margin-top:10px">${msg}</p>
    <small>沒算手續費和稅${kind === 'm' ? '，也沒算融資利息' : ''}。${kind ? '追繳價是只看這一筆算的，券商看的是整個信用帳戶。' : ''}${short ? '台股連續漲停可能買不回來' : '台股連續跌停可能賣不掉'}${a.us ? '，美股開盤可能直接跳過你的賣出價' : ''}，實際虧損會更多。</small></section></div>`;
}

/* 期貨 */
const SAY = { ok: '安全', low: '還不用補', call: '要補保證金', cut: '強制平倉', debt: '賠光，還倒欠', none: '' };
const week = s => '日一二三四五六'[new Date(s + 'T00:00:00Z').getUTCDay()];
const futPrice = f => { const s = spec[f.k], m = s && s.months.find(v => v[0] === f.m); return m ? m[1] : null; };
const mon = m => `${+m.slice(4)} 月`;
const futAcct = st => fut.account(st.futs, spec, st.futCash || 0, futPrice);
const unitOf = s => s.idx ? '點' : '元';

/** 今日頁旁邊：期貨帳戶低於保證金、快結算 */
function FutNote({ x }) {
  const l = x.st.futs.filter(f => !f.exit), c = futAcct(x.st), due = [...new Set(l.map(f => f.m))].map(m => [m, fut.settle(m, off)]).filter(([, d]) => fut.left(today(), d, off).open <= 3);
  return html`${['call', 'cut', 'debt'].includes(c.state) && html`<a class="row" href="#myfut"><b class="oc">期貨帳戶${SAY[c.state]}</b><br />權益數 ${f0(c.equity)} 元，${c.add ? `要補 ${f0(c.add)} 元。` : ''}請馬上和期貨商確認。</a>`}
    ${due.map(([m, d]) => html`<a class="row" href="#myfut"><b class="oc">${mon(m)}期貨${d < today() ? '已經結算' : d === today() ? '今天結算' : `再 ${fut.left(today(), d, off).open} 個交易日結算`}</b><br />${d < today() ? '請把結果記成平倉。' : `${md(d)} 13:30 停止交易，要平倉或轉倉請在這之前。`}</a>`)}`;
}

function Fut(x) {
  if (!spec.TMF) return ['期貨', '這次沒有讀到期交所的資料。', html`<p class="warn">沒有保證金資料就不能試算，請稍後重新整理。</p>`];
  return ['期貨', '', html`<${FutBody} key=${x.k || ''} x=${x} />`];
}
function FutBody({ x }) {
  const { st, put } = x, now = today(), near = fut.coming(now, off, 3), [ym0, due] = near[0], gone = fut.left(now, due, off);
  const open = st.futs.filter(f => !f.exit), mine = futAcct(st), [k, setK] = useState(x.k || 'TMF'), s = spec[k], pick = s.months.filter(m => fut.settle(m[0], off) >= now);
  const [d, setD] = useState(1), [n, setN] = useState('1'), [m, setM] = useState(null), month = pick.find(v => v[0] === m) || pick[0] || s.months[0];
  const [e0, setE] = useState(''), E = e0 === '' ? month[1] : parseFloat(e0) || 0, N = Math.max(0, Math.floor(+n || 0));
  const base = E && N ? fut.initial(s, E, N) : 0, safe = E && N ? fut.cushion({ s, d, n: N, e: E, cash: 0 }) : 0, [cash0, setCash] = useState(''), cash = cash0 === '' ? base : cash0 === 'safe' ? safe : parseFloat(cash0) || 0;
  const xx = { s, d, n: N, e: E, cash }, ok = E > 0 && N > 0, L = ok ? fut.levels(xx) : null, step = s.idx ? 1 : E >= 1000 ? 5 : E >= 500 ? 1 : E >= 100 ? .5 : .1, snap = v => Math.round(v / step) * step;
  const [at, setAt] = useState(null), P = ok ? at == null ? snap(L.call - d * step) : at : 0, now1 = ok ? fut.at(xx, P) : null, un = unitOf(s), word = d > 0 ? '跌' : '漲';
  const reset = f => v => { f(v); setAt(null); }, dist = p => Math.abs(p - E), far = p => `${word} ${s.idx ? f0(dist(p)) : fp(+dist(p).toFixed(2))} ${un}`;
  const poor = cash < base - 1, stopHit = ok ? fut.at(xx, L.stop) : null, lots = `${N} 口${s.name.replace('期貨', '')}`, chg = (futs.chg || {})[k];
  // 錢放得夠多時，先碰到停板才碰到追繳，照實寫「一天內不會」
  const steps = ok ? [['call', '收到追繳', L.call], ['cut', '強制平倉', L.cut], ['zero', '保證金賠光', L.zero], ['stop', `一根${word}停`, L.stop]].sort((a, b) => dist(a[2]) - dist(b[2])) : [];
  const color = { call: 'var(--hatch)', cut: 'linear-gradient(90deg,currentColor 50%,transparent 50%)', zero: 'currentColor', stop: 'none' };
  return html`<div class="head"><h1>${ok ? poor ? `${f0(cash)} 元不夠開 ${lots}` : `${lots}${d > 0 ? '做多' : '做空'}，${far(L.call)}就要補錢` : '期貨'}</h1>
      <p>期貨只要放一小筆保證金，賺賠卻是照整份契約算。賠的錢可能比你放進去的還多。</p></div>
    <div class=${'due' + (gone.open <= 3 ? ' soon' : '')}><div><div>台指期 ${mon(ym0)}結算日</div><div class="n">${md(due)}<span>星期${week(due)}</span></div></div>
      <div><div>${gone.days ? '還剩' : ''}</div><div class="n">${gone.days ? html`${gone.days}<span>天，其中 ${gone.open} 個交易日</span>` : '就是今天'}</div></div>
      <div><small>到期契約當天 13:30 停止交易，沒有夜盤。<br />再下一次是 ${md(near[1][1])}（${week(near[1][1])}）、${md(near[2][1])}（${week(near[2][1])}）。</small></div></div>
    ${chg && html`<p class="warn">${s.name}的原始保證金在 ${md(chg[0])} 從 ${s.idx ? f0(chg[1]) + ' 元' : chg[1] + '%'} 改成 ${s.idx ? f0(chg[2]) + ' 元' : chg[2] + '%'}。已經有部位的人也適用新的標準。</p>`}
    ${open.length > 0 && html`<a class=${'state-box mini ' + mine.state} href="#myfut"><span>我的期貨帳戶 <b>${SAY[mine.state]}</b>${mine.add ? `，要補 ${f0(Math.ceil(mine.add))} 元` : ''}</span><span>風險指標 <b>${p0(Math.max(0, mine.risk || 0))}</b></span></a>`}

    <div class="cols"><section class="half stack">
      <h2 style="margin:0">先算清楚再下單</h2>
      <div><${Chips} label="契約" on=${s.idx ? k : 'stk'} pick=${v => { setK(v === 'stk' ? 'CDF' : v); setM(null); setE(''); setCash(''); setAt(null); }} items=${[['TMF', '微台'], ['MTX', '小台'], ['TX', '大台'], ['stk', '個股期貨']]} />
        ${!s.idx && html`<label class="f" style="margin-top:12px"><span>哪一檔</span><select id="fk" value=${k} onChange=${e => { setK(e.target.value); setM(null); setE(''); setCash(''); setAt(null); }}>${Object.values(spec).filter(v => !v.idx).sort((a, b) => a.code.localeCompare(b.code) || b.unit - a.unit).map(v => html`<option value=${v.k}>${v.code} ${v.name}，一口 ${f0(v.unit)} 股</option>`)}</select></label>`}
        <p class="s" style="margin-top:10px">${s.idx ? `${s.full}，1 點 ${s.unit} 元。` : `一口 ${f0(s.unit)} 股，股價動 1 元就是 ${f0(s.unit)} 元。`}現在一口要放原始保證金 <b>${f0(fut.initial(s, E || month[1], 1))}</b> 元，低於維持保證金 <b>${f0(fut.keep(s, E || month[1], 1))}</b> 元就要補。</p></div>
      <div><${Chips} label="方向" on=${d} pick=${reset(setD)} items=${[[1, '做多，看漲'], [-1, '做空，看跌']]} /></div>
      <div class="two"><label class="f"><span>幾口</span><input id="fn" type="number" inputmode="numeric" min="1" step="1" value=${n} onInput=${e => reset(setN)(e.target.value)} /></label>
        <label class="f"><span>月份</span><select id="fm" value=${month[0]} onChange=${e => { setM(e.target.value); setE(''); setAt(null); }}>${pick.map(v => html`<option value=${v[0]}>${v[0].slice(0, 4)} 年 ${mon(v[0])}</option>`)}</select></label></div>
      <label class="f"><span>${d > 0 ? '買進' : '賣出'}價格（${un}）</span><input id="fe" type="number" inputmode="decimal" min="0" step="any" value=${e0 === '' ? month[1] : e0} onInput=${e => reset(setE)(e.target.value)} /><small>先帶入 ${md(futs.date)} 的結算價。</small></label>
      <div><label class="f"><span>你要放多少錢（元）</span><input id="fc" type="number" inputmode="numeric" min="0" step="any" value=${cash0 === 'safe' || cash0 === '' ? Math.ceil(cash) : cash0} onInput=${e => reset(setCash)(e.target.value)} /></label>
        <div class="two pick" style="margin-top:8px"><button type="button" aria-pressed=${String(cash0 === '')} onClick=${() => reset(setCash)('')}><span>最低門檻</span><b>${f0(base)}</b></button><button type="button" aria-pressed=${String(cash0 === 'safe')} onClick=${() => reset(setCash)('safe')}><span>撐得過一根${word}停</span><b>${f0(Math.ceil(safe))}</b></button></div></div>
    </section>
    <section class="half">${ok && html`<div class=${'state-box ' + now1.state}>
      <div class="line"><b>${s.idx ? '指數' : '股價'}${P === E ? '不動' : (P - E) * d < 0 ? word : d > 0 ? '漲' : '跌'}到</b><b>${SAY[now1.state]}</b></div>
      <div class="big">${s.idx ? f0(P) : fp(+P.toFixed(2))}</div>
      <input id="fp" type="range" aria-label="拖動看不同價格" min=${snap(E * .85)} max=${snap(E * 1.15)} step=${step} value=${P} onInput=${e => setAt(+e.target.value)} />
      <div class="two" style="margin:14px 0"><div><small>${now1.pl < 0 ? '賠' : '賺'}</small><br /><b class=${tone(now1.pl)} style="font-size:25px">${f0(Math.abs(now1.pl))} 元</b></div><div><small>${now1.equity < 0 ? '倒欠' : '帳戶剩下'}</small><br /><b style="font-size:25px">${f0(Math.abs(now1.equity))} 元</b></div>
        <div><small>要補多少</small><br /><b style="font-size:25px">${now1.add ? f0(Math.ceil(now1.add)) + ' 元' : '不用補'}</b></div><div><small>風險指標</small><br /><b style="font-size:25px">${p0(Math.max(0, now1.risk))}</b></div></div>
      <div class="gauge" aria-hidden="true"><i style=${`width:${Math.max(0, Math.min(100, now1.risk / 1.25 * 100))}%`}></i><u style=${`left:${25 / 1.25}%`}></u><u style=${`left:${now1.mm / now1.im / 1.25 * 100}%`}></u><u class="dash" style="left:80%"></u></div>
      <p>${{ ok: '帳戶裡的錢高於原始保證金，不用補。', low: '低於原始保證金，但還在維持保證金之上。還不用補，但不能再開新的部位。',
        call: html`低於維持保證金。要補到<b>原始保證金</b>，不是補到維持就好。盤中會收到高風險通知；收盤後還是不夠，隔一個交易日中午 12 點前要補足，不然會被平倉到夠為止。`,
        cut: '風險指標低於 25%。日盤會把你全部的部位強制平倉，不會等你補錢。有些期貨商的標準比 25% 更嚴。',
        debt: '保證金已經賠光，還欠期貨商錢。接到通知後三個營業日內要補足，不然會算違約。' }[now1.state]}</p></div>`}</section></div>

    ${ok && html`<div class="ladder">${steps.map(([key, t, p]) => { const q = fut.at(xx, p), out = p <= 0 || dist(p) > E * fut.LIMIT + 1e-6; return html`<button type="button" onClick=${() => setAt(key === 'call' || key === 'cut' ? snap(p - d * step) : p)}><span class="t" style=${`--c:${color[key]}`}>${t}</span><b>${p <= 0 ? '不會發生' : s.idx ? f0(p) : fp(+p.toFixed(2))}</b><small>${p <= 0 ? '' : `${far(p)}，${p1(dist(p) / E)}`}</small><div>${key === 'call' ? poor ? `開倉就差 ${f0(Math.ceil(base - cash))} 元` : `要補 ${f0(Math.ceil(q.im - q.equity))} 元` : key === 'stop' ? q.equity < 0 ? html`<span class="oc">倒欠 ${f0(-q.equity)} 元</span>` : q.add ? `要補 ${f0(Math.ceil(q.add))} 元` : '不用補' : key === 'cut' ? `賠 ${f0(-q.pl)} 元` : `賠 ${f0(-q.pl)} 元`}</div>${out && key !== 'stop' && p > 0 ? html`<small>超過一天的漲跌幅</small>` : ''}</button>`; })}</div>
    <p class="s" style="margin-top:12px">點上面任一格，看那個價格的狀況。沒算手續費。強制平倉是用市價，成交價可能比這裡更差。${s.idx ? '' : '個股期貨的保證金會跟著股價變，這裡已經算進去。'}</p>
    <div class="cols" style="margin-top:34px"><section class="half"><h2>下單前檢查</h2><ul class="checks">
        <li class=${stopHit.equity < 0 ? 'no' : ''}>${stopHit.equity < 0 ? `一根${word}停會賠 ${f0(-stopHit.pl)} 元，比你放的錢還多。` : `一根${word}停會賠 ${f0(-stopHit.pl)} 元，在你放的錢以內。`}</li>
        <li class=${cash < safe - 1 ? 'no' : ''}>${cash < safe - 1 ? `想撐過一根${word}停不被追繳，要放 ${f0(Math.ceil(safe))} 元，還差 ${f0(Math.ceil(safe - cash))} 元。` : `放的錢撐得過一根${word}停，不會被追繳。`}</li>
        <li class=${E * s.unit * N / cash > 5 ? 'no' : ''}>你在用 ${f0(cash)} 元操作 ${f0(E * s.unit * N)} 元的契約，槓桿 ${cash ? (E * s.unit * N / cash).toFixed(1) : 0} 倍。${word} 1% 就賠 ${f0(E * s.unit * N * .01)} 元。</li>
        <li class=${fut.left(now, fut.settle(month[0], off), off).open <= 3 ? 'no' : ''}>這個月份 ${md(fut.settle(month[0], off))} 結算，還有 ${fut.left(now, fut.settle(month[0], off), off).open} 個交易日。</li>
      </ul></section><${FutAdd} x=${x} s=${s} d=${d} n=${N} e=${E} m=${month[0]} cash=${cash} L=${L} step=${step} key=${k + d} /></div>`}

    <section style="margin-top:46px"><h2>新倉、平倉，做空和回補</h2><p style="max-width:46em;margin-bottom:16px">期貨不是買了股票放著，是先開一份契約，之後再反方向做一次把它關掉。開叫新倉，關叫平倉。</p>
      <div class="moves"><div><h3>看漲，做多</h3><p>先<b>買進新倉</b>，之後<b>賣出平倉</b>。<br />38,000 買、38,300 賣，微台一口賺 300 點，也就是 3,000 元。</p></div>
        <div><h3>看跌，做空</h3><p>先<b>賣出新倉</b>，之後<b>買進平倉</b>，這就是回補。<br />38,000 賣、37,700 買回，一樣賺 3,000 元。漲上去就是賠，而且漲沒有上限。</p></div>
        <div><h3>口數和月份要一樣</h3><p>1 月的契約只能用 1 月的來平。月份選錯，不會把原本的關掉，反而多開一份新的，兩份都要保證金。</p></div>
        <div><h3>想抱過結算，要轉倉</h3><p>先平掉快到期的，再開下個月的。兩個月份的價格不同，差價和兩次手續費都是你的成本。</p></div></div></section>

    <section style="margin-top:46px"><h2>一定要知道的安全規則</h2><div class="rules">
      <div><h3>補錢要補到原始保證金</h3><p>不是補到剛好過維持保證金。所以一被追繳，要拿出來的錢比你以為的多。</p></div>
      <div><h3>夜盤不會幫你停損</h3><p>台指期夜盤從下午 3 點到隔天 5 點，這段時間不會強制平倉，也不一定會通知。隔天早上 8:45 一開盤，不夠就可能直接被砍。</p></div>
      <div><h3>停損單不保證成交在那個價</h3><p>行情跳空時，會成交在更差的價格。開盤和重大消息前後最常發生。</p></div>
      <div><h3>保證金會調高</h3><p>波動變大時期交所會調高，你什麼都沒做，也可能突然要補錢。這裡每天更新，有調整會提醒。</p></div>
      <div><h3>賠錢不要加碼攤平</h3><p>口數變多，保證金也變多，離追繳反而更近。先想好賠到哪裡就走。</p></div>
      <div><h3>結算不等於收盤價</h3><p>台指期用當天最後 30 分鐘的指數平均來結算，個股期貨是最後 60 分鐘。沒平倉的會自動用這個價格現金結清。</p></div>
      <div><h3>只用賠得起的錢</h3><p>生活費、學費、借來的錢都不要拿來做期貨。賠到帳戶變負數，欠的錢還是要還。</p></div>
      <div><h3>新手先用微台</h3><p>同樣跌 100 點，微台賠 1,000 元，小台 5,000 元，大台 20,000 元。</p></div></div>
      <p class="s" style="margin-top:22px">保證金和結算價是期交所 ${md(futs.date)} 的公告，規則查證到 12/25。期貨商可以訂得比期交所嚴，實際請看你的開戶契約。</p></section>`;
}

/** 記一筆期貨新倉。要先寫停損和理由。 */
function FutAdd({ x, s, d, n, e, m, cash, L, step }) {
  const { st, put } = x, [stop, setStop] = useState(''), [why, setWhy] = useState(''), [msg, setMsg] = useState(''), S = parseFloat(stop) || 0, un = unitOf(s), first = !st.futs.some(f => !f.exit);
  const good = S > 0 && (e - S) * d > 0, lose = good ? (e - S) * d * s.unit * n : 0;
  const back = st.futs.find(f => !f.exit && f.k === s.k && f.m === m && f.d === -d);
  const add = () => { if (back) return setMsg(`你已經有${back.d > 0 ? '做多' : '做空'} ${back.n} 口。同一個月份反向做就是平倉，請到「我的」的期貨按「平倉」。`); if (!good) return setMsg(d > 0 ? '停損要比買進價低。' : '停損要比賣出價高。'); if (!why.trim()) return setMsg('先寫下為什麼做，再加入。');
    put(o => ({ futs: [{ id: String(Date.now()), k: s.k, m, d, n, e, stop: S, why: why.trim(), date: today() }, ...o.futs], futCash: first ? Math.ceil(cash) : o.futCash })); setStop(''); setWhy(''); setMsg(`已記下 ${n} 口${s.name}。部位放在「我的」的期貨，下單還是要到期貨商。`); };
  return html`<section class="half wash"><h2>記成部位</h2><div class="stack" style="gap:16px">
    <label class="f"><span>停損，${d > 0 ? '跌' : '漲'}到哪裡就平倉（${un}）</span><input id="fs" type="number" inputmode="decimal" min="0" step="any" value=${stop} onInput=${v => { setStop(v.target.value); setMsg(''); }} />${good && html`<small class=${(S - L.call) * d < 0 || lose > cash ? 'oc' : ''}>到這裡賠 ${f0(lose)} 元${(S - L.call) * d < 0 ? '，但在那之前就會先被追繳' : ''}。</small>`}</label>
    <label class="f"><span>為什麼做這筆</span><input id="fw" type="text" maxlength="200" value=${why} onInput=${v => { setWhy(v.target.value); setMsg(''); }} /></label>
    <button type="button" class="btn wide" onClick=${add}>記成${d > 0 ? '買進' : '賣出'}新倉</button><p class="msg" role="status">${msg}</p></div></section>`;
}

function MyFut(x) {
  const open = x.st.futs.filter(f => !f.exit), c = futAcct(x.st);
  return [!open.length ? '還沒有期貨部位' : c.add ? `期貨帳戶要補 ${f0(Math.ceil(c.add))} 元` : `期貨${c.pl < 0 ? '賠' : '賺'} ${f0(Math.abs(c.pl))} 元`, open.length ? `用 ${md(futs.date)} 的結算價計算，所有部位共用帳戶裡的錢。` : '先到「試算」的期貨，看清楚跌到哪裡要補錢，再記成部位。',
    html`${!open.length && html`<p style="margin-bottom:28px"><a class="btn link" href="#fut">去試算期貨</a></p>`}${(open.length > 0 || x.st.futs.length > 0) && html`<${FutHold} x=${x} open=${open} />`}`];
}
/** 我的期貨帳戶：所有部位共用一筆錢 */
function FutHold({ x, open }) {
  const { st, put } = x, c = futAcct(st), [sel, setSel] = useState(null), done = st.futs.filter(f => f.exit);
  return html`${open.length > 0 && html`<section class=${'state-box ' + c.state} style="margin-bottom:34px"><div class="cols" style="gap:18px 48px"><div style="flex:1 1 240px"><div>我的期貨帳戶，風險指標</div><div class="big">${c.risk == null ? '沒有資料' : p0(Math.max(0, c.risk))}</div><b>${SAY[c.state]}${c.add ? `，要補 ${f0(Math.ceil(c.add))} 元` : ''}</b>
      <p>${c.move != null && ['ok', 'low'].includes(c.state) ? `部位的價格再一起${c.move < 0 ? '跌' : '漲'} ${p1(Math.abs(c.move))}，就會被追繳。` : ''}</p></div>
    <div style="flex:1 1 300px"><div class="two"><div><small>帳戶剩下</small><br /><b style="font-size:23px">${f0(c.equity)} 元</b></div><div><small>還沒平倉的損益</small><br /><b class=${tone(c.pl)} style="font-size:23px">${signed(c.pl)} 元</b></div><div><small>原始保證金</small><br /><b style="font-size:23px">${f0(c.im)} 元</b></div><div><small>維持保證金</small><br /><b style="font-size:23px">${f0(c.mm)} 元</b></div></div></div></div></section>`}
    <div class="cols" style="margin-bottom:12px"><label class="f" style="flex:1 1 240px;max-width:340px"><span>帳戶裡放了多少錢（元）</span><input id="fcash" type="number" inputmode="numeric" step="any" value=${st.futCash || 0} onChange=${e => put({ futCash: parseFloat(e.target.value) || 0 })} /><small>入金或出金後改這裡。平倉的損益會自動加減。</small></label></div>
    ${open.length > 0 && html`<div class="tbl"><table><thead><tr><th scope="col">部位</th><th scope="col">進場<br />結算價</th><th scope="col">損益</th><th scope="col">停損</th><th scope="col">結算日</th><th scope="col">動作</th></tr></thead><tbody>
      ${open.map(f => { const s = spec[f.k], p = futPrice(f), pl = p && s ? f.d * (p - f.e) * s.unit * f.n : 0, due = fut.settle(f.m, off), t = fut.left(today(), due, off); return html`<tr key=${f.id}><th scope="row"><b>${s ? s.name : f.k}</b><small>${f.d > 0 ? '做多' : '做空'} ${f.n} 口，${mon(f.m)}</small></th><td>${fp(f.e)}<br />${p ? fp(p) : '沒有'}</td><td class=${tone(pl)}><b>${signed(pl)}</b></td><td class=${p && (p - f.stop) * f.d <= 0 ? 'oc' : ''}>${fp(f.stop)}</td><td class=${t.open <= 3 ? 'oc' : ''}>${md(due)}<small>${due < today() ? '已結算' : t.days ? `剩 ${t.days} 天` : '今天'}</small></td><td><button type="button" class="btn alt sm" onClick=${() => setSel(sel === f.id ? null : f.id)}>平倉</button></td></tr>`; })}</tbody></table></div>`}
    ${open.filter(f => f.id === sel && spec[f.k]).map(f => html`<${FutClose} key=${f.id} f=${f} x=${x} done=${() => setSel(null)} />`)}
    ${done.length > 0 && html`<details open=${!open.length}><summary>已經平倉 ${done.length} 筆，合計 ${signed(done.reduce((t, f) => t + f.exit.res, 0))} 元</summary>${done.map(f => html`<div class="gate line"><div><b>${spec[f.k] ? spec[f.k].name : f.k} ${f.d > 0 ? '做多' : '做空'} ${f.n} 口</b><div>${f.why}</div><small>${md(f.date)} ${fp(f.e)}，${md(f.exit.date)} 平倉 ${fp(f.exit.price)}</small></div><b class=${tone(f.exit.res)}>${signed(f.exit.res)} 元</b></div>`)}</details>`}`;
}
function FutClose({ f, x, done }) {
  const s = spec[f.k], [n, setN] = useState(String(f.n)), [p, setP] = useState(String(futPrice(f) || f.e)), [fee, setFee] = useState('0'), [sure, setSure] = useState(false), N = Math.floor(+n), P = +p, ok = N > 0 && N <= f.n && P > 0, res = ok ? Math.round(fut.close(s, f.d, N, f.e, P, +fee || 0)) : 0;
  const shut = () => { if (!ok) return; x.put(o => ({ futCash: (o.futCash || 0) + res, futs: o.futs.flatMap(g => g.id !== f.id ? [g] : [...(N < g.n ? [{ ...g, n: g.n - N }] : []), { ...g, id: N < g.n ? g.id + '-' + N + Date.now() : g.id, n: N, exit: { date: today(), price: P, res } }]) })); done(); };
  return html`<div class="wash" style="margin-top:16px"><h2>${f.d > 0 ? '賣出平倉' : '買進平倉（回補）'}</h2><div class="cols" style="gap:16px">${[['口數', n, setN, 'xn'], [`平倉價格（${unitOf(s)}）`, p, setP, 'xp'], ['手續費合計（元）', fee, setFee, 'xf']].map(([t, v, set, id]) => html`<label class="f" style="flex:1 1 150px"><span>${t}</span><input id=${id} type="number" inputmode="decimal" min="0" step="any" value=${v} onInput=${e => set(e.target.value)} /></label>`)}</div>
    <p style="margin:14px 0">${ok ? html`扣掉交易稅和手續費，${res >= 0 ? '賺' : '賠'} <b class=${tone(res)}>${f0(Math.abs(res))}</b> 元。` : '口數或價格不對。'}</p><div class="chips"><button type="button" class="btn" onClick=${shut}>記錄平倉</button><button type="button" class="btn alt" onClick=${() => { if (!sure) return setSure(true); x.put(o => ({ futs: o.futs.filter(g => g.id !== f.id) })); done(); }}>${sure ? '確定刪除，不留紀錄' : '輸入錯了，刪除這筆'}</button></div></div>`;
}

/* 持股 */
/** 一筆的帳面損益：還沒扣出場的手續費和稅，領到的現金股利算進去。沒有行情是 null */
const bookOf = (l, x) => x.price(l.code) ? x.sum.w(l) - (l.kind === 's' ? core.own(l) + core.held(l) - core.paid(l) : core.own(l)) + (l.div || 0) : null;
function Hold(x) {
  const { sum } = x, t = sum.top, over = t && t[1] > sum.cap, pl = sum.open.reduce((v, l) => v + (bookOf(l, x) || 0), 0);
  const lots = sum.open.filter(l => x.liveOf(l.code)), day = lots.reduce((s, l) => { const v = x.liveOf(l.code); return s + (v.p - v.ref) * l.n * (l.kind === 's' ? -1 : 1); }, 0), at = lots.length && lots.every(l => x.liveOf(l.code).end) ? '今天' : '今天到現在';
  return [!sum.open.length ? '還沒有持股' : sum.open.every(l => bookOf(l, x) == null) ? '持股還沒有行情' : Math.abs(pl) < 1 ? '帳面不賺不賠' : `帳面${pl > 0 ? '賺' : '賠'} ${f0(Math.abs(pl))} 元`, `${lots.length ? `${at}${lots.length < sum.open.length ? '（台股）' : ''}${Math.abs(day) < 1 ? '沒有漲跌' : `${day > 0 ? '賺' : '賠'} ${f0(Math.abs(day))} 元`}。` : ''}總資產 ${f0(sum.total)} 元，其中現金 ${f0(sum.cash)} 元。${t && !over ? `${t[0]}最多，佔 ${p1(t[1] / sum.total)}。` : ''}`, html`<${HoldBody} x=${x} />`];
}
function HoldBody({ x }) {
  const { st, put, sum } = x, [shock, setShock] = useState(30), [sel, setSel] = useState(null), [cap, setCap] = useState(String(st.capital));
  const t = sum.top, over = t && t[1] > sum.cap, seg = ['var(--ink);color:var(--bg)', 'var(--dot)', 'none;box-shadow:inset 0 0 0 2px var(--ink)'], hit = t ? sum.net[t[0]] * shock / 100 : 0, wide = Math.max(sum.total, sum.open.reduce((v, l) => v + Math.max(0, sum.w(l)), 0));
  const plan = sum.open.length ? core.planned(sum.open, l => x.price(l.code), (l, p) => core.realized(l, l.n, p, x.rate(l.code), all[l.code], x.mrate, today())) : null;
  const capIn = e => { setCap(e.target.value); const n = parseFloat(e.target.value); if (n > 0) put({ capital: n }); };
  return html`
    ${safari && st.logs.length > 0 && !(sinceSave(st) < 7 && st.saved) && html`<p class="warn">這些紀錄只在這個 Safari 裡，七天沒點開這個網站就可能被自動清掉。${st.saved ? `上次備份是 ${md(st.saved)}。` : ''}<a href="#log">先備份</a>，或把網站加到主畫面。</p>`}
    ${over && html`<p class="warn">${t[0]}佔總資產 ${p1(t[1] / sum.total)}，超過你設的 ${st.limit}%。先不要再買這一類。</p>`}
    ${sum.cash < 0 && html`<p class="warn">持股用掉的錢比你設的本金多 ${f0(-sum.cash)} 元。請調高下面的本金。</p>`}
    ${sum.open.length > 0 && html`<div class="seg">${sum.open.map((l, i) => html`<div style=${`width:${Math.max(0, sum.w(l)) / wide * 100}%;background:${seg[i % 3]}`} title=${all[l.code] ? all[l.code].name : l.code}><span>${all[l.code] ? all[l.code].name : l.code}</span><b>${Math.round(sum.w(l) / sum.total * 100)}%</b></div>`)}${sum.cash > 0 && html`<div style=${`width:${sum.cash / sum.total * 100}%;background:var(--pan2)`}><span>現金</span><b>${Math.round(sum.cash / sum.total * 100)}%</b></div>`}</div>`}
    <${Pulse} x=${x} always />
    ${sum.open.length > 0 && html`<div class="tbl"><table><thead><tr><th scope="col">股票</th><th scope="col">成本<br />${sum.open.some(l => x.liveOf(l.code)) ? '現價' : '收盤'}</th><th scope="col">帳面損益</th><th scope="col">出場價</th><th scope="col">動作</th></tr></thead><tbody>
      ${sum.open.map(l => { const a = all[l.code], p = x.price(l.code), mine = core.own(l), pl = bookOf(l, x) || 0, call = core.callPrice(l, x.line); return html`<tr key=${l.id}><th scope="row"><a href=${`#stock/${l.code}`} style="color:inherit"><b>${a ? a.name : l.code}</b></a><small>${l.kind ? core.KIND[l.kind] + ' ' : ''}${f0(l.n)} 股</small>${exNote(l)}</th><td>${money(a, l.cost)}<br />${p ? money(a, x.px(l.code)) : '沒有行情'}</td><td class=${tone(pl)}><b>${signed(pl)}</b><small class=${tone(pl)}>${pct(pl / mine * 100)}</small></td><td class=${p && hitStop(l, p) ? 'oc' : ''}>${money(a, l.stop)}${l.kind ? html`<small class=${p && (l.kind === 'm' ? p <= call : p >= call) ? 'oc' : ''}>追繳 ${fp(call)}</small>` : ''}</td><td><button type="button" class="btn alt sm" aria-expanded=${String(sel === l.id)} onClick=${() => setSel(sel === l.id ? null : l.id)}>管理</button></td></tr>`; })}</tbody></table></div>
      ${sum.open.filter(l => l.id === sel).map(l => html`<${Manage} key=${l.id} l=${l} x=${x} done=${() => setSel(null)} />`)}`}
    <${AddOld} x=${x} />
    <div class="pair">${x.vs.n > 0 && html`<section><h2>${gapOf(x.vs)}</h2><div class="tiles">${[['你的每一筆', x.vs.mine, x.vs.open === x.vs.n ? '都還抱著' : `${x.vs.n} 筆，賣掉的也算`], ['同一天改買 0050', x.vs.base, '同樣的錢']].map(([t, v, s]) => html`<div><small>${t}</small><b class=${tone(v)}>${signed(v)}</b><small>${s}</small></div>`)}</div><p class="s" style="margin-top:10px">兩邊都算進配息、手續費和稅。開始使用前就有的，從記進來那天開始比。<a href="#log">看每一筆</a></p></section>`}
    ${plan && plan.less + plan.hit > 0 && html`<section><h2>全部${sum.open.some(l => l.kind === 's') ? '走到出場價' : '跌到賣出價'}，會少 ${f0(plan.less)} 元</h2><p>總資產會從 ${f0(sum.total)} 元變成 ${f0(sum.total - plan.less)} 元，少 <b>${p1(plan.less / sum.total)}</b>。${sum.open.length > 1 && plan.top[1] > 0 ? `影響最大的是${all[plan.top[0].code] ? all[plan.top[0].code].name : plan.top[0].code}，佔 ${f0(plan.top[1])} 元。` : ''}${plan.end > 0 ? `和你當初花的錢比，還是賺 ${f0(plan.end)} 元。` : `和你當初花的錢比，是賠 ${f0(-plan.end)} 元。`}</p>${plan.hit > 0 && html`<p class="warn" style="margin-top:10px">有 ${plan.hit} 筆已經到賣出價了。</p>`}<p class="s" style="margin-top:8px">手續費和稅算進去了。連續跌停賣不掉、或開盤直接跌過賣出價，會賠更多。覺得撐不住，現在就少買一點。${plan.skip ? `有 ${plan.skip} 筆沒有行情，沒算進來。` : ''}</p></section>`}</div>
    ${x.acct && html`<${Acct} x=${x} />`}
    <div class="cols" style="margin-bottom:28px;gap:24px 56px">
      <label class="f" style="flex:1 1 200px"><span>投資本金（元）</span><input id="cap" type="number" inputmode="numeric" min="1" step="1000" value=${cap} onInput=${capIn} /></label>
      <div style="flex:1 1 280px"><div class="line"><label for="limit"><b>同一個題材最多佔</b></label><b>${st.limit}%</b></div><input id="limit" type="range" min="10" max="80" step="5" value=${st.limit} onInput=${e => put({ limit: +e.target.value })} /><p>${!t ? `單一題材最多 ${f0(sum.cap)} 元。` : over ? `已經超過 ${f0(t[1] - sum.cap)} 元，先不要再買${t[0]}。` : `${t[0]}還能再買 ${f0(Math.max(0, Math.min(sum.room(t[0]), sum.cash)))} 元${sum.cash < sum.room(t[0]) ? '，因為現金只剩這些' : ''}。`}</p></div>
      ${t && html`<div style="flex:1 1 280px"><div class="line"><label for="shock"><b>如果${t[0]}一起跌</b></label><b>${shock}%</b></div><input id="shock" type="range" min="5" max="50" step="5" value=${shock} onInput=${e => setShock(+e.target.value)} /><p>你會${hit < 0 ? '多' : '少'} <b>${f0(Math.abs(hit))}</b> 元，佔總資產 ${p1(Math.abs(hit) / sum.total)}</p></div>`}
    </div>
    <p class="s" style="margin-top:20px">帳面損益沒扣出場的手續費和稅，融資已經扣掉估計的利息，買進後領到的現金股利已經算進去。信用交易的百分比，是和你自己拿出來的錢比。題材上限用整筆市值計算，融資借來的部分也算。同一個題材的台股和美股會合併計算。大盤、高股息、主動式、海外、債券和平衡型 ETF，不受單一題材上限限制，其他股票以產業計算。台積電和日月光什麼題材都有，只算進半導體。</p>`;
}
/** 買進之後遇到除權息或分割，說明做了什麼換算 */
const exNote = l => [l.div ? html`<small>配息 ${signed(l.div)} 元</small>` : '', l.guess ? html`<small class="oc">${md(l.guess)} 有配股或增資，股數是估的，請按「管理」照券商的改</small>` : l.ex && l.ex[1] === 's' ? html`<small>${md(l.ex[0])} 分割或減資，已換算</small>` : ''];
function Acct({ x }) {
  const { acct, line, mrate, put } = x, c = acct, top = Math.max(3, c.ratio), at = v => Math.min(100, (v - 1) / (top - 1) * 100);
  return html`<section class=${'wash' + (c.called ? ' hot' : '')} style="margin-bottom:32px"><div class="cols" style="gap:20px 56px"><div style="flex:1 1 220px"><div>整戶維持率</div><div class="big" style="font-size:72px">${p0(c.ratio)}</div>
      <p>${c.called ? html`<b class="oc">低於追繳線。</b>照法規的公式，要補約 ${f0(c.need)} 元，通知送達後兩個營業日內補足。請馬上和券商確認。` : c.drop != null ? `融資的股票再一起跌 ${p1(c.drop)}，就會碰到追繳線。` : '融資和融券合併計算。融券的股票上漲，維持率也會往下掉。'}</p></div>
    <div style="flex:2 1 320px"><div class="gauge" aria-hidden="true"><i style=${`width:${Math.max(0, at(c.ratio))}%;background:${c.called ? 'var(--hatch)' : 'var(--ink)'}`}></i><u style=${`left:${at(line)}%`}></u>${line !== RULES.normal && html`<u class="dash" style=${`left:${at(RULES.normal)}%`}></u>`}</div>
      <p class="s">實線是現在的追繳線 ${p0(line)}${line !== RULES.normal ? `，虛線是平常的 ${p0(RULES.normal)}。${c.ratio < RULES.normal ? '一旦改回來，你馬上會被追繳。' : ''}` : '。'}</p>
      <div class="two" style="margin-top:14px"><label class="f"><span>追繳線（%）</span><input id="line" type="number" inputmode="decimal" min="100" max="166" step="any" value=${Math.round(line * 1000) / 10} onChange=${e => { const n = +e.target.value; put({ line: n >= 100 && n <= 166 ? n / 100 : null }); }} /></label><label class="f"><span>融資年利率（%）</span><input id="mrate" type="number" inputmode="decimal" min="0" max="20" step="any" value=${Math.round(mrate * 10000) / 100} onChange=${e => { const n = parseFloat(e.target.value); put({ mrate: n >= 0 && n <= 20 ? n / 100 : null }); }} /></label></div></div></div>
    <div style="margin-top:14px"><${RuleNote} /></div></section>`;
}
function Manage({ l, x, done }) {
  const a = all[l.code], short = l.kind === 's', word = short ? '回補' : '賣出', [n, setN] = useState(String(l.n)), [p, setP] = useState(String(x.px(l.code) || l.cost)), [s, setS] = useState(String(l.stop)), [sure, setSure] = useState(false), [msg, setMsg] = useState('');
  const N = Math.floor(+n), P = +p, ok = N > 0 && N <= l.n && P > 0, fx = x.rate(l.code), res = ok ? core.realized(l, N, P, fx, a, x.mrate, today()) : 0;
  const now = o => o.logs.map(q => q.id === l.id ? l : q), day = newest[a && a.us ? 'us' : 'tw']; // 存回去的是已經換算過分割和配息的
  const [fix, setFix] = useState(false), [m, setM] = useState(String(l.n)), [c, setC] = useState(String(Math.round(l.cost * 1e4) / 1e4));
  const go1 = () => { if (!ok) return setMsg(`股數要在 1 到 ${f0(l.n)} 之間，價格要大於 0。`); const b = quote('0050'); x.put(o => ({ logs: core.sell(now(o), l.id, N, { date: today(), price: P, fx, res, bench: b ? b.close : null }) })); done(); };
  return html`<section class="wash" style="margin-top:16px;width:100%"><h2>${a ? a.name : l.code}${l.kind ? ' ' + core.KIND[l.kind] : ''}</h2>
    ${l.kind && html`<p style="margin-bottom:16px">${l.kind === 'm' ? `借了 ${f0(core.loan(l))} 元，自備款 ${f0(core.own(l))} 元，到今天的利息約 ${f0(core.interest(l, x.mrate, today()))} 元。` : `保證金 ${f0(core.own(l))} 元，賣出的價款 ${f0(core.held(l))} 元押在券商。`}這一筆的維持率約 ${p0(core.ratioOf(l, x.sum.val(l)))}。</p>`}
    <div class="cols" style="gap:24px 48px">
    <div class="half stack"><div class="two"><label class="f"><span>${word}幾股</span><input id="sn" type="number" inputmode="numeric" min="1" max=${l.n} value=${n} onInput=${e => setN(e.target.value)} /></label><label class="f"><span>${word}價格</span><input id="sp" type="number" inputmode="decimal" min="0" step="any" value=${p} onInput=${e => setP(e.target.value)} /></label></div>
      <p>${ok ? html`扣掉估計的手續費和稅${l.kind === 'm' ? '、利息' : ''}，${res >= 0 ? '賺' : '賠'} <b class=${tone(res)}>${f0(Math.abs(res))}</b> 元` : ' '}</p><button type="button" class="btn" onClick=${go1}>記錄${word}</button><p class="msg" role="status">${msg}</p></div>
    <div class="half stack"><label class="f"><span>改${word}價</span><input id="ss" type="number" inputmode="decimal" min="0" step="any" value=${s} onInput=${e => setS(e.target.value)} /></label>
      <button type="button" class="btn alt" onClick=${() => { if (+s > 0) { x.put(o => ({ logs: o.logs.map(q => q.id === l.id ? { ...l, stop: +s } : q) })); done(); } }}>儲存${word}價</button>
      ${fix ? html`<div class="two"><label class="f"><span>股數改成</span><input type="number" inputmode="numeric" min="1" value=${m} onInput=${e => setM(e.target.value)} /></label><label class="f"><span>平均${short ? '賣出價' : '成本'}改成</span><input type="number" inputmode="decimal" min="0" step="any" value=${c} onInput=${e => setC(e.target.value)} /></label></div>
        <button type="button" class="btn alt" onClick=${() => { const n2 = Math.floor(+m), c2 = +c; if (!(n2 > 0) || !(c2 > 0)) return setMsg('股數和成本要大於 0。'); x.put(o => ({ logs: o.logs.map(q => q.id === l.id ? x.stamp({ ...l, n: n2, cost: c2, asof: day, guess: '', from: null }) : q) })); done(); }}>儲存股數和成本</button>` : html`<button type="button" class="btn alt" onClick=${() => setFix(true)}>改股數和成本</button>`}
      <button type="button" class="btn alt" onClick=${() => { if (!sure) return setSure(true); x.put(o => ({ logs: o.logs.filter(q => q.id !== l.id) })); done(); }}>${sure ? '確定刪除，不留紀錄' : '輸入錯了，刪除這筆'}</button></div></div></section>`;
}
function AddOld({ x }) {
  const blank = { q: '', n: '', cost: '', stop: '', why: '', date: '', r: '' };
  const [on, setOn] = useState(false), [f, setF] = useState(blank), [kind, setKind] = useState(''), [msg, setMsg] = useState('');
  const hit = core.search(all, f.q, 1)[0], a = hit && (hit.code === f.q.trim().toUpperCase() || hit.name === f.q.trim()) ? hit : null, up = k => e => { setF({ ...f, [k]: e.target.value }); setMsg(''); }, short = kind === 's';
  const pick = v => { setKind(v); setF({ ...f, r: v ? String((v === 'm' ? RULES.margin : RULES.short) * 100) : '' }); setMsg(''); };
  const save = e => { e.preventDefault(); const n = Math.floor(+f.n), cost = +f.cost, stop = +f.stop, r = +f.r / 100;
    if (!a) return setMsg('找不到這個代號。'); if (!(n > 0) || !(cost > 0)) return setMsg('股數和成本要大於 0。'); if (!(stop > 0)) return setMsg(short ? '請填漲到哪裡就回補。' : '請填跌到哪裡就賣。');
    if (kind && a.us) return setMsg('融資融券只能記台股。'); if (kind === 'm' && !(r > 0 && r <= .6)) return setMsg('融資成數要在 0 到 60% 之間。'); if (short && !(r >= .9 && r <= 3)) return setMsg('融券保證金成數最少 90%。');
    if (kind && !f.date) return setMsg(`請填${short ? '賣出' : '買進'}日期，用來算利息。`); if (f.date > today()) return setMsg('日期不能是未來。');
    x.put(o => ({ logs: [x.stamp({ id: String(Date.now()), code: a.code, n, cost, stop, fx: x.rate(a.code), why: f.why.trim() || '開始使用前就有', date: f.date || today(), asof: newest[a.us ? 'us' : 'tw'], bench: null, ...(kind ? { kind, r } : {}) }), ...o.logs] }));
    setF({ ...blank, r: f.r }); setMsg(`已加入 ${a.name}${kind ? core.KIND[kind] : ''}。`); };
  if (!on) return html`<button type="button" class="btn alt" style="margin-top:24px" onClick=${() => setOn(true)}>加入我已經有的股票</button>`;
  const rows = [['q', '代號', 'text'], ['n', '股數', 'number'], ['cost', short ? '平均賣出價' : '平均成本', 'number'], ['stop', short ? '漲到多少就回補' : '跌到多少就賣', 'number'], ...(kind ? [['r', kind === 'm' ? '融資成數（%）' : '保證金成數（%）', 'number'], ['date', short ? '賣出日期' : '買進日期', 'date']] : []), ['why', short ? '當初為什麼放空' : '當初為什麼買', 'text']];
  return html`<form class="wash" style="margin-top:24px" onSubmit=${save}><h2>加入我已經有的股票</h2><div style="margin-bottom:16px"><${Kinds} on=${kind} pick=${pick} /></div><div class="cols" style="gap:16px">
    ${rows.map(([k, t, ty]) => html`<label key=${k} class="f" style="flex:1 1 150px"><span>${t}</span><input id=${'old-' + k} type=${ty} step=${ty === 'number' ? 'any' : null} min=${ty === 'number' ? '0' : null} value=${f[k]} onInput=${up(k)} />${k === 'q' && a && html`<small>${a.name}</small>`}</label>`)}</div>
    <button class="btn" style="margin-top:16px">加入</button><p class="msg" role="status" style="margin-top:8px">${msg}</p><small>${kind ? '融券保證金 11/9 以前是 90%，11/9 到 11/20 是 130%，11/23 起是 150%。以前建立的請照券商對帳單填。' : `美股成本填美元，匯率用現在的 ${x.fx}。`}</small></form>`;
}

/* 紀錄 */
function Log(x) { return ['賺錢以後，先確認不是運氣', '記下每一筆的理由和結果，累積夠了再決定要不要分享。', html`<${LogBody} x=${x} />`]; }
function LogBody({ x }) {
  const { st, put } = x, [msg, setMsg] = useState(''), done = st.logs.filter(l => l.exit), v = x.vs, dd = st.bench ? st.bench.max : 0, tot = done.reduce((s, l) => s + l.exit.res, 0);
  const save = async () => { const f = new File([JSON.stringify(st, null, 1)], `invest-backup-${today()}.json`, { type: 'application/json' }), ok = t => { put({ saved: today() }); setMsg(t); };
    // 手機上用分享選單，可以存到「檔案」或傳給自己；不支援的就直接下載
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return ok('備份檔已經存好。'); } catch (e) { if (e.name === 'AbortError') return; } }
    const u = URL.createObjectURL(f), e = document.createElement('a'); e.href = u; e.download = f.name; e.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); ok('備份檔已經下載。'); };
  const read = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; try { const o = core.restore(JSON.parse(await file.text())); if (st.logs.length && !confirm(`會用備份裡的 ${o.logs.length} 筆紀錄，取代現在的 ${st.logs.length} 筆。確定嗎？`)) return; put(o); setMsg(`已還原 ${o.logs.length} 筆紀錄。`); } catch (err) { setMsg('讀不懂這個檔案，現在的紀錄沒有變。'); } };
  return html`<div class="cols"><section class="half"><h2>分享給朋友以前</h2><div class="edge">
      <div class="gate"><div class="line"><b>做完至少 30 筆交易</b><b>${done.length} / 30</b></div><div class="prog"><i style=${`width:${Math.min(100, done.length / 30 * 100)}%`}></i></div></div>
      <div class="gate"><b>連還抱著的一起算，贏過 0050</b><div>${v.n ? html`${v.n} 筆${v.open === v.n ? '都還抱著' : v.open ? `，其中 ${v.open} 筆還抱著` : ''}，你${v.mine >= 0 ? '賺' : '賠'} ${f0(Math.abs(v.mine))} 元。同樣的錢、同樣的日子改買 0050，會${v.base >= 0 ? '賺' : '賠'} ${f0(Math.abs(v.base))} 元。<b>${gapOf(v)}。</b>` : '還沒有可以比的紀錄。買進後的下一個交易日開始比。'}</div></div>
      <div class="gate"><b>經歷過大盤回檔一成以上</b><div>開始使用到現在，看到的最大回檔是 ${p1(dd)}。</div></div></div>
    <p class="s" style="margin-top:14px">30 筆是最低門檻，不代表策略有效。族群大漲的時候，很多方法看起來都會賺。和 0050 比的時候，兩邊都算進配息、手續費和稅。還抱著的也要算，不然把賺的賣掉、賠的留著，看起來就會很厲害。開始使用前就有的股票，從記進來那天開始比。期貨沒有算進來。</p>
    <h2 style="margin-top:32px">備份</h2><p>${st.saved ? html`<b>上次備份是 ${md(st.saved)}。</b>` : st.logs.length ? html`<b>還沒有備份過。</b>` : ''}紀錄只在這個瀏覽器裡，清除瀏覽資料就會不見。${safari ? 'Safari 還會自動清掉七天沒點開的網站存的東西，所以記得備份，或加入主畫面。' : ''}換手機或電腦時，也用備份檔搬過去。</p><p style="margin-top:8px">想像 App 一樣打開，可以在手機瀏覽器的分享選單選「加入主畫面」，這樣紀錄也不會被自動清掉。iPhone 上，主畫面打開的和 Safari 的紀錄是分開的，記得先備份，再到主畫面打開的那一個還原。</p><div class="chips" style="margin-top:12px;gap:8px"><button type="button" class="btn" onClick=${save}>下載備份</button><button type="button" class="btn alt" onClick=${() => document.getElementById('bk').click()}>從備份還原</button></div><input id="bk" type="file" accept="application/json,.json" hidden onChange=${read} /><p class="msg" role="status" style="margin-top:8px">${msg}</p></section>
    <section class="main"><h2>每一筆當時怎麼想${done.length ? html` <small>已結束的合計 <b class=${tone(tot)}>${signed(tot)}</b> 元</small>` : ''}</h2><div class="edge">
      ${st.logs.map(l => { const a = all[l.code]; return html`<article key=${l.id} class="gate line" style="align-items:flex-start"><div style="flex:1 1 260px;overflow-wrap:anywhere"><b>${a ? a.name : l.code}${l.kind ? core.KIND[l.kind] : ''} ${f0(l.n)} 股</b><div>${l.why}</div><small>${md(l.date)} ${l.kind === 's' ? '賣' : '買'} ${money(a, l.cost)}，${l.kind === 's' ? '漲' : '跌'}到 ${money(a, l.stop)} ${l.kind === 's' ? '回補' : '賣'}${l.exit ? `。${md(l.exit.date)} ${l.kind === 's' ? '回補' : '賣'} ${money(a, l.exit.price)}` : ''}</small></div><div style="text-align:right">${l.exit ? html`<b class=${tone(l.exit.res)}>${signed(l.exit.res)} 元</b>` : html`<b>持有中</b>`}${v.each[l.id] ? html`<small style="display:block">${gapOf(v.each[l.id])}</small>` : ''}</div></article>`; })}
      ${!st.logs.length && html`<p style="padding:16px 0">還沒有紀錄。在「試算」按「記成持股」，這裡就會留下當時的理由。</p>`}</div></section></div>`;
}

function part(n, or) { return json(DATA_URL.replace('latest', n)).catch(() => json(`data/${n}.json`)).catch(e => { if (or) return or; throw e; }); }
// 加到手機主畫面時用的名字和圖示。名字跟著 config.js，改一個地方就好
{ const at = f => new URL(f, location.href).href.split('#')[0], put = (tag, o) => document.head.append(Object.assign(document.createElement(tag), o));
  put('meta', { name: 'apple-mobile-web-app-title', content: NAME });
  put('link', { rel: 'manifest', href: 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ name: NAME, short_name: NAME, start_url: at('./'), scope: at('./'), display: 'standalone', background_color: '#ffffff', theme_color: '#000000', icons: [180, 512].map(n => ({ src: at(`icon-${n}.png`), sizes: `${n}x${n}`, type: 'image/png' })) })) }); }

try {
  const mine = (() => { try { return !!JSON.parse(localStorage.getItem(KEY) || '{}').logs.length; } catch (e) { return false; } })(); // 有持股紀錄才需要除權息資料
  [cat, mkt, news, futs, evs, bench] = await Promise.all([json('data/catalog.json'), part('latest'), part('news', {}), part('futures', {}), mine ? part('events', {}) : {}, mine ? part('bench', {}) : {}]);
  spec = fut.specs(futs); off = new Set(futs.off || []);
  newest = latestOf();
  all = core.buildIndex(core.addNew(cat, mkt.tw)); core.prune(cat, mkt.tw);
  const root = document.getElementById('app'); root.textContent = ''; render(html`<${App} />`, root);
  try { const [h, y, t] = JSON.parse(sessionStorage.getItem('invest.y')) || []; sessionStorage.removeItem('invest.y'); if (h === location.hash && Date.now() - t < 3e4) for (const w of [60, 500, 1500]) setTimeout(() => { if (Date.now() - idleAt > w) scrollTo(0, y); }, w); } catch (e) {} // 自己換新資料時，回到剛才看的地方
} catch (e) {
  console.error(e); document.querySelector('.boot').textContent = '讀不到行情。請檢查網路，再重新整理。';
}
