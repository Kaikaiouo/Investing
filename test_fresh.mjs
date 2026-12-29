import test from 'node:test';
import assert from 'node:assert/strict';
import { want, parse, index, add, extend, fresh, quoteOf, one } from './fresh.js';
const at = s => Date.parse(s + '+08:00');
test('應該要有哪一天的收盤：下午兩點以後才是當天，週末往回找', () => {
  assert.equal(want(at('2026-12-29T13:59:00')), '2026-12-28'); assert.equal(want(at('2026-12-29T14:00:00')), '2026-12-29'); assert.equal(want(at('2026-12-27T20:00:00')), '2026-12-25'); assert.equal(want(at('2026-12-28T09:00:00')), '2026-12-25');
  assert.equal(want(at('2026-12-29T07:30:00'), true), '2026-12-28'); assert.equal(want(at('2026-12-29T05:00:00'), true), '2026-12-25'); assert.equal(want(at('2026-12-27T12:00:00'), true), '2026-12-25');
});
const CSV = '日期,證券代號,證券名稱,成交股數,成交金額,開盤價,最高價,最低價,收盤價,漲跌價差,成交筆數\r\n"1151229","0050","元大台灣50","90452212","8022000000","89.00","89.65","87.35","90.00","1.1500","33850"\r\n"1151229","2330","台積電","1","1","2,100.00","2,135.00","2,090.00","2,150.00","30.0000","5"\r\n"1151229","9999","沒成交","0","0","","","","","0.0000","0"\r\n';
test('讀證交所的格式：民國年、千分位、沒成交的不要', () => {
  assert.deepEqual(parse(CSV), { day: '2026-12-29', rows: { '0050': [90, 1.15], 2330: [2150, 30] } });
  assert.deepEqual(index({ data: [['115/12/28', '1', '1', '1', '37,870.34', '-169.68'], ['115/12/29', '1', '1', '1', '38,000.00', '129.66']] }), [['2026-12-28', 37870.34], ['2026-12-29', 38000]]); assert.deepEqual(index({ stat: '沒有資料' }), []);
});
const q = { date: '2026-12-28', close: 100, ma5: 100, ma20: 100, d1: 0, d5: 0, d20: 0, h: Array(60).fill(100), rv: ['2026-11', 1] };
test('接上新的收盤：漲跌、五日、二十日和月線都重算，其他資料留著', () => {
  const n = add(q, '2026-12-29', 110, 10); assert.equal(n.d1, 10); assert.equal(n.ma20, 100.5); assert.equal(n.ma5, 102); assert.equal(n.d5, 10); assert.equal(n.d20, 10); assert.equal(n.h.length, 60); assert.equal(n.h.at(-1), 110); assert.deepEqual(n.rv, q.rv); assert.equal(q.h.at(-1), 100);
  assert.equal(add(q, '2026-12-28', 110, 10), q); assert.equal(add(q, '2026-12-29', 0, 0), q);
});
test('除權息和分割當天，照官方參考價算，不會變成大跌', () => {
  const n = add(q, '2026-12-29', 95, 0); assert.equal(n.d1, 0); assert.equal(n.h.at(-2), 95); assert.equal(n.ma20, 95); const s = add(q, '2026-12-29', 26, 1); assert.equal(s.d1, 4); assert.equal(s.h[0], 25);
});
test('本益比、殖利率、淨值比跟著新的股價換算', () => { const n = add({ ...q, close: 3475, pe: [55.9, 1.54, 11.92, 0] }, '2026-12-29', 3675, 200); assert.deepEqual(n.pe, [59.12, 1.46, 12.61, 0]); assert.equal(add(q, '2026-12-29', 110, 10).pe, undefined); });
test('中間缺了幾天：前面的價格不亂換算，但分割還是要', () => { const n = add(q, '2026-12-30', 88, -2, true); assert.equal(n.d1, -2.2); assert.equal(n.h.at(-2), 100); assert.equal(n.h0, ''); assert.equal(add(q, '2026-12-30', 26, 1, true).h[0], 25); });
test('沒有每天收盤價的，月線用估的，五日和二十日留白', () => { const n = add({ ...q, h: undefined }, '2026-12-29', 110, 10); assert.equal(n.ma20, 100.5); assert.equal(n.d5, null); assert.equal(n.d20, null); });
test('大盤走勢接上新的日子：年線重算，換邊就從第一天數', () => {
  const L = { d: Array.from({ length: 250 }, (_, i) => 20250000 + i), c: Array(250).fill(100), m: Array(250).fill(101), stay: 7 }, n = extend(L, [['2026-12-28', 90], ['2026-12-29', 200]]);
  assert.equal(n.d.length, 250); assert.equal(n.d.at(-1), 20261229); assert.equal(n.m.at(-2), Math.round((239 * 100 + 90) / 240 * 10) / 10); assert.equal(n.stay, 1); assert.equal(extend(L, [['2026-12-28', 90]]).stay, 8); assert.equal(extend(n, [['2026-12-28', 5]]).c.at(-1), 200);
});
test('網站比較舊才去問；上市一次補齊，上櫃只補自己的', async () => {
  let late = false; const asked = [], real = globalThis.fetch, reply = (u) => { asked.push(u); const j = o => ({ ok: true, text: async () => typeof o === 'string' ? o : JSON.stringify(o) });
    if (u.includes('MI_5MINS_HIST')) return late ? j({ data: [['115/12/28', '1', '1', '1', '37,870.34']] }) : j({ data: [['115/12/28', '1', '1', '1', '37,870.34'], ['115/12/29', '1', '1', '1', '38,000.00']] }); if (u.includes('STOCK_DAY_ALL')) return j(CSV); return j({ data: [{ date: '2026-12-28', close: 50, spread: 0 }, { date: '2026-12-29', close: 55, spread: 5 }] }); };
  globalThis.fetch = async u => reply(String(u)); const mk = () => ({ date: '2026-12-28', tw: { '0050': { ...q, close: 88.85 }, 6488: { ...q, close: 50 }, 5274: { ...q } }, us: {} }), all = { '0050': {}, 6488: {}, 5274: {} };
  let m = mk(); assert.equal(await fresh(m, all, ['6488'], at('2026-12-29T10:00:00')), null); assert.equal(asked.length, 0); // 還沒收盤，不用問
  const r = await fresh(m, all, ['6488', '0050'], at('2026-12-29T15:00:00')); assert.equal(r.tw, '2026-12-29'); assert.deepEqual(r.ix, [['2026-12-29', 38000]]); assert.equal(m.date, '2026-12-29'); assert.equal(m.tw['0050'].close, 90); assert.equal(m.tw[6488].close, 55); assert.equal(m.tw[6488].d1, 10); assert.equal(m.tw[5274].date, '2026-12-28'); assert.equal(asked.length, 3);
  late = true; m = mk(); const s = await fresh(m, all, [], at('2026-12-29T14:21:00')); assert.deepEqual([s.tw, s.ix, m.tw['0050'].close], ['2026-12-29', [], 90]); // 大盤那張表還沒有今天的，個股照樣要補
  globalThis.fetch = async u => { if (String(u).includes('STOCK_DAY_ALL')) throw new Error('斷線'); return reply(String(u)); }; late = false; m = mk(); const v = await fresh(m, all, [], at('2026-12-29T14:21:00')); assert.deepEqual([v.tw, v.ix, m.date], ['', [['2026-12-29', 38000]], '2026-12-28']); // 反過來也是
  const box = {}; globalThis.sessionStorage = { getItem: k => box[k] ?? null, setItem: (k, w) => { box[k] = w; } }; globalThis.fetch = async u => reply(String(u)); asked.length = 0;
  for (const _ of [1, 2]) { m = mk(); const w = await fresh(m, all, ['6488'], at('2026-12-29T15:00:00')); assert.deepEqual([w.tw, m.tw[6488].close], ['2026-12-29', 55]); } assert.equal(asked.length, 3); delete globalThis.sessionStorage; // 五分鐘內重新整理：一樣有今天的，但不再問一次
  globalThis.fetch = async () => { throw new Error('斷線'); }; m = mk(); assert.equal(await fresh(m, all, ['6488'], at('2026-12-29T15:00:00')), null); assert.equal(m.date, '2026-12-28'); globalThis.fetch = real; // 補不到就維持原樣
});
test('打開一檔沒有價格的美股：現查，順便有走勢', async () => {
  const day = i => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10), rows = Array.from({ length: 80 }, (_, i) => ({ date: day(i), Close: 100 + i })), real = globalThis.fetch;
  const q1 = quoteOf(rows.map(r => [r.date, r.Close])); assert.equal(q1.close, 179); assert.equal(q1.h.length, 60); assert.equal(q1.h0, day(20)); assert.equal(q1.ma20, 169.5); assert.equal(q1.d1, .6); assert.equal(quoteOf([['2026-01-01', 5]]), null);
  globalThis.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ data: rows }) }); const m = { us: {}, tw: {} }; assert.equal(await one(m, 'ZZZ', true), true); assert.equal(m.us.ZZZ.close, 179); assert.equal(await one(m, '9999'), false);
  globalThis.fetch = async () => ({ ok: true, text: async () => '{"data":[]}' }); assert.equal(await one(m, 'NONE', true), false); assert.equal(m.us.NONE, undefined); globalThis.fetch = real;
});
test('網頁開著一直問：上櫃晚一點才有也補得到，問過的不重複；個股已經是今天、大盤還沒整理好，只補大盤', async () => {
  const real = globalThis.fetch, asked = []; let otc = []; const j = o => ({ ok: true, text: async () => typeof o === 'string' ? o : JSON.stringify(o) });
  globalThis.fetch = async u => { u = String(u); asked.push(u); if (u.includes('MI_5MINS_HIST')) return j({ data: [['115/12/28', '1', '1', '1', '37,870.34'], ['115/12/29', '1', '1', '1', '38,000.00']] }); if (u.includes('STOCK_DAY_ALL')) return j(CSV); return j({ data: otc }); };
  const m = { date: '2026-12-28', tw: { '0050': { ...q, close: 88.85 }, 6488: { ...q, close: 50 } }, us: {} }, all = { '0050': {}, 6488: {} }, t = at('2026-12-29T14:21:00');
  const a = await fresh(m, all, ['6488'], t); assert.equal(m.tw[6488].date, '2026-12-28'); assert.equal(a.tw, '2026-12-29'); const k = asked.length; otc = [{ date: '2026-12-29', close: 55, spread: 5 }];
  const b = await fresh(m, all, ['6488'], t, a); assert.equal(m.tw[6488].close, 55); assert.equal(asked.length, k + 1); assert.deepEqual(b.ix, a.ix); assert.equal(await fresh(m, all, ['6488'], t, b), null); assert.equal(asked.length, k + 1);
  const n = { date: '2026-12-29', tw: {}, us: {} }, c = await fresh(n, {}, [], t, null, null, '2026-12-28'); assert.deepEqual([c.tw, c.ix], ['', [['2026-12-29', 38000]]]); assert.equal(await fresh(n, {}, [], t, null, null, '2026-12-29'), null);
  assert.equal(await fresh({ date: '2026-12-31', tw: {}, us: {} }, {}, [], at('2027-01-01T15:00:00'), null, new Set(['2027-01-01'])), null); globalThis.fetch = real;
});
