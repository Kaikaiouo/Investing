// 今日頁：大盤在哪裡、和國外比、貴不貴、什麼在推動，以及消息反應了沒。數字全部由 macro.py 每天算好。
import { html, useState, useEffect, useData, useChip, json, useWidth, kept, useKept, Chips, Fold, Term, pct, f0, signed, tone, Pill, md, today } from './ui.js';
import { Plays, Works, helpful, useProof } from './test.js';
import { rowOf, waysIn } from './acct.js';
import { sellOf } from './sets.js';
import { extend } from './fresh.js';
import { IX, hm } from './live.js';
import { Day } from './day.js';
import { NEWS_URL } from './config.js';

/** 讀大盤資料。null 讀取中、false 讀不到 */
const wait = d => html`<p class="edge" style="margin-top:20px;padding-top:18px">${d === false ? '讀不到大盤資料，請稍後重新整理。' : '正在讀取大盤資料…'}</p>`;
const n1 = v => Math.abs(v).toFixed(1), Y = v => (v * 100).toFixed(1) + '%';
const mood = x => x >= 1.6 ? '波動很大' : x >= 1.2 ? '波動偏大' : x >= .8 ? '波動正常' : '很平靜';

export function Market(x) {
  const d = x.macro; if (!d) return ['今日', '', wait(d)];
  // 大盤剛直接向證交所補過，就接在後面
  const v = d.vol, L = x.now && x.now.ix.length && d.line ? extend(d.line, x.now.ix) : d.line, over = L ? L.c.at(-1) > L.m.at(-1) : v.over, ix = d.mk[0], title = `大盤在年線${over ? '上面' : '下面'}，${mood(v.x)}`, idle = !x.sum.open.length && !(x.st.plays || []).length && !(x.st.futs || []).length && !x.st.stars.length && !x.st.alerts.length;
  // 盤中的大盤只加在圖和數字上。在年線上面還是下面，一律看收盤
  const lq = x.lv && x.lv.q[IX], N = L && lq && +lq.day.replace(/-/g, '') > L.d.at(-1) && Math.abs(lq.p / L.c.at(-1) - 1) < .12 ? extend(L, [[lq.day, lq.p]]) : null, S = N || L;
  return [title, '', html`<div class="hero"><div><h1>${title}</h1>${L && html`<${Year} L=${S} at0=${N && (lq.end ? '今天收盤' : `盤中 ${hm(lq.t)}`)} stay=${L.stay} x=${x} base=${k => lq && lq.day === k ? lq.ref : +k.replace(/-/g, '') === L.d.at(-1) ? L.c.at(-2) : null} />`}${x.pulse}
        <div class="three"><div><small>離一年高點</small><b>−${n1(S ? (S.c.at(-1) / Math.max(...S.c) - 1) * 100 : ix.hi)}%</b></div><div><small><${Term} w="年線" t="離年線" /></small><b>${pct(S ? (S.c.at(-1) / S.m.at(-1) - 1) * 100 : ix.ma)}</b></div><div><small>每天的起伏</small><b>平常的 ${v.x.toFixed(1)} 倍</b></div></div><${Hot} /></div>
      <${Do} x=${x} d=${d} over=${over} /></div>
    ${idle ? html`<p class="hint">把持股記到<a href="#hold">我的</a>，這裡每天會告訴你有沒有跌到賣出價、快被處置、投信在連買還是連賣。</p>` : html`<div class="cols own"><section class="half"><h2>你的劇本</h2><${Plays} x=${x} /></section><section class="half">${x.mine}</section></div>`}
    ${N ? html`<p class="s" style="margin-top:28px">上面的大盤是${lq.end ? '今天' : '盤中'}的數字。下面和各國的比較用收盤價，台股到 ${md(d.date)}，晚上才會更新。</p>` : L !== d.line && html`<p class="s" style="margin-top:28px">上面的大盤已經是 ${md(x.now.ix.at(-1)[0])} 收盤。下面和各國的比較還是 ${md(d.date)} 的，晚上才會更新。</p>`}
    <div class="folds"><div><${Where} d=${d} ix=${d.mk[0]} /><${Drive} d=${d} /></div><div><${Gap} d=${d} /><${Cost} d=${d} />${d.flow && html`<${Money} d=${d} />`}<${Works} over=${over} /></div></div>
    <p class="s" style="margin-top:26px">資料到台股 ${md(d.date)}、美股 ${md(d.mk[3].d)}。機會是用 ${v.from.slice(0, 4)} 年以來每一天統計的，不保證以後也一樣。韓國、日本、中國和歐洲用美國掛牌的 ETF 代表，已經換成美元。${Object.keys(d.errors || {}).length ? html`<b>這次有 ${Object.keys(d.errors).length} 項資料沒有更新，用的是上一次的。</b>` : ''}</p>`];
}

/** 加權指數最近一年。跌到年線下面的那幾段畫斜線 */
function Year({ L, at0, stay, x, base }) {
  const [span, setSpan] = useKept('ixspan', 'year'), short = !!x.key && span === 'day';
  const [ref, w] = useWidth(0, short), [at, setAt] = useState(null), n = L.c.length - 1, i = at ?? n, H = w < 600 ? 228 : 330, T = 26, B = 24, all = [...L.c, ...L.m.filter(v => v != null)], lo = Math.min(...all), hi = Math.max(...all);
  const X = k => k / n * (w - 6), V = v => T + (hi - v) / (hi - lo) * (H - T - B), line = s => s.map((v, k) => v == null ? '' : `${k && s[k - 1] != null ? 'L' : 'M'}${X(k).toFixed(1)} ${V(v).toFixed(1)}`).join('');
  // 兩條線交叉的地方要算準，斜線才不會凸出去
  const low = []; let run = null;
  for (let k = 0; k <= n; k++) {
    if (L.m[k] == null) continue; const gap = L.c[k] - L.m[k], was = k && L.m[k - 1] != null ? L.c[k - 1] - L.m[k - 1] : gap, cut = () => { const t = was / (was - gap); return [X(k - 1 + t), V(L.c[k - 1] + (L.c[k] - L.c[k - 1]) * t)]; };
    if (gap <= 0 && !run) run = { up: [], dn: was > 0 ? [cut()] : [] };
    if (gap <= 0) { run.dn.push([X(k), V(L.c[k])]); run.up.push([X(k), V(L.m[k])]); }
    if (run && (gap > 0 || k === n)) { if (gap > 0) run.dn.push(cut()); low.push(run); run = null; }
  }
  const top = L.c.indexOf(Math.max(...L.c)), day = k => `${Math.floor(L.d[k] / 100) % 100}/${L.d[k] % 100}`, months = L.d.map((v, k) => [k, Math.floor(v / 100) % 100]).filter(([k, m], j, a) => j && m !== a[j - 1][1] && (w > 700 || m % 2)), move = e => { const b = ref.current.getBoundingClientRect(); setAt(Math.max(0, Math.min(n, Math.round((e.clientX - b.left) / b.width * n)))); }, d1 = i ? (L.c[i] / L.c[i - 1] - 1) * 100 : null;
  // 年線的標籤放在離股價線最遠的空位
  const label = () => { let best = [0, 0, -1]; if (!(w > 0) || L.m[n] == null) return best; const half = 48; for (let x = half; x <= w - half; x += w / 40) { const k = Math.round(x / w * n); if (L.m[k] == null) continue; const a = Math.max(0, Math.floor((x - half) / w * n)), b = Math.min(n, Math.ceil((x + half) / w * n)), top = Math.min(...L.m.slice(a, b + 1).filter(v => v != null).map(V)), low = Math.max(...L.m.slice(a, b + 1).filter(v => v != null).map(V)); for (const y of [top - 12, low + 12]) { if (y < T || y > H - B - 6) continue; const room = Math.min(60, ...L.c.slice(a, b + 1).map(v => Math.abs(V(v) - y))) + x / w * 8; if (room > best[2]) best = [x, y + 5, room]; } } return best; }, [lx, ly] = label();
  return html`<div class="lvl"><b>${f0(L.c[i])}</b><${Pill} v=${d1} /><span class="s">加權指數 ${at0 && i === n ? at0 : day(i)}${at != null && L.m[i] ? `，離年線 ${pct((L.c[i] / L.m[i] - 1) * 100)}` : at0 && at == null ? `，${day(n - 1)} 收 ${f0(L.c[n - 1])}` : stay > 1 && at == null ? `，在年線${L.c[n] > L.m[n] ? '上面' : '下面'}第 ${stay} 天` : ''}</span>${x.key && html`<div class="howlong"><${Chips} label="看多久的走勢" on=${short ? 'day' : 'year'} pick=${k => { setAt(null); setSpan(k); }} items=${[['year', '一年'], ['day', '今天']]} /></div>`}</div>
    ${short ? html`<${Day} x=${x} code=${IX} base=${base} big />` : html`<svg ref=${ref} class="year" style=${`height:${H}px`} role="img" aria-label=${`加權指數一年走勢，最高 ${f0(L.c[top])}，現在 ${f0(L.c[n])}，年線 ${f0(L.m[n])}`} onPointerMove=${move} onPointerDown=${move} onPointerLeave=${() => setAt(null)}>
      <defs><pattern id="under" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="7" fill="var(--ink)" /></pattern></defs>
      ${w > 0 && html`${low.map(r => html`<path d=${`M${[...r.dn, ...r.up.reverse()].map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}Z`} fill="url(#under)" opacity=".5" />`)}
      <path d=${line(L.m)} fill="none" stroke="var(--edge)" stroke-width="2" /><path d=${line(L.c)} fill="none" stroke="var(--ink)" stroke-width="2.6" stroke-linejoin="round" />
      <text x=${lx} y=${ly} text-anchor="middle" class="tip">年線 ${f0(L.m[n])}</text><text x=${Math.max(40, Math.min(w - 40, X(top)))} y=${V(L.c[top]) - 9} text-anchor="middle" class="tip">最高 ${f0(L.c[top])}</text>
      ${months.map(([k, m]) => html`<text x=${X(k)} y=${H - 5} class="mo">${m} 月</text>`)}
      ${at != null && html`<path d=${`M${X(i)} ${T - 6}V${H - B}`} stroke="var(--mute)" />`}<circle cx=${X(i)} cy=${V(L.c[i])} r="5.5" fill=${`var(--${tone(d1) || 'ink'})`} stroke="var(--bg)" stroke-width="2" />`}</svg>`}`;
}

/** 大盤像現在這樣的時候，過去怎麼做比較好 */
function Do({ x, d, over }) {
  const A = useData('account'), ev = useProof(), scan = useChip('scan.json'), use = helpful(ev, over); if (!A || !use) return html`<div class="do"><h2>這種時候怎麼做</h2><p>${A === false || ev === false ? '讀不到驗證結果，請稍後重新整理。' : '正在讀取…'}</p></div>`;
  const way = waysIn(d.enter, over), hold = rowOf(A, 'hold'), sell = rowOf(A, 'sell240'), best = rowOf(A, 'paper'), now = d.vol.rows.find(r => d.vol.x > r.a && d.vol.x <= r.b) || d.vol.all, since = A.from.slice(0, 4), names = use.yes.map(s => s[1]), found = scan ? use.yes.filter(s => scan.sets[s[0]]).flatMap(s => scan.sets[s[0]].filter(r => r[1] === 1 && x.all[r[0]]).map(r => r[0])) : [], codes = [...new Set(found)], more = () => { kept.m = 'tw'; kept.lens = 'fit'; kept.sig = use.yes[0][0]; x.go('cat'); };
  return html`<div class="do"><h2>這種時候，過去怎麼做比較好</h2>
    <div class="it"><b>手上的 <${Term} w="0050" />，${over ? '繼續抱' : '不用急著賣'}</b><p>跌破年線就賣、站回再買，${since} 年以來一年平均 ${Y(sell.year)}。一直抱，${Y(hold.year)}。</p></div>
    ${way && html`<div class="it"><b>${over ? '想買 0050，不用等大跌' : '想買 0050，不用等站回年線'}</b><p>過去這種時候一次買進大盤，一年後平均 ${pct(way.one.avg * 100)}；分 6 個月買 ${pct(way.m6.avg * 100)}，但途中賠過一成以上的機會，從 ${(way.one.pain * 100).toFixed(0)}% 降到 ${(way.m6.pain * 100).toFixed(0)}%。</p><p class="pickup"><button type="button" onClick=${() => { kept.spot = 'enter'; x.go('score'); }}>一次買還是分批買</button></p></div>`}
    <div class="it"><b>${over ? '想買個股，小部分就好' : names.length ? '想買個股，只撿急跌的' : '想買個股，先等等'}</b><p>${names.length ? `大盤在年線${over ? '上' : '下'}面時，明顯比較好的買法${names.length === 1 ? '只有' : '是'}「${names.join('」和「')}」。${over ? `但整個帳戶照做，一年 ${Y(Math.max(...use.yes.map(s => (rowOf(A, s[0]) || {}).year || 0)))}，沒有贏過 0050。` : `隔天開盤買，每檔最多放總資產的 5%（你的是 ${f0(x.sum.total * .05)} 元）。${use.yes.length === 1 ? `${sellOf(use.yes[0])}，就賣。` : '什麼時候賣，點進去看。'}`}` : '過去這種時候，沒有一種買法明顯比較好。'}</p>
      ${names.length > 0 && scan && html`<p class="pickup">${codes.length ? html`<span>${md(scan.date)} 剛符合：</span>${codes.slice(0, 4).map(c => html`<button type="button" onClick=${() => x.go('stock', c)}>${x.all[c].name}</button>`)}${codes.length > 4 && html`<button type="button" onClick=${more}>全部 ${codes.length} 檔</button>`}` : `${md(scan.date)} 沒有剛符合的股票。`}</p>`}</div>
    <div class="it"><b>${d.vol.x >= 1.2 ? '先有心理準備，起伏會很大' : '起伏不大，也不要因此買更多'}</b><p>隔天跌 3% 以上的機會是 ${now.dn}%，平常是 ${d.vol.all.dn}%。${over ? '' : `照上面這樣做，過去最慘的時候帳戶少了 ${Math.abs(best.fall * 100).toFixed(0)}%。`}</p></div>
    <a class="go" href="#score">看每一種做法，100 萬變成多少</a></div>`;
}

/** 一年高低之間的位置 */
function Where({ d, ix }) {
  const deep = d.mk.filter(m => ['sx', 'kr', 'nq', 'sp', 'jp'].includes(m.k)), more = deep.filter(m => m.hi < ix.hi - 5), less = deep.filter(m => m.hi > ix.hi + 5), same = deep.filter(m => Math.abs(m.hi - ix.hi) <= 5), say = l => l.map(m => m.n).join('、');
  return html`<${Fold} open t=${`${Math.abs(ix.hi) < 1 ? '在一年高點附近' : `從一年高點跌 ${n1(ix.hi)}%`}，${more.length ? `${say(more)}跌更多` : less.length === deep.length ? '是這幾個市場裡跌最多的' : '和國外差不多'}`}>
    <p>${same.length ? `${say(same)}跌得差不多。` : ''}${less.length ? `${say(less)}跌得比較少。` : ''}</p>
    <div class="rng cap"><span>市場</span><span>一年高低，直線是年線</span><span>離高點</span><span>20 天</span><span>60 天</span></div>
    ${d.mk.map(m => html`<div class=${'rng' + (m.k === 'ix' ? ' me' : '')}><span class="nm">${m.n}${(Date.parse(d.date) - Date.parse(m.d)) / 864e5 > 7 ? html`<small>停在 ${md(m.d)}</small>` : ''}</span><span class="span" role="img" aria-label=${`在一年高低之間的 ${m.pos}%`}><i style=${`width:${m.pos}%`}></i><u style=${`left:${Math.max(0, Math.min(100, m.mapos))}%`}></u></span><b>−${n1(m.hi)}%</b><span class=${tone(m.m1)}>${pct(m.m1)}</span><span class=${tone(m.m3)}>${pct(m.m3)}</span></div>`)}<//>`;
}

/** 和最像的市場比，落後還是領先，以前這樣之後補回來了嗎 */
function Gap({ d }) {
  const g = d.gap, [w4, z4] = g.g[4], [w13] = g.g[13], behind = w4 < 0, sum = g.w.reduce((a, v) => a + v, 0), h = behind ? g.lag : g.lead, far = Math.abs(z4) >= 1.5, word = v => `${v < 0 ? '落後' : '領先'} ${n1(v)}%`;
  return html`<${Fold} t=${`和最像的市場比，13 週${word(w13)}，${behind ? '落後不等於會補漲' : '領先不等於會補跌'}`}>
    <p>4 週${word(w4)}，26 週${word(g.g[26][0])}，一年${word(g.g[52][0])}。${far ? `4 週就${behind ? '落後' : '領先'}這麼多，` : `4 週${behind ? '落後' : '領先'}超過平常範圍的情況，`}${g.lag.from.slice(0, 4)} 年以來有 ${h.n} 次：</p>
    <div class="split" role="img" aria-label=${`${h.n} 次裡有 ${h.half} 次${behind ? '補回' : '吐回'}一半`}>${h.half > 0 && html`<span style=${`flex:${h.half}`}>${h.half} 次${behind ? '補回' : '吐回'}</span>`}${h.n > h.half && html`<span class="no" style=${`flex:${h.n - h.half}`}>${h.n - h.half} 次沒${behind ? '補回' : '吐回'}</span>`}</div>
    <p><b>只有 ${h.half} 次在三個月內${behind ? '補回' : '吐回'}一半以上。</b>${behind ? '落後不等於會補漲，常常是台股自己有原因。' : '領先不等於會補跌，常常是繼續領先。'}</p>
    <p class="s">最像的組合是標普、費半、日本和韓國，比重每週用過去三年的走勢重新算，現在是 ${Math.round(g.w[3] * 100)}%、${Math.round(g.w[0] * 100)}%、${Math.round(g.w[2] * 100)}%、${Math.round(g.w[1] * 100)}%${sum > 1.03 ? '。加起來超過 100%，是因為台股的起伏比它們大' : sum < .97 ? '。加起來不到 100%，是因為台股的起伏比它們小' : ''}。</p><//>`;
}

/** 本益比、股價淨值比、殖利率，在 2005 年以來的什麼位置 */
function Cost({ d }) {
  const v = d.val, [pe, dy, pb] = v.est, hot = v.pct[2] >= 80 || v.pct[1] <= 20, cheap = v.pct[2] <= 30 && v.pct[0] <= 30, at = (x, i) => Math.max(0, Math.min(100, (x - v.lo[i]) / (v.hi[i] - v.lo[i]) * 100));
  const rows = [['本益比', pe, '倍', v.pct[0], 0, `比 ${v.pct[0]}% 的月份貴`], ['股價淨值比', pb, '倍', v.pct[2], 2, `比 ${v.pct[2]}% 的月份貴`], ['殖利率', dy, '%', v.pct[1], 1, `比 ${100 - v.pct[1]}% 的月份低`]];
  return html`<${Fold} t=${cheap ? '和自己的過去比，現在偏便宜' : hot ? Math.abs(d.mk[0].hi) >= 5 ? `跌了 ${n1(d.mk[0].hi)}%，還不算便宜` : '和自己的過去比，現在偏貴' : '和自己的過去比，價格在中間'}>
    ${rows.map(([t, x, u, p, i, s]) => html`<div class="rng val"><span class="nm"><${Term} w=${t} /></span><b>${x} ${u}</b><span class="span" role="img" aria-label=${s}><i style=${`width:${i === 1 ? 100 - p : p}%`}></i><u style="left:50%"></u></span><span>${s}</span></div>`)}
    <p class="s" style="margin-top:8px">長條越長代表越貴，中間的直線是一半。用證交所 ${+v.month.slice(4)} 月底公布的大盤數字，照指數漲跌推算到今天，和 ${v.from.slice(0, 4)} 年以來每個月底比。便宜或貴，對一年內的漲跌都幾乎沒有預測力。</p><//>`;
}

/** 什麼和台股一起動 */
function Drive({ d }) {
  const N = { sx: ['費半', v => f0(v), v => pct(v)], fx: ['美元兌台幣', v => v.toFixed(2), v => pct(v, 2)], dx: ['美元指數', v => v.toFixed(2), v => pct(v, 2), 'UUP'], vx: ['VIX 恐慌指數', v => v.toFixed(1), v => `${v > 0 ? '+' : '−'}${n1(v)}`], y2: ['美國 2 年期利率', v => v.toFixed(2) + '%', v => `${v > 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(2)}`], y10: ['美國 10 年期利率', v => v.toFixed(2) + '%', v => `${v > 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(2)}`], oil: ['西德州原油', v => v.toFixed(1), v => pct(v)] };
  const rows = Object.keys(N).filter(k => d.now[k]).map(k => [k, d.now[k]]).sort((a, b) => Math.abs(b[1].r) - Math.abs(a[1].r)), r = d.rate;
  const opp = rows.filter(([k, v]) => v.r <= -.2 && (k === 'fx' || k === 'vx')).map(([k]) => k === 'fx' ? '台幣貶值（數字變大）' : 'VIX 上升'), none = rows.filter(([, v]) => Math.abs(v.r) < .1).map(([k]) => N[k][0]);
  return html`<${Fold} t=${`和台股最一起動的是${N[rows[0][0]][0]}，匯率猜不到之後的漲跌`}>
    <div class="rng drv cap"><span>項目</span><span>現在</span><span>20 天</span><span>和台股一起動的程度</span></div>
    ${rows.map(([k, v]) => html`<div class="rng drv"><span class="nm"><${Term} w=${N[k][0]} />${N[k][3] ? html`<small>${N[k][3]}</small>` : ''}${(Date.parse(d.date) - Date.parse(v.d)) / 864e5 > 7 ? html`<small>停在 ${md(v.d)}</small>` : ''}</span><b>${N[k][1](v.v)}</b><span>${N[k][2](v.m1)}</span><span class="two-way" role="img" aria-label=${`相關 ${v.r}`}><i style=${v.r > 0 ? `left:50%;width:${v.r * 50}%` : `right:50%;width:${-v.r * 50}%`}></i></span></div>`)}
    <p class="s" style="margin-top:8px">長條往右是同方向，往左是反方向，用最近三年每週的漲跌算。${opp.length ? `${opp.join('和')}的那幾週，台股比較容易跌。` : ''}${none.length ? `${none.join('、')}幾乎看不出關係，影響的是個別產業。` : ''}</p>
    <p><b>匯率能說明今天，猜不到之後。</b>2006 年以來，不管台幣 20 天內升了多少或貶了多少，再過 20 天台股的漲跌都和平常差不多。</p>
    <p>聯準會利率在 ${r.fed[0].toFixed(2)}% 到 ${r.fed[1].toFixed(2)}%，2 年期利率 ${r.y2.toFixed(2)}%。${r.more >= .5 ? '2 年期比較高，代表市場認為接下來兩年的利率平均會比現在高，也就是已經先算進再升息。大家猜得到的部分，通常在公布之前就反映了。' : r.more <= -.5 ? '2 年期比較低，代表市場已經先算進降息。' : '兩個差不多，代表市場沒有預期會大幅調整。'}</p><//>`;
}

/** 外資、投信、期貨、融資 */
function Money({ d }) {
  const f = d.flow, yi = v => v == null ? '沒有' : html`<b class=${tone(v)}>${signed(v)} 億</b>`;
  return html`<${Fold} t=${`外資 20 天${f.f[2] < 0 ? '賣超' : '買超'} ${f0(Math.abs(f.f[2]))} 億`}>
    <div class="tbl"><table><thead><tr><th scope="col"></th><th scope="col">一天</th><th scope="col">5 天</th><th scope="col">20 天</th></tr></thead><tbody>${[['外資', f.f], ['投信', f.t]].map(([t, v]) => html`<tr><th scope="row"><${Term} w=${t} /></th>${v.map(n => html`<td>${yi(n)}</td>`)}</tr>`)}</tbody></table></div>
    <p style="margin-top:10px">${f.oi ? html`外資在台指期<${Term} w=${f.oi[0] < 0 ? '淨空單' : '淨多單'} /> <b>${f0(Math.abs(f.oi[0]))}</b> 口${f.oi[2] ? `，${f.oi[2]} 天${f.oi[1] < 0 ? '往空方' : '往多方'}移動 ${f0(Math.abs(f.oi[1]))} 口` : ''}${f.oit != null ? `；投信${f.oit < 0 ? '淨空單' : '淨多單'} ${f0(Math.abs(f.oit))} 口` : ''}。` : ''}${f.mg && f.mg.length ? html`上市融資餘額 <b>${f0(f.mg[0])}</b> 億，20 天${f.mg[1] < 0 ? '減少' : '增加'} ${n1(f.mg[1])}%。` : ''}</p>
    <p class="s">${f.oit > 0 && f.oi && f.oi[0] < 0 && Math.abs(f.oit + f.oi[0]) < f.oit * .3 ? '外資的空單和投信的多單幾乎一樣多。投信那邊多半是正 2 這類槓桿型 ETF 要買期貨，外資常常只是另一邊接單的人，' : '外資的期貨空單常常是替手上的股票避險，'}不一定是看壞。</p><//>`;
}

/* 消息 */
const FIRST = { early: '提早反應了', day: '那時候才反應', none: '看不出反應' }, THEN = { new: '之後才幾天，還看不出來', go: '之後繼續往同一個方向走', back: '之後走回來了', flat: '之後沒有明顯方向' };
/** 一句話說完有沒有反應。自動列的大漲大跌和已公布的事，沒有利多利空的方向，說法不同 */
function verdict(e) {
  const r = e.r, good = e.side > 0; if (!r) return [`台股還沒開盤`, `${md(e.tw)} 才看得到反應`];
  if (e.auto === 'move') return [r.first === 'early' ? `之前就一直在${good ? '漲' : '跌'}` : '之前沒有預兆', { ...THEN, go: `之後繼續${good ? '漲' : '跌'}`, back: `之後${good ? '跌' : '漲'}回來了` }[r.then]];
  if (e.auto === 'due') return [Math.abs(r.t) >= r.sd * 1.5 ? '反應比平常大' : '反應不大', THEN[r.then]];
  return [r.first === 'none' && -e.side * r.t >= r.sd ? `${e.w > 1 ? '那幾天' : '那天'}反而${good ? '跌' : '漲'}` : FIRST[r.first], THEN[r.then]];
}
export function News(x) { const d = x.macro; return ['消息', '', d ? html`<${Board} x=${x} d=${d} />` : wait(d)]; }

/** 兩種看法：現在在發生什麼事（自動抓的標題），和大事發生之後台股怎麼走（查證過的） */
function Board({ x, d }) {
  const f = useFeed(), [see, setSee] = useKept('see', 'new'), h = d.facts && d.facts.hike;
  return html`<div class="head tight"><h1>${see === 'new' ? '現在在發生什麼事' : '消息反應了沒'}</h1><${Chips} label="看哪一種" on=${see} pick=${setSee} items=${[['new', '最新消息'], ['done', '反應了沒']]} /></div>
    <div class=${'cols news ' + see}><div class="main">${see === 'new' ? html`<${Latest} f=${f} old=${d.heads || []} />` : html`<p class="s lead">看台股在消息之前、當天、之後怎麼走，用固定的公式判斷，不憑感覺。</p>
      ${d.news.map(e => html`<${Item} key=${e.d + e.t} e=${e} />`)}
      <p class="s" style="margin-top:16px">前 20 天就先往那個方向走，而且幅度超過平常，算「提早反應」。當天超過平常的 1.5 倍，算「那時候才反應」。平常的幅度用消息之前 250 天算。同一天常常不只一件事，所以這是「那段時間台股怎麼走」，不是「這件事造成多少」。標「利多」「利空」的是人工挑選、查證過的，整理到 ${md(d.checked)}；大漲大跌的日子和固定會公布的事，是每天自動加的。</p>`}</div>
    <aside class="side next"><${Soon} list=${d.soon} /></aside>
    <aside class="side">${h && html`<div class="wash"><h2>升息之後，會「利空出盡」嗎</h2><p>${h.from} 年以來聯準會升息 ${h.n} 次。之後 5 天台股上漲的比例是 <b>${h.up5}%</b>，平常是 ${h.all5}%。之後 20 天是 <b>${h.up20}%</b>，平常是 ${h.all20}%。</p><p style="margin-top:8px">就算已經提早反應，也不代表接下來會漲。</p></div>`}
      ${x.said}</aside></div>`;
}

/** 自動抓的標題，開著的時候每五分鐘看一次有沒有新的。null 讀取中、false 讀不到 */
let feed = null, feedAt = 0;
function useFeed() {
  const [f, set] = useState(feed);
  useEffect(() => {
    let on = true;
    const run = () => { if (document.visibilityState === 'hidden' || feed && Date.now() - feedAt < 3e5) return; feedAt = Date.now(); json(NEWS_URL).then(v => { feed = v; if (on) set(v); }, () => on && set(o => o || false)); };
    run(); const t = setInterval(run, 6e4); document.addEventListener('visibilitychange', run);
    return () => { on = false; clearInterval(t); document.removeEventListener('visibilitychange', run); };
  }, []);
  return f;
}
/** 今日頁的一行：現在最多家媒體在報什麼 */
function Hot() {
  const f = useFeed(); return f && f.big.length > 0 && Date.now() - Date.parse(f.at) < 432e5 ? html`<a class="now1" href="#news" onClick=${() => { kept.see = 'new'; }}><small>正在發生</small>${f.big.map(b => html`<b>${b.n}</b>`)}</a>` : null;
}
/** 標題的時間：今天只寫幾點，昨天和更早的加上日期 */
const clock = t => t.slice(0, 10) === today() ? t.slice(11) : `${md(t)} ${t.slice(11)}`;
const Line = ({ h: [t, s, u, n, more] }) => html`<a class="row hl" href=${u} target="_blank" rel="noopener"><time>${clock(t)}</time><span>${s}<i> </i><small>${n}${more ? `和另外 ${more} 家` : ''}</small></span></a>`;
function Latest({ f, old }) {
  const [side, setSide] = useKept('side', 'w'), [all, setAll] = useState(false);
  if (f === null) return html`<p class="edge" style="padding-top:18px">正在讀取最新消息…</p>`;
  if (!f) return html`<p>現在讀不到每小時整理的消息，先列出最近三天和大盤有關的標題。</p><div class="edge" style="margin-top:12px">${old.map(h => html`<${Line} key=${h[2]} h=${h} />`)}</div>`;
  const late = (Date.now() - Date.parse(f.at)) / 36e5, at = new Date(f.at), when = clock(`${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`), list = f[side] || [];
  return html`<p class="s lead">${late > 4 ? html`<b>${when} 整理的，已經 ${Math.floor(late)} 小時沒有新的。</b>` : `${when} 整理，${f.n} 家媒體。`}半夜和週末也會更新，這一頁開著會自己換上新的。</p>
    ${f.big.map(b => html`<section class="hot1" key=${b.n}><div><h2>${b.n}</h2><small><span>一天內 ${b.c} 則</span> <span>${b.m} 家媒體</span></small></div><div>${b.h.map(h => html`<${Line} key=${h[2]} h=${h} />`)}</div></section>`)}
    <section class="hot2"><div class="line"><h2>最新標題</h2><${Chips} label="看哪裡的標題" on=${side} pick=${k => { setSide(k); setAll(false); }} items=${[['w', '國際和美國'], ['t', '台股']]} /></div>
      <div class="edge" style="margin-top:14px">${list.slice(0, all ? 99 : 7).map(h => html`<${Line} key=${h[2]} h=${h} />`)}</div>
      ${list.length > 7 && !all && html`<button type="button" class="btn alt wide" style="margin-top:14px" onClick=${() => setAll(true)}>再看 ${list.length - 7} 則</button>`}
      <p class="s" style="margin-top:14px">程式自動抓的，只有標題，沒有判斷利多或利空，內容以媒體的原文為準。越多家在報的話題排越前面，不代表對股市影響越大。會動到大盤的事，查證之後才放進「反應了沒」。</p></section>`;
}
/** 接下來要注意的日子 */
function Soon({ list }) {
  const cal = new URL('data/calendar.ics', location.href.split('#')[0]).href.replace(/^https?/, 'webcal'), sub = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? cal : 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(cal);
  const left = t => Math.round((Date.parse(t) - Date.parse(today())) / 864e5), row = s => html`<div class="row due1"><b>${md(s.d)}</b><span>${s.src ? html`<a href=${s.src} target="_blank" rel="noopener">${s.t}</a>` : s.t}${s.s ? html`<small>${s.s}</small>` : ''}</span><small>${left(s.d) <= 0 ? '今天' : `${left(s.d)} 天後`}</small></div>`;
  return html`<h2>接下來要注意的日子</h2><div class="edge">${list.slice(0, 4).map(row)}</div>${list.length > 4 && html`<details><summary>再之後的 ${list.length - 4} 件</summary>${list.slice(4).map(row)}</details>`}<p class="s"><a href=${sub}>加到手機行事曆</a>，日期有變動會自己更新。${/Android/.test(navigator.userAgent) ? '安卓手機要先用電腦打開這個連結加一次，之後手機會同步。' : ''}</p>`;
}
function Item({ e }) {
  const r = e.r, good = e.side > 0, tag = e.auto === 'move' ? good ? '大漲' : '大跌' : e.auto === 'due' ? '已公布' : good ? '利多' : '利空', [now, then] = verdict(e);
  const more = r ? [['費半', r.sx, '%'], ['標普 500', r.sp, '%'], ['美元兌台幣', r.fx, '%'], ['美國 2 年期利率', r.y2, '']].filter(m => m[1]) : [], show = (v, u) => u ? pct(v) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${(Math.abs(v) / 100).toFixed(2)}`;
  return html`<article class="ev"><p class="s">${md(e.d)} <span class="tag">${tag}</span></p><h2>${e.t}</h2><p class="how"><b>${now}</b>，${then}。</p>
    ${r && html`<div class="tri"><div><small>之前 20 天</small><${Pill} v=${r.b} /></div><div><small>${e.w > 1 ? `反應 ${e.w} 天` : '當天'}</small><${Pill} v=${r.t} /></div><div><small>${r.n ? `之後 ${r.n} 天` : '之後'}</small>${r.n ? html`<${Pill} v=${r.s} />` : html`<span class="pill">還沒到</span>`}</div></div>`}
    <details><summary>${e.auto ? '發生什麼事' : '內容、其他市場和來源'}</summary><p>${e.s}</p>
      ${e.h && e.h.length > 0 && html`<div class="edge" style="margin-top:8px">${e.h.map(([t, s, u, n]) => html`<a class="row" href=${u} target="_blank" rel="noopener">${s}<br /><small>${n} ${md(t)} ${t.slice(11)}</small></a>`)}</div>`}
      ${more.length > 0 && html`<div class="tbl"><table><thead><tr><th scope="col"></th><th scope="col">之前 20 天</th><th scope="col">當天</th><th scope="col">之後到現在</th></tr></thead><tbody>${more.map(([t, v, u]) => html`<tr><th scope="row">${t}</th>${v.map(n => html`<td>${show(n, u)}</td>`)}</tr>`)}</tbody></table></div>`}
      ${e.src && e.src.length > 0 && html`<p class="s" style="margin-top:8px">來源：${e.src.map(([n, u], i) => html`${i ? '、' : ''}<a href=${u} target="_blank" rel="noopener">${n}</a>`)}</p>`}</details></article>`;
}
