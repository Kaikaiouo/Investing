import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as c from './core.js';

const all = c.buildIndex(JSON.parse(readFileSync(new URL('./data/catalog.json', import.meta.url))));
const g = code => c.groupOf(all[code]);

test('分類', () => {
  assert.equal(g('7765'), '資安'); assert.equal(g('CRWD'), '資安'); assert.equal(g('00875'), '資安');
  assert.equal(g('2330'), '半導體'); assert.equal(g('0050'), null); assert.equal(g('VOO'), null);
  assert.equal(g('TQQQ'), '槓桿與反向'); assert.equal(g('沒有這檔'), '未分類');
});
test('題材清單裡的代號都存在', () => {
  const cat = JSON.parse(readFileSync(new URL('./data/catalog.json', import.meta.url)));
  for (const m of ['tw', 'us']) for (const t in cat[m].theme) for (const p in cat[m].theme[t]) for (const x of cat[m].theme[t][p]) assert.ok(all[x], x);
});
test('部位：三個限制取最小', () => {
  const r = c.size({ price: 100, stop: 90, risk: 10000, room: 50000, cash: 300000, rate: 1 });
  assert.deepEqual([r.n, r.bind, r.cost, r.loss], [500, '題材額度', 50000, 5000]);
  assert.equal(c.size({ price: 100, stop: 90, risk: 1000, room: Infinity, cash: 1e6, rate: 33 }).n, 3);
  assert.equal(c.size({ price: 100, stop: 90, risk: 1000, room: 0, cash: 1e6, rate: 1 }).n, 0);
  assert.equal(c.size({ price: 100, stop: 90, risk: 1000, room: 1e6, cash: -5, rate: 1 }).n, 0);
  for (const bad of [{ price: 0, stop: 1 }, { price: 10, stop: 10 }, { price: 10, stop: NaN }]) assert.ok(c.size({ risk: 1, room: 1, cash: 1, rate: 1, ...bad }).bad);
});
const st = { ...c.EMPTY, logs: [
  { id: 'a', code: '2049', n: 100, cost: 300, stop: 270, fx: 1 },
  { id: 'b', code: 'CRWD', n: 2, cost: 500, stop: 400, fx: 30 },
  { id: 'c', code: '0050', n: 100, cost: 80, stop: 70, fx: 1 }] };
test('資產總覽', () => {
  const s = c.summary(st, x => ({ 2049: 400, CRWD: 600, '0050': 90 })[x], x => x === 'CRWD' ? 32 : 1, g);
  assert.equal(s.value, 40000 + 38400 + 9000); assert.equal(s.cash, 300000 - 30000 - 30000 - 8000);
  assert.deepEqual(s.sums, { 機器人: 40000, 資安: 38400 }); assert.equal(s.top[0], '機器人');
  assert.equal(s.room(null), Infinity); assert.equal(s.room('資安'), s.total * 0.4 - 38400);
});
test('沒有現價就用成本估', () => assert.equal(c.summary(st, () => 0, () => 99, g).total, 300000));
test('賣出：扣成本、可以只賣一部分', () => {
  assert.equal(Math.round(c.realized(st.logs[0], 100, 400, 1, all['2049'])), 9780);
  const x = c.sell(st.logs, 'a', 40, { date: '2026-12-24', res: 1 });
  assert.deepEqual(x.slice(0, 2).map(l => [l.n, !!l.exit]), [[40, true], [60, false]]);
  assert.equal(new Set(x.map(l => l.id)).size, 4);
  assert.equal(c.sell(st.logs, 'a', 100, { date: 'x', res: 1 }).length, 3);
});
test('和 0050 比', () => {
  const l = { code: 'x', n: 10, cost: 100, fx: 1, bench: 80, exit: { res: 150, bench: 88 } };
  const v = c.versus([l, { ...l, bench: null }]);
  assert.equal(v.n, 1); assert.equal(v.mine, 150); assert.ok(Math.abs(v.base - 100) < 1e-9);
});
test('回檔', () => {
  let d = null; for (const p of [100, 120, 102, 110, 0]) d = c.drawdown(d, p);
  assert.equal(d.peak, 120); assert.ok(Math.abs(d.max - 0.15) < 1e-9);
});
test('均線', () => assert.deepEqual(c.ma([1, 2, 3, 4], 3), [null, null, 2, 3]));
test('搜尋', () => {
  assert.equal(c.search(all, '輝達')[0].code, 'NVDA'); assert.equal(c.search(all, '2330')[0].code, '2330');
  assert.ok(c.search(all, '臺積').some(a => a.code === '2330')); assert.deepEqual(c.search(all, ' '), []);
});
test('備份', () => {
  assert.equal(c.restore(JSON.parse(JSON.stringify(st))).logs.length, 3);
  assert.throws(() => c.restore({})); assert.throws(() => c.restore({ logs: [{ code: 'x', n: -1, cost: 1, fx: 1, stop: 1 }] }));
});

test('新股票會自動進分類，沒有行情的不列出', () => {
  const cat = { alias: {}, tw: { ind: { 水泥: [[['1101', '台泥'], ['9999', '下市']], []] }, etf: {}, theme: {} }, us: { ind: {}, etf: {}, theme: {} } };
  const tw = { 1101: {}, 7001: { new: ['新櫃', '上櫃'] }, '00499A': { new: ['主動新', '上市'] }, '009999': { new: ['新E', '上市'] } };
  const all = c.buildIndex(c.addNew(cat, tw)); c.prune(cat, tw);
  assert.equal(all['7001'].mk, '上櫃'); assert.equal(all['00499A'].g, '主動式');
  assert.equal(c.groupOf(all['009999']), '新上市 ETF'); assert.equal(c.groupOf(all['00499A']), null);
  assert.deepEqual(cat.tw.ind.水泥, [[['1101', '台泥']], []]); assert.ok(all['9999']);
});
