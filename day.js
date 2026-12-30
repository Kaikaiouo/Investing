// 盤中才用得到的小元件：今天的走勢、畫面上看得到哪些股票、到價提醒
import { html, useState, useEffect, useRef, useWidth, Pill, fp, f0, pct, md } from './ui.js';
import { clock, trend } from './live.js';

// 畫面上看得到的股票，盤中才會去問即時價。捲到哪裡就問哪裡
export const view = new Set();
/** 包住一串股票，裡面有 data-c 的就是代號。dep 換了就重新看一次 */
export function Watch({ x, dep, cls, children }) {
  const box = useRef(null);
  useEffect(() => {
    if (!x.key || !box.current || !globalThis.IntersectionObserver) return; const bs = [...box.current.querySelectorAll('[data-c]')];
    const io = new IntersectionObserver(es => { for (const e of es) view[e.isIntersecting ? 'add' : 'delete'](e.target.dataset.c); x.seen(); }); bs.forEach(b => io.observe(b)); return () => { io.disconnect(); bs.forEach(b => view.delete(b.dataset.c)); };
  }, [dep, !!x.key]);
  return html`<div class=${cls} ref=${box}>${children}</div>`;
}

const got = {}; // 代號 -> {day, open, l, at}
/** 今天的走勢，盤中一分鐘問一次，收盤後再問一次就停。undefined 讀取中、null 沒有 */
function useBars(x, code) {
  const [, up] = useState(0);
  useEffect(() => {
    let on = true, soon = 0; const ask = async () => {
      if (document.visibilityState === 'hidden') return; const b = got[code], t = Date.now(), c = clock(t);
      if (b && b.for === c.day && (t - b.at < 55e3 || x.ph !== 'open' && b.at > Date.parse(c.day + 'T13:31:00+08:00') || x.ph === 'pre' || x.ph === 'shut')) return;
      const r = await x.bars(code); if (r === undefined) { if (!b && on) soon = setTimeout(ask, 1500); return; } got[code] = { ...(r || (b && b.for === c.day ? b : { none: true })), at: t, for: c.day }; if (on) up(n => n + 1);
    };
    ask(); const t = setInterval(ask, 1e4); return () => { on = false; clearInterval(t); clearTimeout(soon); };
  }, [code, x.ph, x.key]);
  const b = got[code]; return b && (b.none ? null : b);
}
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
/** 今天的走勢圖。base(哪一天) 給那天的參考價，marks 是自己的成本和賣出價。橫軸固定是 9:00 到 13:30 */
export function Day({ x, code, base, marks = [], big }) {
  const b = useBars(x, code), [box, w] = useWidth(0, !!b), [at, setAt] = useState(null), v = x.lv && x.lv.q[code], H = w < 600 ? 230 : 320, T = 12, B = 26, V = 34;
  if (!b) return html`<div ref=${box} style=${`min-height:${H}px;padding-top:18px`} class="s edge">${b === undefined ? '正在讀取今天的走勢…' : x.ph === 'open' ? '還沒有成交，等一下會自己出現。' : '沒有今天的走勢，開盤後才有。'}</div>`;
  const l = trend(b, v), ref = base(b.day) || b.open, ps = l.map(r => r[1]), n = l.length - 1, i = at ?? n, a0 = Math.min(ref, ...ps), a1 = Math.max(ref, ...ps), wide = Math.max(a1 - a0, ref * .008), near = marks.filter(m => m[1] > a0 - wide * .6 && m[1] < a1 + wide * .6);
  const num = big ? f0 : fp, names = [['昨收', ref, 'var(--mute)'], ...near.map(m => [m[0], m[1], 'var(--ink)'])].map(([k, p, c]) => [`${k} ${num(p)}`, p, c]), R = 14 + Math.max(...names.map(([t]) => [...t].reduce((s, c) => s + (c > '一' ? 13.2 : 7.8), 0))); // 右邊留給標籤的寬度，照最長的那個算
  const lo = Math.min(a0, ...near.map(m => m[1])) - wide * .07, hi = Math.max(a1, ...near.map(m => m[1])) + wide * .07, W = Math.max(1, w - R), X = m => (m - 540) / 270 * W, Y = p => T + (hi - p) / (hi - lo) * (H - T - B - V), line = l.map((r, k) => `${k ? 'L' : 'M'}${X(r[0]).toFixed(1)} ${Y(r[1]).toFixed(1)}`).join(''), area = `${line}L${X(l[n][0]).toFixed(1)} ${Y(ref).toFixed(1)}L0 ${Y(ref).toFixed(1)}Z`;
  const mv = Math.max(1, ...b.l.map(r => r[4])), d = (l[i][1] / ref - 1) * 100, id = 'd' + code, move = e => { const r = box.current.getBoundingClientRect(), m = 540 + (e.clientX - r.left) / W * 270; let k = 0; l.forEach((p, j) => { if (Math.abs(p[0] - m) < Math.abs(l[k][0] - m)) k = j; }); setAt(k); };
  const tags = names.map(([k, p, c]) => ({ k, c, y: Y(p) })).sort((p, q) => p.y - q.y); tags.forEach((t, j) => { if (j) t.y = Math.max(t.y, tags[j - 1].y + 17); });
  const same = v && v.day === b.day, up1 = Math.max(...b.l.map(r => r[2]), same ? v.hi : 0), dn1 = Math.min(...b.l.map(r => r[3]), same ? v.lo : Infinity);
  return html`<div class="daybar">${at == null ? html`<span>${md(b.day)}，最高 ${num(up1)}，最低 ${num(dn1)}</span>` : html`<span>${hm(l[i][0])}</span><b>${num(l[i][1])}</b><${Pill} v=${Math.round(d * 100) / 100} />`}</div>
    <svg ref=${box} class="year" style=${`height:${H}px`} role="img" aria-label=${`${md(b.day)} 走勢，現在 ${num(l[n][1])}，最高 ${num(Math.max(...ps))}，最低 ${num(Math.min(...ps))}，昨天收 ${num(ref)}`} onPointerMove=${move} onPointerDown=${move} onPointerLeave=${() => setAt(null)}>${w > 0 && html`
      <defs><clipPath id=${id + 'u'}><rect x="0" y="0" width=${W} height=${Math.max(0, Y(ref))} /></clipPath><clipPath id=${id + 'n'}><rect x="0" y=${Y(ref)} width=${W} height=${H} /></clipPath></defs>
      ${b.l.map(r => { const h = r[4] / mv * V; return html`<rect x=${X(r[0] - 5) + 1} y=${H - B - h} width=${Math.max(1, X(545) - 2)} height=${h} fill="var(--pan2)" />`; })}
      <path d=${area} fill="var(--up)" opacity=".16" clip-path=${`url(#${id}u)`} /><path d=${area} fill="var(--dn)" opacity=".16" clip-path=${`url(#${id}n)`} />
      <line x1="0" x2=${W} y1=${Y(ref)} y2=${Y(ref)} stroke="var(--edge)" stroke-dasharray="4 4" />${near.map(m => html`<line x1="0" x2=${W} y1=${Y(m[1])} y2=${Y(m[1])} stroke="var(--ink)" stroke-dasharray="1 4" stroke-width="2" />`)}
      <path d=${line} fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" />
      ${at != null && html`<line x1=${X(l[i][0])} x2=${X(l[i][0])} y1=${T - 6} y2=${H - B} stroke="var(--mute)" />`}<circle cx=${X(l[i][0])} cy=${Y(l[i][1])} r="5.5" fill=${d > 0 ? 'var(--up)' : d < 0 ? 'var(--dn)' : 'var(--ink)'} stroke="var(--bg)" stroke-width="2" />
      ${tags.map(t => html`<text x=${W + 10} y=${t.y + 5} font-size="13" fill=${t.c}>${t.k}</text>`)}
      ${[540, 600, 660, 720, 780].map(m => html`<text x=${X(m)} y=${H - 7} font-size="13" fill="var(--mute)" text-anchor=${m === 540 ? 'start' : 'middle'}>${m / 60} 點</text>`)}`}</svg>`;
}

// 跳通知只在電腦的瀏覽器有用。手機的瀏覽器不讓網頁直接跳，所以只在頁面上寫
export const canNote = () => 'Notification' in globalThis && !/Android|iPhone|iPad/.test(navigator.userAgent);
export const noteOn = () => canNote() && Notification.permission === 'granted';
export const ring = (title, body, code) => { if (!noteOn()) return; try { const n = new Notification(title, { body, tag: code + title }); n.onclick = () => { window.focus(); location.hash = `stock/${code}`; n.close(); }; } catch (e) {} };

/** 個股頁的到價提醒。漲到還是跌到，看設的價格比現在高還是低 */
export function Alert({ x, a, now, close }) {
  const [v, setV] = useState(''), [msg, setMsg] = useState(''), [, up] = useState(0), p = parseFloat(v), mine = (x.st.alerts || []).filter(r => r.code === a.code), d = p > now ? 'up' : 'dn', unit = a.us ? '美元' : '元';
  const add = () => { if (!(p > 0)) return setMsg('先填價格。'); if (!(now > 0)) return setMsg('這檔沒有行情，沒辦法比較。'); if (p === now) return setMsg('現在就是這個價格。'); x.put(o => ({ alerts: [...(o.alerts || []), { id: String(Date.now()), code: a.code, p, d, day: clock(Date.now()).day }] })); setV(''); setMsg(''); };
  return html`<section class="wash" style="margin:0 0 30px"><h2>到價提醒</h2>
    ${mine.map(r => html`<p class="line" style="margin-bottom:8px"><span>${r.d === 'up' ? '漲' : '跌'}到 <b>${fp(x.alertAt(r))}</b> ${unit}${r.hit ? '，已經到了' : now > 0 ? `，還要${r.d === 'up' ? '漲' : '跌'} ${pct(Math.abs(x.alertAt(r) / now - 1) * 100).slice(1)}` : ''}</span><button type="button" class="btn alt sm" onClick=${() => x.put(o => ({ alerts: o.alerts.filter(q => q.id !== r.id) }))}>移除</button></p>`)}
    <label class="f" style="max-width:340px"><span>到多少${unit}要提醒你</span><input id="alert" type="number" inputmode="decimal" min="0" step="any" value=${v} onInput=${e => { setV(e.target.value); setMsg(''); }} onKeyDown=${e => e.key === 'Enter' && add()} /></label>
    <p style="margin-top:12px"><button type="button" class="btn" onClick=${add}>${p > 0 && now > 0 && p !== now ? `${d === 'up' ? '漲' : '跌'}到 ${fp(p)} ${unit}時提醒` : '設定提醒'}</button></p>
    <p role="status" class="msg">${msg}</p>
    <p class="s" style="margin-top:10px">${x.key && !a.us ? '網頁開著的時候才會檢查。沒開的話，下次打開會補看當天的最高、最低和最近的收盤價。' : `${a.us ? '美股' : '沒有開啟即時股價，'}只看收盤價，而且要打開網頁才會檢查。`}</p>
    ${canNote() && Notification.permission === 'default' && html`<p style="margin-top:10px"><button type="button" class="btn alt sm" onClick=${() => Notification.requestPermission().then(() => up(n => n + 1))}>讓瀏覽器跳通知</button></p>`}${noteOn() && html`<p class="s">到價時瀏覽器會跳通知，切到別的分頁也收得到。</p>`}</section>`;
}
/** 每一頁最上面：到價了、或盤中碰到賣出價 */
export function Bells({ x, stops, hush }) {
  const done = (x.st.alerts || []).filter(r => r.hit && x.all[r.code]);
  return html`${done.map(r => html`<p class="hint line bell"><span><b>${x.all[r.code].name}${r.d === 'up' ? '漲' : '跌'}到 ${fp(r.hit.want)} 了。</b>${md(r.hit.day)}${r.hit.ext ? ` 盤中${r.d === 'up' ? '最高' : '最低'} ${fp(r.hit.ext)}，` : ''}${r.hit.t ? ` ${r.hit.t}` : ' 收盤'} 是 ${fp(r.hit.p)}。</span><span><button type="button" class="btn alt sm" onClick=${() => x.go('stock', r.code)}>看這檔</button> <button type="button" class="btn sm" onClick=${() => x.put(o => ({ alerts: o.alerts.filter(q => q.id !== r.id) }))}>知道了</button></span></p>`)}
    ${stops.map(([l, p, t]) => html`<p class="hint line bell"><span><b>${x.all[l.code].name}已經${l.kind === 's' ? '漲' : '跌'}到你設的${l.kind === 's' ? '回補價' : '賣出價'} ${fp(l.stop)}。</b>${t} 是 ${fp(p)}。</span><span><button type="button" class="btn alt sm" onClick=${() => x.go('stock', l.code)}>看這檔</button> <button type="button" class="btn sm" onClick=${() => hush(l.id)}>知道了</button></span></p>`)}`;
}
