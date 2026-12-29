import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hot, merge, scan, series } from './scan.mjs';
import { GOOD, COMMON, SETS, ETF_GOOD, ETF_COMMON, grade, grades, keyOf, sellOf, wide } from './sets.js';
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), num = s => +s.replace(/-/g, '');
const N = 130, E = { tw: { d: Array.from({ length: N }, (_, i) => num(day(i))), ix: Array(N).fill(100), fx: Array(N).fill(32) }, us: { d: Array.from({ length: N }, (_, i) => num(day(i))), sx: Array(N).fill(1), vx: Array(N).fill(15), sp: Array(N).fill(1) } };
const flat = i => i < N - 1 ? 100 : 105, daily = Array.from({ length: 40 }, (_, i) => [day(i), { close: { 1101: flat(i), 2330: flat(i) } }]);
const chips = Array.from({ length: 90 }, (_, k) => { const i = k + 40; return [day(i), { rows: { 1101: [flat(i), flat(i), 10, 0, 0, 0], 2330: [flat(i) - (i === N - 1 ? 10 : 0), 100, 500, 1, i > N - 4 ? 5 : 0, 0] } }]; });
test('今天剛站上均線的才算第一天；成交最熱的才看', () => {
  const sets = [['up', '', [{ k: 'above', n: 60 }]], ['t', '', [{ k: 'tbuy', n: 3 }]]], r = scan(merge(daily, chips), E, {}, sets);
  assert.equal(r.date, day(N - 1)); assert.deepEqual(r.sets.up, [['1101', 1]]); assert.deepEqual(r.sets.t, [['2330', 1]]); assert.deepEqual(scan(merge(daily, chips), E, {}, sets, 1).sets.up, []);
});
test('ETF 不算個股；有開高低的日子就用真的，沒有的用收盤代替', () => {
  const M = merge(daily, chips.map(([d, j], i) => [d, { rows: { ...j.rows, '0050': [80, 80, 9e5, 0, 0, 0], 1101: i > 88 ? [105, 104, 10, 0, 0, 0, 101, 106, 100] : j.rows[1101] } }]));
  assert.deepEqual(hot(M), ['2330', '1101']); const S = series('1101', M, E, []); assert.deepEqual([S.o, S.h, S.l, S.c].map(v => v.at(-1)), [101, 106, 100, 105]); assert.equal(S.o.at(-2), S.c.at(-2));
});
test('除權息還原；沒有籌碼的早期日子是不知道，不是零', () => {
  const S = series('1101', merge(daily, chips), E, [[num(day(100)), .95]]); assert.equal(S.c[99], 95); assert.equal(S.c[100], 100); assert.ok(Number.isNaN(S.t[39])); assert.equal(S.t[40], 0);
});

test('現成的買法要和驗證結果一致：比較好的那組都要是「有用」，另一組不能是', () => {
  const R = JSON.parse(fs.readFileSync('data/evidence.json')).stock.rules, of = s => { const r = R[keyOf(s[2])]; return grade(s[2].every(wide) ? r.m20 : r.x20); };
  for (const s of GOOD) assert.equal(of(s), 'good', s[1]); for (const s of COMMON) assert.notEqual(of(s), 'good', s[1]);
  const E = JSON.parse(fs.readFileSync('data/evidence.json')).etf.rules, etf = s => { const r = E[keyOf(s[2])]; return grades(r.m20, r.m60); }; // ETF 分開驗
  for (const s of ETF_GOOD) assert.ok(['good', 'some'].includes(etf(s)), s[1]); for (const s of ETF_COMMON) assert.ok(['flat', 'bad', 'none'].includes(etf(s)), s[1] + etf(s));
  assert.equal(new Set(SETS.map(s => s[0])).size, SETS.length); assert.equal(new Set(SETS.map(s => keyOf(s[2]))).size, SETS.length);
});

test('很多檔一起看的結論：要兩段時間都明顯，集中在少數月份或太小的不算', () => {
  assert.equal(grade(undefined), 'none'); assert.equal(grade([1.5, 5, 1, 2, 4, 3]), 'good'); assert.equal(grade([1.5, 5, 1, 2, 4, 1]), 'some'); assert.equal(grade([1.5, 3, 1, 2, 2, 2]), 'some');
  assert.equal(grade([1.5, 5, null, 2, null, 3]), 'some'); assert.equal(grade([1.5, 3, null, 2, null, 3]), 'thin'); assert.equal(grade([1.5, 5, -.1, 3, -.2, 5]), 'flat'); assert.equal(grade([-.5, -3, -.4, -.6, -2, -2]), 'bad'); assert.equal(grade([.1, 1, .1, .1, 1, 1]), 'flat');
  assert.equal(grades([.2, .4, .1, .5, .2, .7], [3.9, 2.6, 2.2, 8.8, 1.9, 2.4]), 'late'); assert.equal(grades([.1, 1, .1, .1, 1, 1], [.4, 3.1, .4, .4, 2, 2]), 'flat'); assert.equal(grades([-.5, -3, -.4, -.6, -2, -2], [3, 4, 1, 2, 2, 2]), 'bad');
});

test('掃描結果帶上大盤在年線上面還是下面；資料不到一年就不說', () => {
  const sets = [['up', '', [{ k: 'above', n: 60 }]]], M = merge(daily, chips); assert.equal(scan(M, E, {}, sets).over, null);
  const long = (a, b) => ({ ...E, tw: { d: Array.from({ length: 300 }, (_, i) => num(new Date(Date.UTC(2026, 0, N - 299 + i)).toISOString().slice(0, 10))), ix: [...Array(299).fill(a), b], fx: Array(300).fill(32) } });
  assert.equal(scan(M, long(100, 90), {}, sets).over, false); assert.equal(scan(M, long(100, 110), {}, sets).over, true);
});
test('什麼時候賣：在月線下面才買的，不能寫成「跌破月線就賣」', () => {
  const say = Object.fromEntries([...GOOD, ...ETF_GOOD].map(s => [s[0], sellOf(s)]));
  assert.equal(say.dip20, '抱滿 60 個交易日，或漲回月線以後又跌破'); assert.match(say.year, /停損|跌 10%/); assert.match(say.year, /收盤跌破季線/); assert.doesNotMatch(say.year, /漲回/);
});
