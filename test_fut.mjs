import test from 'node:test';
import assert from 'node:assert/strict';
import * as u from './fut.js';
const F = { idx: { TMF: { im: 35050, mm: 26900, m: [] }, TX: { im: 701000, mm: 538000, m: [] } }, stk: { CDF: { c: '2330', n: '台積電期貨', u: 2000, im: 13.5, mm: 10.35, m: [] } } };
const S = u.specs(F), off = new Set(['2026-12-25', '2027-01-01', '2027-09-15', '2027-02-04']);
const near = (a, b, d = .01) => assert.ok(Math.abs(a - b) < d, `${a} 不是 ${b}`);
const tmf = { s: S.TMF, d: 1, n: 1, e: 38287, cash: 35050 };
test('微台一口：追繳、強制平倉、賠光', () => {
  const l = u.levels(tmf);
  near(l.call, 38287 - 815); near(l.cut, 38287 - 2628.75); near(l.zero, 38287 - 3505); near(l.stop, 34458.3);
  assert.equal(u.at(tmf, l.call).state, 'low'); assert.equal(u.at(tmf, l.call - 1).state, 'call'); near(u.at(tmf, l.call - 1).add, 8160);
  assert.equal(u.at(tmf, l.cut - 1).state, 'cut'); assert.equal(u.at(tmf, l.stop).state, 'debt'); near(u.at(tmf, l.stop).equity, -3237);
});
test('和期貨胡椒的大台範例一致：40,000 進場，跌 816 點權益 537,800', () => {
  const x = { s: S.TX, d: 1, n: 1, e: 40000, cash: 701000 };
  near(u.at(x, 39184).equity, 537800); assert.equal(u.at(x, 39184).state, 'call'); near(u.at(x, 36400).equity, -19000);
});
test('做空方向相反', () => {
  const l = u.levels({ ...tmf, d: -1 }); near(l.call, 38287 + 815); near(l.stop, 42115.7); assert.equal(u.at({ ...tmf, d: -1 }, 39200).state, 'call');
});
test('個股期貨：保證金跟著股價變', () => {
  const im = u.initial(S.CDF, 2000, 1); near(im, 540000);
  for (const d of [1, -1]) { const x = { s: S.CDF, d, n: 2, e: 2000, cash: im * 2 }, l = u.levels(x);
    near(u.at(x, l.call).equity, u.keep(S.CDF, l.call, 2)); near(u.at(x, l.cut).risk, .25); near(u.at(x, l.zero).equity, 0); assert.ok(d * (x.e - l.call) > 0 && d * (l.call - l.cut) > 0 && d * (l.cut - l.zero) > 0); }
});
test('墊到撐過一根停板，剛好不會被追繳', () => {
  for (const s of [S.TMF, S.CDF]) for (const d of [1, -1]) { const x = { s, d, n: 1, e: 2000, cash: 0 }; x.cash = u.cushion(x); const r = u.at(x, u.levels(x).stop); assert.ok(r.equity >= r.mm - 1e-6); }
});
test('帳戶：多空一起算，錢共用', () => {
  const list = [{ k: 'TMF', d: 1, n: 2, e: 38000 }, { k: 'TMF', d: -1, n: 1, e: 38500 }, { k: 'TMF', d: 1, n: 9, e: 1, exit: {} }];
  const a = u.account(list, S, 150000, () => 38287); near(a.pl, 5740 + 2130); near(a.im, 105150); assert.equal(a.list.length, 2);
  const p = 38287 * (1 + a.move), b = u.account(list, S, 150000, () => p); near(b.equity, b.mm); assert.ok(a.move < 0);
  assert.equal(u.account([], S, 5000, () => 0).state, 'none');
});
test('平倉損益扣稅和手續費', () => near(u.close(S.TMF, -1, 1, 38000, 37900, 40), 1000 - 75900 * 10 * .00002 - 40));
test('結算日：第三個星期三，遇休市順延', () => {
  assert.equal(u.settle('202612', off), '2026-12-16'); assert.equal(u.settle('202701', off), '2027-01-20');
  // 和期貨商公布的 2027 全年日期相同
  assert.deepEqual(['02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(m => u.settle('2027' + m, off).slice(5)), ['02-17', '03-17', '04-21', '05-19', '06-16', '07-21', '08-18', '09-16', '10-20', '11-17', '12-15']);
  assert.deepEqual(u.left('2026-12-25', '2027-01-20', off), { days: 26, open: 17 }); assert.deepEqual(u.left('2027-01-20', '2027-01-20', off), { days: 0, open: 0 });
  assert.deepEqual(u.coming('2026-12-25', off, 2), [['202701', '2027-01-20'], ['202702', '2027-02-17']]); assert.equal(u.coming('2026-12-16', off, 1)[0][0], '202612');
});
