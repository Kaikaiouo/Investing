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
  const cost = g => g * (1 - .001425 - .001) - 1 - .001425; // 0050 也要扣手續費和稅
  const px = { '2026-01-05': 80, '2026-02-05': 88 }, close = d => d ? px[d] : 100, l = { id: '1', code: 'x', n: 10, cost: 100, fx: 1, date: '2026-01-05', bench: 79, exit: { date: '2026-02-05', res: 150, bench: 88 } };
  const v = c.versus([l, { ...l, id: '2', bench: null, asof: '2026-01-05' }], [], close, () => null);
  assert.equal(v.n, 1); assert.equal(v.mine, 150); near(v.base, 1000 * cost(1.1)); // 用買進那天的收盤，不是記錄當下的前一天收盤
  const o = c.versus([l, { ...l, id: '3', exit: undefined }], [], close, () => -300); // 還抱著的虧損也要算進來
  assert.deepEqual([o.n, o.open, o.mine], [2, 1, -150]); near(o.each['3'].base, 1000 * cost(1.25)); near(o.base, o.each['1'].base + o.each['3'].base);
  assert.equal(c.versus([{ ...l, exit: undefined }], [], close, () => null).n, 0); // 沒有現價就不比
  assert.equal(c.versus([{ ...l, exit: undefined }], [], close, () => 5, '2026-01-05').n, 0); assert.equal(c.versus([{ ...l, exit: undefined }], [], close, () => 5, '2026-01-06').n, 1); // 當天買的隔天才比
  const us = c.versus([{ ...l, id: '4', bench: null, fx: 32 }], [], close, () => null); assert.equal(us.n, 1); near(us.base, 32000 * cost(1.1)); // 美股換成台幣比
});
test('開始使用前就有的，從記進來那天開始比', () => {
  const old = { id: '1', code: 'x', n: 100, cost: 50, fx: 1, date: '2026-06-01', asof: '2026-06-01', bench: null }; // 成本 5,000，記進來時已經值 8,000
  const l = c.mark(old, '2026-06-01', 80, 8000); assert.deepEqual(l.from, { d: '2026-06-01', b: 80, k: 1.6 });
  assert.equal(c.mark(l, '2026-07-01', 90, 9000), l); assert.equal(c.mark({ ...old, bench: 80 }, '2026-06-01', 80, 8000).from, undefined); assert.equal(c.mark(old, 'x', 80, 0), old);
  const v = c.versus([l], [], () => 88, () => 3400); // 現在賣掉總共賺 3,400，其中 3,000 是記進來以前賺的
  near(v.mine, 400); near(v.base, 8000 * (1.1 * (1 - .001425 - .001) - 1 - .001425));
  const [sold, left] = c.sell([l], '1', 40, { date: '2026-07-01', res: 1360, bench: 88 }); assert.ok(sold.from && left.from); // 賣一部分，兩筆加起來還是一樣
  const w = c.versus([sold, left], [], () => 88, () => 2040); near(w.mine, 400); near(w.base, v.base);
  assert.equal(c.restore({ logs: [{ ...l, stop: 40, from: { d: 1 } }] }).logs[0].from, undefined);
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

const m = { id: 'm', code: '2049', n: 1000, cost: 100, stop: 90, fx: 1, kind: 'm', r: 0.6, date: '2026-01-01' };
const s = { id: 's', code: '2049', n: 1000, cost: 100, stop: 110, fx: 1, kind: 's', r: 1.5, date: '2026-01-01' };
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} 不是 ${b}`);
test('融資：維持率和追繳價', () => {
  near(c.ratioOf(m, 100000), 1.6667, 1e-3); near(c.callPrice(m, 1.2), 72); near(c.callPrice(m, 1.3), 78);
  assert.equal(c.own(m), 40000); near(c.worth(m, 72000), 12000); // 跌 28%，自備款剩三成
  near(c.interest(m, 0.065, '2027-01-01'), 3900);
});
test('融券：漲了會虧，漲到追繳價', () => {
  const back = c.held(s); near(back, 100000 * (1 - .001425 - .003 - .0008));
  assert.equal(c.own(s), 150000); near(c.worth(s, 110000), 150000 + back - 110000);
  near(c.callPrice(s, 1.2), (back + 150000) / 1000 / 1.2); assert.ok(c.realized(s, 1000, 90, 1, all['2049']) > 9000);
  assert.ok(c.realized(s, 1000, 110, 1, all['2049']) < -10000);
});
test('整戶維持率：融資融券合併算', () => {
  const v = l => l.n * l.cost;
  assert.equal(c.account([{ ...m, kind: undefined }], v, 1.2), null);
  near(c.account([m, s], v, 1.2).ratio, (100000 + c.held(s) + 150000) / (60000 + 100000));
  const one = c.account([m], v, 1.2); near(one.drop, 0.28); assert.equal(one.called, false); assert.equal(c.account([m, s], v, 1.2).drop, null);
  const bad = c.account([m], () => 70000, 1.2); assert.ok(bad.called); near(bad.need, 18000); // 60,000 − 70,000 × 0.6
});
test('總覽：總資產扣掉借款，題材上限用整筆市值', () => {
  const x = c.summary({ ...c.EMPTY, logs: [m] }, () => 110, () => 1, g);
  assert.equal(x.cash, 260000); assert.equal(x.total, 310000); assert.equal(x.sums.機器人, 110000);
  const y = c.summary({ ...c.EMPTY, logs: [s] }, () => 110, () => 1, g);
  near(y.total, 300000 - 10000 - 522.5); assert.equal(y.net.機器人, -110000);
});
test('融資融券的部位以張為單位', () => {
  const base = { price: 100, stop: 90, risk: 25000, room: Infinity, cash: 90000, rate: 1, kind: 'm', r: 0.6 };
  const a = c.size(base); assert.deepEqual([a.n, a.cost, a.whole, a.early], [2000, 80000, 200000, false]);
  assert.equal(c.size({ ...base, stop: 70, risk: 99999 }).early, true);
  assert.equal(c.size({ ...base, room: 90000 }).n, 0);
  assert.ok(c.size({ ...base, kind: 's', r: 1.5 }).bad); assert.equal(c.size({ ...base, kind: 's', r: 1.5, stop: 110, cash: 160000 }).n, 1000);
});
test('了結：融資利息按股數攤', () => near(c.realized(m, 500, 100, 1, all['2049'], 0.065, '2027-01-01'), -(100000 * .001425 + 50000 * .003 + 1950)));
test('備份：看不懂的部位種類要擋', () => {
  assert.equal(c.restore({ logs: [m, s] }).logs.length, 2);
  assert.throws(() => c.restore({ logs: [{ ...m, r: undefined }] })); assert.throws(() => c.restore({ logs: [{ ...m, kind: 'x' }] }));
});

test('備份：期貨紀錄要看得懂，舊備份沒有期貨也能還原', () => {
  const f = { id: '1', k: 'TMF', m: '202701', d: -1, n: 1, e: 38000, stop: 38500 };
  assert.deepEqual(c.restore({ logs: [] }).futs, []); assert.equal(c.restore({ logs: [], futs: [f], futCash: 5e4 }).futCash, 5e4);
  assert.throws(() => c.restore({ logs: [], futs: [{ ...f, d: 0 }] })); assert.throws(() => c.restore({ logs: [], futs: [{ ...f, m: '2027' }] }));
});

test('證交稅：債券 ETF 免稅，主動式債券 2027 年起', () => {
  const e = (code, g) => ({ code, g, etf: true });
  assert.deepEqual([c.taxOf(e('00679B', '債券')), c.taxOf(e('00980D', '債券'), '2026-12-31'), c.taxOf(e('00980D', '債券'), '2027-01-01'), c.taxOf(e('0050', '台股市值')), c.taxOf(e('00688L', '槓桿與反向')), c.taxOf({ code: '2330' })], [0, .001, 0, .001, .001, .003]);
});
test('追繳金額照法規第 54 條的公式', () => {
  near(c.shortage({ kind: 'm', n: 1000, cost: 400, fx: 1, r: .6 }, 270000), 78000);
  const l = { kind: 's', n: 1000, cost: 40, fx: 1, r: 1.5 }; near(c.shortage(l, 85100), 85100 * 2.5 - 60000 - c.held(l)); assert.equal(Math.round(c.shortage(l, 85100)), 112959);
  assert.equal(c.shortage({ kind: 'm', n: 1000, cost: 100, fx: 1, r: .6 }, 110000), 0);
});
test('持股遇到分割：00662 一股變五股，不會變成大賠，也不會誤報跌破停損', () => {
  const l = { id: '1', code: '00662', n: 1000, cost: 115, stop: 100, fx: 1, date: '2026-11-02' }, ev = [['2026-10-20', .99, 'c', 1.2], ['2026-11-17', 23.56 / 117.8, 's', 0]];
  const a = c.adjust(l, ev, '2026-12-24'); assert.equal(a.n, 5000); near(a.cost, 23); near(a.stop, 20); assert.equal(a.div, 0); assert.equal(a.guess, '');
  assert.deepEqual(c.adjust(a, ev, '2026-12-24'), a, '換算過就不再換算'); assert.equal(c.adjust(l, ev, '2026-11-16'), l, '還沒分割就不動');
  const x = c.summary({ ...c.EMPTY, logs: [a] }, () => 23.7, () => 1, g); near(x.val(x.open[0]) - c.own(x.open[0]), 3500, 1);
});
test('持股遇到配息：停損價跟著扣，領到的現金算進損益；賣一半就分一半', () => {
  const l = { id: '1', code: '0056', n: 2000, cost: 50, stop: 45, fx: 1, date: '2026-07-01' }, a = c.adjust(l, [['2026-07-21', 48.6 / 49.95, 'c', 1.35]], '2026-12-24');
  assert.equal(a.n, 2000); assert.equal(a.cost, 50); near(a.stop, 43.65); near(a.div, 2700);
  const plain = c.realized(l, 2000, 50, 1, all['2049']), got = c.realized(a, 2000, 50, 1, all['2049']); near(got - plain, 2700);
  const [sold, left] = c.sell([a], '1', 500, { date: '2026-12-24', price: 50, fx: 1, res: 0, bench: null }); near(sold.div, 675); near(left.div, 2025); assert.equal(left.n, 1500);
  const s0 = c.summary({ ...c.EMPTY, logs: [l] }, () => 50, () => 1, g), s1 = c.summary({ ...c.EMPTY, logs: [a] }, () => 50, () => 1, g); near(s1.cash - s0.cash, 2700); near(s1.total - s0.total, 2700);
  near(c.adjust({ ...l, kind: 's', r: 1.5 }, [['2026-07-21', .97, 'c', 1.35]], '2026-12-24').div, -2700, 1e-6);
});
test('持股遇到配股：投入的錢不變，標成要核對', () => {
  const l = { id: '1', code: '2049', n: 1000, cost: 100, stop: 90, fx: 1, date: '2026-07-01' }, a = c.adjust(l, [['2026-08-01', 1 / 1.1, 'r', 0]], '2026-12-24');
  assert.equal(a.n, 1100); near(a.n * a.cost, 100000, 1e-6); assert.equal(a.guess, '2026-08-01');
});
test('和 0050 比、0050 的回檔，都要還原配息和分割', () => {
  const l = { id: '1', code: '2049', n: 1000, cost: 100, fx: 1, stop: 90, date: '2026-01-05', bench: 200, exit: { date: '2026-02-05', res: 0, bench: 50 } }, ev = [['2026-01-20', .25]];
  const at = d => ({ '2026-01-05': 200, '2026-02-05': 50 })[d], fee = 1 - .001425 - .001;
  near(c.versus([l], ev, at).base, 100000 * (fee - 1 - .001425), 1e-6); near(c.versus([l], null, at).base, 100000 * (.25 * fee - 1 - .001425), 1e-6);
  let d = c.drawdown(null, 200, ev, '2026-01-05'); d = c.drawdown(d, 50, ev, '2026-01-20'); assert.equal(d.max, 0); d = c.drawdown(d, 45, ev, '2026-01-21'); near(d.max, .1);
});

test('全部跌到賣出價會少多少：已經到的不重複算，融券是漲到才賠', () => {
  const g = (l, p) => (l.kind === 's' ? l.cost - p : p - l.cost) * l.n, px = { a: 120, b: 45, c: 80, d: 0 };
  const r = c.planned([{ code: 'a', n: 10, cost: 100, stop: 90 }, { code: 'b', n: 10, cost: 50, stop: 46 }, { code: 'c', n: 5, cost: 100, stop: 110, kind: 's' }, { code: 'd', n: 1, cost: 1, stop: 1 }], l => px[l.code], g);
  assert.deepEqual([r.less, r.end, r.hit, r.skip, r.top[0].code], [300 + 0 + 150, -100 - 50 - 50, 1, 1, 'a']);
});
