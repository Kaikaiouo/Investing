// 每一頁共用的格式和小元件
import { html, render, useState, useEffect, useRef, useMemo } from './vendor/preact-htm.js';
import { file } from './history.js';
import { CHIP_URL } from './config.js';
export { html, render, useState, useEffect, useRef, useMemo };

export const f0 = n => (Math.round(n) || 0).toLocaleString('en-US').replace('-', '−');
export const fp = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const pct = (n, d = 1) => { const s = Math.abs(n).toFixed(d); return (+s === 0 ? '' : n < 0 ? '−' : '+') + s + '%'; }; // 四捨五入後是 0 就不帶正負號
export const p0 = n => Math.round(n * 100) + '%';
export const p1 = n => (n * 100).toFixed(1) + '%';
export const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + f0(Math.abs(n));
export const tone = n => n > 0 ? 'up' : n < 0 ? 'dn' : '';
// 當天漲跌：紅底或綠底白字，掃一眼就看得到
export const Pill = ({ v }) => v == null ? null : html`<span class=${'pill ' + tone(v)}>${pct(v)}</span>`;
export const md = d => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '';
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// 看完個股回來時，原本選的類別還在
export const kept = {};
export const useKept = (k, init) => { const [v, set] = useState(k in kept ? kept[k] : init); return [v, n => { kept[k] = n; set(n); }]; };

export const Chips = ({ items, on, pick, label, big, row }) => html`<div class=${'chips' + (big ? ' tall' : '') + (row ? ' even' : '')} role="group" aria-label=${label}>${items.map(([k, t, n]) => html`<button type="button" aria-pressed=${String(on === k)} onClick=${() => pick(k)}>${t}${n != null && html`<small>${n}</small>`}</button>`)}</div>`;

/** 讀 data/ 裡的一個檔案。null 讀取中、false 讀不到。同一個檔案只讀一次 */
const got = {};
export function useData(name) {
  const [d, set] = useState(got[name] || null);
  useEffect(() => { let live = true; if (got[name]) set(got[name]); else file(name).then(v => { got[name] = v; if (live) set(v); }, () => live && set(false)); return () => { live = false; }; }, []); // 畫好以後、這裡執行以前，別的元件可能剛好讀完，所以要再看一次
  return d;
}
/** 籌碼分支上的檔案：摘要全部股票一份，明細點進個股才讀 */
const chips = {};
export function useChip(path) {
  const [v, set] = useState(chips[path] || null);
  useEffect(() => { let on = true; if (!path) return; if (chips[path]) { set(chips[path]); return; }
    set(null); json(CHIP_URL + path).then(d => { chips[path] = d; if (on) set(d); }, () => on && set(false)); return () => { on = false; }; }, [path]);
  return v;
}
/** 元件現在多寬。圖表照實際寬度畫，字才不會變形 */
export function useWidth(first = 0) {
  const ref = useRef(null), [w, set] = useState(first);
  useEffect(() => { const ro = new ResizeObserver(() => ref.current && set(ref.current.clientWidth)); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, w];
}
/** 一段可以收合的內容，標題就是結論。寬螢幕直接攤開，除非 shut */
const ROOMY = typeof matchMedia === 'function' && matchMedia('(min-width:1100px)').matches;
export const Fold = ({ t, open, shut, children }) => html`<details class="fold" open=${open || ROOMY && !shut}><summary><h2>${t}</h2></summary>${children}</details>`;

export async function json(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); }
