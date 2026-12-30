// 計算都放這裡，不碰畫面，方便測試。金額一律換成台幣。

export const CAPPED = ['產業與主題', '黃金與加密貨幣', '台股產業', '原物料與匯率', '槓桿與反向', '新上市 ETF'];
const BROAD = ['2330', '3711', 'TSM']; // 什麼題材都有它，不算進單一題材

/** 行情裡有、分類表還沒有的新股票，放進「新上市櫃」。ETF 看代號最後一碼：A 主動式、B 和 D 債券、L 和 R 槓桿反向。 */
export function addNew(cat, tw) {
  const put = (o, k, v) => (o[k] = o[k] || v);
  for (const code in tw) if (tw[code].new) {
    const [name, mk] = tw[code].new;
    if (code.startsWith('00')) {
      const g = { A: '主動式', B: '債券', D: '債券', L: '槓桿與反向', R: '槓桿與反向' }[code.slice(-1)] || '新上市 ETF';
      put(cat.tw.etf, g, []).push([code, name]);
    } else if (/^91\d\d/.test(code)) put(cat.tw.ind, '存託憑證', [[], []])[0].push([code, name]);
    else put(cat.tw.ind, '新上市櫃', [[], []])[mk === '上櫃' ? 1 : 0].push([code, name]);
  }
  return cat;
}

/** 分類頁不列已經沒有行情的台股（多半下市了），但搜尋和持股還找得到 */
export function prune(cat, tw) {
  const ok = l => l.filter(p => tw[p[0]]), { ind, etf } = cat.tw;
  for (const g in ind) { ind[g] = ind[g].map(ok); if (!ind[g].flat().length) delete ind[g]; }
  for (const g in etf) { etf[g] = ok(etf[g]); if (!etf[g].length) delete etf[g]; }
  return cat;
}

/** 把名單攤平成 {代號: {code, name, en, mk, g, etf, us, themes}} */
export function buildIndex(cat) {
  const all = {};
  for (const m of ['tw', 'us']) {
    const us = m === 'us';
    for (const g in cat[m].ind) cat[m].ind[g].forEach((list, i) => list.forEach(([code, n]) => {
      const al = us && cat.alias[code] || '';
      all[code] = { code, name: al ? al.split(' ')[0] + (/ADR/.test(al) ? ' ADR' : '') : n, en: us ? n : '', al, us, g, etf: false, themes: [], mk: us ? (i ? '美股' : '美股 S&P 500') : i ? '上櫃' : '上市' };
    }));
    for (const g in cat[m].etf) cat[m].etf[g].forEach(([code, n]) => {
      all[code] = { code, name: n, en: '', al: '', us, g, etf: true, themes: [], mk: us ? '美股 ETF' : 'ETF' };
    });
    for (const t in cat[m].theme) for (const p in cat[m].theme[t]) cat[m].theme[t][p].forEach(c => all[c] && all[c].themes.push(t));
  }
  return all;
}

/** 這檔算進哪個題材的上限。null 代表夠分散，不設限。 */
export function groupOf(a) {
  if (!a) return '未分類';
  if (a.etf) return a.themes[0] || (CAPPED.includes(a.g) ? a.g : null);
  return a.themes.length && !BROAD.includes(a.code) ? a.themes[0] : a.g;
}

// 部位種類：沒寫是現股，'m' 融資，'s' 融券。r 是融資成數（借多少）或融券保證金成數（押多少）。
const FEE = 0.001425, TAX = 0.003, LEND = 0.0008; // 手續費、證交稅、融券手續費，都是估計
export const KIND = { m: '融資', s: '融券' };
export const paid = l => l.n * l.cost * l.fx;
/** 你自己拿出來的錢：現股全額、融資是自備款、融券是保證金 */
export const own = l => paid(l) * (l.kind === 'm' ? 1 - l.r : l.kind === 's' ? l.r : 1);
export const loan = l => l.kind === 'm' ? paid(l) * l.r : 0;
/** 融券賣出、扣掉費用後，押在券商的價款 */
export const held = l => l.kind === 's' ? paid(l) * (1 - FEE - TAX - LEND) : 0;
export const interest = (l, rate, day) => l.kind === 'm' && l.date && day ? loan(l) * rate * Math.max(0, Math.round((Date.parse(day) - Date.parse(l.date)) / 864e5)) / 365 : 0;

/** 現在了結大約拿得回多少。融券股價漲太多會變成負的。 */
export function worth(l, now, rate = 0, day = null) {
  if (l.kind === 's') return own(l) + held(l) - now;
  return now - loan(l) - interest(l, rate, day);
}

/** 這一筆自己的維持率 */
export const ratioOf = (l, now) => l.kind === 'm' ? now / loan(l) : l.kind === 's' ? (held(l) + own(l)) / now : null;
/** 單看這一筆，股價到多少會碰到追繳線。融資是跌到，融券是漲到。 */
export const callPrice = (l, line) => l.kind === 'm' ? l.cost * l.r * line : l.kind === 's' ? (held(l) + own(l)) / l.fx / l.n / line : null;

/** 整戶維持率 =（融資市值＋融券價款＋融券保證金）÷（融資借款＋融券市值）。沒有信用部位就回傳 null。 */
export function account(open, val, line) {
  const c = open.filter(l => l.kind);
  if (!c.length) return null;
  const sum = f => c.reduce((t, l) => t + f(l), 0);
  const long = sum(l => l.kind === 'm' ? val(l) : 0), short = sum(l => l.kind === 's' ? val(l) : 0);
  const put = sum(l => l.kind === 's' ? held(l) + own(l) : 0), debt = sum(loan);
  const ratio = (long + put) / (debt + short);
  // 只有融資時，算得出一起跌多少會碰線；有融券就不給這個數字，因為方向相反
  const drop = !short && long ? Math.max(0, 1 - debt * line / long) : null;
  // 只補「自己那一筆」低於追繳線的，金額照法規公式
  return { ratio, debt, drop, called: ratio < line, need: ratio < line ? sum(l => ratioOf(l, val(l)) < line ? shortage(l, val(l)) : 0) : 0 };
}

/** 全部照計畫走到賣出價，總資產會少多少（和現在比，手續費和稅算進去）。
 *  gain(l, p) 是用 p 這個價格出場會賺多少，now(l) 是現在的價格。已經到賣出價的，用現在的價格算。沒有行情的不算，記在 skip。 */
export function planned(open, now, gain) {
  const out = { less: 0, end: 0, skip: 0, hit: 0, top: null };
  for (const l of open) {
    const p = now(l), short = l.kind === 's'; if (!(p > 0) || !(l.stop > 0)) { out.skip++; continue; }
    const past = short ? p >= l.stop : p <= l.stop, to = past ? p : l.stop, end = gain(l, to), less = Math.max(0, gain(l, p) - end);
    out.less += less; out.end += end; if (past) out.hit++; if (!out.top || less > out.top[1]) out.top = [l, less];
  }
  return out;
}

/** 追繳通知上的金額。證交所「證券商辦理有價證券買賣融資融券業務操作辦法」第 54 條：
 *  融資 = 融資金額 − 現值 × 融資成數；融券 =（現值 × 保證金成數 − 保證金）+（現值 − 賣出價款）。補足就取消追繳，或整戶回到 166% 以上也算。 */
export const shortage = (l, now) => Math.max(0, l.kind === 'm' ? loan(l) - now * l.r : now * (1 + l.r) - own(l) - held(l));

/** 買進之後遇到除權息、分割、減資，換算成現在的股數、成本和停損價，才不會把配息或分割當成大跌。
 *  ev: [[日期, 參考價÷前一天收盤, 種類, 每股現金]]。種類 c 只配現金；s 分割或減資，股數照比例換；r 有配股或現金增資，股數是估的。 */
export function adjust(l, ev, day) {
  if (!ev || l.exit) return l;
  let { n, cost, stop, div = 0 } = l, last = null, guess = l.guess || '';
  for (const [d, f, kind, cash] of ev) {
    if (d <= (l.asof || l.date) || d > day) continue;
    last = [d, kind];
    if (kind === 'c') { div += (l.kind === 's' ? -1 : 1) * n * cash * l.fx; stop -= cash; } else { n /= f; cost *= f; stop *= f; if (kind === 'r') guess = d; }
  }
  if (!last) return l;
  const whole = Math.round(n); // 換算後股數取整數，成本跟著調，投入的錢不變
  return { ...l, n: whole, cost: cost * n / whole, stop: Math.round(stop * 100) / 100, div, asof: last[0], ex: last, guess };
}

/** 資產總覽。price(code) 回傳現價，沒有就給 0，會改用成本估。
 *  val 是整筆市值，w 是扣掉借款後的淨值。題材上限用整筆市值，避免靠融資超過自己設的上限。 */
export function summary(st, price, rate, group, mrate = 0, day = null) {
  const open = st.logs.filter(l => !l.exit);
  const val = l => l.n * (price(l.code) || l.cost) * (price(l.code) ? rate(l.code) : l.fx);
  const w = l => worth(l, val(l), mrate, day);
  const value = open.reduce((s, l) => s + w(l), 0);
  const real = st.logs.reduce((s, l) => s + (l.exit ? l.exit.res : 0), 0);
  const cash = st.capital + real - open.reduce((s, l) => s + own(l) - (l.div || 0), 0), total = value + cash, sums = {}, net = {};
  open.forEach(l => { const g = group(l.code); if (g) { sums[g] = (sums[g] || 0) + val(l); net[g] = (net[g] || 0) + (l.kind === 's' ? -val(l) : val(l)); } });
  const top = Object.entries(sums).sort((a, b) => b[1] - a[1])[0] || null;
  const cap = total * st.limit / 100;
  return { open, val, w, value, cash, total, sums, net, top, cap, room: g => g ? Math.max(0, cap - (sums[g] || 0)) : Infinity };
}

/** 最多買幾股：風險、題材、現金三個限制取最小的。融資融券以張為單位，現金只看自備款或保證金。 */
export function size({ price, stop, risk, room, cash, rate, kind, r, line = 1.2, low = 0.9 }) {
  const no = bad => ({ n: 0, bad, caps: [] });
  if (!(price > 0)) return no('先輸入價格。');
  if (!(stop > 0)) return no(kind === 's' ? '先決定漲到哪裡就回補。' : '先決定跌到哪裡就賣。');
  if (kind === 's' ? stop <= price : stop >= price) return no(kind === 's' ? '回補價要比賣出價高。' : '賣出價要比買進價低。');
  if (kind === 'm' && !(r > 0 && r <= 0.6)) return no('融資成數要在 0 到 60% 之間。');
  if (kind === 's' && !(r >= low && r <= 3)) return no(`融券保證金成數現在最少 ${Math.round(low * 100)}%。`);
  const lot = kind ? 1000 : 1, f = v => Math.max(0, Math.floor(v / lot + 1e-9) * lot);
  const mine = price * rate * (kind === 'm' ? 1 - r : kind === 's' ? r : 1);
  const caps = [['風險額度', f(risk / (Math.abs(price - stop) * rate))]];
  if (room !== Infinity) caps.push(['題材額度', f(room / (price * rate))]);
  caps.push(['手上現金', f(cash / mine)]);
  const n = Math.min(...caps.map(c => c[1])), one = { n: 1000, cost: price, fx: rate, kind, r };
  const call = kind ? callPrice(one, line) : null;
  return { n, bad: '', caps, bind: caps.find(c => c[1] === n)[0], cost: n * mine, whole: n * price * rate, loss: n * Math.abs(price - stop) * rate,
    call, early: kind === 'm' ? stop <= call : kind === 's' ? stop >= call : false, lot };
}

/** 賣出的證交稅。債券 ETF 免稅到 2036 年底，主動式的（代號 D 結尾）2027 年起才免；槓桿和反向不適用。 */
export function taxOf(a, day) {
  if (!a || !a.etf) return TAX;
  if (a.g === '債券' && /\d[A-CE-Z]?$/.test(a.code)) return 0;
  return a.g === '債券' && day && day >= '2027-01-01' ? 0 : 0.001;
}

/** 了結後的淨損益，已扣估計的手續費、稅、融資利息和融券手續費 */
export function realized(l, n, price, fx, a, rate = 0, day = null) {
  const inn = n * l.cost * l.fx, out = n * price * fx, tax = taxOf(a, day);
  const div = (l.div || 0) * n / l.n; // 持有期間領到的現金股利
  if (a && a.us) return out - inn - (inn + out) * 0.002;
  if (l.kind === 's') return inn - out - (inn + out) * FEE - inn * (tax + LEND) + div;
  return out - inn - (inn + out) * FEE - out * tax - interest(l, rate, day) * n / l.n + div;
}

/** 賣掉 n 股。賣一部分就拆成兩筆，剩下的留著。 */
export function sell(logs, id, n, exit) {
  return logs.flatMap(l => {
    if (l.id !== id) return [l];
    if (n >= l.n) return [{ ...l, exit }];
    const part = k => l.div ? { div: l.div * k / l.n } : {};
    return [{ ...l, id: `${l.id}-${exit.date}-${n}-${l.n}`, n, ...part(n), exit }, { ...l, n: l.n - n, ...part(l.n - n) }];
  });
}

/** 每一筆和「同樣的錢、同樣的日子改買 0050」比。賣掉的和還抱著的都要算：只算賣掉的，賺的先賣、賠的留著，看起來就會很厲害。
 *  兩邊都算進配息、手續費和稅。close(日期) 是那天 0050 的收盤，不給日期就是最新的；gain(l) 是還抱著的現在賣掉會賺多少，算不出來給 null。
 *  day 是最新收盤的日期，那天以後才買的還沒有東西可以比，先不算。
 *  開始使用前就有的，不知道買進那天的 0050，所以從記進來那天比起。from 是 { d 哪一天, b 那天的 0050, k 那天的淨值 ÷ 投入的錢 }。 */
export function versus(logs, ev, close, gain, day = '9999') {
  const out = { n: 0, open: 0, mine: 0, base: 0, each: {} };
  for (const l of logs) {
    const f = l.from, d0 = f ? f.d : l.date, d1 = l.exit && l.exit.date, res = l.exit ? l.exit.res : gain(l);
    const b0 = f ? f.b : l.bench === null && l.asof ? null : close(d0) || l.bench, b1 = l.exit ? close(d1) || l.exit.bench : close();
    if (!(b0 > 0) || !(b1 > 0) || res == null || !isFinite(res) || !l.exit && d0 >= day) continue;
    const k = (ev || []).reduce((k, [d, r]) => d > d0 && (!d1 || d <= d1) ? k * r : k, 1), g = b1 / (b0 * k), put = own(l) * (f ? f.k : 1); // 0050 的配息和分割要還原
    const mine = res - (put - own(l)), base = put * (g * (1 - FEE - 0.001) - 1 - FEE);
    out.n++; if (!l.exit) out.open++;
    out.mine += mine; out.base += base; out.each[l.id] = { mine, base };
  }
  return out;
}

/** 開始使用前就有的股票，記下現在的 0050，之後才比得出來。now 是現在的淨值，含已經領到的配息 */
export const mark = (l, day, b, now) => l.exit || l.from || l.bench !== null || !l.asof || !(b > 0) || !(now > 0) ? l : { ...l, from: { d: day, b, k: now / own(l) } };

/** 從第一次使用到現在，0050 從高點最多回檔多少 */
export function drawdown(prev, price, ev, day) {
  if (!price) return prev || { peak: 0, max: 0 };
  const old = prev ? (ev || []).reduce((p, [d, f]) => prev.day && d > prev.day && d <= day ? p * f : p, prev.peak) : 0, peak = Math.max(old, price);
  return { peak, max: Math.max(prev ? prev.max : 0, 1 - price / peak), day };
}

export function ma(h, k) {
  return h.map((_, i) => i < k - 1 ? null : h.slice(i - k + 1, i + 1).reduce((a, b) => a + b, 0) / k);
}

const fold = s => s.toUpperCase().replace(/臺/g, '台');
export function search(all, q, max = 8) {
  q = fold(q.trim());
  if (!q) return [];
  const out = [];
  for (const c in all) {
    const a = all[c], n = fold(a.name), rest = fold(a.en + ' ' + a.al);
    const r = c === q ? 0 : c.startsWith(q) ? 1 : n.startsWith(q) ? 2 : n.includes(q) ? 3 : rest.includes(q) ? 4 : 9;
    if (r < 9) out.push([r, a]);
  }
  return out.sort((x, y) => x[0] - y[0]).slice(0, max).map(x => x[1]);
}

export const EMPTY = { v: 1, capital: 300000, limit: 40, risk: 10000, fx: null, stars: [], px: {}, logs: [], bench: null, line: null, mrate: null, futs: [], futCash: null, plays: [], alerts: [], saved: null };

/** 到價提醒碰到了沒。v 是 {day, p, hi, lo}。設定的那一天只看現在的價格，因為當天的最高最低可能是設定以前的；隔天起都算 */
export const reached = (a, v, want = a.p) => a.d === 'up' ? v.p >= want || v.day > a.day && v.hi >= want : v.p <= want || v.day > a.day && v.lo <= want;

/** 讀備份或瀏覽器裡的紀錄。格式不對就丟錯，不要默默吃掉。 */
export function restore(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.logs)) throw new Error('這不是備份檔');
  const ok = v => typeof v === 'number' && isFinite(v);
  for (const l of o.logs) if (typeof l.code !== 'string' || !(l.n > 0) || !(l.cost > 0) || !ok(l.fx) || !ok(l.stop) || (l.exit && !ok(l.exit.res)) || (l.kind && !(KIND[l.kind] && l.r > 0 && l.r <= (l.kind === 'm' ? 1 : 3)))) throw new Error('備份檔裡有看不懂的紀錄');
  const s = { ...EMPTY, ...o };
  for (const k of ['capital', 'limit', 'risk']) if (!ok(s[k])) s[k] = EMPTY[k];
  if (!Array.isArray(s.futs)) s.futs = [];
  for (const f of s.futs) if (typeof f.k !== 'string' || !/^\d{6}$/.test(f.m) || ![1, -1].includes(f.d) || !(f.n > 0) || !(f.e > 0) || !ok(f.stop) || (f.exit && !ok(f.exit.res))) throw new Error('備份檔裡有看不懂的期貨紀錄');
  if (!ok(s.futCash)) s.futCash = null;
  s.plays = Array.isArray(s.plays) ? s.plays.filter(p => p && typeof p.code === 'string' && [p.buy, p.sell].every(l => Array.isArray(l) && l.every(v => v && typeof v.k === 'string')) && p.stat) : [];
  if (!Array.isArray(s.stars)) s.stars = [];
  s.alerts = Array.isArray(s.alerts) ? s.alerts.filter(a => a && typeof a.code === 'string' && a.p > 0 && ['up', 'dn'].includes(a.d) && /^\d{4}-\d\d-\d\d$/.test(a.day)) : [];
  for (const l of s.logs) if (l.from && !(typeof l.from.d === 'string' && l.from.b > 0 && l.from.k > 0)) delete l.from;
  if (!s.px || typeof s.px !== 'object') s.px = {};
  return s;
}
