import test from 'node:test';
import assert from 'node:assert/strict';
import { phase, pace, read, quote, start, why, hm, bars, trend, IX, PER } from './live.js';
import { reached, restore, EMPTY } from './core.js';
const at = s => Date.parse(s + '+08:00'), nap = (n = 30) => new Promise(r => setTimeout(r, n));
const Q = (o = {}) => ({ date: '2026-12-30', referencePrice: 100, previousClose: 100, closePrice: 103, highPrice: 104, lowPrice: 99, lastTrade: { time: at('2026-12-30T10:32:00') * 1000 }, lastUpdated: 1, ...o });
test('台股現在是盤中還是收盤，休市的日子不問', () => {
  const p = (s, off) => phase(at(s), off); assert.equal(p('2026-12-30T08:59:00'), 'pre'); assert.equal(p('2026-12-30T09:00:00'), 'open'); assert.equal(p('2026-12-30T13:30:59'), 'open'); assert.equal(p('2026-12-30T13:31:00'), 'done');
  assert.equal(p('2026-12-26T10:00:00'), 'shut'); assert.equal(p('2027-01-01T10:00:00', new Set(['2027-01-01'])), 'shut');
});
test('檔數多就問慢一點，一分鐘不超過免費的次數', () => { assert.equal(pace(5), 15); assert.equal(pace(12), 15); assert.equal(pace(40), 48); for (let n = 1; n <= 40; n++) assert.ok(n * 60 / pace(n) <= PER, String(n)); });
test('讀報價：漲跌和參考價比，還沒成交的不要', () => {
  const v = read(Q()); assert.deepEqual([v.p, v.d1, v.hi, v.lo, v.k, v.end, v.day, hm(v.t)], [103, 3, 104, 99, 1, false, '2026-12-30', '10:32']);
  assert.equal(read(Q({ closePrice: undefined })), null); assert.equal(read({ date: '2026-12-30', previousClose: 29000, closePrice: 29290, lastUpdated: 1e15 }).d1, 1); // 指數沒有參考價
});
test('除息和分割當天：漲跌和參考價比，算持股時換回還沒除的價格', () => {
  const a = read(Q({ referencePrice: 95, closePrice: 95 })); assert.equal(a.d1, 0); assert.equal(Math.round(a.p * a.k * 100) / 100, 100);
  const b = read(Q({ referencePrice: 25, closePrice: 26 })); assert.equal(b.d1, 4); assert.equal(b.p * b.k, 104);
});
test('金鑰放在標頭，不在網址；錯誤說得清楚', async () => {
  let u, h; const v = await quote('秘密', '2330', async (a, o) => { u = a; h = o.headers; return { ok: true, json: async () => Q() }; }); assert.equal(v.p, 103); assert.ok(!u.includes(encodeURIComponent('秘密'))); assert.equal(h['X-API-KEY'], '秘密');
  await assert.rejects(quote('x', '2330', async () => ({ ok: false, status: 401 })), e => /不接受/.test(why(e))); assert.match(why({ code: 429 }), /太多次/); assert.match(why(new TypeError('Failed'))  , /連不上/);
});
const run = (o = {}) => { const got = [], asked = []; let T = at(o.t || '2026-12-30T10:32:00'); const p = start({ key: 'k', off: new Set(), codes: () => o.codes || [IX, '2330'], say: s => got.push(s), now: () => T, see: () => o.see !== false, get: async u => { const c = u.split('/').pop(); asked.push(c); const r = o.reply ? o.reply(c, asked.length) : Q(); return typeof r === 'number' ? { ok: false, status: r } : { ok: true, json: async () => r }; } }); return { p, got, asked, last: () => got.at(-1), set: v => { T = at(v); } }; };
test('盤中問一輪；沒在看、還沒開盤、休市都不問', async () => {
  const a = run(); await nap(); assert.deepEqual(a.asked, [IX, '2330']); assert.equal(a.last().s, 'on'); assert.equal(a.last().q['2330'].p, 103); assert.equal(a.last().gap, 15); a.p.stop();
  for (const o of [{ see: false }, { t: '2026-12-30T08:30:00' }, { t: '2026-12-26T10:00:00' }]) { const b = run(o); await nap(); assert.equal(b.asked.length, 0); b.p.stop(); }
});
test('一次最多問 40 檔，剛打開的那一檔馬上問', async () => {
  const codes = Array.from({ length: 60 }, (_, i) => String(1000 + i)), a = run({ codes }); await nap(); assert.equal(a.asked.length, 40); a.p.stop(); const list = ['2330'], b = run({ codes: list }); await nap(); list.unshift('2454'); b.p.kick('2454'); await nap(); assert.deepEqual(b.asked, ['2330', '2454']); b.p.kick('2454'); await nap(); assert.equal(b.asked.length, 2); b.p.stop();
});
test('金鑰不對就停；問太多次先停下來；查無這檔就跳過，其他照常', async () => {
  const a = run({ reply: () => 401 }); await nap(); assert.equal(a.last().s, 'bad'); assert.ok(a.asked.length <= 2); a.p.kick('2330'); await nap(); assert.ok(a.asked.length <= 2); a.p.stop();
  const b = run({ codes: Array.from({ length: 20 }, (_, i) => 'A' + i), reply: (c, n) => n > 5 ? 429 : Q() }); await nap(); assert.equal(b.last().s, 'slow'); assert.ok(b.asked.length <= 10); assert.equal(Object.keys(b.last().q).length, 5); b.p.stop();
  const c = run({ codes: ['XXXX', '2330'], reply: c => c === 'XXXX' ? 404 : Q() }); await nap(); assert.equal(c.last().s, 'on'); assert.deepEqual(Object.keys(c.last().q), ['2330']); c.p.stop();
});
test('收盤以後問到每一檔都有收盤價就停', async () => {
  const a = run({ t: '2026-12-30T13:40:00', reply: () => Q({ isClose: true }) }); await nap(); assert.equal(a.asked.length, 2); assert.equal(a.last().q['2330'].end, true); a.p.kick('2330'); await nap(); assert.equal(a.asked.length, 2); a.p.stop();
});
test('大盤代號查不到，就從清單找加權指數，不會拿到報酬指數', async () => {
  const seen = [], got = []; const p = start({ key: 'k', off: new Set(), codes: () => [IX], say: s => got.push(s), now: () => at('2026-12-30T10:32:00'), see: () => true, get: async u => { seen.push(u.split('/').pop()); if (u.includes('tickers')) return { ok: true, json: async () => ({ data: [{ symbol: 'IR0001', name: '發行量加權股價報酬指數' }, { symbol: 'T00', name: '發行量加權股價指數' }] }) }; return u.endsWith(IX) ? { ok: false, status: 404 } : { ok: true, json: async () => Q() }; } });
  await nap(); assert.equal(seen.length, 2); p.kick(IX); await nap(); assert.equal(seen[2], 'T00'); assert.equal(got.at(-1).q[IX].p, 103); p.stop();
});
test('捲到新的股票馬上問；剛問過的不再問；正在問的時候不會漏掉，也不會讓後面的更新停住', async () => {
  const list = ['2330'], b = run({ codes: list }); await nap(); list.push('2454', '3167'); b.p.kick(['2330', '2454', '3167']); await nap(); assert.deepEqual(b.asked, ['2330', '2454', '3167']);
  b.set('2026-12-30T10:32:40'); list.push('7765'); b.p.kick('2454'); b.p.kick(['7765']); await nap(500); assert.deepEqual(b.asked.slice(3), ['2454', '7765']); assert.equal(b.last().n, 4); b.p.stop();
});
const K = (t, close, o = {}) => ({ date: `2026-12-30T${t}:00.000+08:00`, open: close - 1, high: close + 2, low: close - 2, close, volume: 10, ...o });
test('五分鐘走勢：標的是開始時間，價格畫在結束的時間，還沒走完的不畫到未來', () => {
  const b = bars({ date: '2026-12-30', data: [K('09:00', 100), K('09:05', 101), K('10:30', 103), K('13:30', 104)] }); assert.deepEqual([b.day, b.open, b.l.map(r => r[0])], ['2026-12-30', 99, [545, 550, 635, 810]]);
  const v = { day: '2026-12-30', t: at('2026-12-30T10:32:00'), p: 102.5 }; assert.deepEqual(trend(b, v), [[540, 99], [545, 100], [550, 101], [632, 102.5]]); assert.deepEqual(trend(b, { ...v, day: '2026-12-31' }).at(-1), [810, 104]);
  assert.equal(bars({ date: '2026-12-30', data: [] }), null);
});
test('走勢也算在一分鐘的次數裡，用完就等一下', async () => {
  const a = run({ codes: Array.from({ length: 40 }, (_, i) => 'A' + i), reply: c => c.includes('timeframe') ? { date: '2026-12-30', data: [K('09:00', 100)] } : Q() }); await nap();
  for (let i = 0; i < 20; i++) assert.equal((await a.p.bars('2330')).l.length, 1); assert.equal(await a.p.bars('2330'), undefined); assert.equal(a.asked.length, 60); a.p.stop();
});
test('切到別的分頁時，只問設了提醒的，一分鐘一次', async () => {
  const seen = [], got = [], p = start({ key: 'k', off: new Set(), codes: () => ['1101', '1102'], quiet: () => ['2330'], say: s => got.push(s), now: () => at('2026-12-30T10:32:00'), see: () => false, get: async u => { seen.push(u.split('/').pop()); return { ok: true, json: async () => Q() }; } }); await nap(); assert.deepEqual(seen, ['2330']); assert.equal(got.at(-1).gap, 60); p.stop();
});
test('到價提醒：當天只看現在的價格，隔天起盤中碰到也算', () => {
  const up = { d: 'up', p: 110, day: '2026-12-29' }, dn = { d: 'dn', p: 90, day: '2026-12-29' }, v = (day, p, hi, lo) => ({ day, p, hi, lo });
  assert.equal(reached(up, v('2026-12-29', 105, 112, 100)), false); assert.equal(reached(up, v('2026-12-30', 105, 112, 100)), true); assert.equal(reached(up, v('2026-12-29', 110, 110, 100)), true); assert.equal(reached(dn, v('2026-12-30', 95, 99, 90)), true); assert.equal(reached(dn, v('2026-12-30', 95, 99, 91)), false); assert.equal(reached(dn, v('2026-12-30', 95, 99, 46), 45), false); // 分割後價格要換算
  const s = restore({ ...EMPTY, alerts: [{ id: '1', code: '2330', p: 100, d: 'up', day: '2026-12-29' }, { code: '2330', p: -1, d: 'up', day: 'x' }, null] }); assert.equal(s.alerts.length, 1); assert.deepEqual(restore({ logs: [] }).alerts, []);
});
