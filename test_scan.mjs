import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { merge, scan, series } from './scan.mjs';
import { GOOD, COMMON, SETS, grade, keyOf, wide } from './sets.js';
const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), num = s => +s.replace(/-/g, '');
const N = 130, E = { tw: { d: Array.from({ length: N }, (_, i) => num(day(i))), ix: Array(N).fill(100), fx: Array(N).fill(32) }, us: { d: Array.from({ length: N }, (_, i) => num(day(i))), sx: Array(N).fill(1), vx: Array(N).fill(15), sp: Array(N).fill(1) } };
const flat = i => i < N - 1 ? 100 : 105, daily = Array.from({ length: 40 }, (_, i) => [day(i), { close: { 1101: flat(i), 2330: flat(i) } }]);
const chips = Array.from({ length: 90 }, (_, k) => { const i = k + 40; return [day(i), { rows: { 1101: [flat(i), flat(i), 10, 0, 0, 0], 2330: [flat(i) - (i === N - 1 ? 10 : 0), 100, 500, 1, i > N - 4 ? 5 : 0, 0] } }]; });
test('今天剛站上均線的才算第一天；成交最熱的才看', () => {
  const sets = [['up', '', [{ k: 'above', n: 60 }]], ['t', '', [{ k: 'tbuy', n: 3 }]]], r = scan(merge(daily, chips), E, {}, sets);
  assert.equal(r.date, day(N - 1)); assert.deepEqual(r.sets.up, [['1101', 1]]); assert.deepEqual(r.sets.t, [['2330', 1]]); assert.deepEqual(scan(merge(daily, chips), E, {}, sets, 1).sets.up, []);
});
test('除權息還原；沒有籌碼的早期日子是不知道，不是零', () => {
  const S = series('1101', merge(daily, chips), E, [[num(day(100)), .95]]); assert.equal(S.c[99], 95); assert.equal(S.c[100], 100); assert.ok(Number.isNaN(S.t[39])); assert.equal(S.t[40], 0);
});

test('現成的買法要和驗證結果一致：比較好的那組都要是「有用」，另一組不能是', () => {
  const R = JSON.parse(fs.readFileSync('data/evidence.json')).stock.rules, of = s => { const r = R[keyOf(s[2])]; return grade(s[2].every(wide) ? r.m20 : r.x20); };
  for (const s of GOOD) assert.equal(of(s), 'good', s[1]); for (const s of COMMON) assert.notEqual(of(s), 'good', s[1]);
  assert.equal(new Set(SETS.map(s => s[0])).size, SETS.length); assert.equal(new Set(SETS.map(s => keyOf(s[2]))).size, SETS.length);
});
