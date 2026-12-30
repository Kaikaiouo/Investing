// 每一頁共用的格式和小元件
import { html, render, useState, useEffect, useRef, useMemo } from './vendor/preact-htm.js';
import { file, take } from './history.js';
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
export function useWidth(first = 0, dep) {
  const ref = useRef(null), [w, setW] = useState(first);
  useEffect(() => { const el = ref.current; if (!el) return; const f = () => setW(el.clientWidth), ro = new ResizeObserver(f); f(); ro.observe(el); return () => ro.disconnect(); }, [dep]); // dep 換了，量的可能是另一個元素
  return [ref, w];
}
/** 一段可以收合的內容，標題就是結論。寬螢幕直接攤開，除非 shut */
const ROOMY = typeof matchMedia === 'function' && matchMedia('(min-width:1100px)').matches;
export const Fold = ({ t, open, shut, children }) => html`<details class="fold" open=${open || ROOMY && !shut}><summary><h2>${t}</h2></summary>${children}</details>`;

export async function json(u) { const r = await take(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); }

/** 名詞解釋。詞下面有虛線，點一下跳出一句白話，再點任何地方就關掉 */
export const WORDS = {
  年線: '過去 240 個交易日收盤價的平均，大約一年。站在上面，代表這一年進場的人平均是賺的。',
  月線: '過去 20 個交易日收盤價的平均，大約一個月。',
  '0050': '元大台灣50，一檔 ETF。買它等於一次買進台灣市值最大的 50 家公司，台積電佔的比重最高。',
  本益比: '股價是一年每股獲利的幾倍。20 倍就是照現在的獲利，要賺 20 年才等於股價。和同產業、和自己的過去比才有意義。',
  股價淨值比: '股價是每股淨值的幾倍。淨值是公司的資產扣掉負債以後，屬於股東的部分。',
  殖利率: '一年配的股利除以股價。用的是已經配過的，以後不一定照樣配，而且配息那天股價也會扣掉。',
  外資: '國外的投資機構，買賣金額最大。有很多是為了避險或套利，所以買超不一定是看好。',
  投信: '國內的基金公司，拿大家買基金和 ETF 的錢去買股票。ETF 換股時也會大量買賣，不一定是看好或看壞。',
  大戶: '持有 400 張以上的人，股價不到 50 元的算 1,000 張以上。公司的大股東也在裡面，不一定是短線進出的人。',
  費半: '費城半導體指數，30 家在美國掛牌的半導體公司。台股裡半導體的比重高，所以常常一起動。',
  'VIX 恐慌指數': '用美國標普 500 的選擇權價格，算出大家預期接下來一個月會波動多大。越高代表越害怕。',
  淨空單: '做空的期貨口數比做多的多，多出來的部分。股價跌的時候做空會賺，但也常用來替手上的股票避險。',
  淨多單: '做多的期貨口數比做空的多，多出來的部分。'
};
let tell = () => {};
export const Term = ({ w, t }) => WORDS[w] ? html`<button type="button" class="term" onClick=${e => { e.preventDefault(); e.stopPropagation(); tell(w); }}>${t || w}</button>` : t || w;
export function Gloss() {
  const [w, set] = useState(null);
  useEffect(() => { tell = set; }, []);
  useEffect(() => { if (!w) return; const off = () => set(null), key = e => { if (e.key === 'Escape') off(); }; addEventListener('click', off); addEventListener('keydown', key); addEventListener('hashchange', off);
    return () => { removeEventListener('click', off); removeEventListener('keydown', key); removeEventListener('hashchange', off); }; }, [w]);
  return html`<div class="gloss" role="status" hidden=${!w}>${w && html`<b>${w}</b><p>${WORDS[w]}</p>`}</div>`;
}
