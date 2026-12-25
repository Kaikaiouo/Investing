// 每一頁共用的格式和小元件
import { html, render, useState, useEffect, useRef, useMemo } from './vendor/preact-htm.js';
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

export const Chips = ({ items, on, pick, label, big }) => html`<div class=${'chips' + (big ? ' tall' : '')} role="group" aria-label=${label}>${items.map(([k, t, n]) => html`<button type="button" aria-pressed=${String(on === k)} onClick=${() => pick(k)}>${t}${n != null && html`<small>${n}</small>`}</button>`)}</div>`;

export async function json(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); }
