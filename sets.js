// 現成的買法。網頁的回測和每天的全市場掃描用同一份。[代號, 名稱, 買進條件（全部成立）, 賣出條件（任一成立）]
import { fresh } from './bt.js';
const C = (k, o = {}) => ({ ...fresh(k), ...o });
// 分兩組：GOOD 是放到幾百檔、十幾年一起看，前後兩段時間都比較好的；COMMON 是很多人用，但驗證起來沒有用的，留著給人自己試。
// 每次重新驗證（見 README 的「驗證」）之後，要照 data/evidence.json 的結果檢查這兩組還對不對。
export const GOOD = [
  ['year', '創一年新高', [C('high', { n: 240 })], [C('stop', { x: 10 }), C('below', { n: 60 })]],
  ['trust', '投信大買，又創 60 天新高', [C('tbig', { x: 3 }), C('high', { n: 60 })], [C('stop', { x: 10 }), C('below', { n: 60 })]],
  ['dip', '短線急跌，比月線低 15%', [C('under', { n: 20, x: 15 })], [C('days', { n: 60 }), C('below', { n: 20 })]],
  ['back', '跌四成以後站回月線', [C('drop', { x: 40 }), C('above', { n: 20 })], [C('stop', { x: 15 }), C('below', { n: 60 })]]
];
export const COMMON = [
  ['season', '站上季線', [C('above', { n: 60 })], [C('stop', { x: 8 }), C('below', { n: 60 })]],
  ['kd', 'KD 低檔交叉', [C('kdup', { x: 30 })], [C('stop', { x: 8 }), C('kddn', { x: 70 })]],
  ['foreign', '外資連買 3 天', [C('fbuy', { n: 3 })], [C('stop', { x: 8 }), C('fsell', { n: 3 })]],
  ['twd', '台幣升值，又站上月線', [C('twdup', { n: 20, x: 1 }), C('above', { n: 20 })], [C('stop', { x: 8 }), C('below', { n: 60 })]]
];
export const SETS = [...GOOD, ...COMMON];
/** 沒有外資投信資料的市場，不能用籌碼條件 */
export const usable = (us, list) => list.filter(c => !us || !/^[ft](buy|sell|big)$/.test(c.k));
/** 同一組買進條件的識別碼，和順序無關。拿來對照 data/evidence.json */
export const keyOf = buy => buy.map(c => `${c.k}:${Object.keys(c).filter(k => k !== 'k').sort().map(k => k + c[k]).join(',')}`).sort().join('|');
/** 大盤、匯率、VIX、費半：同一天所有股票都一樣，只能和平常的日子比，不能和別檔比 */
export const wide = c => /^(ix|sx|vx|twd)/.test(c.k);
/** 很多檔股票一起看的結論。v 是 [多賺幾 %, t 值, 前半段, 後半段]。試了一百多組條件，所以門檻比一般嚴。 */
export const grade = v => !v || v[0] == null ? 'none' : v[1] >= 3.5 && v[2] > 0 && v[3] > 0 ? 'good' : v[1] >= 2 && v[2] > 0 && v[3] > 0 ? 'some' : v[1] <= -2.5 && v[2] < 0 && v[3] < 0 ? 'bad' : 'flat';
