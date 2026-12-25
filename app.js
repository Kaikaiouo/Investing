import { NAME, DATA_URL, RULES } from './config.js';
import * as core from './core.js';
import { html, render, useState, useEffect, useRef } from './vendor/preact-htm.js';

const KEY = 'invest.v1';
const TIP = {
  資安: '先分清楚賺的是哪一種錢。資安服務靠續約，代理靠賣別人的產品，晶片和設備靠換機。後量子密碼的訂單大多還沒有公開數字。',
  機器人: '多數公司的主要收入還是工具機、半導體設備或工廠自動化。看機器人占營收多少，再看有沒有重複訂單。',
  光通訊與矽光子: '光模組現在就有營收，矽光子大量出貨的時間比較晚。看客戶是不是太集中，以及擴產以後的毛利率。',
  半導體: '設計、製造、設備的循環不一樣。設備看客戶的資本支出，記憶體看報價，AI 晶片看少數幾家雲端客戶的訂單。',
  'AI 雲端與軟體': '雲端公司花很多錢蓋資料中心。看資本支出有沒有換到營收成長，以及折舊會不會壓低獲利。'
};
const TIP_US = {
  資安: '多半是訂閱制軟體。看年度經常性收入的成長、客戶續約率，以及獲利有沒有靠大量發股票給員工撐起來。',
  機器人: '特斯拉的機器人還在量產初期，現在的營收主要還是汽車。工廠自動化公司看訂單和製造業景氣。',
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

const f0 = n => (Math.round(n) || 0).toLocaleString('en-US').replace('-', '−');
const fp = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const pct = (n, d = 1) => (n < 0 ? '−' : '+') + Math.abs(n).toFixed(d) + '%';
const p0 = n => Math.round(n * 100) + '%';
const p1 = n => (n * 100).toFixed(1) + '%';
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + f0(Math.abs(n));
const tone = n => n > 0 ? 'up' : n < 0 ? 'dn' : '';
const md = d => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let all, cat, mkt, newest, news = {};
const quote = c => (all[c] && all[c].us ? mkt.us : mkt.tw)[c];
const stale = a => { const q = quote(a.code); return q && q.date < newest[a.us ? 'us' : 'tw'] ? md(q.date) : ''; };
const tipOf = a => a.etf ? (a.themes[0] ? (a.us && TIP_US[a.themes[0]] || TIP[a.themes[0]] || '') + TIP_ETF[a.g] : TIP_ETF[a.g]) : a.themes[0] ? (a.us && TIP_US[a.themes[0]] || TIP[a.themes[0]] || PLAIN) : PLAIN;
const clsOf = a => [a.mk, a.g, ...a.themes.map(t => t + '題材')].join('，');
const money = (a, v) => (a && a.us ? '$' : '') + fp(v);

function load() {
  try { const t = localStorage.getItem(KEY); return { s: t ? core.restore(JSON.parse(t)) : { ...core.EMPTY }, ok: true }; }
  catch (e) { return { s: { ...core.EMPTY }, ok: false }; }
}
const route = () => { const [v, code] = decodeURIComponent(location.hash.slice(1)).split('/'); return { v: ['today', 'cat', 'stock', 'calc', 'hold', 'log'].includes(v) ? v : 'today', code: all[code] ? code : null }; };
const go = (v, code) => { location.hash = code ? `${v}/${encodeURIComponent(code)}` : v; };

function App() {
  const first = useRef(null); if (!first.current) first.current = load();
  const [st, setSt] = useState(first.current.s);
  const [saveOk, setSaveOk] = useState(first.current.ok);
  const [r, setR] = useState(route());
  const last = useRef(r.code || '2330'); if (r.code) last.current = r.code;
  useEffect(() => { const f = () => { setR(route()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const put = o => setSt(old => {
    const n = { ...old, ...(typeof o === 'function' ? o(old) : o) };
    try { localStorage.setItem(KEY, JSON.stringify(n)); setSaveOk(true); } catch (e) { setSaveOk(false); }
    return n;
  });
  useEffect(() => { const q = mkt.tw['0050']; if (q) put(o => ({ bench: core.drawdown(o.bench, q.close) })); }, []);

  const fx = st.fx || (mkt.fx ? mkt.fx.usd : 32);
  const price = c => quote(c) ? quote(c).close : st.px[c] || 0;
  const rate = c => all[c] && all[c].us ? fx : 1;
  const line = st.line || RULES.line, mrate = st.mrate == null ? RULES.rate : st.mrate;
  const sum = core.summary(st, price, rate, c => core.groupOf(all[c]), mrate, today());
  const acct = core.account(sum.open, sum.val, line);
  const code = r.code || last.current;
  const x = { st, put, fx, price, rate, sum, acct, line, mrate, code, a: all[code], q: quote(code), held: c => sum.open.some(l => l.code === c) };
  const [title, sub, body] = { today: Today, cat: Cat, stock: Stock, calc: Calc, hold: Hold, log: Log }[r.v](x);
  useEffect(() => { document.title = `${title} ${NAME}`; }, [title]);
  const age = (Date.now() - new Date(mkt.date + 'T00:00:00+08:00')) / 864e5, bad = Object.keys(mkt.errors || {});
  return html`<div class="app">
    <div class="rail"><a class="name" href="#today">${NAME}</a>
      <nav aria-label="主選單">${[['today', '今日'], ['cat', '分類'], ['stock', '個股'], ['calc', '算部位'], ['hold', '持股'], ['log', '紀錄']].map(([v, t]) => html`<a href=${'#' + v} aria-current=${r.v === v ? 'page' : null}>${t}</a>`)}</nav>
      <div class="state">台股收盤 <b>${md(newest.tw)}</b><br />美股收盤 <b>${md(newest.us)}</b><br />美元 <b>${fx}</b></div></div>
    <div class="col">
      <div class="top"><${Find} view=${r.v} /></div>
      <main key=${r.v}>
        ${age > 5 && html`<p class="warn">行情停在 ${md(mkt.date)}，已經超過五天沒有更新。遇到長假是正常的，不然請到 GitHub 的 Actions 看哪裡出錯。</p>`}
        ${!saveOk && html`<p class="warn">這個瀏覽器目前沒辦法儲存或讀取紀錄。重要的紀錄請先另外記下來。</p>`}
        ${sub && html`<div class="head"><h1>${title}</h1><p>${sub}</p></div>`}
        ${body}
      </main>
      <footer>台股收盤到 ${md(mkt.date)}，資料來自證交所、櫃買中心和 FinMind。美股來自 FinMind 和那斯達克的公開清單，每檔的日期寫在個股頁。${bad.length ? `這次沒有更新到：${bad.join('、')}。` : ''}題材是人工整理，可能有遺漏或分錯。你的持股和紀錄只存在這個瀏覽器裡。內容不是投資建議。</footer>
    </div></div>`;
}

function Find({ view }) {
  const [q, setQ] = useState(''), hits = core.search(all, q);
  const open = a => { setQ(''); go(view === 'calc' ? 'calc' : 'stock', a.code); };
  return html`<div class="find" onKeyDown=${e => e.key === 'Escape' && setQ('')}>
    <input id="find" type="search" aria-label="找股票或 ETF" placeholder="找台股、美股或 ETF" autocomplete="off" value=${q} onInput=${e => setQ(e.target.value)} onKeyDown=${e => e.key === 'Enter' && hits[0] && open(hits[0])} />
    ${q.trim() && html`<div class="hits">${hits.map(a => html`<button type="button" onClick=${() => open(a)}><span><b>${a.code}</b> ${a.name}</span><small>${a.us ? '美股 ' : ''}${a.g}</small></button>`)}
      ${!hits.length && html`<p>找不到。不含興櫃，也不含市值 20 億美元以下的美股。</p>`}</div>`}
  </div>`;
}

const Chips = ({ items, on, pick, label, big }) => html`<div class=${'chips' + (big ? ' tall' : '')} role="group" aria-label=${label}>${items.map(([k, t, n]) => html`<button type="button" aria-pressed=${String(on === k)} onClick=${() => pick(k)}>${t}${n != null && html`<small>${n}</small>`}</button>`)}</div>`;

/* 今日 */
const dev = a => { const q = quote(a.code); return q && q.ma20 ? q.close / q.ma20 - 1 : null; };
/** 漲多，但最近一個月營收比去年同月少 */
const thin = q => !!(q && q.rv && q.rv[2] != null && q.rv[2] < 0 && ((q.ma20 && q.close / q.ma20 > 1.2) || q.d20 >= 30));
const ym = v => +v.slice(5) + ' 月';
// 處置中、再一次就可能處置、注意，取最要緊的那個
const mark = q => { const t = !q ? '' : q.p ? '處置' : q.w && q.w.k === 1 ? '快處置' : q.flag || ''; return t ? html` <span class="oc">${t}</span>` : ''; };
const FROM = -30, TO = 70;

function Today(x) { return ['今日', '', html`<${Board} x=${x} />`]; }
function Board({ x }) {
  const [f, setF] = useState('資安'), [jaw, setJaw] = useState(20);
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
      <p>${us ? `美股 ${md(newest.us)} 收盤，有月線的 ${field.length} 檔` : `台股 ${md(mkt.date)} 收盤，全部 ${f0(field.length)} 檔`}，一點是一檔，貼著尺的大點是你在下面選的類別。拖動游標，換一個距離來數。</p></div>
    <${Field} list=${field} lit=${inPool(f)} jaw=${jaw} setJaw=${setJaw} key=${us} />
    <${Chips} big label="篩選" on=${f} pick=${setF} items=${items} />
    <div class="cols" style="margin-top:34px"><${Rulers} x=${x} pool=${pool} f=${f} label=${label} jaw=${jaw} m=${m} key=${f} /><${Aside} x=${x} /></div>`;
}

/** 全市場量尺：一點是一檔，橫軸是離月線多遠。貼著尺的亮點是你選的類別，超過游標的變成黃色。 */
function Field({ list, lit, jaw, setJaw }) {
  const box = useRef(null), cv = useRef(null), dots = useRef([]), [w, setW] = useState(0), [on, setOn] = useState(null), [ready, setReady] = useState(0);
  const H = w < 600 ? 260 : 360, T = 46, L = w < 600 ? 64 : 92; // L 是貼著尺、專門放所選類別的那一段
  useEffect(() => { const ro = new ResizeObserver(() => box.current && setW(box.current.clientWidth)); ro.observe(box.current); if (document.fonts) document.fonts.load('700 14px B612').then(() => setReady(1), () => {}); return () => ro.disconnect(); }, []);
  const X = v => (Math.max(FROM, Math.min(TO, v)) - FROM) / (TO - FROM) * w;
  useEffect(() => {
    if (!w) return;
    const c = cv.current, k = devicePixelRatio || 1; c.width = w * k; c.height = (H + T) * k; c.style.height = H + T + 'px';
    const g = c.getContext('2d'); g.scale(k, k);
    const step = w < 600 ? 4 : 7, cols = Math.floor(w / step), size = w / cols, bins = Array.from({ length: cols }, () => []);
    for (const a of list) bins[Math.min(cols - 1, Math.floor(X(dev(a) * 100) / size))].push(a);
    const most = Math.max(...bins.map(b => b.length)), rh = Math.min(size, (H - L - 12) / most), dh = Math.max(1, rh - (rh > 3 ? 1.5 : .6));
    g.strokeStyle = '#1e4358'; g.lineWidth = 1;
    for (let v = FROM; v <= TO; v += 10) { g.beginPath(); g.moveTo(Math.round(X(v)) + .5, 0); g.lineTo(Math.round(X(v)) + .5, H); g.stroke(); }
    dots.current = [];
    const beyond = a => jaw >= 0 ? dev(a) * 100 >= jaw : dev(a) * 100 <= jaw;
    bins.forEach((b, i) => { b.sort((p, q) => lit(q) - lit(p)); b.forEach((a, j) => {
      const y = H - L - (j + 1) * rh; g.fillStyle = beyond(a) ? '#8fbace' : '#3a6a85';
      g.fillRect(i * size + .75, y, size - 1.5, dh); if (!lit(a)) dots.current.push([i * size, y, size, rh, a]); }); });
    // 所選類別：同一把尺，點畫大一點
    const mine = list.filter(lit), big = w < 600 ? 9 : 12, lanes = Math.max(1, Math.floor(w / big)), bw = w / lanes, stack = Array.from({ length: lanes }, () => []);
    for (const a of mine) stack[Math.min(lanes - 1, Math.floor(X(dev(a) * 100) / bw))].push(a);
    const bh = Math.min(bw, (L - 10) / Math.max(1, ...stack.map(b => b.length)));
    stack.forEach((b, i) => b.forEach((a, j) => { const y = H - (j + 1) * bh; g.fillStyle = beyond(a) ? '#ffcf33' : '#ecf5f8'; g.fillRect(i * bw + 1, y, bw - 2, Math.max(1.5, bh - 2)); dots.current.push([i * bw, y, bw, bh, a]); }));
    // 最遠的幾檔直接寫名字
    g.font = `${w < 600 ? 13 : 14}px B612, 'Noto Sans TC', sans-serif`; g.fillStyle = '#ecf5f8'; g.textBaseline = 'alphabetic'; let free = w + 4;
    [...mine].sort((p, q) => dev(q) - dev(p)).slice(0, w < 600 ? 2 : 4).forEach(a => { const d = dots.current.find(z => z[4] === a), tw = g.measureText(a.name).width, x = Math.min(w - tw, Math.max(0, d[0] + d[2] / 2 - tw / 2)); if (x + tw + 10 <= free && dev(a) > .12) { g.textAlign = 'left'; g.fillText(a.name, x, H - stack[Math.min(lanes - 1, Math.floor(X(dev(a) * 100) / bw))].length * bh - 8); free = x; } });
    // 捲尺
    g.fillStyle = '#ffcf33'; g.fillRect(0, H, w, T); g.fillStyle = '#1d1900'; g.font = `700 ${w < 600 ? 12 : 14}px B612, sans-serif`; g.textBaseline = 'alphabetic';
    for (let v = FROM; v <= TO; v++) { const t = v % 10 === 0 ? 18 : v % 5 === 0 ? 12 : 7; if (w < 600 && v % 5 && v % 2) continue; g.fillRect(X(v) - (v % 10 ? .5 : 1), H, v % 10 ? 1 : 2, t); }
    for (let v = FROM + 10; v < TO; v += w < 600 ? 20 : 10) { g.textAlign = 'center'; g.fillText(v === 0 ? '月線' : v > 0 ? '+' + v : '−' + -v, X(v), H + 37); }
    g.fillStyle = '#ecf5f8'; g.fillRect(X(jaw) - 1, 0, 2, H + 2);
    if (on) { const d = dots.current.find(z => z[4] === on); if (d) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(d[0] - 2.5, d[1] - 3, d[2] + 5, d[3] + 5); } }
  }, [w, list, lit, jaw, on, ready]);
  const find = e => { const b = cv.current.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; if (py > H) return null;
    let best = null, far = 900; for (const [x0, y, ww, rh, a] of dots.current) { const d = (x0 + ww / 2 - px) ** 2 + (y + rh / 2 - py) ** 2; if (d < far) { far = d; best = a; } } return best; };
  const q = on && quote(on.code);
  return html`<div><div class="field" ref=${box}><canvas ref=${cv} role="img" aria-label="全部股票離月線的分布，下方游標可以用方向鍵移動" onPointerMove=${e => { if (e.pointerType === 'mouse') { const a = find(e); if (a !== on) setOn(a); } }} onClick=${e => { const a = find(e); if (a && a === on && matchMedia('(hover:hover)').matches) go('stock', a.code); else setOn(a); }}></canvas>
    <input id="jaw" type="range" min=${FROM} max=${TO} step="1" value=${jaw} aria-label="離月線多遠（%）" onInput=${e => setJaw(+e.target.value)} /></div>
    <p class="probe">${on ? html`<button type="button" onClick=${() => go('stock', on.code)}><b>${on.name}</b> ${on.code}</button><span>離月線 <b class="ref">${pct(dev(on) * 100)}</b></span>${q.d1 != null && html`<span>當天 <b class=${tone(q.d1)}>${pct(q.d1)}</b></span>`}${mark(q)}` : '點一個點，看是哪一檔。'}</p></div>`;
}

const Spark = ({ h }) => { if (!h) return html`<span></span>`; const lo = Math.min(...h), hi = Math.max(...h), d = h.map((v, i) => `${i ? 'L' : 'M'}${(i / (h.length - 1) * 114 + 1).toFixed(1)} ${(31 - (v - lo) / (hi - lo || 1) * 28).toFixed(1)}`).join(''); return html`<svg viewBox="0 0 116 34" aria-hidden="true"><path d=${d} fill="none" stroke="var(--mute)" stroke-width="1.5" /></svg>`; };

function Rulers({ x, pool, f, label, jaw, m }) {
  const [by, setBy] = useState('dev'), [more, setMore] = useState(false);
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
        <span class="trk"><i style=${`left:${X(Math.min(0, d))}%;width:${X(Math.max(0, d)) - X(Math.min(0, d))}%;top:10px;height:10px;background:${far ? 'var(--tape)' : 'var(--ink)'}`}></i><i style=${`left:${X(0)}%;top:0;bottom:0;border-left:2px solid var(--mute)`}></i></span>
        <b class="dev">${say(d * 100)}</b><span class=${'d1 ' + tone(q.d1)}>${say(q.d1)}</span><span class=${'rev ' + tone(q.rv && q.rv[2])}>${a.us ? '' : q.rv ? say(q.rv[2]) : '沒有'}</span></button>`; })}</div>`}
    ${!ok.length && html`<p class="edge" style="padding:18px 0">${f === 'star' ? '還沒有關注的股票。在個股頁按「加入關注」。' : f === 'held' ? '還沒有持股。到「算部位」記一筆，或在「持股」加入你已經有的。' : '今天沒有符合的股票。'}</p>`}
    ${ok.length > show.length && html`<button type="button" class="btn alt" style="margin-top:16px" onClick=${() => setMore(true)}>再看 ${ok.length - show.length} 檔</button>`}
    <p class="s" style="margin-top:14px">${f === 'jail' ? '這裡是處置中，以及再被列一次注意就可能處置的股票。' : f === 'thin' ? '這裡是離月線超過兩成，或 20 天漲超過三成，但最近一個月營收比去年同月少的股票。單月營收常有起伏，請到個股頁看今年累計。' : '黃色是已經超過游標的股票。離月線越遠，回檔時跌得可能越深。'}</p></section>`;
}

function Aside({ x }) {
  const top = x.sum.top, mine = new Set([...x.sum.open.map(l => l.code), ...x.st.stars]);
  const said = Object.entries(news.items || {}).filter(([c]) => all[c] && (mine.has(c) || all[c].themes.length)).flatMap(([c, v]) => v.map(n => [c, ...n])).sort((a, b) => mine.has(b[0]) - mine.has(a[0]) || (b[1] + b[2]).localeCompare(a[1] + a[2])).slice(0, 6);
  return html`<aside class="side"><h2>跟你持股有關的事</h2><div class="edge">
    ${x.acct && x.acct.called && html`<a class="row" href="#hold"><b class="oc">整戶維持率 ${p0(x.acct.ratio)}，低於追繳線 ${p0(x.line)}</b><br />請馬上和券商確認要補多少。</a>`}
    ${x.sum.open.map(l => { const p = x.price(l.code) || l.cost, q = quote(l.code), a = all[l.code], hit = hitStop(l, p), out = l.kind === 's' ? '回補價' : '賣出價'; return html`<button type="button" class="row" onClick=${() => go('stock', l.code)}><b>${a ? a.name : l.code}</b>${l.kind ? html` <small>${core.KIND[l.kind]}</small>` : ''} ${q && q.d1 != null && html`<span class=${tone(q.d1)}>${pct(q.d1)}</span>`}<br />${hit ? html`<span class="oc">已經${l.kind === 's' ? '漲' : '跌'}到你設的${out} ${money(a, l.stop)}。</span>` : `離你設的${out}還有 ${p1(Math.abs(1 - l.stop / p))}。`}${warnOf(l, q)}</button>`; })}
    ${!x.sum.open.length && html`<p style="padding:14px 0">還沒有持股。先到「算部位」看可以買幾股，或在「持股」加入你已經有的。</p>`}</div>
    <div class="wash" style="margin-top:26px;padding:20px 22px"><div>${top ? top[0] + '還能再買' : '單一題材最多買'}</div><div style="font-size:36px;line-height:1.3"><b>${f0(top ? x.sum.room(top[0]) : x.sum.cap)}</b> 元</div><div class="s">${top ? `目前佔總資產 ${p1(top[1] / x.sum.total)}，` : ''}你設的上限是 ${x.st.limit}%</div></div>
    ${said.length > 0 && html`<h2 style="margin-top:34px">公司自己的公告</h2><div class="edge">${said.map(([c, d, t, s, why]) => html`<button type="button" class="row" onClick=${() => go('stock', c)}><b>${all[c].name}</b> <small>${md(d)} ${t}</small>${why != null && html` <span class="tag">回應媒體</span>`}<br />${s}</button>`)}</div><p class="s" style="margin-top:10px">持有和關注的排前面，其他是題材股。</p>`}
  </aside>`;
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
  return [`台股 ${f0(n(a => !a.us && !a.etf))} 檔，美股 ${f0(n(a => a.us && !a.etf))} 檔`, `另外有 ${n(a => a.etf && !a.us)} 檔台股 ETF 和 ${n(a => a.etf && a.us)} 檔常見的美股 ETF。`, html`<${Browse} x=${x} />`];
}
const count = (lens, v) => lens === 'ind' ? v[0].length + v[1].length : lens === 'etf' ? v.length : Object.values(v).flat().length;
function Browse({ x }) {
  const [m, setM] = useState('tw'), [lens, setLens] = useState('theme'), [pick, setPick] = useState('資安');
  const D = cat[m][lens], us = m === 'us', first = l => l === 'theme' ? '資安' : l === 'ind' ? (us ? '資訊科技' : '半導體') : us ? '美股大盤' : '台股市值';
  const g = D[pick] ? pick : Object.keys(D)[0];
  const groups = Object.entries(D).map(([k, v]) => [k, count(lens, v)]); if (lens === 'ind') groups.sort((a, b) => b[1] - a[1]);
  const parts = (lens === 'ind' ? D[g].map((l, i) => [us ? (i ? '其他，市值 20 億美元以上' : 'S&P 500 成分股') : g === '創新板' ? '創新板' : i ? '上櫃' : '上市', l.map(p => p[0])]) : lens === 'etf' ? [[g, D[g].map(p => p[0])]] : Object.entries(D[g])).filter(p => p[1].length);
  const tip = g === '新上市櫃' ? '分類表整理以後才上市櫃的公司，還沒有歸到產業。上市不久的股票，歷史資料少，波動通常也比較大。' : lens === 'theme' ? (us && TIP_US[g] || TIP[g]) : lens === 'etf' ? TIP_ETF[g] : us ? 'S&P 500 成分股用 GICS 分類，其他公司用那斯達克的分類，兩邊標準不同。' : '證交所和櫃買中心的官方產業別。同一產業裡，公司做的事可能差很多。';
  return html`<div class="mk" role="group" aria-label="市場">${[['tw', '台股'], ['us', '美股']].map(([k, t]) => html`<button type="button" aria-pressed=${String(m === k)} onClick=${() => { setM(k); setLens('theme'); setPick('資安'); }}>${t}</button>`)}</div>
    <${Chips} label="分類方式" on=${lens} pick=${k => { setLens(k); setPick(first(k)); }} items=${[['theme', '題材'], ['ind', '產業'], ['etf', 'ETF']]} />
    <div class="map">${groups.map(([k, c]) => html`<button type="button" aria-pressed=${String(g === k)} style=${`flex:${c} 1 ${Math.max(k.length * 15 + 24, Math.min(c, 220) * 1.1)}px`} onClick=${() => setPick(k)}><span>${k}</span><b>${c}</b></button>`)}</div>
    <section style="margin-top:32px"><h2 class="show" style="font-size:36px;margin-bottom:6px">${g}</h2><p style="max-width:46em">${tip}</p>
    ${parts.map(([k, l]) => html`<h3 class="part">${k} <small>${l.length} 檔</small></h3><${Cells} list=${l} x=${x} />`)}</section>`;
}
const Cells = ({ list, x }) => html`<div class="grid">${list.map(c => all[c]).filter(Boolean).map(a => { const q = quote(a.code); return html`<button type="button" class="row cell" onClick=${() => go('stock', a.code)}><small>${a.code}</small> ${a.name}${x.held(a.code) ? html`<small> 持有</small>` : ''}${mark(q)}<span class="p">${q ? html`<span>${money(a, q.close)}</span>${stale(a) ? html`<small>${stale(a)} 的價格</small>` : html`<span class=${tone(q.d1)}>${q.d1 == null ? '' : pct(q.d1)}</span>`}` : html`<small>沒有行情</small>`}</span></button>`; })}</div>`;

/* 個股 */
function Stock(x) {
  const { a, q } = x;
  return [`${a.name} ${a.code}`, (a.en && a.en !== a.name ? a.en + '。' : '') + clsOf(a) + '。', html`<${StockBody} key=${a.code} x=${x} />`];
}
function StockBody({ x }) {
  const { a, q, st, put } = x, star = st.stars.includes(a.code), mine = x.sum.open.filter(l => l.code === a.code);
  const g = a.themes[0], peers = Object.values(all).filter(o => o !== a && o.us === a.us && (g ? o.themes.includes(g) : o.g === a.g && o.etf === a.etf)).slice(0, 12).map(o => o.code);
  const mx = q && q.inst5 ? Math.max(1, ...q.inst5.map(Math.abs)) : 1, pe = q && q.pe, d = dev(a);
  const facts = q ? [['5 日', q.d5, 1], ['20 日', q.d20, 1], ['離月線', d == null ? null : d * 100, 2], ...(pe ? [['本益比', pe[0] ? fp(pe[0]) : '虧損或沒有'], ['股價淨值比', pe[2] ? fp(pe[2]) : '沒有'], ['殖利率', pe[1] != null ? pe[1] + '%' : '沒有']] : [])] : [];
  return html`
    <div class="quote"><div>
      ${q ? html`<div class="price">${money(a, q.close)}<span class=${tone(q.d1)}>${q.d1 == null ? '' : pct(q.d1)}</span></div><div class="s" style="margin-top:10px">${md(q.date)} 收盤${a.us ? `，約 ${f0(q.close * x.fx)} 元台幣` : ''}${stale(a) ? html`<br /><span class="oc">這是舊價格，之後沒有新的。算部位前請自己查現價。</span>` : ''}</div>` : html`<${ManualPx} x=${x} />`}</div>
      ${q && html`<div class="stats">${facts.map(([k, v, t]) => html`<div><span class="s">${k}</span><b class=${t === 2 ? 'ref' : t ? tone(v) : ''}>${v == null ? '累積中' : t ? pct(v) : v}</b></div>`)}</div>`}
    </div>
    <div class="chips" style="margin:0 0 30px;gap:8px"><button type="button" class="btn" onClick=${() => go('calc', a.code)}>算可以買幾股</button>
      <button type="button" class="btn alt" aria-pressed=${String(star)} onClick=${() => put(o => ({ stars: star ? o.stars.filter(c => c !== a.code) : [...o.stars, a.code] }))}>${star ? '取消關注' : '加入關注'}</button></div>
    ${q && q.h ? html`<${Chart} q=${q} a=${a} mine=${mine} />` : q && html`<p class="wash">這檔沒有走勢圖。${a.us ? '目前只有題材股、大型股和常見 ETF 有。' : ''}想看走勢圖，把代號加進 GitHub 上的 ${a.us ? 'watchlist-us.txt' : 'watchlist.txt'}。</p>`}
    ${q && q.rv && html`<${Revenue} q=${q} />`}
    ${q && !a.us && html`<${Jail} q=${q} a=${a} />`}
    <div class="cols" style="margin-top:40px">
      ${!a.us && !a.etf && html`<${Said} a=${a} />`}
      ${q && q.inst5 && html`<section class="half"><h2>法人五天買賣超（張）</h2>${['外資', '投信', '自營商'].map((k, i) => { const v = q.inst5[i], w = Math.abs(v) / mx * 50; return html`<div class="inst"><span>${k}</span><span><i style=${`left:${v < 0 ? 50 - w : 50}%;width:${w}%;background:${v < 0 ? 'var(--dn)' : 'var(--up)'}`}></i></span><b>${signed(v)}</b></div>`; })}<p class="s" style="margin-top:10px">只當輔助。五天的買賣超不足以單獨決定進出。</p></section>`}
      <section class="half"><h2>買之前先看</h2><p>${tipOf(a)}</p>
        ${a.us && html`<h2 style="margin-top:20px">買美股還要知道</h2><p>沒有漲跌幅限制，一天可能跌很多。配息通常先扣 30% 稅。你賺的還要看美元匯率，所以台幣報酬會和股價漲跌不同。</p>`}</section>
    </div>
    <h3 class="part" style="margin-top:36px">同一類的還有</h3><${Cells} list=${peers} x=${x} />`;
}
/** 股價漲多少，和營收成長多少，放在同一把尺上比 */
function Revenue({ q }) {
  const [m, amt, y, mom, cum] = q.rv, bad = thin(q), rows = [['股價 20 日', q.d20], [`${ym(m)}營收年增`, y], ['今年累計年增', cum]], mx = Math.max(20, ...rows.map(r => Math.abs(r[1] || 0))), neg = rows.some(r => r[1] < 0), zero = neg ? 50 : 0, k = (100 - zero) / mx;
  return html`<section class=${bad ? 'wash hot' : 'part0'} style="margin-top:36px;width:100%"><h2>${bad ? `漲多了，但 ${ym(m)}營收比去年少` : y == null ? `${ym(m)}營收沒有去年同月可以比` : `${ym(m)}營收${y >= 0 ? '比去年多' : '比去年少'} ${Math.abs(y).toFixed(1)}%`}</h2>
    ${rows.map(([t, v]) => html`<div class="inst wide"><span>${t}</span><span><i style=${`left:${zero}%;top:0;height:28px;border-left:1px solid var(--mute)`}></i><i style=${v == null ? '' : `left:${v < 0 ? zero + v * k : zero}%;width:${Math.abs(v) * k}%;background:${v < 0 ? 'var(--dn)' : 'var(--up)'}`}></i></span><b class=${tone(v)}>${v == null ? '沒有' : pct(v, Math.abs(v) >= 100 ? 0 : 1)}</b></div>`)}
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
    ${!ok && html`<p>這次沒有讀到${a.mk === '上市' ? '證交所' : a.mk === '上櫃' ? '櫃買中心' : '交易所'}的注意公告，不代表這檔沒事。請到交易所網站確認。</p>`}
    ${p && html`<ul class="plain"><li>盤中約每 ${p.m || 2} 分鐘撮合一次，不能現股當沖。</li><li>${p.full ? '每一筆委託都要先繳足款項或股票。' : '單筆 10 張，或當天累計 30 張以上，要先繳足款項或股票。'}</li><li>融資要先收足自備款，融券要先收足保證金。</li>${p.again && html`<li>這是最近 30 個營業日內再次處置。</li>`}</ul>`}
    ${bars.length > 0 && html`<div class="jail">${bars.map(([t, v, m]) => html`<div><span class="line"><span>${t}</span><b>${v} / ${m} 天</b></span><div class="pips">${Array.from({ length: m }, (_, i) => html`<i class=${i < v ? 'on' : ''}></i>`)}</div></div>`)}</div>`}
    ${w && w.why && html`<p class="s" style="margin-top:12px">${md(w.on)} 的公告：${w.why}${w.why.length >= 160 ? '…' : ''}</p>`}
    ${ok && (tr[0] || tr[1]) && html`<p style="margin-top:12px">${tr[0] ? html`下個交易日收在約 <b>${fp(tr[0])}</b> 以上` : ''}${tr[0] && tr[1] ? '，或' : ''}${tr[1] ? html`收在約 <b>${fp(tr[1])}</b> 以下` : ''}，可能會被列入第 1 款。</p>`}
    ${ok && w && w.k === 1 && !tr[0] && !tr[1] && html`<p style="margin-top:12px">下個交易日就算漲停或跌停，估計也碰不到第 1 款。但成交量、周轉率等其他款還是可能讓它被列入。</p>`}
    ${ok && (w || p || tr[0] || tr[1]) && html`<details><summary>怎麼算的</summary><p>四項裡任何一項滿了，就會處置。處置公布後重新計算。第 1 款是 6 天漲跌幅相加超過 35%，而且比大盤和同類股的平均都多 30 個百分點。價格是假設大盤和同類股平盤估出來的，實際以交易所公告為準。</p></details>`}
    ${q.cr === 0 && html`<p style="margin-top:12px">這檔目前不能融資融券。</p>`}${q.adj && html`<p style="margin-top:12px">這檔的融資成數被調降過，能借多少請問券商。</p>`}${q.st && html`<p style="margin-top:12px">${md(q.st[0])} 到 ${md(q.st[1])} 停止融券賣出。已經融券的通常要在這之前回補，日期以券商通知為準。</p>`}
  </section>`;
}
function ManualPx({ x }) {
  const { a, st, put } = x, [v, setV] = useState(st.px[a.code] || '');
  return html`<label class="f"><span>這檔沒有行情，請輸入現在的價格（${a.us ? '美元' : '元'}）</span><input id="mpx" type="number" inputmode="decimal" min="0" step="any" value=${v} onInput=${e => { setV(e.target.value); const n = parseFloat(e.target.value); put(o => ({ px: { ...o.px, [a.code]: n > 0 ? n : 0 } })); }} /></label>`;
}
function Chart({ q, a, mine }) {
  const ref = useRef(null), [w, setW] = useState(640), [at, setAt] = useState(null);
  useEffect(() => { const ro = new ResizeObserver(() => ref.current && setW(ref.current.clientWidth)); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  const h = q.h, m = core.ma(h, 20), H = w < 700 ? 300 : 360, R = 104, B = 28, l = mine[0], n = h.length - 1;
  const marks = l ? [['成本', l.cost, 'var(--mute)'], [l.kind === 's' ? '回補價' : '賣出價', l.stop, 'var(--warn)']] : [];
  const vals = [...h, ...m.filter(v => v != null), ...marks.map(k => k[1])], lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || hi * .02) * .08;
  const X = i => i / Math.max(1, n) * (w - R), Y = v => 12 + (hi + pad - v) / (hi - lo + pad * 2 || 1) * (H - B - 12);
  const path = s => s.map((v, i) => v == null ? '' : `${i && s[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const i = at == null ? n : at, move = e => { const b = ref.current.getBoundingClientRect(); setAt(Math.max(0, Math.min(n, Math.round((e.clientX - b.left) / (w - R) * n)))); };
  // 橫格線挑整數價位
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), gap = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw), grid = []; for (let v = Math.ceil(lo / gap) * gap; v <= hi + pad; v += gap) grid.push(v);
  // 右邊的標籤彼此至少隔 18px
  const end = m[n], tags = [['收盤', h[n], 'var(--ink)'], ...(end != null ? [['月線', end, 'var(--tape)']] : []), ...marks].map(([k, v, c]) => ({ k, c, y: Y(v) })).sort((p, r) => p.y - r.y);
  tags.forEach((t, j) => { if (j) t.y = Math.max(t.y, tags[j - 1].y + 18); });
  const spill = tags[tags.length - 1].y - (H - B); if (spill > 0) tags.forEach(t => { t.y -= spill; });
  // 卡尺：量最後一天的收盤和月線差多少
  const g = end != null ? { x: w - R + 14, a: Y(h[n]), b: Y(end), d: (h[n] / end - 1) * 100 } : null, tall = g && Math.abs(g.a - g.b) > 46;
  return html`<section><div class="line"><h2 style="margin:0">最近 ${h.length} 個交易日</h2><span>${i === n ? md(q.date) : `${n - i} 個交易日前`}　收盤 <b>${money(a, h[i])}</b>${m[i] != null ? html`　<span class="ref">月線 ${money(a, m[i])}</span>` : ''}</span></div>
    <svg ref=${ref} class="chart" style=${`height:${H}px`} role="img" aria-label=${`收盤價走勢，最低 ${fp(Math.min(...h))}，最高 ${fp(Math.max(...h))}，現在 ${fp(h[n])}`} onPointerMove=${move} onPointerDown=${move} onPointerLeave=${() => setAt(null)}>
      ${grid.map(v => html`<line x1="0" x2=${w - R} y1=${Y(v)} y2=${Y(v)} stroke="var(--hair)" /><text x="0" y=${Y(v) - 5} font-size="13" fill="var(--mute)">${fp(+v.toPrecision(6))}</text>`)}
      ${marks.map(([k, v, c]) => html`<line x1="0" x2=${w - R} y1=${Y(v)} y2=${Y(v)} stroke=${c} stroke-dasharray="5 5" />`)}
      <path d=${path(m)} fill="none" stroke="var(--tape)" stroke-width="2" /><path d=${path(h)} fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" />
      ${at != null && html`<line x1=${X(i)} x2=${X(i)} y1="6" y2=${H - B} stroke="var(--mute)" />`}<circle cx=${X(i)} cy=${Y(h[i])} r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2" />
      ${g && html`<path d=${`M${g.x - 7} ${g.a}h14M${g.x - 7} ${g.b}h14M${g.x} ${g.a}V${g.b}`} fill="none" stroke="var(--tape)" stroke-width="2" />${tall && html`<text x=${g.x + 12} y=${(g.a + g.b) / 2 + 6} font-size="17" font-weight="700" fill="var(--tape)">${pct(g.d, 0)}</text>`}`}
      ${tags.map(t => html`<text x=${w - R + 27} y=${t.y + 5} font-size="14" fill=${t.c}>${t.k}</text>`)}
      <text x="0" y=${H - 7} font-size="13" fill="var(--mute)">${md(q.h0)}</text><text x=${w - R} y=${H - 7} font-size="13" text-anchor="end" fill="var(--mute)">${md(q.date)}</text>
    </svg></section>`;
}

/* 算部位 */
function Calc(x) { return ['先決定賠多少，再決定買多少', '幾個限制裡最緊的那一個，就是你能買的上限。', html`<${CalcBody} key=${x.code} x=${x} />`]; }
const Kinds = ({ on, pick }) => html`<div class="chips seg3" role="group" aria-label="怎麼買">${[['', '現股'], ['m', '融資'], ['s', '融券']].map(([k, t]) => html`<button type="button" aria-pressed=${String(on === k)} onClick=${() => pick(k)}>${t}</button>`)}</div>`;
const RuleNote = () => html`<small>規定查證到 ${md(RULES.checked)}：融資最高 ${p0(RULES.margin)}，融券保證金最少 ${p0(RULES.short)}，追繳線 ${p0(RULES.line)}。後兩項是股市大跌時的暫時措施，隨時可能改回來，實際成數以券商為準。</small>`;
function CalcBody({ x }) {
  const { a, q, st, put, sum, line } = x, now = x.price(a.code), can = !a.us;
  const [kind, setKind] = useState(''), [rs, setRs] = useState({ m: String(RULES.margin * 100), s: String(RULES.short * 100) });
  const [px, setPx] = useState(now ? String(now) : ''), [own, setOwn] = useState(''), [k, setK] = useState(q && q.ma20 && q.ma20 < q.close ? 'ma' : 'p10'), [why, setWhy] = useState(''), [msg, setMsg] = useState('');
  const P = parseFloat(px) || 0, S = {}, short = kind === 's', last = q && q.h ? q.h.slice(-20) : [];
  if (short) { S.p10 = ['漲 10%', P * 1.1]; S.p20 = ['漲 20%', P * 1.2]; if (q && q.ma20 > P) S.ma = ['漲回月線', q.ma20]; if (last.length) S.low = ['近 20 日最高收盤', Math.max(...last)]; }
  else { S.p10 = ['跌 10%', P * .9]; S.p20 = ['跌 20%', P * .8]; if (q && q.ma20) S.ma = ['跌回月線', q.ma20]; if (last.length) S.low = ['近 20 日最低收盤', Math.min(...last)]; }
  const key = k === 'own' || S[k] ? k : 'p10', stop = key === 'own' ? parseFloat(own) || 0 : Math.round(S[key][1] * 100) / 100, g = core.groupOf(a), rate = x.rate(a.code), R = kind ? (parseFloat(rs[kind]) || 0) / 100 : undefined;
  const r = core.size({ price: P, stop, risk: st.risk, room: sum.room(g), cash: sum.cash, rate, kind: kind || undefined, r: R, line }), mx = Math.max(1, ...r.caps.map(c => c[1]));
  const note = r.bad || (r.n ? `卡在${r.bind}。${r.bind === '題材額度' && sum.sums[g] ? `你已經有不少${g}了。` : ''}` : kind ? `${r.bind}不夠一張。融資融券要整張（1,000 股）才能做，零股只能用現股。` : `${r.bind}不夠買一股，這檔先不要買。`);
  const act = short ? '賣出' : '買進', out = short ? '回補' : '賣';
  const add = () => {
    if (!r.n) return setMsg(r.bad || '額度是 0 股，沒有加入。');
    if (!why.trim()) return setMsg(`先寫下為什麼${short ? '放空' : '買'}，再加入。`);
    const b = !a.us && quote('0050');
    put(o => ({ logs: [{ id: String(Date.now()), code: a.code, n: r.n, cost: P, stop, fx: rate, why: why.trim(), date: today(), bench: b ? b.close : null, ...(kind ? { kind, r: R } : {}) }, ...o.logs], px: q ? o.px : { ...o.px, [a.code]: P } }));
    setWhy(''); setMsg(`已加入 ${a.name}${kind ? core.KIND[kind] : ''} ${f0(r.n)} 股。這裡只是記錄，下單還是要到券商。`);
  };
  return html`<div class="cols"><section class="half stack">
    <div><b>哪一檔</b><div style="font-size:24px;line-height:1.4"><b>${a.name}</b> <small>${a.code}</small></div><small>${clsOf(a)}。要換一檔，用最上面的搜尋。</small>${q && (q.p || q.w && q.w.k === 1 || q.flag) && html`<p><span class="tag">${q.p ? `處置到 ${md(q.p.t)}` : q.w && q.w.k === 1 ? '再一次注意就可能處置' : q.flag + '股'}</span></p>`}</div>
    ${can && html`<div><${Kinds} on=${kind} pick=${v => { setKind(v); setK('p10'); setMsg(''); }} />
      ${kind && html`<div class="two" style="margin-top:12px"><label class="f"><span>${kind === 'm' ? '融資成數' : '保證金成數'}（%）</span><input id="rr" type="number" inputmode="decimal" min="1" step="any" value=${rs[kind]} onInput=${e => setRs({ ...rs, [kind]: e.target.value })} /></label></div><${RuleNote} />`}
      ${kind && q && q.cr === 0 && html`<p class="warn" style="margin:10px 0 0">這檔目前不在可以融資融券的名單裡。</p>`}${kind === 'm' && q && q.adj && html`<p class="warn" style="margin:10px 0 0">這檔的融資成數被調降過，請先問券商能借幾成。</p>`}
      ${short && html`<p class="warn" style="margin:10px 0 0">目前禁止在平盤以下放空，賣出價不能低於前一天收盤${now ? `（${fp(now)}）` : ''}。${q && q.st ? `而且 ${md(q.st[0])} 到 ${md(q.st[1])} 停止融券。` : ''}股價可以一直漲，所以融券的虧損沒有上限。</p>`}</div>`}
    <label class="f"><span>${act}價格（${a.us ? '美元' : '元'}）</span>${stale(a) && html`<small class="oc">先帶入的是 ${stale(a)} 的舊價格，請改成現價。</small>`}<input id="px" type="number" inputmode="decimal" min="0" step="any" value=${px} onInput=${e => { setPx(e.target.value); setMsg(''); }} /></label>
    ${a.us && html`<label class="f"><span>1 美元換多少台幣</span><input id="fx" type="number" inputmode="decimal" min="0" step="any" value=${x.fx} onChange=${e => { const n = parseFloat(e.target.value); put({ fx: n > 0 ? n : null }); }} /><small>${mkt.fx ? `${md(mkt.fx.date)} 的匯率是 ${mkt.fx.usd}。清空就會用每天更新的匯率。` : ''}</small></label>`}
    <div><div class="line"><label for="risk"><b>這一筆最多賠多少</b></label><b>${f0(st.risk)} 元</b></div><input id="risk" type="range" min="1000" max=${Math.max(30000, Math.round(st.capital / 10000) * 1000)} step="1000" value=${st.risk} onInput=${e => put({ risk: +e.target.value })} /><small>約是本金的 ${p1(st.risk / st.capital)}</small></div>
    <div><b>${short ? '漲' : '跌'}到哪裡就${out}</b><div class="two pick" role="group" aria-label=${out + '價'} style="margin-top:6px">${Object.entries(S).map(([i, [t, v]]) => html`<button type="button" aria-pressed=${String(key === i)} onClick=${() => { setK(i); setMsg(''); }}><span>${t}</span><b>${P || i === 'ma' || i === 'low' ? money(a, v) : '先輸入價格'}</b></button>`)}</div>
      <label class="f" style="margin-top:10px"><span style="font-weight:400">或自己填</span><input id="own" type="number" inputmode="decimal" min="0" step="any" value=${own} onFocus=${() => setK('own')} onInput=${e => { setOwn(e.target.value); setK('own'); setMsg(''); }} /></label></div>
    <label class="f"><span>為什麼${short ? '放空' : '買'}</span><input id="why" type="text" maxlength="200" value=${why} placeholder="例如：營收連三個月成長" onInput=${e => { setWhy(e.target.value); setMsg(''); }} /></label>
  </section>
  <section class="half wash"><div>最多${short ? '放空' : '買'}</div><div class="big">${f0(r.n)}<span>股</span></div><p style="margin:6px 0 20px">${note}</p>
    ${r.caps.map(([t, v]) => html`<div class="meter"><span class="line" style="height:auto;background:none"><span>${t}</span><b>${f0(v)} 股</b></span><div><i style=${`width:${v / mx * 100}%;background:${t === r.bind ? 'var(--tape)' : 'var(--ink)'}`}></i></div></div>`)}
    <div class="two" style="margin:14px 0 20px"><div><small>${kind === 'm' ? '自備款' : short ? '保證金' : '要花（台幣）'}</small><br /><b style="font-size:22px">${f0(r.cost || 0)} 元</b></div><div><small>照計畫${out}會賠（台幣）</small><br /><b style="font-size:22px">${f0(r.loss || 0)} 元</b></div>
      ${kind && !r.bad && html`<div><small>${kind === 'm' ? '向券商借' : '放空的市值'}</small><br /><b style="font-size:22px">${f0(kind === 'm' ? r.whole * R : r.whole)} 元</b></div><div><small>${kind === 'm' ? '跌' : '漲'}到這裡會追繳</small><br /><b style="font-size:22px">${fp(r.call)} 元</b></div>`}</div>
    ${kind && !r.bad && r.early && html`<p class="warn">還沒到你設的${out}價，就會先被追繳。請把${out}價設得近一點，或改用現股。</p>`}
    <button type="button" class="btn wide" onClick=${add}>記成持股</button><p class="msg" role="status" style="margin-top:10px">${msg}</p>
    <small>沒算手續費和稅${kind === 'm' ? '，也沒算融資利息' : ''}。${kind ? '追繳價是只看這一筆算的，券商看的是整個信用帳戶。' : ''}${short ? '台股連續漲停可能買不回來' : '台股連續跌停可能賣不掉'}${a.us ? '，美股開盤可能直接跳過你的賣出價' : ''}，實際虧損會更多。</small></section></div>`;
}

/* 持股 */
function Hold(x) {
  const { sum } = x, t = sum.top, over = t && t[1] > sum.cap;
  return [!sum.open.length ? '還沒有持股' : !t ? '沒有集中在單一題材' : `${t[0]}佔${over ? '' : '總資產'} ${p1(t[1] / sum.total)}${over ? '，超過你的上限' : ''}`, `總資產 ${f0(sum.total)} 元，其中現金 ${f0(sum.cash)} 元。`, html`<${HoldBody} x=${x} />`];
}
function HoldBody({ x }) {
  const { st, put, sum } = x, [shock, setShock] = useState(30), [sel, setSel] = useState(null), [cap, setCap] = useState(String(st.capital));
  const t = sum.top, over = t && t[1] > sum.cap, seg = ['#3f7f9f', '#2d6480', '#54708f'], hit = t ? sum.net[t[0]] * shock / 100 : 0, wide = Math.max(sum.total, sum.open.reduce((v, l) => v + Math.max(0, sum.w(l)), 0));
  const capIn = e => { setCap(e.target.value); const n = parseFloat(e.target.value); if (n > 0) put({ capital: n }); };
  return html`
    ${sum.cash < 0 && html`<p class="warn">持股用掉的錢比你設的本金多 ${f0(-sum.cash)} 元。請調高下面的本金。</p>`}
    ${sum.open.length > 0 && html`<div class="seg">${sum.open.map((l, i) => html`<div style=${`width:${Math.max(0, sum.w(l)) / wide * 100}%;background:${seg[i % 3]}`} title=${all[l.code] ? all[l.code].name : l.code}><span>${all[l.code] ? all[l.code].name : l.code}</span><b>${Math.round(sum.w(l) / sum.total * 100)}%</b></div>`)}${sum.cash > 0 && html`<div style=${`width:${sum.cash / sum.total * 100}%;background:var(--pan)`}><span>現金</span><b>${Math.round(sum.cash / sum.total * 100)}%</b></div>`}</div>`}
    ${x.acct && html`<${Acct} x=${x} />`}
    <div class="cols" style="margin-bottom:28px;gap:24px 56px">
      <label class="f" style="flex:1 1 200px"><span>投資本金（元）</span><input id="cap" type="number" inputmode="numeric" min="1" step="1000" value=${cap} onInput=${capIn} /></label>
      <div style="flex:1 1 280px"><div class="line"><label for="limit"><b>同一個題材最多佔</b></label><b>${st.limit}%</b></div><input id="limit" type="range" min="10" max="80" step="5" value=${st.limit} onInput=${e => put({ limit: +e.target.value })} /><p>${!t ? `單一題材最多 ${f0(sum.cap)} 元。` : over ? `已經超過 ${f0(t[1] - sum.cap)} 元，先不要再買${t[0]}。` : `${t[0]}還能再買 ${f0(sum.room(t[0]))} 元。`}</p></div>
      ${t && html`<div style="flex:1 1 280px"><div class="line"><label for="shock"><b>如果${t[0]}一起跌</b></label><b>${shock}%</b></div><input id="shock" type="range" min="5" max="50" step="5" value=${shock} onInput=${e => setShock(+e.target.value)} /><p>你會${hit < 0 ? '多' : '少'} <b>${f0(Math.abs(hit))}</b> 元，佔總資產 ${p1(Math.abs(hit) / sum.total)}</p></div>`}
    </div>
    ${sum.open.length > 0 && html`<div class="tbl"><table><thead><tr><th scope="col">股票</th><th scope="col">成本<br />收盤</th><th scope="col">帳面損益</th><th scope="col">出場價</th><th scope="col">動作</th></tr></thead><tbody>
      ${sum.open.map(l => { const a = all[l.code], p = x.price(l.code), mine = core.own(l), pl = p ? sum.w(l) - (l.kind === 's' ? mine + core.held(l) - core.paid(l) : mine) : 0, call = core.callPrice(l, x.line); return html`<tr key=${l.id}><th scope="row"><a href=${`#stock/${l.code}`} style="color:inherit"><b>${a ? a.name : l.code}</b></a><small>${l.kind ? core.KIND[l.kind] + ' ' : ''}${f0(l.n)} 股</small></th><td>${money(a, l.cost)}<br />${p ? money(a, p) : '沒有行情'}</td><td class=${tone(pl)}><b>${signed(pl)}</b><small class=${tone(pl)}>${pct(pl / mine * 100)}</small></td><td class=${p && hitStop(l, p) ? 'oc' : ''}>${money(a, l.stop)}${l.kind ? html`<small class=${p && (l.kind === 'm' ? p <= call : p >= call) ? 'oc' : ''}>追繳 ${fp(call)}</small>` : ''}</td><td><button type="button" class="btn alt sm" aria-expanded=${String(sel === l.id)} onClick=${() => setSel(sel === l.id ? null : l.id)}>管理</button></td></tr>`; })}</tbody></table></div>
      ${sum.open.filter(l => l.id === sel).map(l => html`<${Manage} key=${l.id} l=${l} x=${x} done=${() => setSel(null)} />`)}`}
    <${AddOld} x=${x} /><p class="s" style="margin-top:20px">帳面損益沒扣出場的手續費和稅，融資已經扣掉估計的利息。信用交易的百分比，是和你自己拿出來的錢比。題材上限用整筆市值計算，融資借來的部分也算。同一個題材的台股和美股會合併計算。大盤、高股息、主動式、海外、債券和平衡型 ETF，以及台積電和日月光，不受單一題材上限限制，產業股則以產業計算。</p>`;
}
function Acct({ x }) {
  const { acct, line, mrate, put } = x, c = acct, top = Math.max(3, c.ratio), at = v => Math.min(100, (v - 1) / (top - 1) * 100);
  return html`<section class=${'wash' + (c.called ? ' hot' : '')} style="margin-bottom:32px"><div class="cols" style="gap:20px 56px"><div style="flex:1 1 220px"><div>整戶維持率</div><div class="big" style="font-size:76px">${p0(c.ratio)}</div>
      <p>${c.called ? html`<b class="oc">低於追繳線。</b>估計要補 ${f0(c.need)} 元，請馬上和券商確認。` : c.drop != null ? `融資的股票再一起跌 ${p1(c.drop)}，就會碰到追繳線。` : '融資和融券合併計算。融券的股票上漲，維持率也會往下掉。'}</p></div>
    <div style="flex:2 1 320px"><div class="gauge" aria-hidden="true"><i style=${`width:${Math.max(0, at(c.ratio))}%;background:${c.called ? 'var(--warn)' : 'var(--ink)'}`}></i><u style=${`left:${at(line)}%`}></u>${line !== RULES.normal && html`<u class="dash" style=${`left:${at(RULES.normal)}%`}></u>`}</div>
      <p class="s">實線是現在的追繳線 ${p0(line)}${line !== RULES.normal ? `，虛線是平常的 ${p0(RULES.normal)}。${c.ratio < RULES.normal ? '一旦改回來，你馬上會被追繳。' : ''}` : '。'}</p>
      <div class="two" style="margin-top:14px"><label class="f"><span>追繳線（%）</span><input id="line" type="number" inputmode="decimal" min="100" max="166" step="any" value=${Math.round(line * 1000) / 10} onChange=${e => { const n = +e.target.value; put({ line: n >= 100 && n <= 166 ? n / 100 : null }); }} /></label><label class="f"><span>融資年利率（%）</span><input id="mrate" type="number" inputmode="decimal" min="0" max="20" step="any" value=${Math.round(mrate * 10000) / 100} onChange=${e => { const n = parseFloat(e.target.value); put({ mrate: n >= 0 && n <= 20 ? n / 100 : null }); }} /></label></div></div></div>
    <div style="margin-top:14px"><${RuleNote} /></div></section>`;
}
function Manage({ l, x, done }) {
  const a = all[l.code], short = l.kind === 's', word = short ? '回補' : '賣出', [n, setN] = useState(String(l.n)), [p, setP] = useState(String(x.price(l.code) || l.cost)), [s, setS] = useState(String(l.stop)), [sure, setSure] = useState(false), [msg, setMsg] = useState('');
  const N = Math.floor(+n), P = +p, ok = N > 0 && N <= l.n && P > 0, fx = x.rate(l.code), res = ok ? core.realized(l, N, P, fx, a, x.mrate, today()) : 0;
  const go1 = () => { if (!ok) return setMsg(`股數要在 1 到 ${f0(l.n)} 之間，價格要大於 0。`); const b = !(a && a.us) && quote('0050'); x.put(o => ({ logs: core.sell(o.logs, l.id, N, { date: today(), price: P, fx, res, bench: b ? b.close : null }) })); done(); };
  return html`<section class="wash" style="margin-top:16px;width:100%"><h2>${a ? a.name : l.code}${l.kind ? ' ' + core.KIND[l.kind] : ''}</h2>
    ${l.kind && html`<p style="margin-bottom:16px">${l.kind === 'm' ? `借了 ${f0(core.loan(l))} 元，自備款 ${f0(core.own(l))} 元，到今天的利息約 ${f0(core.interest(l, x.mrate, today()))} 元。` : `保證金 ${f0(core.own(l))} 元，賣出的價款 ${f0(core.held(l))} 元押在券商。`}這一筆的維持率約 ${p0(core.ratioOf(l, x.sum.val(l)))}。</p>`}
    <div class="cols" style="gap:24px 48px">
    <div class="half stack"><div class="two"><label class="f"><span>${word}幾股</span><input id="sn" type="number" inputmode="numeric" min="1" max=${l.n} value=${n} onInput=${e => setN(e.target.value)} /></label><label class="f"><span>${word}價格</span><input id="sp" type="number" inputmode="decimal" min="0" step="any" value=${p} onInput=${e => setP(e.target.value)} /></label></div>
      <p>${ok ? html`扣掉估計的手續費和稅${l.kind === 'm' ? '、利息' : ''}，${res >= 0 ? '賺' : '賠'} <b class=${tone(res)}>${f0(Math.abs(res))}</b> 元` : ' '}</p><button type="button" class="btn" onClick=${go1}>記錄${word}</button><p class="msg" role="status">${msg}</p></div>
    <div class="half stack"><label class="f"><span>改${word}價</span><input id="ss" type="number" inputmode="decimal" min="0" step="any" value=${s} onInput=${e => setS(e.target.value)} /></label>
      <button type="button" class="btn alt" onClick=${() => { if (+s > 0) { x.put(o => ({ logs: o.logs.map(q => q.id === l.id ? { ...q, stop: +s } : q) })); done(); } }}>儲存${word}價</button>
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
    x.put(o => ({ logs: [{ id: String(Date.now()), code: a.code, n, cost, stop, fx: x.rate(a.code), why: f.why.trim() || '開始使用前就有', date: f.date || today(), bench: null, ...(kind ? { kind, r } : {}) }, ...o.logs] }));
    setF({ ...blank, r: f.r }); setMsg(`已加入 ${a.name}${kind ? core.KIND[kind] : ''}。`); };
  if (!on) return html`<button type="button" class="btn alt" style="margin-top:24px" onClick=${() => setOn(true)}>加入我已經有的股票</button>`;
  const rows = [['q', '代號', 'text'], ['n', '股數', 'number'], ['cost', short ? '平均賣出價' : '平均成本', 'number'], ['stop', short ? '漲到多少就回補' : '跌到多少就賣', 'number'], ...(kind ? [['r', kind === 'm' ? '融資成數（%）' : '保證金成數（%）', 'number'], ['date', short ? '賣出日期' : '買進日期', 'date']] : []), ['why', short ? '當初為什麼放空' : '當初為什麼買', 'text']];
  return html`<form class="wash" style="margin-top:24px" onSubmit=${save}><h2>加入我已經有的股票</h2><div style="margin-bottom:16px"><${Kinds} on=${kind} pick=${pick} /></div><div class="cols" style="gap:16px">
    ${rows.map(([k, t, ty]) => html`<label key=${k} class="f" style="flex:1 1 150px"><span>${t}</span><input id=${'old-' + k} type=${ty} step=${ty === 'number' ? 'any' : null} min=${ty === 'number' ? '0' : null} value=${f[k]} onInput=${up(k)} />${k === 'q' && a && html`<small>${a.name}</small>`}</label>`)}</div>
    <button class="btn" style="margin-top:16px">加入</button><p class="msg" role="status" style="margin-top:8px">${msg}</p><small>${kind ? '11/9 以前建立的融券，保證金可能是 90%，請照券商對帳單填。' : `美股成本填美元，匯率用現在的 ${x.fx}。`}</small></form>`;
}

/* 紀錄 */
function Log(x) { return ['賺錢以後，先確認不是運氣', '記下每一筆的理由和結果，累積夠了再決定要不要分享。', html`<${LogBody} x=${x} />`]; }
function LogBody({ x }) {
  const { st, put } = x, [msg, setMsg] = useState(''), done = st.logs.filter(l => l.exit), v = core.versus(st.logs), dd = st.bench ? st.bench.max : 0, tot = done.reduce((s, l) => s + l.exit.res, 0);
  const save = () => { const u = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' })), e = document.createElement('a'); e.href = u; e.download = `invest-backup-${today()}.json`; e.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); setMsg('備份檔已經下載。'); };
  const read = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; try { const o = core.restore(JSON.parse(await file.text())); if (st.logs.length && !confirm(`會用備份裡的 ${o.logs.length} 筆紀錄，取代現在的 ${st.logs.length} 筆。確定嗎？`)) return; put(o); setMsg(`已還原 ${o.logs.length} 筆紀錄。`); } catch (err) { setMsg('讀不懂這個檔案，現在的紀錄沒有變。'); } };
  return html`<div class="cols"><section class="half"><h2>分享給朋友以前</h2><div class="edge">
      <div class="gate"><div class="line"><b>做完至少 30 筆交易</b><b>${done.length} / 30</b></div><div class="prog"><i style=${`width:${Math.min(100, done.length / 30 * 100)}%`}></i></div></div>
      <div class="gate"><b>扣掉成本後贏過 0050</b><div>${v.n ? html`${v.n} 筆台股交易，你${v.mine >= 0 ? '賺' : '賠'} ${f0(Math.abs(v.mine))} 元。同樣的錢同期間買 0050 會${v.base >= 0 ? '賺' : '賠'} ${f0(Math.abs(v.base))} 元。` : '還沒有可以比的交易。'}</div></div>
      <div class="gate"><b>經歷過大盤回檔一成以上</b><div>開始使用到現在，看到的最大回檔是 ${p1(dd)}。</div></div></div>
    <p class="s" style="margin-top:14px">30 筆是最低門檻，不代表策略有效。族群大漲的時候，很多方法看起來都會賺。和 0050 比沒有算配息，開始使用前就有的股票和美股也不列入。</p>
    <h2 style="margin-top:32px">備份</h2><p>紀錄只在這個瀏覽器裡，清除瀏覽資料就會不見。換手機或電腦時，也用備份檔搬過去。</p><div class="chips" style="margin-top:12px;gap:8px"><button type="button" class="btn" onClick=${save}>下載備份</button><button type="button" class="btn alt" onClick=${() => document.getElementById('bk').click()}>從備份還原</button></div><input id="bk" type="file" accept="application/json,.json" hidden onChange=${read} /><p class="msg" role="status" style="margin-top:8px">${msg}</p></section>
    <section class="main"><h2>每一筆當時怎麼想${done.length ? html` <small>已結束的合計 ${signed(tot)} 元</small>` : ''}</h2><div class="edge">
      ${st.logs.map(l => { const a = all[l.code]; return html`<article key=${l.id} class="gate line" style="align-items:flex-start"><div style="flex:1 1 260px;overflow-wrap:anywhere"><b>${a ? a.name : l.code}${l.kind ? core.KIND[l.kind] : ''} ${f0(l.n)} 股</b><div>${l.why}</div><small>${md(l.date)} ${l.kind === 's' ? '賣' : '買'} ${money(a, l.cost)}，${l.kind === 's' ? '漲' : '跌'}到 ${money(a, l.stop)} ${l.kind === 's' ? '回補' : '賣'}${l.exit ? `。${md(l.exit.date)} ${l.kind === 's' ? '回補' : '賣'} ${money(a, l.exit.price)}` : ''}</small></div><b class=${l.exit ? tone(l.exit.res) : ''}>${l.exit ? signed(l.exit.res) + ' 元' : '持有中'}</b></article>`; })}
      ${!st.logs.length && html`<p style="padding:16px 0">還沒有紀錄。在「算部位」按「記成持股」，這裡就會留下當時的理由。</p>`}</div></section></div>`;
}

async function json(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); }
try {
  [cat, mkt] = await Promise.all([json('data/catalog.json'), json(DATA_URL).catch(() => json('data/latest.json'))]);
  news = await json(DATA_URL.replace('latest.json', 'news.json')).catch(() => json('data/news.json')).catch(() => ({}));
  newest = { tw: mkt.date, us: Object.values(mkt.us).reduce((m, q) => q.date > m ? q.date : m, '') };
  all = core.buildIndex(core.addNew(cat, mkt.tw)); core.prune(cat, mkt.tw);
  const root = document.getElementById('app'); root.textContent = ''; render(html`<${App} />`, root);
} catch (e) {
  console.error(e); document.querySelector('.boot').textContent = '讀不到行情。請檢查網路，再重新整理。';
}
