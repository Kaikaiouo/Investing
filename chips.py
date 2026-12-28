"""籌碼：外資、投信、大戶的買賣和估計成本。只用 Python 標準函式庫。

資料來源（全部是官方）
  收盤、成交量、成交金額：證交所、櫃買中心每日收盤行情
  外資、投信買賣超      ：證交所、櫃買中心三大法人買賣超
  融資餘額              ：證交所、櫃買中心
  大戶                  ：集保結算所股權分散表。整份檔案只有最新一週，之前的要一檔一檔查，所以慢慢補

原始資料（存在 main，每個檔案寫好就不再變）
  data/chips/YYYY-MM-DD.json    {代號: [收盤, 成交均價, 成交張數, 外資買賣超, 投信買賣超, 融資餘額, 開盤, 最高, 最低]}，單位是張。
                                2026-12-28 以前沒有最後三項
  data/holders/YYYY-MM-DD.json  {代號: [400 張以上共持有幾張, 1000 張以上共持有幾張, 全部張數]}
整理結果（放在 chips 分支，每次整個換掉，不留舊版，免得儲存庫一直變大）
  out/chips.json                每檔一行摘要，給選股清單用
  out/c/NN.json                 每檔最近 60 天的明細，NN 是代號第三、四碼

成本怎麼估
  交易所只公布買賣超，不公布成本。這裡假設他們用當天的成交均價買進：買超就把成本平均進去，
  賣超就減少張數、成本不變；賣到比買的多，就當這一波結束，重新開始算。
  固定從 START 那天開始算，同時附上從那天起合計買賣超幾張：合計是賣超的，這個成本只代表最近一波。
  大戶用每週「持股比例」的增減乘上總張數，配那一週的成交均價。用比例，才不會把配股當成買進。算出來的是「這段期間買進的部分」，不含更早以前就有的持股。
"""
import csv
import datetime as dt
import http.cookiejar
import io
import json
import math
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request

import update as u

RAW, HOLD, OUT = u.DATA / "chips", u.DATA / "holders", u.ROOT / "out"
DAYS, WEEKS = 120, 26  # 往回補幾個交易日、幾週
START = "2026-07-02"   # 外資和投信的成本固定從這天算起。不用「最近幾天」，不然沒有人買賣，成本也會自己變
KEEP = 500             # 最多保留幾個交易日，超過以前要把起算日往後移
SHOW = 60              # 明細給網頁幾天
TDCC = "https://opendata.tdcc.com.tw/getOD.ashx?id=1-5"
TDCC_WEB = "https://www.tdcc.com.tw/portal/zh/smWeb/qryStock"


def lots(v):
    """股 -> 張，留一位小數"""
    n = u.num(v)
    return None if n is None else int(n / 1000) if n % 1000 == 0 else round(n / 1000, 1)


def rows_of(j, day, need):
    """檢查日期、欄位位置，回傳資料列。need: {第幾欄: 欄名}"""
    if str(j.get("date") or "") != f"{day:%Y%m%d}":
        raise ValueError(f"要 {day}，官網給 {j.get('date')} {j.get('stat')}")
    for t in j.get("tables") or [j]:
        names = [re.sub(r"<.*|\s", "", f) for f in t.get("fields") or []]
        if all(len(names) > i and names[i] == n for i, n in need.items()):
            if not t.get("data"):
                raise ValueError(f"{day} 還沒有資料")
            return [r for r in t["data"] if u.stock(str(r[0]).strip())]
    raise ValueError(f"找不到欄位 {need}")


def quote_rows(rows, close, vol, amt, day):
    """day 是開盤、最高、最低在第幾欄"""
    out, ohl = {}, {}
    for r in rows:
        c, v, a = u.num(r[close]), u.num(r[vol]), u.num(r[amt])
        if c:
            code = str(r[0]).strip()
            out[code] = [c, round(a / v, 2) if v and a else c, lots(r[vol]) or 0]
            ohl[code] = [u.num(r[i]) or c for i in day]
    return out, ohl


def day_of(mk, day):
    """某市場某天：{代號: [收盤, 均價, 張數, 外資, 投信, 融資, 開盤, 最高, 最低]}，和融資有沒有拿到"""
    if mk == "上市":
        q, ohl = quote_rows(rows_of(u.get(f"{u.TWSE_WEB}/afterTrading/MI_INDEX?date={day:%Y%m%d}&type=ALLBUT0999&response=json"), day,
                                    {0: "證券代號", 2: "成交股數", 4: "成交金額", 5: "開盤價", 6: "最高價", 7: "最低價", 8: "收盤價"}), 8, 2, 4, (5, 6, 7))
        time.sleep(u.PAUSE)
        f = {str(r[0]).strip(): (u.num(r[4]) + u.num(r[7]), r[10]) for r in rows_of(
            u.get(f"{u.TWSE_WEB}/fund/T86?date={day:%Y%m%d}&selectType=ALLBUT0999&response=json"), day,
            {0: "證券代號", 4: "外陸資買賣超股數(不含外資自營商)", 7: "外資自營商買賣超股數", 10: "投信買賣超股數"})}
        margin = lambda: rows_of(u.get(f"{u.TWSE_WEB}/marginTrading/MI_MARGN?date={day:%Y%m%d}&selectType=ALL&response=json"), day,
                                 {0: "代號", 6: "今日餘額"})
    else:
        q, ohl = quote_rows(rows_of(u.get(f"{u.TPEX_WEB}/afterTrading/otc?date={day:%Y/%m/%d}&type=EW&response=json"), day,
                                    {0: "代號", 2: "收盤", 4: "開盤", 5: "最高", 6: "最低", 7: "成交股數", 8: "成交金額(元)"}), 2, 7, 8, (4, 5, 6))
        time.sleep(u.PAUSE)
        rows = rows_of(u.get(f"{u.TPEX_WEB}/insti/dailyTrade?type=Daily&sect=EW&date={day:%Y/%m/%d}&response=json"), day,
                       {0: "代號", 10: "買賣超股數", 13: "買賣超股數", 23: "三大法人買賣超股數合計"})
        # 這張表欄名重複，用加總核對位置有沒有抓對
        if any(u.num(r[10]) + u.num(r[13]) + u.num(r[22]) != u.num(r[23]) for r in rows):
            raise ValueError("上櫃法人欄位加總不符，格式可能改了")
        f = {str(r[0]).strip(): (r[10], r[13]) for r in rows}
        margin = lambda: rows_of(u.get(f"{u.TPEX_WEB}/margin/balance?date={day:%Y/%m/%d}&response=json"), day, {0: "代號", 6: "資餘額"})
    if len(q) < 300 or len(f) < 100:
        raise ValueError(f"{mk} {day} 不完整：收盤 {len(q)}，法人 {len(f)}")
    time.sleep(u.PAUSE)
    try:  # 融資晚上九點後才公布，先存法人，下次再補
        m = {str(r[0]).strip(): u.num(r[6]) for r in margin()}
    except Exception as e:
        m = {}
        print(f"{mk} {day} 還沒有融資：{e}", file=sys.stderr)
    for c, v in q.items():
        a, b = f.get(c, (0, 0))
        v += [lots(a), lots(b), None if m.get(c) is None else int(m[c]), *ohl[c]]
    return q, bool(m)


LOCK = threading.Lock()


def add_day(mk, day):
    rows, full = day_of(mk, dt.date.fromisoformat(day))
    with LOCK:
        f = RAW / f"{day}.json"
        d = json.loads(f.read_text()) if f.exists() else {"date": day, "ok": {}, "rows": {}}
        d["ok"][mk] = int(full)
        d["rows"].update(rows)
        u.save(f, d)


def fill_days(mk, days, until, errors):
    """由新到舊補缺的日子。連續三次失敗就停，下次再來。"""
    bad = 0
    for i, day in enumerate(reversed(days)):
        f = RAW / f"{day}.json"
        ok = json.loads(f.read_text())["ok"].get(mk) if f.exists() else None
        if ok or (ok == 0 and i > 5):  # 太久以前的融資缺了就算了
            continue
        if time.time() > until or bad >= 3:
            break
        try:
            add_day(mk, day)
            bad = 0
        except Exception as e:
            bad += 1
            if i or bad > 1:  # 當天還沒公布是正常的
                errors[f"{mk}籌碼"] = f"{day} {type(e).__name__}: {e}"[:200]
            print(f"[失敗] {mk} {day}: {e}", file=sys.stderr)
        time.sleep(u.PAUSE)


def big(levels):
    """{分級: 股數} -> [400 張以上, 1000 張以上, 全部]，單位張。分級 12 是 400,001 股起，15 是 1,000,001 股起。"""
    return [round(sum(levels.get(k, 0) for k in range(a, 16)) / 1000) for a in (12, 15)] + [round(levels[17] / 1000)]


def holders_now():
    """集保最新一週，全部股票"""
    got, day = {}, None
    for r in csv.DictReader(io.StringIO(u.get(TDCC, text=True))):
        c = r["證券代號"].strip()
        if u.stock(c):
            day = u.iso(r["資料日期"])
            got.setdefault(c, {})[int(r["持股分級"])] = int(r["股數"])
    rows = {c: big(v) for c, v in got.items() if v.get(17)}
    if len(rows) < 1500:
        raise ValueError(f"集保只有 {len(rows)} 檔，不完整")
    f = HOLD / f"{day}.json"
    old = json.loads(f.read_text())["rows"] if f.exists() else {}
    u.save(f, {"date": day, "rows": {**old, **rows}})


class Tdcc:
    """集保官網的單檔查詢，一次查一檔一週。"""

    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.page = self.ask()
        self.dates = re.findall(r'<option value="(\d{8})"', self.page)
        if len(self.dates) < 10:
            raise ValueError("集保查詢頁格式改了")

    def ask(self, form=None):
        req = urllib.request.Request(TDCC_WEB, data=form and urllib.parse.urlencode(form).encode(),
                                     headers={"User-Agent": "invest-daily-update", "Referer": TDCC_WEB})
        with self.op.open(req, timeout=60) as r:
            return r.read().decode("utf-8", "replace")

    def week(self, code, ymd):
        token = re.search(r'name="SYNCHRONIZER_TOKEN"[^>]*value="([^"]+)"', self.page)
        if not token:
            self.page = self.ask()
            token = re.search(r'name="SYNCHRONIZER_TOKEN"[^>]*value="([^"]+)"', self.page)
        self.page = self.ask({"SYNCHRONIZER_TOKEN": token[1], "SYNCHRONIZER_URI": "/portal/zh/smWeb/qryStock", "method": "submit",
                              "firDate": self.dates[0], "scaDate": ymd, "sqlMethod": "StockNo", "stockNo": code, "stockName": ""})
        return parse_week(self.page, ymd)


def parse_week(page, ymd):
    """查詢結果頁 -> [400 張以上, 1000 張以上, 全部]。這一週沒有這檔就回傳 None。"""
    if "查無此資料" in page:
        return None
    roc = f"{int(ymd[:4]) - 1911}年{ymd[4:6]}月{ymd[6:]}日"
    if roc not in re.sub(r"\s", "", page):
        raise ValueError(f"集保回傳的不是 {roc}")
    levels, total = {}, None
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S):
        td = [re.sub(r"<[^>]+>|\s|&nbsp;", "", x) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        if len(td) == 5 and td[0].isdigit():
            if "合計" in td[1]:
                total = int(td[3].replace(",", ""))
            elif int(td[0]) <= 15 and re.match(r"[\d,]+", td[1]):
                levels[int(td[0])] = int(td[3].replace(",", ""))
    if total is None or 15 not in levels:
        raise ValueError("集保查詢結果格式改了")
    return big({**levels, 17: total})


def fill_holders(order, until, errors):
    """先補題材股，再補成交金額大的。"""
    try:
        web = Tdcc()
    except Exception as e:
        errors["集保歷史"] = f"{type(e).__name__}: {e}"[:200]
        return
    weeks, book, bad, n = web.dates[1:WEEKS], {}, 0, 0
    for w in weeks:
        f = HOLD / f"{u.iso(w)}.json"
        book[w] = json.loads(f.read_text())["rows"] if f.exists() else {}
    dirty = set()

    def flush():
        for w in dirty:
            if book[w]:
                u.save(HOLD / f"{u.iso(w)}.json", {"date": u.iso(w), "rows": book[w]})
        dirty.clear()
    for code in order:
        for w in weeks:
            if code in book[w]:
                continue
            if time.time() > until or bad >= 5:
                flush()
                print(f"集保歷史補了 {n} 筆，停在 {code}")
                return
            try:
                v = web.week(code, w)
                bad, n = 0, n + 1
                dirty.add(w)
                book[w][code] = v or 0  # 0 是查過但沒有
                if not v:
                    break  # 更早也不會有
            except Exception as e:
                bad += 1
                errors["集保歷史"] = f"{code} {w} {type(e).__name__}: {e}"[:200]
                web.page = ""
                time.sleep(5)
            time.sleep(1.2)
        flush()
    print(f"集保歷史補了 {n} 筆，全部補完")


# ── 計算 ──────────────────────────────────────────────

def costs(nets, prices, grow=None):
    """每一期的 [估計成本, 這一波累積張數]。見檔案開頭的說明。grow：這一期股數變成幾倍（配股、分割），原本的張數跟著乘。"""
    pos, avg, out = 0.0, None, []
    for i, (n, p) in enumerate(zip(nets, prices)):
        pos *= grow[i] if grow else 1
        if n and p:
            if n > 0:
                avg = (pos * avg + n * p) / (pos + n) if pos else p
                pos += n
            else:
                pos += n
                if pos <= 1e-6:
                    pos, avg = 0.0, None
        out.append((avg, pos))
    return out


def streak(nets):
    """連續買幾天是正的，連續賣幾天是負的"""
    s = 0
    for n in reversed(nets):
        if not n or (s and (n > 0) != (s > 0)):
            break
        s += 1 if n > 0 else -1
    return s


def r2(v):
    return None if v is None else round(v, 2)


def tidy(v):
    v = round(v, 1)
    return int(v) if v == int(v) else v


def start_of(code, closes):
    """分割、減資之後才開始算"""
    return len(closes) - len(u.unbroken(code, closes))


def load(folder, keep):
    return [json.loads(f.read_text()) for f in sorted(folder.glob("*.json"))[-keep:]]


def build(days, weeks, factors=None):
    """回傳 (摘要, {代號: 明細})。factors 是 update.py 存的除權息調整比例。"""
    dates, wdates = [d["date"] for d in days], [w["date"] for w in weeks]
    tw, detail = {}, {}
    for code in days[-1]["rows"] if days else {}:
        got = [(i, d["rows"][code]) for i, d in enumerate(days) if code in d["rows"]]
        ex = (factors or {}).get(code, {})
        # 除權息之前的價格換算到現在的基準，股價和成本才能比。分割、減資會改變張數，只從那天之後算。
        scale = [x for _, x in u.restore([(dates[i], 1.0) for i, _ in got], ex)]
        got = [(i, [r[0] * x, r[1] * x, *r[2:]]) for (i, r), x in zip(got, scale)]
        cut = max((d for d, x in ex.items() if (x < .8 or x > 1.25) and d <= dates[got[-1][0]]), default="")
        k = max(start_of(code, [r[0] for _, r in got]), sum(dates[i] < cut for i, _ in got))
        got = got[k:]
        every = {i: d["rows"][code] for i, d in enumerate(days) if code in d["rows"]}
        at, rows = [i for i, _ in got], [r for _, r in got]
        shares = next((w["rows"][code][2] for w in reversed(weeks) if w["rows"].get(code)), None)
        part = lambda v: None if not shares else round(v / shares * 100, 2)
        price = [r[1] for r in rows]
        one, tail = {}, slice(-SHOW, None)
        line = {"d0": dates[at[tail][0]], "c": [round(r[0], 2) for r in rows][tail]}
        for key, j in (("f", 3), ("t", 4)):
            nets = [r[j] or 0 for r in rows]
            c = costs(nets, price)
            # 最近幾天的買賣超照交易日算，沒有成交的日子當成 0；分割或減資之前的張數換算到現在
            big = [(d, x) for d, x in ex.items() if x < .8 or x > 1.25]
            real = lambda i: (every[i][j] or 0) / math.prod(x for d, x in big if d > dates[i]) if i in every else 0
            s = lambda n: tidy(sum(real(i) for i in range(max(0, len(dates) - n), len(dates))))
            one[key] = [r2(c[-1][0]), tidy(c[-1][1]), part(c[-1][1]), streak(nets), s(1), s(5), s(20), part(s(5)), tidy(sum(nets))]
            line[key], line[key + "c"] = nets[tail], [r2(x[0]) for x in c][tail]
        m = [r[5] for r in rows if r[5] is not None]
        if m:
            one["m"] = [m[-1], m[-1] - m[-6] if len(m) > 5 else None, m[-1] - m[-21] if len(m) > 20 else None]
        b = holders(code, rows, [dates[i] for i in at], weeks)
        if b:
            one["b"], line["b"] = b
            wk, j, line["bc"] = line["b"], 0, []
            for d in [dates[i] for i in at][tail]:  # 每一天套用當時最新一週的估計
                while j < len(wk) and wk[j][0] <= d:
                    j += 1
                line["bc"].append(wk[j - 1][2] if j else None)
        tw[code], detail[code] = one, line
    return {"date": dates[-1] if dates else None, "from": dates[0] if dates else None, "n": len(dates),
            "week": wdates[-1] if wdates else None, "tw": tw}, detail


def holders(code, rows, dates, weeks):
    """大戶：股價 50 元以上看 400 張，以下看 1000 張。只用從最新一週往回、中間沒有缺的那一段。"""
    i, seq = 0 if rows[-1][0] >= 50 else 1, []
    for w in reversed(weeks):
        v = w["rows"].get(code)
        if not v or w["date"] < dates[0]:  # 太早的週沒有價格可以配
            break
        seq.insert(0, (w["date"], v[i], v[2]))
    if not seq:
        return None
    nets, price, grow = [], [], []
    for (d0, a, all0), (d1, b, all1) in zip(seq, seq[1:]):
        day = [r for r, d in zip(rows, dates) if d0 < d <= d1]
        vol = sum(r[2] for r in day)
        # 總張數變多（配股、增資）時，大戶的張數跟著變多不算買進，只看持股比例有沒有增加
        grow.append(all1 / all0)
        nets.append(b - a * all1 / all0)
        price.append(sum(r[1] * r[2] for r in day) / vol if vol else None)
    c = costs(nets, price, grow)
    pct = [round(h / t * 100, 2) for _, h, t in seq]
    cost, pos = c[-1] if c else (None, 0)
    ago = lambda n: round(pct[-1] - pct[-1 - n], 2) if len(pct) > n else None
    return ([400 if i == 0 else 1000, pct[-1], ago(1), ago(4), r2(cost), tidy(pos), round(pos / seq[-1][2] * 100, 2), len(seq), streak(nets)],
            [[d, p, r2(x)] for (d, _, _), p, x in zip(seq, pct, [None] + [x[0] for x in c])])


def shard(code):
    return code[2:4]


def main():
    until, errors = time.time() + 60 * float(os.environ.get("MINUTES", 6)), {}
    today = u.taipei()
    try:
        rows = u.finmind("TaiwanStockPrice", "0050", START)
        days = sorted({x["date"] for x in rows if x["close"] > 0 and x["date"] >= START})
    except Exception as e:
        errors["交易日"] = f"{type(e).__name__}: {e}"[:200]
        days = sorted(f.stem for f in u.DAILY.glob("*.json"))
    try:
        holders_now()
    except Exception as e:
        errors["集保"] = f"{type(e).__name__}: {e}"[:200]
    last = load(RAW, 1)
    busy = sorted(last[0]["rows"], key=lambda c: -last[0]["rows"][c][1] * last[0]["rows"][c][2]) if last else []
    themes = [c for c in u.listed("watchlist.txt")]
    order = themes + [c for c in busy if c not in themes and len(c) == 4 and not c.startswith("00")]
    jobs = [threading.Thread(target=fill_days, args=(mk, days, until, errors)) for mk in ("上市", "上櫃")]
    jobs.append(threading.Thread(target=fill_holders, args=(order, until, errors)))
    [j.start() for j in jobs]
    [j.join() for j in jobs]
    for f in sorted(RAW.glob("*.json"))[:-KEEP]:
        f.unlink()
    for f in sorted(HOLD.glob("*.json"))[:-53]:
        f.unlink()

    # 只用兩個市場都有的日子，而且中間不能有缺，不然連買和成本會算錯
    raw = load(RAW, KEEP)
    have = {d["date"]: d for d in raw if len(d["ok"]) == 2}
    use = []
    for d in reversed([x for x in days if x <= max(have, default="")]):
        if d not in have:
            break
        use.insert(0, have[d])
    if not use:
        sys.exit(f"沒有完整的籌碼資料 {errors}")
    ex = u.DATA / "exright.json"
    whole, detail = build(use, load(HOLD, 53), json.loads(ex.read_text()) if ex.exists() else {})
    whole["errors"], whole["updated"] = errors, dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    u.save(OUT / "chips.json", whole)
    parts = {}
    for c, v in detail.items():
        parts.setdefault(shard(c), {})[c] = v
    for k, v in parts.items():
        u.save(OUT / "c" / f"{k}.json", v)
    done = sum(1 for v in whole["tw"].values() if v.get("b") and v["b"][7] > 4)
    print(f"籌碼 {whole['from']} 到 {whole['date']}，{whole['n']} 天，{len(whole['tw'])} 檔；大戶有歷史的 {done} 檔；問題 {errors or '無'}")


if __name__ == "__main__":
    main()
