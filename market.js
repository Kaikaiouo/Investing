// 今日頁：大盤在哪裡、和國外比、貴不貴、什麼在推動，以及消息反應了沒。數字全部由 macro.py 每天算好。
import { html, useState, useEffect, pct, f0, fp, signed, tone, Pill, md, today, json } from './ui.js';
import { DATA_URL } from './config.js';
import { Plays, Works } from './test.js';

let got = null;
/** 讀大盤資料，一次就好。null 讀取中、false 讀不到 */
export function useMacro() {
  const [d, set] = useState(got);
  useEffect(() => { let live = true; if (!got) json(DATA_URL.replace('latest', 'macro')).catch(() => json('data/macro.json')).then(v => { got = v; if (live) set(v); }, () => live && set(false)); return () => { live = false; }; }, []);
  return d;
}
const wait = d => html`<p class="edge" style="margin-top:20px;padding-top:18px">${d === false ? '讀不到大盤資料，請稍後重新整理。' : '正在讀取大盤資料…'}</p>`;
const n1 = v => Math.abs(v).toFixed(1), fall = v => `${v < 0 ? '跌' : '漲'} ${n1(v)}%`;
const mood = x => x >= 1.6 ? '波動很大' : x >= 1.2 ? '波動偏大' : x >= .8 ? '波動正常' : '很平靜';

export function Market(x) {
  const d = useMacro(); if (!d) return ['今日', '', wait(d)];
  const v = d.vol, ix = d.mk[0], big = v.x >= 1.2, now = v.rows.find(r => v.x > r.a && v.x <= r.b) || v.all, size = Math.round(10 / v.x);
  const title = `大盤在年線${v.over ? '上面' : '下面'}，${mood(v.x)}`;
  return [title, '', html`<h1>${title}</h1>
    <p style="max-width:46em;margin:12px 0 30px">最近 20 天的波動是平常的 <b>${v.x.toFixed(1)} 倍</b>。以前這種時候，隔天跌 3% 以上的機會是 <b>${now.dn}%</b>，平常是 ${v.all.dn}%；但 20 天後上漲的機會是 ${now.w20}%，和平常的 ${v.all.w20}% 差不多。${big ? `所以看不出漲跌，但看得出起伏會多大。想讓每天的起伏和平常一樣，部位大約要縮到${size >= 10 ? '原來的大小' : `${'零一二三四五六七八九'[size]}成`}。` : ''}</p>
    <div class="cols mine-first"><div class="main"><${Works} over=${v.over} />
      <${Where} d=${d} ix=${ix} /><${Gap} d=${d} /><${Cost} d=${d} /><${Drive} d=${d} />${d.flow && html`<${Money} d=${d} />`}</div>
      <aside class="side"><h2>你的劇本</h2><${Plays} x=${x} />${x.mine}</aside></div>
    <p class="s" style="margin-top:26px">資料到台股 ${md(d.date)}、美股 ${md(d.mk[3].d)}。機會是用 ${d.vol.from.slice(0, 4)} 年以來每一天統計的，不保證以後也一樣。韓國、日本、中國和歐洲用美國掛牌的 ETF 代表，已經換成美元。${Object.keys(d.errors || {}).length ? html`<b>這次有 ${Object.keys(d.errors).length} 項資料沒有更新，用的是上一次的。</b>` : ''}</p>`];
}

/** 一年高低之間的位置 */
function Where({ d, ix }) {
  const deep = d.mk.filter(m => ['sx', 'kr', 'nq', 'sp', 'jp'].includes(m.k)), same = deep.filter(m => m.hi <= ix.hi + 5), less = deep.filter(m => m.hi > ix.hi + 5), say = l => l.map(m => `${m.n} ${n1(m.hi)}%`).join('、');
  return html`<section><h2>台股離一年高點 ${n1(ix.hi)}%</h2><p class="s">${same.length ? `跌得差不多或更深的有${say(same)}。` : ''}${less.length ? `跌得比較少的有${say(less)}。` : ''}</p>
    <div class="rng cap"><span>市場</span><span>一年最低到最高，直線是年線</span><span>離高點</span><span>20 天</span><span>60 天</span></div>
    ${d.mk.map(m => html`<div class=${'rng' + (m.k === 'ix' ? ' me' : '')}><span class="nm">${m.n}${(Date.parse(d.date) - Date.parse(m.d)) / 864e5 > 7 ? html`<small>停在 ${md(m.d)}</small>` : ''}</span><span class="span" role="img" aria-label=${`在一年高低之間的 ${m.pos}%`}><i style=${`width:${m.pos}%`}></i><u style=${`left:${Math.max(0, Math.min(100, m.mapos))}%`}></u></span><b>−${n1(m.hi)}%</b><span class=${tone(m.m1)}>${pct(m.m1)}</span><span class=${tone(m.m3)}>${pct(m.m3)}</span></div>`)}</section>`;
}

/** 和最像的市場比，落後還是領先，以前這樣之後補回來了嗎 */
function Gap({ d }) {
  const g = d.gap, [w4, z4] = g.g[4], [w13] = g.g[13], behind = w4 < 0, sum = g.w.reduce((a, v) => a + v, 0), h = behind ? g.lag : g.lead, far = Math.abs(z4) >= 1.5, word = v => `${v < 0 ? '落後' : '領先'} ${n1(v)}%`;
  return html`<section><h2>和最像的市場比，13 週${word(w13)}</h2>
    <p>4 週${word(w4)}，26 週${word(g.g[26][0])}，一年${word(g.g[52][0])}。${far ? `4 週就${behind ? '落後' : '領先'}這麼多，` : `4 週${behind ? '落後' : '領先'}超過平常範圍的情況，`}${g.lag.from.slice(0, 4)} 年以來有 ${h.n} 次：</p>
    <div class="dots" role="img" aria-label=${`${h.n} 次裡有 ${h.half} 次補回一半`}>${Array.from({ length: h.n }, (_, i) => html`<i class=${i < h.half ? 'on' : ''}></i>`)}</div>
    <p><b>只有 ${h.half} 次在三個月內${behind ? '補回' : '吐回'}一半以上。</b>${behind ? '落後不等於會補漲，常常是台股自己有原因。' : '領先不等於會補跌，常常是繼續領先。'}</p>
    <p class="s">最像的組合是標普、費半、日本和韓國，比重每週用過去三年的走勢重新算，現在是 ${Math.round(g.w[3] * 100)}%、${Math.round(g.w[0] * 100)}%、${Math.round(g.w[2] * 100)}%、${Math.round(g.w[1] * 100)}%${sum > 1.03 ? '。加起來超過 100%，是因為台股的起伏比它們大' : sum < .97 ? '。加起來不到 100%，是因為台股的起伏比它們小' : ''}。</p></section>`;
}

/** 本益比、股價淨值比、殖利率，在 2005 年以來的什麼位置 */
function Cost({ d }) {
  const v = d.val, [pe, dy, pb] = v.est, hot = v.pct[2] >= 80 || v.pct[1] <= 20, cheap = v.pct[2] <= 30 && v.pct[0] <= 30, at = (x, i) => Math.max(0, Math.min(100, (x - v.lo[i]) / (v.hi[i] - v.lo[i]) * 100));
  const rows = [['本益比', pe, '倍', v.pct[0], 0, `比 ${v.pct[0]}% 的月份貴`], ['股價淨值比', pb, '倍', v.pct[2], 2, `比 ${v.pct[2]}% 的月份貴`], ['殖利率', dy, '%', v.pct[1], 1, `比 ${100 - v.pct[1]}% 的月份低`]];
  return html`<section><h2>${cheap ? '和自己的過去比，現在偏便宜' : hot ? `跌了 ${n1(d.mk[0].hi)}%，還不算便宜` : '和自己的過去比，價格在中間'}</h2>
    ${rows.map(([t, x, u, p, i, s]) => html`<div class="rng val"><span class="nm">${t}</span><b>${x} ${u}</b><span class="span" role="img" aria-label=${s}><i style=${`width:${i === 1 ? 100 - p : p}%`}></i><u style="left:50%"></u></span><span>${s}</span></div>`)}
    <p class="s" style="margin-top:8px">長條越長代表越貴，中間的直線是一半。用證交所 ${+v.month.slice(4)} 月底公布的大盤數字，照指數漲跌推算到今天，和 ${v.from.slice(0, 4)} 年以來每個月底比。便宜或貴，對一年內的漲跌都幾乎沒有預測力。</p></section>`;
}

/** 什麼和台股一起動 */
function Drive({ d }) {
  const N = { sx: ['費半', v => f0(v), v => pct(v)], fx: ['美元兌台幣', v => v.toFixed(2), v => pct(v, 2)], dx: ['美元指數', v => v.toFixed(2), v => pct(v, 2), 'UUP'], vx: ['VIX 恐慌指數', v => v.toFixed(1), v => `${v > 0 ? '+' : '−'}${n1(v)}`], y2: ['美國 2 年期利率', v => v.toFixed(2) + '%', v => `${v > 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(2)}`], y10: ['美國 10 年期利率', v => v.toFixed(2) + '%', v => `${v > 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(2)}`], oil: ['西德州原油', v => v.toFixed(1), v => pct(v)] };
  const rows = Object.keys(N).filter(k => d.now[k]).map(k => [k, d.now[k]]).sort((a, b) => Math.abs(b[1].r) - Math.abs(a[1].r)), r = d.rate;
  const opp = rows.filter(([k, v]) => v.r <= -.2 && (k === 'fx' || k === 'vx')).map(([k]) => k === 'fx' ? '台幣貶值（數字變大）' : 'VIX 上升'), none = rows.filter(([, v]) => Math.abs(v.r) < .1).map(([k]) => N[k][0]);
  return html`<section><h2>和台股最一起動的是${N[rows[0][0]][0]}</h2>
    <div class="rng drv cap"><span>項目</span><span>現在</span><span>20 天</span><span>和台股一起動的程度</span></div>
    ${rows.map(([k, v]) => html`<div class="rng drv"><span class="nm">${N[k][0]}${N[k][3] ? html`<small>${N[k][3]}</small>` : ''}${(Date.parse(d.date) - Date.parse(v.d)) / 864e5 > 7 ? html`<small>停在 ${md(v.d)}</small>` : ''}</span><b>${N[k][1](v.v)}</b><span>${N[k][2](v.m1)}</span><span class="two-way" role="img" aria-label=${`相關 ${v.r}`}><i style=${v.r > 0 ? `left:50%;width:${v.r * 50}%` : `right:50%;width:${-v.r * 50}%`}></i></span></div>`)}
    <p class="s" style="margin-top:8px">長條往右是同方向，往左是反方向，用最近三年每週的漲跌算。${opp.length ? `${opp.join('和')}的那幾週，台股比較容易跌。` : ''}${none.length ? `${none.join('、')}幾乎看不出關係，影響的是個別產業。` : ''}</p>
    <p><b>匯率能說明今天，猜不到之後。</b>2006 年以來，不管台幣 20 天內升了多少或貶了多少，再過 20 天台股的漲跌都和平常差不多。</p>
    <p>聯準會利率在 ${r.fed[0].toFixed(2)}% 到 ${r.fed[1].toFixed(2)}%，2 年期利率 ${r.y2.toFixed(2)}%。${r.more >= .5 ? '2 年期比較高，代表市場認為接下來兩年的利率平均會比現在高，也就是已經先算進再升息。大家猜得到的部分，通常在公布之前就反映了。' : r.more <= -.5 ? '2 年期比較低，代表市場已經先算進降息。' : '兩個差不多，代表市場沒有預期會大幅調整。'}</p></section>`;
}

/** 外資、投信、期貨、融資 */
function Money({ d }) {
  const f = d.flow, yi = v => v == null ? '沒有' : html`<b class=${tone(v)}>${signed(v)} 億</b>`;
  return html`<section><h2>外資 20 天${f.f[2] < 0 ? '賣超' : '買超'} ${f0(Math.abs(f.f[2]))} 億</h2>
    <div class="tbl"><table><thead><tr><th scope="col"></th><th scope="col">一天</th><th scope="col">5 天</th><th scope="col">20 天</th></tr></thead><tbody>${[['外資', f.f], ['投信', f.t]].map(([t, v]) => html`<tr><th scope="row">${t}</th>${v.map(n => html`<td>${yi(n)}</td>`)}</tr>`)}</tbody></table></div>
    <p style="margin-top:10px">${f.oi ? html`外資在台指期${f.oi[0] < 0 ? '淨空單' : '淨多單'} <b>${f0(Math.abs(f.oi[0]))}</b> 口${f.oi[2] ? `，${f.oi[2]} 天${f.oi[1] < 0 ? '往空方' : '往多方'}移動 ${f0(Math.abs(f.oi[1]))} 口` : ''}${f.oit != null ? `；投信${f.oit < 0 ? '淨空單' : '淨多單'} ${f0(Math.abs(f.oit))} 口` : ''}。` : ''}${f.mg && f.mg.length ? html`上市融資餘額 <b>${f0(f.mg[0])}</b> 億，20 天${f.mg[1] < 0 ? '減少' : '增加'} ${n1(f.mg[1])}%。` : ''}</p>
    <p class="s">${f.oit > 0 && f.oi && f.oi[0] < 0 && Math.abs(f.oit + f.oi[0]) < f.oit * .3 ? '外資的空單和投信的多單幾乎一樣多。投信那邊多半是正 2 這類槓桿型 ETF 要買期貨，外資常常只是另一邊接單的人，' : '外資的期貨空單常常是替手上的股票避險，'}不一定是看壞。</p></section>`;
}

/* 消息 */
const FIRST = { early: '提早反應了', day: '那時候才反應', none: '看不出反應' }, THEN = { new: '之後才幾天，還看不出來', go: '之後繼續往同一個方向走', back: '之後走回來了', flat: '之後沒有明顯方向' };
export function News(x) {
  const d = useMacro(); if (!d) return ['消息', '', wait(d)];
  const h = d.facts && d.facts.hike, left = t => Math.round((Date.parse(t) - Date.parse(today())) / 864e5);
  return ['消息反應了沒', '看台股在消息之前、當天、之後怎麼走，用固定的公式判斷，不憑感覺。', html`<div class="cols"><div class="main">
    ${d.news.map(e => html`<${Item} e=${e} />`)}
    <p class="s" style="margin-top:16px">前 20 天就先往那個方向走，而且幅度超過平常，算「提早反應」。當天超過平常的 1.5 倍，算「那時候才反應」。平常的幅度用消息之前 250 天算。同一天常常不只一件事，所以這是「那段時間台股怎麼走」，不是「這件事造成多少」。這些大事是人工挑的，整理到 ${md(d.checked)}。</p></div>
    <aside class="side"><h2>接下來要注意的日子</h2><div class="edge">${d.soon.map(s => html`<div class="row"><b>${md(s.d)}</b> <small>${left(s.d) <= 0 ? '今天' : `${left(s.d)} 天後`}</small><br />${s.t}${s.s ? html`<br /><small>${s.s}</small>` : ''}</div>`)}</div>
      ${d.heads && d.heads.length > 0 && html`<h2 style="margin-top:34px">最近三天的標題</h2><div class="edge">${d.heads.map(([t, s, u, n]) => html`<a class="row" href=${u} target="_blank" rel="noopener">${s}<br /><small>${n} ${md(t)} ${t.slice(11)}</small></a>`)}</div><p class="s" style="margin-top:8px">每天自動抓的，只有標題，沒有判斷利多利空。</p>`}
      ${h && html`<div class="wash" style="margin-top:26px"><h2>升息之後，會「利空出盡」嗎</h2><p>${h.from} 年以來聯準會升息 ${h.n} 次。之後 5 天台股上漲的比例是 <b>${h.up5}%</b>，平常是 ${h.all5}%。之後 20 天是 <b>${h.up20}%</b>，平常是 ${h.all20}%。</p><p style="margin-top:8px">就算已經提早反應，也不代表接下來會漲。</p></div>`}
      ${x.said}</aside></div>`];
}
function Item({ e }) {
  const r = e.r, good = e.side > 0, more = r ? [['費半', r.sx, '%'], ['標普 500', r.sp, '%'], ['美元兌台幣', r.fx, '%'], ['美國 2 年期利率', r.y2, '']].filter(m => m[1]) : [], show = (v, u) => u ? pct(v) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${(Math.abs(v) / 100).toFixed(2)}`;
  return html`<article class="ev"><p class="s">${md(e.d)} <span class="tag">${good ? '利多' : '利空'}</span></p><h2>${e.t}</h2><p>${e.s}</p>
    ${r ? html`<p class="how"><b>${FIRST[r.first]}</b>，${THEN[r.then]}。</p>
      <div class="tri"><div><small>之前 20 天</small><${Pill} v=${r.b} /></div><div><small>${e.w > 1 ? `反應 ${e.w} 天` : '當天'}</small><${Pill} v=${r.t} /></div><div><small>${r.n ? `之後 ${r.n} 天` : '之後'}</small><${Pill} v=${r.s} /></div></div>
      <details><summary>其他市場同一段時間</summary><div class="tbl"><table><thead><tr><th scope="col"></th><th scope="col">之前 20 天</th><th scope="col">當天</th><th scope="col">之後到現在</th></tr></thead><tbody>${more.map(([t, v, u]) => html`<tr><th scope="row">${t}</th>${v.map(n => html`<td>${show(n, u)}</td>`)}</tr>`)}</tbody></table></div></details>`
      : html`<p class="how"><b>台股還沒開盤</b>，${md(e.tw)} 才看得到反應。</p>`}
    <p class="s">來源：${e.src.map(([n, u], i) => html`${i ? '、' : ''}<a href=${u} target="_blank" rel="noopener">${n}</a>`)}</p></article>`;
}
