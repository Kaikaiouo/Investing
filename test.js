// 回測頁：選條件、看以前的結果、寫下次發生時要怎麼做。存下來的叫「劇本」，今日頁每天幫你看有沒有成立。
import { html, useState, useEffect, useMemo, kept, useKept, useData, useChip, Fold, Chips, f0, pct, p0, tone, Pill, md, today } from './ui.js';
import * as bt from './bt.js';
import { load } from './history.js';
import { taxOf } from './core.js';
import { rowOf } from './acct.js';
import { Watch } from './day.js';
import { GOOD, SETS, ETF_GOOD, sellOf, setsOf, usable as forMarket, keyOf, wide, grades } from './sets.js';

const C = (k, o = {}) => ({ ...bt.fresh(k), ...o }), usable = (a, list) => forMarket(!!a.us, list); // 美股沒有外資投信資料
export const costOf = a => a.us ? { buy: .001, sell: .001 } : { buy: bt.FEE, sell: bt.FEE + taxOf(a, today()) };
const SPAN = [['', '全部'], ['10', '近 10 年'], ['5', '近 5 年']];
const whenOf = (S, y) => y ? `${+S.d.at(-1).slice(0, 4) - y}${S.d.at(-1).slice(4)}` : '';
const why = { busy: '免費的資料來源每小時最多查 300 次，現在用完了。過一陣子再試。', net: '讀不到這檔的歷史資料，請稍後再試。' };
const x1 = v => `${v.toFixed(v < 10 ? 2 : 1)} 倍`, P = (v, d = 1) => v == null ? '沒有' : pct(v * 100, d);
const N = (v, d = 1) => (Math.abs(v) * 100).toFixed(d) + '%'; // 不帶正負號，句子裡已經說是跌還是賠
const ten = w => { const n = Math.round(w * 10); return n === 0 ? '10 次裡不到 1 次' : n === 10 ? '10 次裡超過 9 次' : `10 次裡約 ${n} 次`; };

/** 讀歷史。回傳 null 讀取中、字串是錯誤、物件是資料 */
export function useHistory(a, end) {
  const [r, set] = useState([a.code, null]);
  useEffect(() => { let live = true; load(a, end).then(S => live && set([a.code, S || '這檔沒有歷史股價。']), e => live && set([a.code, why[e.message] || why.net])); return () => { live = false; }; }, [a.code, end]);
  return r[0] === a.code ? r[1] : null;
}

export function Test(x) { return ['回測', '', html`<${Body} key=${x.code} x=${x} />`]; }
function Body({ x }) {
  const { a, q, st } = x, end = x.newest[a.us ? 'us' : 'tw'], S = useHistory(a, end), [rule, setRule] = useKept('rule', { buy: setsOf(a)[0][0][2], sell: setsOf(a)[0][0][3] }), [span, setSpan] = useKept('span', '');
  const mine = { buy: usable(a, rule.buy), sell: usable(a, rule.sell) }, plays = (st.plays || []).filter(p => p.code === a.code);
  return html`<div class="line" style="margin-bottom:22px"><div><h1 style="font-size:clamp(28px,3.4vw,42px)">${a.name} <span class="s" style="font-size:18px;font-weight:400">${a.code}</span></h1><p class="s">在最上面搜尋，就能換一檔。個股和 ETF 都可以。</p></div>
      ${plays.length > 0 && html`<div class="chips">${plays.map(p => html`<button type="button" aria-pressed=${String(same(p, mine))} onClick=${() => setRule({ buy: p.buy, sell: p.sell })}>劇本：${p.buy.map(bt.sayOf).join('，')}</button>`)}</div>`}</div>
    <div class="cols" style="gap:36px 56px"><section class="rulebox"><${Rule} a=${a} rule=${mine} set=${setRule} /></section>
      <section style="flex:999 1 520px">${typeof S === 'string' ? html`<p class="warn">${S}</p>` : !S ? html`<p class="edge" style="padding-top:18px">正在讀取 ${a.name} 十幾年的股價${a.us ? '' : '和籌碼'}…</p>` : !mine.buy.length ? html`<p class="edge" style="padding-top:18px">先選一個買進條件。</p>` : html`<${Result} key=${a.code} x=${x} S=${S} rule=${mine} span=${span} setSpan=${setSpan} />`}</section></div>`;
}

const same = (p, r) => JSON.stringify([p.buy, p.sell]) === JSON.stringify([r.buy, r.sell]);
/** 用造句的方式選條件 */
function Rule({ a, rule, set }) {
  const put = (side, list) => set({ ...rule, [side]: list }), [good, common] = setsOf(a), on = [...good, ...common].find(s => same({ buy: usable(a, s[2]), sell: usable(a, s[3]) }, rule));
  const fit = l => l.filter(s => usable(a, s[2]).length === s[2].length && usable(a, s[3]).length === s[3].length), group = (t, l) => html`<h3 class="gh">${t}</h3><div class="chips sets" role="group" aria-label=${t}>${fit(l).map(s => html`<button type="button" aria-pressed=${String(on === s)} onClick=${() => set({ buy: s[2], sell: s[3] })}>${s[1]}</button>`)}</div>`;
  const part = (side, first, next, table) => html`${rule[side].map((c, i) => html`<div class="cond" key=${side + i + c.k}><span class="and">${i ? next : first}</span><span class="say">${bt.words(c).map(t => t.k ? html`<select aria-label="調整數字" value=${String(c[t.k])} onChange=${e => put(side, rule[side].map((v, j) => j === i ? { ...c, [t.k]: +e.target.value } : v))}>${(bt.COND[c.k] || bt.EXIT[c.k]).p.find(p => p[0] === t.k)[1].map(v => html`<option value=${String(v)}>${bt.label({ ...c, [t.k]: v }, t.k)}</option>`)}</select>` : html`<span>${t}</span>`)}</span><button type="button" class="x" aria-label=${'拿掉：' + bt.sayOf(c)} onClick=${() => put(side, rule[side].filter((_, j) => j !== i))}>×</button></div>`)}
    ${rule[side].length < 5 && html`<select class="add" key=${side + rule[side].length} aria-label=${side === 'buy' ? '再加一個買進條件' : '再加一個賣出條件'} onChange=${e => e.target.value && put(side, [...rule[side], bt.fresh(e.target.value)])}><option value="">＋ ${rule[side].length ? '再加一個' : '選一個'}條件</option>${table.map(([g, keys]) => html`<optgroup label=${g}>${keys.map(k => html`<option value=${k}>${(bt.COND[k] || bt.EXIT[k]).t}</option>`)}</optgroup>`)}</select>`}`;
  const groups = ['線', '籌碼', '匯率和大盤'].map(g => [g, usable(a, Object.keys(bt.COND).filter(k => bt.COND[k].g === g).map(k => ({ k }))).map(c => c.k)]).filter(g => g[1].length);
  const presets = html`${group(a.us ? '在台股驗證過比較好的' : a.etf ? '對 ETF 驗證過比較好的' : '驗證過比較好的', good)}${group(a.us ? '很多人用，但在台股驗證起來沒有比較好' : a.etf ? '很多人用，但對 ETF 看不出有用' : '很多人用，但驗證起來沒有比較好', common)}${a.us ? html`<p class="s" style="margin-top:8px">美股沒有這樣驗證過，只能看這一檔自己的結果。</p>` : ''}`, tune = html`<h2 style="margin-top:26px">什麼時候買</h2>${part('buy', '當', '而且', groups)}<p class="s">全部成立的那天收盤確認，下一個交易日開盤買。</p>
    <h2 style="margin-top:26px">什麼時候賣</h2>${part('sell', '只要', '或是', [['賣出專用', Object.keys(bt.EXIT)], ...groups])}<p class="s">碰到任何一個就賣。停損和停利是盤中碰到就賣，其他的看收盤，下一個交易日開盤賣。</p>`;
  // 上下疊的時候先看到結論，條件收成一行，點開才改
  return SMALL ? html`${presets}<details class="tune" open=${!rule.buy.length}><summary><b>自己改條件</b></summary>${tune}</details><p class="s">買：${rule.buy.map(bt.sayOf).join('，而且') || '還沒選'}。賣：${rule.sell.map(bt.sayOf).join('，或是') || '一直抱著'}。</p>` : html`${presets}${tune}`;
}
const SMALL = typeof matchMedia === 'function' && matchMedia('(max-width:1199px)').matches; // 這個寬度以下，條件和結果會上下疊

/** 這組買進條件，很多檔一起看的結論。沒有事先算過就是 none */
const gradeOf = (a, d, buy) => { const r = d && !a.us && (a.etf ? d.etf : d.stock).rules[keyOf(buy)]; return r ? grades(pick(a, buy, r), pick(a, buy, r, 60)) : 'none'; };
/** 現在的大盤在年線上面還是下面，過去只看這種時候，這組買進條件有沒有用。沒有算過就是 null */
export function sky(a, d, buy, over) {
  if (!d || a.us || buy.some(c => /^ix/.test(c.k))) return null;
  const L = [...buy, C(over ? 'ixup' : 'ixdn', { n: 240 })], r = (a.etf ? d.etf : d.stock).rules[keyOf(L)], v = r && pick(a, L, r); return v ? { over, n: r.n, v, g: grades(v, pick(a, L, r, 60)), far: pick(a, L, r, 60) } : null;
}
const above = S => { const m = bt.sma(S.ix, 240).at(-1); return S.ix.at(-1) > m; };
/**
 * 把這一檔自己的結論 v，和很多檔一起看的結論 g，合成一句話。
 * 一檔的次數少，很容易剛好好看或難看，所以兩邊不一樣的時候，以很多檔的為準。沒有很多檔的結果，就只看這一檔。
 */
export function judge(v, g, name, n) {
  const own = v === 'good' || v === 'maybe', lose = v === 'lose' || v === 'no', yes = isGood(g), maybe = g === 'good' ? '有用' : g === 'some' ? '可能有一點用' : '抱久一點才有用';
  if (!g || g === 'none' || g === 'thin') return null;
  if (yes && own) return [`整體${maybe}，這一檔也是`, `這個買點放到 ${n} 檔一起看${maybe}，${name}自己的結果也比較好。`, ''];
  if (yes && lose) return [`整體${maybe}，但這一檔過去${v === 'lose' ? '賠錢' : '比較差'}`, `這個買點放到 ${n} 檔一起看${maybe}，但${name}過去照做${v === 'lose' ? '會賠錢' : '比隨便買還差'}。次數不多，可能是這檔不適合，也可能只是運氣不好，看不出是哪一種。保守一點就跳過這一檔。`, '先想清楚'];
  if (yes) return [`整體${maybe}，這一檔看不出來`, `這個買點放到 ${n} 檔一起看${maybe}。${name}自己${v === 'few' ? '發生的次數太少' : '的次數不夠多'}，看不出有沒有特別準。以很多檔的為準，但不要期待每次都會賺。`, '不要買太多'];
  if (own) return ['這一檔看起來不錯，但可能只是碰巧', `同樣的買點放到 ${n} 檔一起看，${g === 'bad' ? '反而比較差' : '看不出差別'}。只有一檔比較好，不能當真。`, '先想清楚'];
  if (g === 'bad') return ['這個買點反而比較差', `放到 ${n} 檔一起看，買進後比其他時候差。${name}自己也沒有比較好。`, '先想清楚'];
  return ['看不出有用', `放到 ${n} 檔一起看，和${lose ? '其他時候差不多，' + name + '自己照做還' + (v === 'lose' ? '會賠錢' : '比隨便買差') : '隨便買差不多，' + name + '自己也看不出差別'}。`, '先想清楚'];
}
/** 剛好成立，但過去沒有比較好的時候，要一起提醒 */
const care = (v, both) => both ? both[2] && `上面的結論是「${both[0]}」，${both[2]}。` : v === 'good' || v === 'maybe' ? '' : `上面的結論是「${HEAD[v][0]}」，先想清楚。`;
const HEAD = { few: ['次數太少，不能當根據', R => `只發生 ${R.n} 次。至少要有 10 次以上，才看得出是不是碰巧。`],
  lose: ['照做會賠錢', R => R.avg <= 0 ? '扣掉費用以後，平均每次是賠的。' : '平均每次雖然是賺的，但大賠的幾次把賺的都吃掉了，最後錢變少。'],
  no: ['比隨便買還差', () => '同一檔隨便挑一天買、抱一樣久，結果還比較好。'], flat: ['看不出差別', () => '跟隨便挑一天買、抱一樣久差不多，這點差距很可能只是碰巧。'],
  maybe: ['可能有幫助，還不能確定', () => '前半段和後半段都比隨便買好，但差距還不夠大，也可能是碰巧。'], good: ['過去有效', () => '前半段和後半段都比隨便買好，而且不太像碰巧。以後不保證一樣。'] };

function Result({ x, S, rule, span, setSpan }) {
  const { a, st, put } = x, cost = costOf(a), since = whenOf(S, +span), id = JSON.stringify([rule, span]);
  const R = useMemo(() => bt.run(S, rule, cost, since), [S, id]), more = useMemo(() => R && bt.after(S, R), [R]);
  const tried = kept.tried = kept.tried || new Set(); tried.add(a.code + id);
  const proof = useProof(), [part, setPart] = useKept('part', 'each'), spans = html`<${Chips} label="看多久" on=${span} pick=${setSpan} items=${SPAN} />`;
  if (!R) return html`${spans}<p class="edge" style="margin-top:18px;padding-top:18px">這檔的資料太短，這個條件還算不出來。${rule.buy.some(c => /^[ft]/.test(c.k)) ? '外資和投信的資料從 2012 年 5 月開始。' : ''}</p>`;
  const v = bt.verdict(R), [title, text] = HEAD[v], both = judge(v, gradeOf(a, proof, rule.buy), a.name, proof && (a.etf ? proof.etf.n : proof.stock.n)), w = sky(a, proof, rule.buy, above(S)), miss = both && both[0].startsWith('整體') && w && (w.g === 'flat' || w.g === 'bad'), years = (Date.parse(S.d.at(-1)) - Date.parse(S.d[R.from])) / 864e5 / 365.25, saved = (st.plays || []).find(p => p.code === a.code && same(p, rule));
  const keep = () => put(o => ({ plays: saved ? (o.plays || []).filter(p => p.id !== saved.id) : [...(o.plays || []), { id: String(Date.now()), code: a.code, ...rule, made: today(), stat: { n: R.n, win: R.win, avg: R.avg, any: R.any.avg, v } }].slice(-20) }));
  const each = () => html`<${Bars} S=${S} R=${R} />
    <h2 style="margin-top:34px">在哪裡買、在哪裡賣</h2><${Path} S=${S} R=${R} rule=${rule} />
    <h2 style="margin-top:34px">前半段和後半段都有用嗎</h2>
    <div class="tbl"><table><thead><tr><th scope="col">期間</th><th scope="col">次數</th><th scope="col">平均每次</th><th scope="col">隨便買，抱一樣久</th></tr></thead><tbody>${R.half.map(h => html`<tr><th scope="row">${h.a.slice(0, 7).replace('-', '/')} 到 ${h.b.slice(0, 7).replace('-', '/')}</th><td>${h.n}</td><td class=${tone(h.avg)}><b>${P(h.avg)}</b></td><td>${P(h.any)}</td></tr>`)}</tbody></table></div>
    <h2 style="margin-top:34px">不管怎麼賣，買進後股價怎麼走</h2>
    <div class="tbl"><table><thead><tr><th scope="col">買進後</th><th scope="col">平均</th><th scope="col">平常</th><th scope="col">上漲的比例</th><th scope="col">平常</th></tr></thead><tbody>${more.map(m => html`<tr><th scope="row">${m.h} 天</th><td class=${tone(m.avg)}><b>${P(m.avg)}</b></td><td>${P(m.any)}</td><td><b>${m.up == null ? '沒有' : p0(m.up)}</b></td><td>${p0(m.anyUp)}</td></tr>`)}</tbody></table></div>
    <details><summary>每一筆的日期和價格</summary><div class="tbl"><table><thead><tr><th scope="col">買進</th><th scope="col">賣出</th><th scope="col">結果</th><th scope="col">為什麼賣</th></tr></thead><tbody>${[...R.trades].reverse().slice(0, 80).map(t => html`<tr><td>${S.d[t.e]}<small>${price(S, t.e, t.pb)}</small></td><td>${t.why === 'open' ? '還抱著' : S.d[t.x]}<small>${price(S, t.x, t.ps)}</small></td><td><${Pill} v=${t.r * 100} /></td><td>${reason(t, rule)}</td></tr>`)}</tbody></table></div>${a.us || !S.cut ? '' : html`<p class="s">這檔在 ${S.cut} 有一次減資或停牌的資料不完整，只從那天之後開始算。</p>`}</details>`;
  const hold = () => html`<${Grow} S=${S} R=${R} />
    <div class="tbl"><table><thead><tr><th scope="col"></th><th scope="col">照做</th><th scope="col">一直抱著</th></tr></thead><tbody>
      ${[['100 萬變成', `${f0((1 + R.total) * 100)} 萬`, `${f0((1 + R.htotal) * 100)} 萬`], ['平均一年', P(R.year), P(R.hyear)], ['中間最多跌掉', P(R.mdd, 0), P(R.hmdd, 0)], ['抱著股票的時間', p0(R.in), '100%']].map(([t, m, h]) => html`<tr><th scope="row">${t}</th><td><b>${m}</b></td><td>${h}</td></tr>`)}</tbody></table></div>
    <p class="s" style="margin-top:8px">${R.year > R.hyear ? '照做賺得比較多。' : R.mdd > R.hmdd + .1 ? '照做賺得比較少，但中間跌得也比較少。要不要換，看你受不受得了大跌。' : '照做賺得比較少，也沒有少跌多少，不如一直抱著。'}沒有持股的時候，錢當成放著沒有利息。</p>`;
  return html`${spans}
    <h2 class="show" style="font-size:clamp(28px,3.6vw,44px);line-height:1.25;margin:22px 0 6px">${both ? both[0] : title}</h2><p style="max-width:46em">${both ? both[1] : text(R)}${miss ? html` <b>而且現在大盤在年線${w.over ? '上' : '下'}面，過去這種時候看不出有用。</b>` : ''}</p>
    ${both && html`<h3 style="margin:22px 0 0">${a.name}自己：${title}</h3><p class="s">${text(R)}</p>`}
    <div class="stats wide">${[['發生', `${R.n} 次`, `${years.toFixed(1)} 年`], ['平均每次', P(R.avg), '扣掉手續費和稅', R.avg], ['隨便一天買', P(R.any.avg), '同一檔，抱一樣久', R.any.avg], ['賺的次數', R.win == null ? '沒有' : p0(R.win), `隨便買是 ${p0(R.any.win)}`]].map(([t, b, s, c]) => html`<div><small>${t}</small><b class=${c == null ? '' : tone(c)}>${b}</b><small>${s}</small></div>`)}</div>
    ${R.open && html`<p class="s">最後一筆還沒賣，當成用 ${md(S.d.at(-1))} 的收盤價賣掉，一起算進平均。</p>`}
    ${R.luck != null && v !== 'few' && html`<p class="s">把訊號整組往後挪再照做一次，有 ${p0(R.luck)} 的機會得到一樣好或更好的結果。越低，越不像碰巧。</p>`}
    ${tried.size >= 6 && html`<p class="s"><b>你已經試了 ${tried.size} 種。</b>就算全部都沒有用，每試 30 種左右，也會剛好碰到一種看起來可能有幫助。不要只挑最好看的那一個。</p>`}
    <${Proof} a=${a} rule=${rule} w=${w} />
    <${Next} a=${a} note=${care(v, both) + (miss ? `現在大盤在年線${w.over ? '上' : '下'}面，過去這種時候看不出有用。` : '')} lot=${x.sum.open.find(l => l.code === a.code && !l.kind)} end=${x.newest[a.us ? 'us' : 'tw']} S=${S} rule=${rule} R=${R} saved=${saved} keep=${keep} go=${x.go} />
    <div class="mk part" role="group" aria-label="看什麼">${[['each', '過去每一次'], ['out', '怎麼賣比較好'], ['hold', '和一直抱著比']].map(([k, t]) => html`<button type="button" aria-pressed=${String(part === k)} onClick=${() => setPart(k)}>${t}</button>`)}</div>
    <div key=${part}>${part === 'hold' ? hold() : part === 'out' ? html`<${Exits} a=${a} S=${S} rule=${rule} cost=${cost} since=${since} R=${R} /><${Gone} S=${S} R=${R} /><${Stops} a=${a} /><${Signals} a=${a} />` : each()}</div>
    <details><summary>怎麼算的，有哪些限制</summary><ul class="plain s" style="max-width:48em"><li>訊號用收盤資料判斷，下一個交易日開盤才買賣。停損和停利盤中碰到就賣，跳空就用開盤價。買進當天不賣。「跌破」是指買進以後才從上面掉到下面。</li><li>價格已經還原除權息、減資和分割，等於把配息再投入。${a.us ? '每次買賣各扣 0.1% 費用。' : `買賣各扣 0.1425% 手續費，賣出再扣 ${((cost.sell - bt.FEE) * 100).toFixed(1)}% 的稅，沒有算券商折扣。`}</li><li>開盤就鎖漲停的買不到，當成放棄${R.miss ? `，這裡有 ${R.miss} 次` : ''}。鎖跌停的賣不掉，等到打開才賣。</li><li>「隨便一天買」是同一檔股票在這段時間裡，每一天都買一次、抱一樣多天的平均。抱得越久本來就越容易賺，所以要抱一樣久才公平。</li><li>還沒賣掉的，當成用最後的收盤價賣掉，一起算進去。</li><li>結論的門檻是用打亂的股價校準的：完全沒有用的做法，幾乎不會被說成「過去有效」，大約 3% 會被說成「可能有幫助」。</li><li>現在還在交易、你又有興趣的股票，過去多半表現不差，所以重點是和「隨便一天買」比，不是看總共賺多少。</li><li>股價和籌碼來自 FinMind，除權息來自證交所和櫃買中心。過去的結果不保證以後也一樣。</li></ul></details>`;
}
const price = (S, i, p) => { const k = S.k ? S.k[i] : 1; return p >= 100 ? (p / k).toFixed(1) : (p / k).toFixed(2); };
const reason = (t, rule) => t.why === 'open' ? '' : bt.EXIT[t.why] ? bt.EXIT[t.why].t : bt.sayOf(rule.sell.filter(c => bt.COND[c.k])[+t.why.slice(1)]);

export const G = { good: '有用', some: '可能有一點用', late: '20 天看不出差別，抱 60 天可能有用', flat: '看不出差別', thin: '集中在少數幾次，看不準', bad: '反而比較差' };
const isGood = g => g === 'good' || g === 'some' || g === 'late';
/** 同樣的條件放到幾百檔股票一起看。單一檔次數少，容易碰巧，這個比較可靠 */
export const useProof = () => useData('evidence');
function Proof({ a, rule, w }) {
  const d = useProof(), A = useData('account'), set = !a.etf && SETS.find(s => keyOf(s[2]) === keyOf(rule.buy)), all = set && rowOf(A, set[0], 20), hold = rowOf(A, 'hold');
  if (!d || a.us) return '';
  const D = a.etf ? d.etf : d.stock, whole = D.rules[keyOf(rule.buy)], list = whole ? [[rule.buy, whole]] : rule.buy.map(c => [[c], D.rules[keyOf([c])]]).filter(r => r[1]);
  const T = (d[a.etf ? 'tradeEtf' : 'trade'] || {})[keyOf(rule.buy) + '>' + keyOf(rule.sell)]; // 同一組買法和賣法，很多檔一起跑的結果
  if (!list.length) return html`<div class="proof"><h2>放到 ${D.n} 檔一起看</h2><p>這個數字的組合沒有事先算過。換成常用的天數或百分比，就看得到。</p></div>`;
  const v0 = whole && pick(a, rule.buy, whole), rest = html`
    ${list.map(([buy, r]) => { const v = pick(a, buy, r), far = pick(a, buy, r, 60), g = grades(v, far); if (!v) return html`<p>${whole ? '' : html`<b>${buy.map(bt.sayOf).join('，')}：</b>`}${d.from} 年以來發生 ${f0(r.n)} 次，${r.n < 100 ? '太少了' : '但都集中在少數幾個月，等於沒幾次'}，看不出準不準。</p>`; const vs = a.etf || buy.every(wide) ? '平常' : '同一天的其他熱門股'; return html`<p>${whole ? '' : html`<b>${buy.map(bt.sayOf).join('，')}：${G[g]}。</b>`}${d.from} 年以來發生 ${f0(r.n)} 次。買進後 20 天，平均比${vs}${v[0] < 0 ? '少' : '多'} <b class=${tone(v[0])}>${Math.abs(v[0]).toFixed(1)}%</b>（2012 到 2019 年 ${pct(v[2])}，2020 年以後 ${pct(v[3])}）${far && far[0] != null ? `；60 天${far[0] < 0 ? '少' : '多'} ${Math.abs(far[0]).toFixed(1)}%` : ''}。${g !== 'flat' && g !== 'bad' && v[0] < .6 ? '不過一次買賣的成本大約就要 0.6%，差距這麼小，不適合常常進出。' : g === 'flat' && Math.abs(v[0]) >= 1 ? '不過每次的結果差很多，這個差距還不能當真。' : ''}</p>`; })}
    ${T ? html`<p>照你選的賣法，${f0(T[0])} 次平均每次 <b class=${tone(T[1])}>${pct(T[1])}</b>（扣掉費用），抱 ${T[4]} 個交易日。${ten(T[2] / 100)}會賺，100 次裡約有 5 次賠超過 ${Math.abs(T[3]).toFixed(0)}%。換算成抱一樣久，每 20 天 ${pct(T[5])}，隨便一天買是 ${pct(T[6])}。</p>` : ''}
    ${whole && w ? html`<p><b>現在大盤在年線${w.over ? '上' : '下'}面。</b>過去只看這種時候，發生 ${f0(w.n)} 次，20 天${w.v[0] < 0 ? '少' : '多'} <b class=${tone(w.v[0])}>${Math.abs(w.v[0]).toFixed(1)}%</b>${w.far && w.far[0] != null ? `，60 天${w.far[0] < 0 ? '少' : '多'} ${Math.abs(w.far[0]).toFixed(1)}%` : ''}：${G[w.g]}。</p>` : ''}
    ${all && hold ? html`<p><b>整個帳戶都這樣做，一年平均 ${pct(all.year * 100)}，一直抱 0050 是 ${pct(hold.year * 100)}。</b>${all.year < hold.year ? '所以不適合當主要的做法。' : ''}<a href="#score">看成績單</a></p>` : ''}
    ${!whole && list.length > 1 ? html`<p class="s">這幾個條件合在一起的，沒有事先算過，所以分開列。</p>` : ''}<p class="s">${a.etf ? '台股 ETF，不含槓桿、反向和債券。' : D.part ? '資料還在補，目前先算成交最熱的這些，其他和已經下市的還沒算進來，數字會再變。' : '每年只看年初成交最熱的 150 檔，包含後來下市的。'}單一檔的次數少，容易剛好好看或難看，這裡比較可靠。</p>`;
  const tile = (t, v, s) => html`<div><small>${t}</small><b class=${tone(v)}>${pct(v)}</b><small>${s}</small></div>`;
  return html`<div class="proof"><h2>放到 ${D.n} 檔${a.etf ? ' ETF ' : '熱門股'}一起看${v0 ? `：${G[gradeOf(a, d, rule.buy)]}` : ''}</h2>
    ${v0 ? html`<div class="tiles">${tile(`20 天比${a.etf || rule.buy.every(wide) ? '平常' : '其他熱門股'}`, v0[0], `${f0(whole.n)} 次`)}${w ? tile('只看現在這種大盤', w.v[0], `年線${w.over ? '上' : '下'}面，${f0(w.n)} 次`) : ''}${all && hold ? tile('整個帳戶一年', all.year * 100, `一直抱 0050 ${pct(hold.year * 100)}`) : ''}</div><details><summary>詳細數字和怎麼比的</summary>${rest}</details>` : rest}</div>`;
}
/** ETF 和大盤類的條件和平常比，個股的條件和同一天的別檔比 */
const pick = (a, buy, r, h = 20) => a.etf || buy.every(wide) ? r['m' + h] : r['x' + h];

/** 下次發生的時候怎麼做：現在差多少、步驟、心理準備 */
function Next({ a, note, lot, end, S, rule, R, saved, keep, go }) {
  const now = bt.state(S, rule.buy), { a: hist } = bt.ready(S, rule.buy), left = now.filter(s => !s.ok).length, n = hist.length; let ago = 0; if (!left) while (ago < n && hist[n - 1 - ago] === 1) ago++;
  const out = lot ? bt.leave(S, rule.sell, lot) : null, stop = rule.sell.find(c => c.k === 'stop'), rest = rule.sell.filter(c => c.k !== 'stop'), last = S.d.at(-1), late = last < end;
  // 買的時候，賣出條件常常本來就成立（例如跌深才買，本來就在月線下面），要講清楚是買進以後才算
  const early = c => { if (!bt.COND[c.k] || !R.n) return false; const v = bt.on(S, c); return R.trades.filter(t => v[t.i] === 1).length / R.n > .05; };
  const step = c => /^(below|above)$/.test(c.k) && early(c) ? `買的時候如果已經在${bt.LINES[c.n]}${c.k === 'below' ? '下面' : '上面'}，先不用賣。等收盤${c.k === 'below' ? '站上' : '跌破'}以後，又${c.k === 'below' ? '跌破' : '站上'}${bt.LINES[c.n]}，下一個交易日開盤賣。` : `${bt.sayOf(c)}${c.k === 'take' ? '，盤中碰到就賣。' : '，下一個交易日開盤賣。'}${early(c) ? '買的時候本來就成立的不算，要等它消失、再成立一次。' : ''}`;
  return html`<section class="quote play"><div style="flex:1 1 280px"><h2>下次發生的時候</h2>
      <p class="n">${left ? '還沒成立' : ago === 1 ? `${md(last)} 剛成立` : `已經成立 ${ago} 天`}</p>
      <p class="s">${late ? `${md(end)} 的資料還沒公布，先看 ${md(last)} 的。` : ''}${left ? '' : ago === 1 && !late ? `照這個劇本，下一個交易日開盤買。${note}` : ago === 1 ? '' : '這不是新的買點。要等條件消失，再重新成立。'}${md(last)} 收盤的情況：</p>
      <ul class="checks">${now.map(s => html`<li class=${s.ok ? '' : 'no'}>${bt.sayOf(s.c)}<small>${s.text}</small></li>`)}</ul></div>
    <div style="flex:1 1 300px"><h3>先寫好，到時候照做</h3><ol class="plain"><li>條件全部成立的下一個交易日，開盤買。</li>${stop ? html`<li>買到以後，馬上把停損設在買價的 ${100 - stop.x}%。用 ${md(last)} 的收盤 ${f2(S.c[n - 1])} 算，就是 <b>${f2(round(S.c[n - 1] * (1 - stop.x / 100)))}</b>。遇到除息，停損價要跟著扣掉配息。</li>` : html`<li><b>這個劇本沒有停損。</b>過去抱著的時候，最慘跌過 ${N(R.deep || 0, 0)}。</li>`}${rest.map(c => html`<li>${step(c)}${bt.COND[c.k] ? html`<small>現在：${bt.state(S, [c])[0].text}</small>` : ''}</li>`)}</ol>
      ${lot && html`<h3 style="margin-top:14px">你手上的這一筆</h3><p>${md(lot.date)} 用 ${f2(lot.cost)} 買的。${out ? html`<b>${md(out[0])} 就碰到賣出條件了：${out[1]}。</b>` : '買進後還沒碰到上面的賣出條件。'}${stop ? `停損價是 ${f2(round((lot.cost - (lot.div || 0) / lot.n / (lot.fx || 1)) * (1 - stop.x / 100)))}${lot.div ? '，已經扣掉領過的配息' : ''}。` : ''}</p>`}
      ${R.n > 0 && html`<h3 style="margin-top:14px">心裡先有數</h3><ul class="plain"><li>${ten(R.win)}會賺。${R.gain == null ? '' : `賺的時候平均賺 ${N(R.gain)}`}${R.gain != null && R.loss != null ? '，' : ''}${R.loss == null ? '' : `賠的時候平均賠 ${N(R.loss)}`}。</li><li>平均抱 ${Math.round(R.days)} 個交易日。買進以後，平均會先跌 ${N(R.dip)}，最深跌過 ${N(R.deep, 0)}。</li><li>${R.lose ? `最多連賠過 ${R.lose} 次，` : ''}${R.worst < 0 ? `最慘一次賠 ${N(R.worst)}` : '還沒有賠過'}。</li></ul>`}
      <div class="chips" style="margin-top:16px"><button type="button" class="btn" onClick=${keep}>${saved ? '從劇本移除' : '存成劇本'}</button><button type="button" class="btn alt" onClick=${() => { kept.size = { code: a.code, stop: stop && stop.x, why: `劇本：${rule.buy.map(bt.sayOf).join('，')}` }; go('calc', a.code); }}>算可以買多少</button></div>
      <p class="s" style="margin-top:8px">${saved ? '已存。打開「今日」就會看到今天有沒有成立。' : '存起來，「今日」每天會告訴你有沒有成立。'}</p></div></section>`;
}

/** 每一次的賺賠，照時間排 */
function Bars({ S, R }) {
  const t = R.trades; if (!t.length) return html`<p class="s">這段時間沒有發生過。</p>`;
  const up = Math.max(.01, ...t.map(v => v.r)), dn = Math.max(.01, ...t.map(v => -v.r)), k = 156 / (up + dn), z = 2 + up * k, w = 1000 / Math.max(t.length, 12);
  return html`<svg class="bars" viewBox="0 0 1000 160" preserveAspectRatio="none" role="img" aria-label=${`${t.length} 次交易的賺賠`}><path d=${`M0 ${z}H1000`} stroke="var(--edge)" vector-effect="non-scaling-stroke" />${t.map((v, i) => html`<rect x=${i * w + w * .12} width=${w * .76} y=${v.r > 0 ? z - v.r * k : z} height=${Math.max(1.5, Math.abs(v.r) * k)} fill=${v.r > 0 ? 'var(--upf)' : 'var(--dnf)'} opacity=${v.why === 'open' ? .45 : 1}><title>${S.d[t[i].e]} 買，${v.why === 'open' ? '還抱著' : S.d[v.x] + ' 賣'}，${P(v.r)}</title></rect>`)}</svg>
    <p class="line s"><span>${S.d[t[0].e].slice(0, 7).replace('-', '/')}</span><span>最好 ${P(Math.max(...t.map(v => v.r)))}，最差 ${P(Math.min(...t.map(v => v.r)))}</span><span>${S.d[t.at(-1).e].slice(0, 7).replace('-', '/')}</span></p>`;
}

/** 把很長的線縮到畫得出來的點數 */
const thin = (n, m) => { const step = Math.max(1, Math.floor(n / m)), out = []; for (let i = 0; i < n - 1; i += step) out.push(i); out.push(n - 1); return out; };
const curve = (v, idx, X, Y) => idx.map((i, k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v[i]).toFixed(1)}`).join('');
const DASH = ['7 4', '2 3', '12 3 2 3'];
function Path({ S, R, rule }) {
  const [win, setWin] = useKept('win', '3'), n = S.d.length, a = Math.max(R.from, win ? S.d.findIndex(d => d >= whenOf(S, +win)) : R.from), len = n - a, c = S.c.slice(a), hi = Math.log(Math.max(...c)), lo = Math.log(Math.min(...c)), X = i => i / (len - 1) * 1000, Y = v => 290 - (Math.log(v) - lo) / (hi - lo || 1) * 280;
  const t = R.trades.filter(v => v.x >= a), lines = [...new Set([...rule.buy, ...rule.sell].flatMap(c => /^(above|below|over|under)$/.test(c.k) ? [c.n] : /^(cross|dead)$/.test(c.k) ? [c.a, c.b] : []))].slice(0, 3); // 條件裡用到的均線也畫出來
  const mas = lines.map(k => { const m = bt.sma(S.c, k); let p = ''; for (const i of thin(len, 900)) { const v = m[a + i]; if (v === v) p += `${p ? 'L' : 'M'}${X(i).toFixed(1)} ${Math.max(0, Math.min(300, Y(v))).toFixed(1)}`; } return p; });
  return html`<${Chips} label="看多久" on=${win} pick=${setWin} items=${[['1', '近一年'], ['3', '近三年'], ['', '全部']]} />
    <svg class="path" viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="股價和買賣點">${t.map(v => html`<rect x=${X(Math.max(0, v.e - a))} width=${Math.max(1, X(v.x - a) - X(Math.max(0, v.e - a)))} y="0" height="300" fill=${v.r > 0 ? 'var(--upf)' : 'var(--dnf)'} opacity=".2"><title>${S.d[v.e]} 到 ${S.d[v.x]}，${P(v.r)}</title></rect>`)}${mas.map((p, i) => html`<path d=${p} fill="none" stroke="var(--mute)" stroke-width="1.6" stroke-dasharray=${DASH[i]} vector-effect="non-scaling-stroke" />`)}<path d=${curve(c, thin(len, 900), X, Y)} fill="none" stroke="var(--ink)" stroke-width="1.8" vector-effect="non-scaling-stroke" /></svg>
    <p class="line s"><span>${S.d[a].slice(0, 7).replace('-', '/')}</span><span>${S.d[n - 1].slice(0, 7).replace('-', '/')}</span></p>${lines.length > 0 && html`<p class="line key s"><span><svg viewBox="0 0 34 8"><path d="M0 4H34" stroke="var(--ink)" stroke-width="3" /></svg>收盤價</span>${lines.map((k, i) => html`<span><svg viewBox="0 0 34 8"><path d="M0 4H34" stroke="var(--mute)" stroke-width="3" stroke-dasharray=${DASH[i]} /></svg>${bt.LINES[k]}</span>`)}</p>`}<p class="s">有底色的是抱著的時候，紅的賺、綠的賠。</p>`;
}
function Grow({ S, R }) {
  const n = R.eq.length, all = [...R.eq, ...R.hold], hi = Math.log(Math.max(...all)), lo = Math.log(Math.min(...all)), X = i => i / (n - 1) * 1000, Y = v => 230 - (Math.log(v) - lo) / (hi - lo || 1) * 220, idx = thin(n, 800);
  return html`<p class="line key"><span><svg viewBox="0 0 34 8"><path d="M0 4H34" stroke="var(--ink)" stroke-width="3" /></svg>照做 <b>${x1(R.eq.at(-1))}</b></span><span><svg viewBox="0 0 34 8"><path d="M0 4H34" stroke="var(--mute)" stroke-width="3" stroke-dasharray="3 4" /></svg>一直抱著 <b>${x1(R.hold.at(-1))}</b></span></p>
    <svg class="path" style="height:220px" viewBox="0 0 1000 240" preserveAspectRatio="none" role="img" aria-label="照做和一直抱著的資金變化"><path d=${`M0 ${Y(1)}H1000`} stroke="var(--hair)" vector-effect="non-scaling-stroke" /><path d=${curve(R.hold, idx, X, Y)} fill="none" stroke="var(--mute)" stroke-width="1.8" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" /><path d=${curve(R.eq, idx, X, Y)} fill="none" stroke="var(--ink)" stroke-width="2.4" vector-effect="non-scaling-stroke" /></svg>`;
}

/** 同樣的買點，換幾種賣法比一比 */
const OUTS = [['抱滿 20 天', [C('days', { n: 20 })]], ['抱滿 60 天', [C('days', { n: 60 })]], ['跌破月線', [C('below', { n: 20 })]], ['跌破季線', [C('below', { n: 60 })]], ['停損 8%，或跌破季線', [C('stop', { x: 8 }), C('below', { n: 60 })]], ['停損 8%，或從最高回落 15%', [C('stop', { x: 8 }), C('trail', { x: 15 })]], ['跌破年線', [C('below', { n: 240 })]]];
function Exits({ a, S, rule, cost, since, R }) {
  const rows = useMemo(() => OUTS.map(([t, sell]) => [t, sell, bt.run(S, { buy: rule.buy, sell }, cost, since)]).filter(r => r[2] && r[2].n), [S, JSON.stringify(rule.buy), since]);
  const mine = rows.some(r => JSON.stringify(r[1]) === JSON.stringify(rule.sell)) ? rows : [['你現在選的', rule.sell, R], ...rows];
  return html`<h2>同樣的買點，換個方法賣</h2><div class="tbl"><table><thead><tr><th scope="col">賣法</th><th scope="col">平均每次</th><th scope="col">賺的比例</th><th scope="col">最慘一次</th><th scope="col">平均一年</th><th scope="col">最多跌掉</th></tr></thead><tbody>${mine.map(([t, sell, r]) => { const on = JSON.stringify(sell) === JSON.stringify(rule.sell); return html`<tr class=${on ? 'on' : ''}><th scope="row">${on ? html`<b>${t}</b>` : t}</th><td class=${tone(r.avg)}><b>${P(r.avg)}</b></td><td>${r.win == null ? '沒有' : p0(r.win)}</td><td>${P(r.worst, 0)}</td><td>${P(r.year)}</td><td>${P(r.mdd, 0)}</td></tr>`; })}</tbody></table></div><p class="s" style="margin-top:8px">賣法之間差一點點沒有意義。選一個你做得到的，比選數字最漂亮的重要。</p>`;
}

/** 賣掉以後會不會又漲回去：這一檔、這個賣法 */
function Gone({ S, R }) {
  const rows = useMemo(() => bt.gone(S, R), [R]); if (!rows[0].n) return '';
  const far = rows.filter(m => m.h >= 20 && m.n >= 10 && m.err).map(m => [(m.avg - m.any) / m.err, m]).sort((x, y) => Math.abs(y[0]) - Math.abs(x[0]))[0], sure = far && Math.abs(far[0]) > 2.2; // 看 20 天和 60 天，差得比較明顯的那個
  return html`<h2 style="margin-top:34px">賣掉以後，會不會又漲回去</h2><p>${!far ? `只賣過 ${rows[0].n} 次，次數太少，看看就好。` : sure ? far[0] > 0 ? `賣掉以後 ${far[1].h} 天漲得比平常多，這個賣法常常賣在低點，換一個試試看。` : `賣掉以後 ${far[1].h} 天漲得比平常少，這個賣法有道理。` : rows.some(m => m.n && Math.abs(m.avg - m.any) >= .05) ? '差距看起來不小，但每一次的結果差很多，次數也不夠，還不能當真。' : '和平常差不多。賣掉以後又漲是常有的事，不代表賣錯。'}</p>
    <div class="tbl"><table><thead><tr><th scope="col">賣掉後</th><th scope="col">平均</th><th scope="col">平常</th><th scope="col">比賣價高的比例</th><th scope="col">平常</th></tr></thead><tbody>${rows.filter(m => m.n).map(m => html`<tr><th scope="row">${m.h} 天</th><td class=${tone(m.avg)}><b>${P(m.avg)}</b></td><td>${P(m.any)}</td><td><b>${p0(m.up)}</b></td><td>${p0(m.anyUp)}</td></tr>`)}</tbody></table></div>`;
}

/** 停損設多少：很多檔股票一起看，抱 60 天 */
function Stops({ a }) {
  const d = useProof(); if (!d || a.us || a.etf || !d.exits) return '';
  const A = d.exits['創一年新高'], B = d.exits['比月線低20%']; if (!A || !B) return '';
  const rows = [['不設停損', '抱60天'], ['20%', '停損20%抱60天'], ['15%', '停損15%抱60天'], ['10%', '停損10%抱60天'], ['8%', '停損8%抱60天'], ['5%', '停損5%抱60天']], c = r => html`<td class=${tone(r.avg)}><b>${pct(r.avg)}</b></td><td>${pct(r.day)}</td><td>${pct(r.bad, 0)}</td>`, a0 = A['抱60天'], a1 = A['停損10%抱60天'], b0 = B['抱60天'], b1 = B['停損10%抱60天'], even = a1.day / a0.day > .85;
  return html`<h2 style="margin-top:34px">停損設多少比較好</h2><p>停損不會讓你賺更多，它買到的是「最慘的時候沒那麼慘」。</p><p><b>創一年新高買的，值得設。</b>設 10% 停損，平均每次從 ${pct(a0.avg)} 變成 ${pct(a1.avg)}，${even ? `但換算成抱一樣久差不多（每 20 天 ${pct(a0.day)} 和 ${pct(a1.day)}）` : '換算成抱一樣久也比較少'}，最慘的時候從 ${pct(a0.bad, 0)} 縮到 ${pct(a1.bad, 0)}。</p><p><b>急跌才買的，不要設太緊。</b>設 10% 停損，平均每次從 ${pct(b0.avg)} 變成 ${pct(b1.avg)}。這種機會不多，被洗出場以後不一定等得到下一次。</p>
    <div class="tbl"><table><thead><tr class="over"><th></th><th scope="colgroup" colspan="3">創一年新高買</th><th scope="colgroup" colspan="3">比月線低 20% 買</th></tr><tr><th scope="col">停損</th>${[1, 2].map(() => html`<th scope="col">每次</th><th scope="col">每 20 天</th><th scope="col">最差</th>`)}</tr></thead><tbody>${rows.map(([t, k]) => html`<tr><th scope="row">${t}</th>${c(A[k])}${c(B[k])}</tr>`)}</tbody></table></div>
    <p class="s" style="margin-top:8px">${d.stock.n} 檔熱門股，${d.from} 年以來，最多抱 60 個交易日。「每次」是平均一次賺多少，已經扣掉手續費和稅。「每 20 天」是換算成抱一樣久，還沒扣。「最差」是 100 次裡大約有 5 次比這個還慘。</p>`;
}

/** 常用的賣出訊號準不準：很多檔一起看，訊號出現以後有沒有真的比別檔差 */
const SELLS = [C('below', { n: 20 }), C('below', { n: 60 }), C('below', { n: 240 }), C('kddn', { x: 70 }), C('low', { n: 60 }), C('fsell', { n: 5 }), C('fsell', { n: 10 }), C('tsell', { n: 5 }), C('tsell', { n: 10 })];
const SWAP = .6; // 換一檔股票大約要付的手續費和稅，%
function Signals({ a }) {
  const d = useProof(); if (!d || a.us) return '';
  const D = a.etf ? d.etf : d.stock, k = a.etf ? 'm' : 'x', low = v => v[1] <= -2.5 && v[2] < 0 && v[3] < 0, high = v => v[1] >= 2.5 && v[2] > 0 && v[3] > 0, WORTH = 1, // 差距要比換股的費用再多一點，才值得賣
     rows = SELLS.map(c => [c, D.rules[keyOf([c])]]).filter(r => r[1] && r[1][k + 20] && r[1][k + 60][0] != null); if (!rows.length) return '';
  const say = r => low(r[k + 60]) && r[k + 60][1] <= -3 && r[k + 60][0] < -WORTH ? 2 : low(r[k + 20]) || low(r[k + 60]) ? 1 : high(r[k + 20]) || high(r[k + 60]) ? 3 : 0, all = n => rows.filter(r => say(r[1]) === n).map(r => bt.sayOf(r[0])).join('」和「'), yes = all(2), back = all(3), num = v => html`<td class=${tone(v)}>${pct(v)}</td>`;
  return html`<h2 style="margin-top:34px">常用的賣出訊號準不準</h2><p>${yes ? `真的值得賣的是「${yes}」，之後比${a.etf ? '平常' : '其他熱門股'}差，而且差距大過換一檔要付的費用（大約 ${SWAP}%）。其他的只能當提醒。` : `沒有一個訊號的差距大過換一檔要付的費用（大約 ${SWAP}%），只能當提醒，不用一出現就賣。`}${back ? `「${back}」之後反而漲得比較多，照它賣常常賣在半路。` : ''}</p>
    <div class="tbl"><table><thead><tr><th scope="col">出現以後</th><th scope="col">次數</th><th scope="col">20 天</th><th scope="col">60 天</th><th scope="col">結論</th></tr></thead><tbody>${rows.map(([c, r]) => html`<tr class=${say(r) === 2 ? 'on' : ''}><th scope="row">${bt.sayOf(c).replace('收盤', '')}</th><td>${f0(r.n)}</td>${num(r[k + 20][0])}${num(r[k + 60][0])}<td>${['看不出差別', '有差，但不夠大', html`<b>賣了比較好</b>`, '反而漲比較多'][say(r)]}</td></tr>`)}</tbody></table></div>
    <p class="s" style="margin-top:8px">${D.n} 檔${a.etf ? ' ETF' : '熱門股'}，${d.from} 年以來。數字是和${a.etf ? '平常' : '同一天的其他熱門股'}比，多漲或少漲多少。</p>`;
}

/** 大盤在年線上面或下面的時候，過去哪些買法有用：yes 明顯比較好、late 抱久一點才看得出來 */
export function helpful(d, over) {
  if (!d) return null;
  const rows = SETS.map(s => [s, sky({}, d, s[2], over)]).filter(r => r[1]).sort((p, q) => q[1].v[0] - p[1].v[0]), of = l => rows.filter(r => l.includes(r[1].g)).map(r => r[0]);
  return { rows, yes: of(['good', 'some']), late: of(['late']) };
}
/** 今日頁：每一種買法在這種大盤的結果 */
export function Works({ over }) {
  const d = useProof(); if (!d) return '';
  const { rows, yes: Yes, late: Late } = helpful(d, over), yes = Yes.map(s => s[1]), late = Late.map(s => s[1]), etf = ETF_GOOD.map(s => [s, sky({ etf: true }, d, s[2], over)]).filter(r => r[1] && isGood(r[1].g)); if (!rows.length) return '';
  const side = over ? '上面' : '下面', num = v => html`<td class=${tone(v)}>${pct(v)}</td>`;
  return html`<${Fold} shut t=${`其他常見買法，這時候${rows.length - yes.length - late.length > 0 ? `有 ${rows.length - yes.length - late.length} 種看不出有用` : '也有用'}`}><p>${yes.length ? `過去這種時候，明顯比較好的是「${yes.join('」和「')}」。` : '過去這種時候，沒有一種買法明顯比較好。'}${late.length ? `「${late.join('」和「')}」20 天看不出差別，抱到 60 天可能有用。` : ''}其他的看不出差別，或反而比較差。</p>
    <div class="tbl"><table><thead><tr><th scope="col">買法</th><th scope="col">次數</th><th scope="col">20 天</th><th scope="col">60 天</th><th scope="col">結論</th></tr></thead><tbody>${rows.map(([s, w]) => html`<tr class=${isGood(w.g) ? 'on' : ''}><th scope="row"><a href="#test" onClick=${() => { kept.rule = { buy: s[2], sell: s[3] }; }}>${s[1]}</a></th><td>${f0(w.n)}</td>${num(w.v[0])}${w.far && w.far[0] != null ? num(w.far[0]) : html`<td>沒有</td>`}<td>${w.g === 'good' ? html`<b>有用</b>` : w.g === 'late' ? '60 天可能有用' : G[w.g]}</td></tr>`)}</tbody></table></div>
    <p class="s" style="margin-top:8px">${d.stock.n} 檔熱門股，${d.from} 年以來，只算大盤在年線${side}的時候。數字是買進後比同一天的其他熱門股多漲或少漲多少。點買法可以回測任何一檔。</p>${etf.length ? html`<p><b>ETF 要分開看。</b>過去這種時候，比較好的是${etf.map(([s, w]) => `「${s[1]}」時買（20 天比平常多 ${w.v[0].toFixed(1)}%）`).join('和')}。創新高、站上季線、外資連買，對 ETF 都看不出用處。</p>` : ''}<//>`;
}

/** 選股頁：成交最熱的 300 檔裡，今天有誰符合現成的買法 */
export function Fits({ x, d }) {
  const [key, setKey] = useKept('sig', ''), [all_, setAll] = useState(false), ev = useProof(), A = useData('account');
  if (!d) return html`<p class="edge" style="margin-top:28px;padding-top:18px">${d === false ? '讀不到掃描結果，請稍後重新整理。' : '正在讀取…'}</p>`;
  // 沒選過的話，先看現在這種大盤過去有用的那一種
  const use = d.over == null ? null : helpful(ev, d.over), good = v => use && use.yes.some(u => u[0] === v[0]), s = GOOD.find(v => v[0] === key) || GOOD.find(good) || GOOD[0], list = (d.sets[s[0]] || []).filter(r => x.all[r[0]]), fresh = list.filter(r => r[1] === 1), show = all_ ? list : list.filter(r => r[1] <= 5), r = ev && ev.stock.rules[keyOf(s[2])], v = r && (s[2].every(wide) ? r.m20 : r.x20), now = d.over == null ? null : sky({}, ev, s[2], d.over);
  const open = c => { kept.rule = { buy: s[2], sell: s[3] }; x.go('test', c); };
  return html`<section style="margin-top:28px"><div class="chips sets many" role="group" aria-label="哪一種買法">${GOOD.map(v => html`<button type="button" aria-pressed=${String(v === s)} onClick=${() => { setKey(v[0]); setAll(false); }}><span>${v[1]}</span><small>${(d.sets[v[0]] || []).filter(r => r[1] === 1).length} 檔${good(v) ? '，現在這種大盤有用' : ''}</small></button>`)}</div>
    <h2 class="show big2" style="margin:28px 0 6px">${s[1]}，${md(d.date)} 剛成立 ${fresh.length} 檔</h2>
    <p style="max-width:46em">${s[2].map(bt.sayOf).join('，而且')}。${v ? `過去放到 ${ev.stock.n} 檔一起看：${G[grades(v, s[2].every(wide) ? r.m60 : r.x60)]}，買進後 20 天平均比${s[2].every(wide) ? '平常' : '同一天的其他熱門股'}${v[0] < 0 ? '少' : '多'} ${Math.abs(v[0]).toFixed(1)}%。` : ''}${now ? html` <b>現在大盤在年線${now.over ? '上' : '下'}面，過去只看這種時候，20 天${now.v[0] < 0 ? '少' : '多'} ${Math.abs(now.v[0]).toFixed(1)}%：${G[now.g]}。</b>` : ''}點進去可以看這一檔自己過去的結果。</p><p style="max-width:46em;margin-top:8px">${whole(A, s[0], d.over)}同一天很多檔符合時，沒有一種排法能事先挑出最好的，分散買比較實在。<a href="#score">看成績單</a></p>
    ${x.pulse}
    ${show.length ? html`<div class="chiprow fit cap" style="margin-top:14px"><span>股票</span><span>股價</span><span>${show.some(r => x.liveOf(r[0])) ? '今天' : '當天'}</span><span>成立多久</span></div><${Watch} x=${x} dep=${show.map(r => r[0]).join()}>${show.map(([c, k]) => { const a = x.all[c], q = x.quote(c), v = x.liveOf(c); return html`<button type="button" class="row chiprow fit" data-c=${c} onClick=${() => open(c)}><span><span class="nm">${a.name}</span><small>${c}${x.held(c) ? ' 持有' : ''}${a.themes.length ? ' ' + a.themes[0] : ''}</small></span><span>${v ? f2(v.p) : q ? f2(q.close) : ''}${v && q ? html`<small>${md(q.date)} 收 ${f2(q.close)}</small>` : q && x.key && x.ph === 'open' ? html`<small>${md(q.date)} 收盤</small>` : ''}</span><span>${(v || q) && html`<${Pill} v=${(v || q).d1} />`}</span><b>${k === 1 ? html`<span class="tag">剛成立</span>` : `第 ${k} 天`}</b></button>`; })}<//>` : html`<p class="edge" style="margin-top:18px;padding-top:18px">最近 5 天沒有股票剛成立。</p>`}
    ${!all_ && list.length > show.length && html`<button type="button" class="btn alt" style="margin-top:16px" onClick=${() => setAll(true)}>也看成立超過 5 天的 ${list.length - show.length} 檔</button>`}
    <p class="s" style="margin-top:16px">${md(d.date)} 收盤，只看最近 60 天成交金額最大的 ${d.n} 檔。驗證時算的是「剛成立的下一個交易日就買」，成立很多天以後才買，結果會不一樣。</p></section>`;
}
const f2 = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 }), round = v => Math.round(v * 100) / 100;

/** 整個帳戶照這種買法做的結果，一句話。急跌那種，驗證出來要搭配平常抱 0050 才比較好 */
const whole = (A, id, over) => { const r = rowOf(A, id, 20), h = rowOf(A, 'hold'), p = rowOf(A, 'paper'); if (!r || !h || !p) return '';
  if (id === 'dip20') return `平常抱 0050、大盤在年線下面才這樣撿，整個帳戶一年平均 ${pct(p.year * 100)}，一直抱 0050 是 ${pct(h.year * 100)}。${over ? '現在大盤在年線上面，不是這種時候。' : ''}`;
  return `整個帳戶只照這個買，一年平均 ${pct(r.year * 100)}，一直抱 0050 是 ${pct(h.year * 100)}，所以小部分就好。`; };
/** 個股頁：這一檔最近五天內符合了哪種買法，過去有沒有用，接下來怎麼做 */
export function Hits({ x, a }) {
  const d = useChip(a.us || a.etf ? null : 'scan.json'), ev = useProof(), A = useData('account'); if (!d || !d.sets) return '';
  const five = x.sum.total * .05, px = x.px(a.code), use = d.over == null ? null : helpful(ev, d.over), hit = GOOD.map(s => [s, ((d.sets[s[0]] || []).find(r => r[0] === a.code) || [])[1]]).filter(r => r[1] && r[1] <= 5); if (!hit.length) return '';
  return hit.map(([s, k]) => { const good = use && use.yes.some(u => u[0] === s[0]), late = use && use.late.some(u => u[0] === s[0]); return html`<div class="live hit"><h2>${md(d.date)} ${k === 1 ? '剛符合' : `符合第 ${k} 天`}</h2><div class="it"><b>${s[1]}</b>
    <p>${use ? `現在大盤在年線${d.over ? '上' : '下'}面，過去這種時候，這個買法${good ? '明顯比其他熱門股好' : late ? '20 天看不出差別，抱到 60 天可能有用' : '看不出有用'}。` : ''}${k > 1 ? '驗證的是剛符合的隔天就買，晚幾天買結果會不一樣。' : `要做的話，隔天開盤買，每檔最多放總資產的 5%。你的是 ${f0(five)} 元${px ? `，大約 ${f0(Math.floor(five / px))} 股` : ''}。${sellOf(s)}，就賣。`}</p><p>${whole(A, s[0], d.over)}</p>
    <p class="pickup"><button type="button" onClick=${() => { kept.rule = { buy: s[2], sell: s[3] }; x.go('test', a.code); }}>看這一檔過去照做的結果</button></p></div></div>`; });
}

/** 今日頁用：存下來的劇本，今天有沒有成立 */
export function Plays({ x }) {
  const list = (x.st.plays || []).filter(p => x.all[p.code]);
  if (!list.length) return html`<p class="s" style="padding:14px 0">還沒有劇本。到「試算」的「回測」，找一個過去有用的做法存起來，條件成立那天這裡會告訴你。</p>`;
  return html`<div class="edge">${list.map(p => html`<${Play} key=${p.id} p=${p} x=${x} />`)}</div>`;
}
function Play({ p, x }) {
  const a = x.all[p.code], end = x.newest[a.us ? 'us' : 'tw'], S = useHistory(a, end), open = () => { kept.rule = { buy: p.buy, sell: p.sell }; x.go('test', p.code); };
  const R = useMemo(() => S && typeof S !== 'string' ? bt.run(S, { buy: p.buy, sell: p.sell }, costOf(a)) : null, [S]);
  const proof = useProof(); let head = '讀取中', hot = false, sub = '';
  if (typeof S === 'string') head = S;
  else if (S) {
    const now = bt.state(S, p.buy), wait = now.filter(s => !s.ok), { a: h } = bt.ready(S, p.buy), n = h.length, last = S.d.at(-1), late = last < end, lots = x.sum.open.filter(l => l.code === p.code && !l.kind);
    const out = lots.length ? bt.leave(S, p.sell, lots[0]) : null, v = bt.verdict(R), both = judge(v, gradeOf(a, proof, p.buy), a.name, 0), w = sky(a, proof, p.buy, above(S)), past = R && R.n ? `${both ? both[0] : HEAD[v][0]}。${w && (w.g === 'flat' || w.g === 'bad') ? `現在大盤在年線${w.over ? '上' : '下'}面，過去這種時候看不出有用。` : ''}這檔過去 ${R.n} 次，平均 ${P(R.avg)}，隨便買抱一樣久是 ${P(R.any.avg)}` : '';
    if (out) { hot = true; head = `${md(out[0])} 就碰到賣出條件了`; sub = out[1]; }
    else if (lots.length) { head = '持有中，買進後還沒碰到賣出條件'; }
    else if (!wait.length && h[n - 2] === 0) { hot = true; head = late ? `${md(last)} 剛成立` : `${md(last)} 剛成立，下一個交易日開盤買`; sub = past; }
    else if (!wait.length) { head = '早就成立了，不是新的買點'; }
    else { head = `還差 ${wait.length} 個條件`; sub = wait.map(s => `${bt.sayOf(s.c)}（${s.text}）`).join('；'); }
    if (late) sub += `${sub ? '。' : ''}${md(end)} 的資料還沒公布`;
  }
  return html`<button type="button" class="row" onClick=${open}><b>${a.name}</b> <small>${p.buy.map(bt.sayOf).join('，')}</small><br />${hot ? html`<span class="tag">${head}</span>` : head}${sub ? html`<br /><small>${sub}</small>` : ''}</button>`;
}
