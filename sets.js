// 現成的買法。網頁的回測和每天的全市場掃描用同一份。[代號, 名稱, 買進條件（全部成立）, 賣出條件（任一成立）]
import { fresh, sayOf, LINES } from './bt.js';
const C = (k, o = {}) => ({ ...fresh(k), ...o });
// 分兩組。GOOD：先用 2012 到 2019 年的資料挑，再用 2020 年以後的驗，兩段都明顯比較好，而且差距大過一次買賣的成本。
// COMMON：很多人用，但這樣驗證起來沒有比較好的，留著給人自己試。
// 每次重新驗證（見 research/README.md）之後，要照 data/evidence.json 的結果檢查這兩組還對不對。買進條件改了，代號也要換，免得對到舊的掃描結果。
export const GOOD = [
  ['year', '創一年新高', [C('high', { n: 240 })], [C('stop', { x: 10 }), C('below', { n: 60 })]],
  ['trust240', '投信連買 3 天，又創一年新高', [C('tbuy', { n: 3 }), C('high', { n: 240 })], [C('stop', { x: 10 }), C('below', { n: 60 })]],
  ['dip20', '急跌，比月線低 20%', [C('under', { n: 20, x: 20 })], [C('days', { n: 60 }), C('below', { n: 20 })]]
];
export const COMMON = [
  ['season', '站上季線', [C('above', { n: 60 })], [C('stop', { x: 8 }), C('below', { n: 60 })]],
  ['kd', 'KD 低檔交叉', [C('kdup', { x: 30 })], [C('stop', { x: 8 }), C('kddn', { x: 70 })]],
  ['foreign', '外資連買 3 天', [C('fbuy', { n: 3 })], [C('stop', { x: 8 }), C('fsell', { n: 3 })]],
  ['twd', '台幣升值，又站上月線', [C('twdup', { n: 20, x: 1 }), C('above', { n: 20 })], [C('stop', { x: 8 }), C('below', { n: 60 })]],
  ['back', '跌四成以後站回月線', [C('drop', { x: 40 }), C('above', { n: 20 })], [C('stop', { x: 10 }), C('days', { n: 20 })]]
];
export const SETS = [...GOOD, ...COMMON];
// ETF 分開驗證，結果和個股不一樣：創新高、投信買超都看不出用處，只有大跌的時候買比較好。
export const ETF_GOOD = [
  ['edip', '大跌，比月線低 10%', [C('under', { n: 20, x: 10 })], [C('below', { n: 60 })]],
  ['edeep', '跌很深，比年線低 20%', [C('under', { n: 240, x: 20 })], [C('below', { n: 60 })]]
];
export const ETF_COMMON = SETS.filter(s => ['year', 'season', 'kd', 'foreign', 'twd'].includes(s[0]));
/** [比較好的, 沒有比較好的] */
export const setsOf = a => a.etf && !a.us ? [ETF_GOOD, ETF_COMMON] : [GOOD, COMMON];
/** 什麼時候賣，一句話。跌到均線下面才買的，本來就在線下面，不是馬上賣：要先漲回去、又跌破才算 */
export const sellOf = s => s[3].map(c => c.k === 'below' && s[2].some(b => b.k === 'under' && b.n === c.n) ? `漲回${LINES[c.n]}以後又跌破` : sayOf(c)).join('，或');
/** 沒有外資投信資料的市場，不能用籌碼條件 */
export const usable = (us, list) => list.filter(c => !us || !/^[ft](buy|sell|big)$/.test(c.k));
/** 同一組買進條件的識別碼，和順序無關。拿來對照 data/evidence.json */
export const keyOf = buy => buy.map(c => `${c.k}:${Object.keys(c).filter(k => k !== 'k').sort().map(k => k + c[k]).join(',')}`).sort().join('|');
/** 大盤、匯率、VIX、費半：同一天所有股票都一樣，只能和平常的日子比，不能和別檔比 */
export const wide = c => /^(ix|sx|vx|twd)/.test(c.k);
/**
 * 很多檔股票一起看的結論。v 是 [多賺幾 %, t, 前半段多賺, 後半段多賺, 前半段 t, 後半段 t]。前半段是 2012 到 2019 年，後半段是 2020 年以後。
 * 試了幾百組條件，總有幾組剛好好看。所以要全部加起來很明顯，而且前半段挑得出來、後半段還成立，才算有用。
 * 有一段的次數太少，沒辦法分兩段驗的：很明顯的最多算可能有一點用，其他的是 thin，不能說沒有差別。
 */
export const grade = v => !v || v[0] == null ? 'none' : v[2] == null || v[3] == null ? v[1] >= 3.5 ? 'some' : 'thin' : v[1] >= 3.5 && v[4] >= 2 && v[5] >= 1.65 ? 'good' : v[1] >= 2 && v[2] > 0 && v[3] > 0 ? 'some' : v[1] <= -2.5 && v[2] < 0 && v[3] < 0 ? 'bad' : 'flat';
/** 同時看 20 天和 60 天。20 天看不出來、60 天才看得出來，而且差距大過買賣一次的成本（多 1% 以上）的，是 late */
export const grades = (v20, v60) => { const g = grade(v20), far = grade(v60); return g === 'flat' && (far === 'good' || far === 'some') && v60[0] >= 1 ? 'late' : g; };
