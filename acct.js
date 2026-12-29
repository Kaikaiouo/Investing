// 成績單：整個帳戶照做會怎樣（research/account.mjs 算好的），以及上線以後實際怎樣（track.mjs 每天記的）
import { html, useData, useEffect, useRef, useWidth, kept, Pill, f0, pct, md, tone } from './ui.js';
import { GOOD, keyOf } from './sets.js';

const Y = v => (v * 100).toFixed(1) + '%', wan = v => f0(v * 100) + ' 萬', times = (r, y) => (1 + r) ** y;
export const NAMES = Object.fromEntries(GOOD.map(s => [s[0], s[1]]));
/** 要列出來的做法。[代號, 名稱, 說明, 同時抱幾檔] */
const LIST = [
  ['paper', '平常抱 0050，大跌才撿股票', '大盤在年線下面時，拿一部分買急跌的熱門股', 20],
  ['hold', '一直抱 0050', '買了就不動', 0],
  ['trust240', '投信連買 3 天，又創一年新高', '', 20],
  ['year', '創一年新高', '', 20],
  ['calm', '0050，波動大就減碼', '起伏變成幾倍，就只抱幾分之一', 0],
  ['etf20', '0050，留三成現金等大跌', '比年線低 20% 才加滿，站回年線再減回來', 0],
  ['sell240', '0050，跌破年線就賣', '站回年線再買', 0],
  ['dip20', '只撿急跌的股票', '沒有訊號的時候放現金', 20],
  ['any', '隨便挑熱門股', '用抽的，抽 200 次取中間的結果', 20],
  ['twd', '台幣升值，又站上月線', '', 20], ['back', '跌四成以後站回月線', '', 20], ['season', '站上季線', '', 20], ['foreign', '外資連買 3 天', '', 20], ['kd', 'KD 低檔交叉', '低檔買、高檔賣', 20]
];
/** 從成績單裡拿一種做法。{ year 一年平均, fall 最慘跌多少, three 任選三年贏 0050 的比例 …} */
export const rowOf = (d, id, n) => { const r = d && d.rows.find(r => r[0] === id && r[2] === (n ?? (LIST.find(l => l[0] === id) || [])[3])); return r ? { id, n: r[2], year: r[3], fall: r[4], three: r[5], beat: r[6], lo: r[7], hi: r[8], trades: r[9], a: r[10], b: r[11], worst: r[12] } : null; };

/** 手上一筆錢，怎麼買進大盤。macro.py 每天算，分大盤在年線上面和下面。
 *  回傳 { over, n 幾段時間, one, m3, m6, m12, line, dip }，每種做法 { avg 一年後平均, lose 賠錢的機會, pain 途中賠過一成以上, never 一年都沒買到, better 比一次買好, worst 途中最慘 } */
export const waysIn = (e, over) => { const s = e && e[over ? 'up' : 'dn']; return s && s.rows.length ? { over, n: s.seg, ...Object.fromEntries(s.rows.map(([k, avg, lose, pain, never, better, worst]) => [k, { avg, lose, pain, never, better, worst }])) } : null; };
const WAYS = [['one', '一次買'], ['m3', '分 3 個月'], ['m6', '分 6 個月'], ['m12', '分 12 個月'], ['line', '等站回年線才買'], ['dip', '等再跌一成才買']], P0 = v => (v * 100).toFixed(0) + '%';
function Enter({ x }) {
  const m = useData('macro'), me = useRef(null), L = m && m.line, w = m && m.enter && waysIn(m.enter, L ? L.c.at(-1) > L.m.at(-1) : m.vol.over);
  useEffect(() => { if (w && kept.spot === 'enter') { kept.spot = ''; setTimeout(() => me.current && me.current.scrollIntoView({ block: 'start' }), 120); } }, [!!w]); // 從今日頁點過來的，直接捲到這裡
  if (!w) return ''; const px = x.price('0050'), cash = x.sum.cash;
  return html`<section ref=${me} style="scroll-margin-top:16px"><h2>手上有現金，一次買還是分批買</h2>
    <p>現在大盤在年線${w.over ? '上' : '下'}面。${m.enter.from.slice(0, 4)} 年以來，同樣情況的每一天都試著拿一筆錢買進大盤，看一年後：</p>
    <div class="tbl"><table><thead><tr><th scope="col">怎麼買</th><th scope="col">一年後<br />平均</th><th scope="col">一年後<br />賠錢</th><th scope="col">途中賠過<br />一成以上</th></tr></thead><tbody>${WAYS.filter(([k]) => w[k]).map(([k, t]) => html`<tr><th scope="row">${k === 'one' ? html`<b>${t}</b>` : t}</th><td><b class=${tone(w[k].avg)}>${pct(w[k].avg * 100)}</b></td><td>${P0(w[k].lose)}</td><td>${P0(w[k].pain)}</td></tr>`)}</tbody></table></div>
    <p style="margin-top:12px"><b>一次買平均賺得多，因為錢早點進場。</b>分批賺得少一點，換到的是途中比較好過：分 6 個月，賠過一成以上的機會從 ${P0(w.one.pain)} 降到 ${P0(w.m6.pain)}。${px && cash >= px * 6 ? `照你記的現金 ${f0(cash)} 元，分 6 個月就是每個月 ${f0(cash / 6)} 元，用 ${md(x.quote('0050').date)} 的收盤算，大約 ${f0(Math.floor(cash / 6 / px))} 股 0050。` : ''}</p>
    <p style="margin-top:8px"><b>等訊號再買，多半比較差。</b>${w.line ? `等站回年線才買，只有 ${P0(w.line.better)} 的時候比一次買好。` : ''}等再跌一成才買，${P0(w.dip.never)} 的時候一年內都等不到。</p>
    <p style="margin-top:8px"><b>但是要先知道：</b>遇到 2008 年那種大跌，一次買途中最慘賠 ${P0(-w.one.worst)}，分 6 個月也賠 ${P0(-w.m6.worst)}，分批擋不住。所以只放幾年內用不到的錢。</p>
    <p class="s" style="margin-top:8px">用加權指數含股利計算，和 0050 走勢接近。這些日子很多是連在一起的，分開來看只有 ${w.n} 段。過去台股整體上漲，早買才會占便宜，以後不一定。</p></section>`;
}

export function Score(x) { return ['成績單', '', html`<${Body} x=${x} />`]; }
function Body({ x }) {
  const d = useData('account'), t = useData('track'), ev = useData('evidence'), one = ev && (ev.stock.rules[keyOf(GOOD[0][2])] || {}).x20;
  if (!d) return html`<p class="edge" style="padding-top:18px">${d === false ? '讀不到成績單，請稍後重新整理。' : '正在讀取成績單…'}</p>`;
  const len = (Date.parse(d.to) - Date.parse(d.from)) / 864e5 / 365.25, hold = rowOf(d, 'hold'), best = rowOf(d, 'paper'), rows = LIST.map(l => [l, rowOf(d, l[0])]).filter(r => r[1]).sort((a, b) => b[1].year - a[1].year), most = times(rows[0][1].year, len), kd = rowOf(d, 'kd');
  const five = rowOf(d, 'year', 5), many = rowOf(d, 'year', 20), last = d.byYear.at(-1), up = d.byYear.filter(r => r[1] - r[2] >= 3).map(r => r[0]);
  return html`<h1>照訊號買股票，大多沒贏過一直抱 0050</h1>
    <p style="max-width:46em;margin:12px 0 26px">2012 年拿 100 萬，照每一種做法做到 ${+d.to.slice(0, 4)} 年 ${+d.to.slice(5, 7)} 月。手續費、交易稅和買賣價差都扣掉了，股利也算進去。</p>
    <div class="race cap"><span>做法</span><span>100 萬變成</span><span></span><span>一年平均</span><span>最慘</span></div>
    ${rows.map(([[id, name, sub], r]) => { const m = times(r.year, len); return html`<div class=${`race${id === 'hold' ? ' base' : r.year > hold.year ? ' win' : ''}`}><span><b>${name}</b>${sub && html`<small>${sub}</small>`}</span><b class=${m < 1 ? 'n dn' : 'n'}>${wan(m)}</b><span class="lane" aria-hidden="true"><i style=${`width:${Math.max(.4, m / most * 100)}%`}></i><u style=${`left:${times(hold.year, len) / most * 100}%`}></u></span><span class=${r.year < 0 ? 'dn' : ''}>${pct(r.year * 100)}</span><span>${pct(r.fall * 100, 0)}</span></div>`; })}
    <p class="s" style="margin-top:10px">直線是一直抱 0050。買個股的做法，同時最多抱 20 檔，每檔放總資產的 5%。只從每年年初成交最熱的 150 檔裡挑，包含後來下市的。</p>
    <div class="cols" style="margin-top:44px"><div class="main">
      <section><h2>為什麼一次一次看有用，整個帳戶卻沒贏</h2>
        <p>「創一年新高」買進，之後 20 天平均比別的熱門股多漲${one ? ` ${one[0].toFixed(1)}%` : '一點'}，這是真的。但一年要換 ${Math.round(many.trades)} 檔，每次都有成本，賣掉以後也不一定馬上有下一檔。而 0050 自己一年就漲 ${Y(hold.year)}，要贏它不容易。</p>
        <p style="margin-top:8px"><b>KD 低檔買、高檔賣最慘，100 萬剩 ${wan(times(kd.year, len))}。</b>每次小賠一點，一年進出 ${f0(kd.trades)} 次，就磨光了。</p></section>
      <section><h2>唯一比較好的：平常抱 0050，大跌才撿股票</h2>
        <ol class="plain"><li>平常全部放 0050，不管新聞。</li><li>大盤收盤跌破年線以後，才開始看「急跌」：成交熱絡的股票，收盤比月線低 20% 以上。</li><li>隔天開盤，賣一點 0050 去買。每檔放總資產的 5%，最多 20 檔。同一天太多檔，先買成交金額大的。</li><li>買的時候本來就在月線下面，所以不用急著賣。等它漲回月線、之後又跌破，或是抱滿 60 個交易日，隔天開盤賣掉，換回 0050。</li></ol>
        <p style="margin-top:12px">一年平均 <b>${Y(best.year)}</b>，比一直抱多 ${((best.year - hold.year) * 100).toFixed(1)}%。任選連續三年，${Math.round(best.three * 100)}% 的時候贏過 0050。把門檻、均線、賣法換成 ${d.near.n} 種組合，${d.near.win} 種贏，${d.near.two} 種在 2020 年以前和以後都贏，所以不是剛好挑到好看的數字。</p>
        <h3 style="margin:26px 0 2px">每年比一直抱 0050 多賺或少賺</h3><${Diff} rows=${d.byYear} />
        <p><b>但是要先知道：</b>好處集中在 ${up.join('、')} 這幾次大跌，其他年份幾乎一樣。${last[1] < last[2] ? `${last[0]} 年到 ${+d.to.slice(5, 7)}/${+d.to.slice(8)} 還輸 ${(last[2] - last[1]).toFixed(1)}%。` : ''}最慘的時候整個帳戶少了 ${Math.abs(best.fall * 100).toFixed(0)}%，比一直抱還多一點。領先的幅度，也還沒有大到能完全排除是運氣。</p></section>
      <${Enter} x=${x} />
      <section><h2>手上的 0050，跌破年線要不要賣</h2><p>從過去看，不用。跌破就賣、站回再買，一年平均 ${Y(rowOf(d, 'sell240').year)}；波動變大就減碼，${Y(rowOf(d, 'calm').year)}；一直抱，${Y(hold.year)}。</p><p style="margin-top:8px">減碼換到的是最慘的時候少跌一點：分別是 ${Y(-rowOf(d, 'sell240').fall)}、${Y(-rowOf(d, 'calm').fall)}，一直抱是 ${Y(-hold.fall)}。如果你撐不過跌三成，應該一開始就少買，而不是跌了才賣。</p><p style="margin-top:8px"><b>留現金等大跌再加碼，也沒有比較好。</b>平常只抱七成，比年線低 20% 才加滿，一年平均 ${Y(rowOf(d, 'etf20').year)}。大跌不常來，等的時候少賺的，比撿到的便宜多。</p></section>
      <section><h2>同一天很多檔都符合，先買哪一檔</h2><p>試過 16 種排法，像是漲最多的、量最大的、投信買最多的，沒有一種在前後兩段時間都比較好。所以不用花時間挑最好的一檔，<b>分散比較有用</b>：同樣買創一年新高，同時抱 5 檔，運氣好和運氣差一年差 ${((five.hi - five.lo) * 100).toFixed(0)} 個百分點；抱 20 檔，只差 ${((many.hi - many.lo) * 100).toFixed(0)} 個。</p></section>
    </div><aside class="side"><${Track} x=${x} t=${t} /></aside></div>
    <details><summary>這些數字怎麼算的，可信嗎</summary><ul class="plain" style="max-width:50em;margin-top:8px"><li>訊號是收盤後才知道的，所以都用隔天開盤價買賣。開盤就鎖漲停的算買不到，鎖跌停的算賣不掉。</li><li>手續費用 0.1425%，沒有打折；股票交易稅 0.3%，ETF 0.1%；股票買賣再各多算 0.1% 的價差。把價差加到三倍，前三名的順序沒有變，常常進出的會更差。</li><li>同一天的訊號比空位多時，用抽的，抽 ${d.runs} 次取中間的結果。「平常抱 0050，大跌才撿股票」固定先買成交金額大的，不抽。</li><li>用另一套獨立寫的程式重算過，每年報酬差不到 0.1 個百分點。</li><li>過去 15 年台股整體漲很多，0050 裡台積電占的比重很高，以後不一定一樣。</li></ul></details>`;
}

/** 每年的差距 */
function Diff({ rows }) {
  const [ref, w] = useWidth(600), v = rows.map(r => Math.round((r[1] - r[2]) * 10) / 10), hi = Math.max(1, ...v), lo = Math.min(-1, ...v), T = 22, B = 22, H = 190, k = (H - T - B - 20) / (hi - lo), z = T + hi * k, s = w / rows.length;
  return html`<svg ref=${ref} class="diff" style=${`height:${H}px`} role="img" aria-label=${rows.map((r, i) => `${r[0]} 年 ${v[i]}%`).join('，')}><path d=${`M0 ${z}H${w}`} stroke="var(--edge)" />${rows.map((r, i) => html`<rect x=${i * s + s * .16} width=${s * .68} y=${v[i] > 0 ? z - v[i] * k : z} height=${Math.max(1.5, Math.abs(v[i]) * k)} fill=${`var(--${v[i] > 0 ? 'upf' : v[i] < 0 ? 'dnf' : 'edge'})`}><title>${r[0]} 年：照做 ${r[1]}%，一直抱 ${r[2]}%</title></rect>
    ${Math.abs(v[i]) >= 1 && html`<text x=${i * s + s / 2} y=${v[i] > 0 ? z - v[i] * k - 6 : z - v[i] * k + 15} text-anchor="middle" font-size=${w < 480 ? 11 : 13} font-weight="700" fill=${`var(--${v[i] > 0 ? 'up' : 'dn'})`}>${v[i] > 0 ? '+' : '−'}${Math.abs(v[i]).toFixed(Math.abs(v[i]) >= 10 ? 0 : 1)}</text>`}<text x=${i * s + s / 2} y=${H - 4} text-anchor="middle" font-size=${w < 480 ? 11 : 13} fill="var(--mute)">${r[0].slice(2)}</text>`)}</svg>`;
}

/** 上線以後的實際成績：公開的模擬帳戶，和每一種買法的答案 */
function Track({ x, t }) {
  if (!t) return html`<div class="wash"><h2>上線以後的實際成績</h2><p>${t === false ? '還沒有紀錄。第一筆會在下一次收盤更新後出現。' : '正在讀取…'}</p></div>`;
  const a = t.acct, e = a.eq.at(-1), days = a.eq.length, name = c => x.all[c] ? x.all[c].name : c, gone = v => (v / 1e6 - 1) * 100;
  const per = Object.keys(NAMES).map(k => { const l = t.sig.filter(s => s[1] === k), f = l.filter(s => s[3] != null), m = i => f.reduce((s, v) => s + v[i], 0) / f.length * 100; return { k, n: l.length, done: f.length, own: f.length ? m(3) : null, all: f.length ? m(4) : null, now: t.now && t.now[k] }; });
  return html`<div class="live"><h2>上線以後的實際成績</h2><p>${md(t.start)} 收盤起，每天自動記錄，不能回頭改。用的就是左邊那種「平常抱 0050，大跌才撿股票」。</p>
    ${e ? html`<div class="duo"><div><small>模擬帳戶，100 萬變成</small><b>${f0(e[1])}</b><${Pill} v=${gone(e[1])} /></div><div><small>同一天全部買 0050</small><b>${f0(e[2])}</b><${Pill} v=${gone(e[2])} /></div></div>${days > 4 ? html`<${Two} eq=${a.eq} />` : ''}<p class="s">第 ${days} 個交易日，到 ${md(e[0])} 收盤。${days < 250 ? '時間還短，先當紀錄看，不要當證據。' : ''}</p>` : html`<p><b>下一個交易日開盤開始，收盤後會有第一個數字。</b></p>`}
    ${a.buy.length > 0 && html`<h3 style="margin-top:20px">下一個交易日開盤要買</h3><p>${a.buy.map(c => html`<button type="button" class="lnk" onClick=${() => x.go('stock', c)}>${name(c)}</button>`)}</p>`}
    ${a.hold.length > 0 && html`<h3 style="margin-top:20px">現在抱著 ${a.hold.length} 檔</h3><div class="edge">${a.hold.map(h => html`<button type="button" class="row line" onClick=${() => x.go('stock', h.c)}><span>${name(h.c)} <small>${md(h.on)} 買</small></span><${Pill} v=${(h.px * h.q / h.m - 1) * 100} /></button>`)}</div>`}
    ${a.deals.length > 0 && html`<h3 style="margin-top:20px">賣掉的 ${a.deals.length} 筆</h3><div class="edge">${a.deals.slice(-6).reverse().map(v => html`<button type="button" class="row line" onClick=${() => x.go('stock', v[0])}><span>${name(v[0])} <small>${md(v[1])} 到 ${md(v[2])}</small></span>${v[5] != null && html`<${Pill} v=${v[5] * 100} />`}</button>`)}</div>`}
    <h3 style="margin-top:26px">每一種買法的答案</h3><p class="s">訊號出現的隔天開盤買，20 個交易日以後，和同一天的其他熱門股比。</p>
    <div class="edge" style="margin-top:8px">${per.map(r => html`<div class="row"><b>${NAMES[r.k]}</b> <small>記了 ${r.n} 次</small><br />${r.done ? html`滿 20 天的 ${r.done} 次，平均 <b class=${tone(r.own)}>${pct(r.own)}</b>，其他熱門股 ${pct(r.all)}` : r.now ? html`還沒滿 20 天。目前平均 <b class=${tone(r.now[1])}>${pct(r.now[1] * 100)}</b>，其他熱門股 ${pct(r.now[2] * 100)}` : r.n ? '等下一個交易日開盤' : '還沒出現'}</div>`)}</div></div>`;
}
function Two({ eq }) {
  const [ref, w] = useWidth(320), H = 120, all = eq.flatMap(r => [r[1], r[2]]), lo = Math.min(...all), hi = Math.max(...all), X = i => i / (eq.length - 1) * w, Yy = v => 8 + (hi - v) / (hi - lo || 1) * (H - 16), p = k => eq.map((r, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Yy(r[k]).toFixed(1)}`).join('');
  return html`<svg ref=${ref} class="diff" style=${`height:${H}px;margin-top:10px`} role="img" aria-label="模擬帳戶和 0050 的走勢"><path d=${p(2)} fill="none" stroke="var(--edge)" stroke-width="2" stroke-dasharray="3 4" /><path d=${p(1)} fill="none" stroke="var(--ink)" stroke-width="2.5" /></svg><p class="s">實線是模擬帳戶，虛線是一直抱 0050。</p>`;
}
