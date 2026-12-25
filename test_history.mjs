import test from 'node:test';
import assert from 'node:assert/strict';
import { make, old } from './history.js';
const E = { tw: { d: [20250102, 20250103, 20250106, 20250107], ix: [100, 101, 102, 103], fx: [32, 32.1, null, 32.3] }, us: { d: [20250102, 20250103, 20250106], sx: [1, 2, 3], vx: [10, 11, 12], sp: [5, 6, 7] } };
const day = (date, close, x = {}) => ({ date, open: close, max: close, min: close, close, Trading_Volume: 2000, ...x });
test('台股：沒成交的日子補收盤價、除權息還原、美股用前一天的、籌碼沒公布不能當成 0', () => {
  const px = [day('2025-01-02', 100), day('2025-01-03', 96, { open: 0, max: 0, min: 0 }), day('2025-01-06', 24), day('2025-01-07', 25)];
  const fl = [{ date: '2025-01-02', name: 'Foreign_Investor', buy: 5000, sell: 1000 }, { date: '2025-01-02', name: 'Dealer_self', buy: 9000, sell: 0 }, { date: '2025-01-06', name: 'Investment_Trust', buy: 0, sell: 3000 }];
  const S = make({ code: '1', etf: true }, px, fl, E, [[20250106, .25]]);
  assert.deepEqual([...S.c], [25, 24, 24, 25]); assert.equal(S.o[1], 24); assert.equal(S.v[0], 2);
  assert.deepEqual([...S.f].map(v => Number.isNaN(v) ? null : v), [4, 0, 0, null]); assert.deepEqual([...S.t].slice(0, 3), [0, 0, -3]);
  assert.deepEqual([...S.sx].map(v => Number.isNaN(v) ? null : v), [null, 1, 2, 3]); assert.deepEqual([...S.ix], [100, 101, 102, 103]); assert.ok(Number.isNaN(S.fx[2]));
});
test('缺了減資資料的股票，跳空以前的不用', () => {
  const px = Array.from({ length: 20 }, (_, i) => day(`2025-02-${String(i + 1).padStart(2, '0')}`, i < 12 ? 10 : 20)), S = make({ code: '1' }, px, [], E, []);
  assert.equal(S.cut, '2025-02-13'); assert.equal(S.d.length, 8); assert.equal(S.f.length, 8); assert.ok(Number.isNaN(S.f[0])); assert.equal(make({ code: '1', etf: true }, px, [], E, []).cut, '');
});
test('美股：用還原價，大盤是標普，同一天收盤的都知道', () => {
  const S = make({ code: 'X', us: true }, [{ date: '2025-01-03', Open: 10, High: 12, Low: 9, Close: 10, Volume: 1000, Adj_Close: 5 }], [], E);
  assert.deepEqual([S.o[0], S.h[0], S.l[0], S.c[0], S.ix[0], S.sx[0], S.vx[0]], [5, 6, 4.5, 5, 6, 2, 11]); assert.equal(make({ code: 'X' }, [], [], E, []), null);
});
test('瀏覽器留下的歷史：只刪同一個市場、不是最新的', () => {
  const u = (d, e) => `https://api.finmindtrade.com/api/v4/data?dataset=${d}&data_id=1&start_date=2008-01-01&end_date=${e}`;
  assert.equal(old(u('TaiwanStockPrice', '2026-12-24'), 'TaiwanStockPrice', '2026-12-28'), true); assert.equal(old(u('TaiwanStockPrice', '2026-12-28'), 'TaiwanStockInstitutionalInvestorsBuySell', '2026-12-28'), false);
  assert.equal(old(u('TaiwanStockPrice', '2026-12-28'), 'USStockPrice', '2026-12-25'), false); assert.equal(old(u('USStockPrice', '2026-12-24'), 'USStockPrice', '2026-12-25'), true);
});

test('現金增資除權日的漲停會超過 10%，不能當成資料有錯把前面丟掉；沒有除權資料的大跳動還是要丟', () => {
  const E2 = { tw: { d: [], ix: [], fx: [] }, us: { d: [], sx: [], vx: [], sp: [] } }, px = Array.from({ length: 20 }, (_, i) => day(`2026-10-${String(i + 1).padStart(2, '0')}`, i < 10 ? 109 : 119.5));
  const S = make({ code: '3691' }, px, [], E2, [[20261011, .97385]]); assert.equal(S.d.length, 20); assert.equal(S.cut, ''); assert.ok(Math.abs(S.c[10] / S.c[9] - 1 - .1258) < .001);
  assert.equal(make({ code: '3691' }, px.map((p, i) => i < 10 ? p : day(p.date, 125)), [], E2, [[20261011, .97385]]).cut, '2026-10-11'); assert.equal(make({ code: '1' }, px.map((p, i) => i < 10 ? p : day(p.date, 54)), [], E2, []).cut, '2026-10-11');
});
