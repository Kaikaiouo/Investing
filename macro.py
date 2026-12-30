"""大盤位階、和國外比、匯率利率油價、消息有沒有反應。每天收盤後算一次。

輸出
  data/macro.json       今日頁用的結果
  data/env.json         大盤、台幣、VIX、費半、標普的歷史，回測用
  data/macro-hist.json  原始歷史，每天接著往後加
  data/calendar.ics     重要的日子，手機可以訂閱

時間對齊：台股當天收盤時，美股當天還沒開盤，所以和美股有關的一律用「前一天以前」的收盤。
只算得出「現在在哪裡」和「以前這種時候後來怎樣」，不猜漲跌。
"""
import bisect
import datetime as dt
import io
import json
import math
import pathlib
import re
import sys
import time
import urllib.request
import zipfile
import zoneinfo

import numpy as np

import news
import update as u

HIST, ENV, OUT, VALUE, HAPPEN, HEADS, ICS = (u.DATA / f for f in ("macro-hist.json", "env.json", "macro.json", "valuation.json", "happen.json", "heads.json", "calendar.ics"))
US = {"sx": "^SOX", "nq": "^IXIC", "sp": "^GSPC", "vx": "^VIX", "kr": "EWY", "jp": "EWJ", "cn": "MCHI", "eu": "VGK", "dx": "UUP"}
FUND = {"kr", "jp", "cn", "eu", "dx"}  # 用美國掛牌的 ETF 代表，還原配息。dx 是美元對主要貨幣
PEER = ["sx", "kr", "jp", "sp"]   # 和台股最像的組合：費半、韓國、日本、標普
WIN = 156                          # 權重用過去三年的週資料
day_no = lambda s: int(str(s)[:10].replace("-", ""))
iso = lambda n: f"{n // 10000}-{n // 100 % 100:02}-{n % 100:02}"


# ── 資料 ──────────────────────────────────────────────

def join(old, new, chain=False):
    """接在歷史後面。chain：新抓的價格重新還原過配息，要先對齊重疊的那一天。"""
    new = {d: v for d, v in new if v is not None and v == v}
    if not old:
        return sorted([d, v] for d, v in new.items())
    if not chain:
        return sorted([d, v] for d, v in {**dict(map(tuple, old)), **new}.items())
    d0, v0 = old[-1]
    if d0 not in new:
        raise ValueError(f"新舊資料沒有重疊（{d0}），不能接")
    return old + [[d, round(v * v0 / new[d0], 4)] for d, v in sorted(new.items()) if d > d0]


def fetch(h, today, errors):
    """每個來源各自更新，壞一個不影響其他的"""
    a = (today - dt.timedelta(days=45)).isoformat()

    def put(k, fn, chain=False):
        try:
            got = fn()
            if not got:
                raise ValueError("沒有資料")
            h[k] = join(h.get(k), got, chain)
        except Exception as e:
            errors[k] = f"{type(e).__name__}: {e}"[:150]
        time.sleep(1)
    ok = lambda v: v if v and v > 0 else None
    put("ix", lambda: [(day_no(r["date"]), ok(r["close"])) for r in u.finmind("TaiwanStockPrice", "TAIEX", a)])
    put("otc", lambda: [(day_no(r["date"]), ok(r["close"])) for r in u.finmind("TaiwanStockPrice", "TPEx", a)])
    put("tr", lambda: [(day_no(r["date"]), ok(r["price"])) for r in u.finmind("TaiwanStockTotalReturnIndex", "TAIEX", a)])
    put("fx", lambda: [(day_no(r["date"]), round((r["spot_buy"] + r["spot_sell"]) / 2, 4)) for r in u.finmind("TaiwanExchangeRate", "USD", a) if r["spot_buy"] > 0])
    for k, c in US.items():
        put(k, lambda: [(day_no(r["date"]), ok(r["Adj_Close" if k in FUND else "Close"])) for r in u.finmind("USStockPrice", c, a if h.get(k) else "2007-03-01")], k in FUND)
    for k, c in (("y2", "United States 2-Year"), ("y10", "United States 10-Year")):
        put(k, lambda: [(day_no(r["date"]), ok(r["value"])) for r in u.finmind("GovernmentBondsYield", c, a)])
    put("oil", lambda: [(day_no(r["date"]), ok(r["price"])) for r in u.finmind("CrudeOilPrices", "WTI", a)])
    put("fed", lambda: [(day_no(r["date"]), ok(r["interest_rate"])) for r in u.finmind("InterestRate", "FED", "2026-01-01")])

    def flows(name):
        return lambda: [(day_no(r["date"]), round((r["buy"] - r["sell"]) / 1e8, 1)) for r in u.finmind("TaiwanStockTotalInstitutionalInvestors", None, a) if r["name"] == name]
    put("f", flows("Foreign_Investor"))
    put("t", flows("Investment_Trust"))
    put("mg", lambda: [(day_no(r["date"]), round(r["TodayBalance"] / 1e8, 1)) for r in u.finmind("TaiwanStockTotalMarginPurchaseShortSale", None, a) if r["name"] == "MarginPurchaseMoney"])

    held = []  # 台指期未平倉，2026-12-24 和期交所公布的核對過，一致

    def futures(name):
        if not held:
            held.extend(u.finmind("TaiwanFuturesInstitutionalInvestors", "TX", a))
        return [(day_no(r["date"]), r["long_open_interest_balance_volume"] - r["short_open_interest_balance_volume"]) for r in held if r["institutional_investors"] == name]
    put("oi", lambda: futures("外資"))
    put("oit", lambda: futures("投信"))


def valuation(v, today, errors):
    """證交所每月公布的大盤本益比、殖利率、股價淨值比。上個月的還沒有才去拿。"""
    last = today.replace(day=1) - dt.timedelta(days=1)
    k = f"{last:%Y%m}"
    if k in v:
        return v
    try:
        import xlrd
        req = urllib.request.Request(f"https://www.twse.com.tw/staticFiles/inspection/inspection/04/001/{k}_C04001.zip", headers={"User-Agent": "invest-daily-update"})
        z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=60).read()))
        s = xlrd.open_workbook(file_contents=z.read(z.namelist()[0])).sheets()[0]
        for r in range(s.nrows):
            x = [str(c).strip() for c in s.row_values(r) if str(c).strip()]
            if x and re.sub(r"\s", "", x[0]) == "大盤":
                v[k] = [float(c.replace(",", "")) for c in x[1:4]]
        if k not in v:
            raise ValueError("月報裡找不到大盤")
    except Exception as e:
        if today.day > 12:  # 月初還沒出來是正常的
            errors["大盤估值"] = f"{type(e).__name__}: {e}"[:150]
    return v


FEEDS = (("中央社", "https://feeds.feedburner.com/rsscna/finance"), ("台灣央行", "https://www.cbc.gov.tw/tw/rss-302-1.xml"), ("聯準會", "https://www.federalreserve.gov/feeds/press_monetary.xml"))
WANT = re.compile("升息|降息|利率|央行|理監事|聯準會|關稅|管制|貿易|通膨|物價|CPI|就業|國安基金|金管會|台股|美股|費半|輝達|台積電|匯率|匯市|新台幣|油價|原油|停火|制裁|外資|融資|FOMC|federal funds|monetary policy", re.I)
SKIP = re.compile("樂透|今彩|威力彩|頭獎|紀念|人事|標售|開標|餘額統計|定期存單|discount rate meetings", re.I)


def headlines(text, source):
    """RSS 裡和大盤有關的標題：[[台灣時間, 標題, 連結, 來源], ...]，只留標題和連結"""
    import email.utils
    import html
    out = []
    for x in re.findall(r"<item.*?</item>", text, re.S):
        g = lambda t: html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", (re.search(rf"<{t}[^>]*>(.*?)</{t}>", x, re.S) or ["", ""])[1])).strip()
        title, link = re.sub(r"\s+", " ", g("title")), g("link")
        if WANT.search(title) and not SKIP.search(title) and link.startswith("http"):
            t = email.utils.parsedate_to_datetime(g("pubDate")).astimezone(dt.timezone(dt.timedelta(hours=8)))
            out.append([f"{t:%Y-%m-%d %H:%M}", title[:80], link, source])
    return out


def heads(arch, today, errors):
    """每一天的標題，{日期: [[時間, 標題, 連結, 來源], ...]}。一天最多 12 則，留 120 天。某一家抓不到，就只有另外幾家的。"""
    got = {x[2]: x for day in (arch or {}).values() for x in day}
    for name, url in FEEDS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "invest-daily-update"})
            got.update({x[2]: x for x in headlines(urllib.request.urlopen(req, timeout=40).read().decode("utf8", "replace"), name)})
        except Exception as e:
            errors["標題 " + name] = f"{type(e).__name__}: {e}"[:150]
    out, first = {}, (today - dt.timedelta(days=120)).isoformat()
    for x in sorted(got.values()):
        if x[0] >= first:
            out.setdefault(x[0][:10], []).append(x)
    return {d: rows[-12:] for d, rows in out.items()}


# ── 計算 ──────────────────────────────────────────────

def stats(s):
    """現在、1 天、20 天、60 天、250 天漲跌%、離一年高點%、在一年高低之間的位置%、比年線%"""
    v = np.array([x[1] for x in s], float)
    y = v[-250:]
    ch = lambda n: round(float(v[-1] / v[-1 - n] - 1) * 100, 1) if len(v) > n else None
    return {"d": iso(s[-1][0]), "v": round(float(v[-1]), 2), "d1": ch(1), "m1": ch(20), "m3": ch(60), "y1": ch(250),
            "hi": round(float(v[-1] / y.max() - 1) * 100, 1), "pos": round(float((v[-1] - y.min()) / (y.max() - y.min())) * 100),
            "ma": round(float(v[-1] / v[-240:].mean() - 1) * 100, 1), "mapos": round(float((v[-240:].mean() - y.min()) / (y.max() - y.min())) * 100)}


def before(days, s):
    """每個台股交易日，當天開盤前最後一個數字（嚴格早於當天）"""
    d, v = [x[0] for x in s], [x[1] for x in s]
    return np.array([v[i - 1] if (i := bisect.bisect_left(d, n)) else np.nan for n in days], float)


def asof(days, s):
    """每個台股交易日，當天或以前最後一個數字"""
    d, v = [x[0] for x in s], [x[1] for x in s]
    return np.array([v[i - 1] if (i := bisect.bisect_right(d, n)) else np.nan for n in days], float)


def weeks(days):
    """每一天屬於第幾週；回傳 (週次, 每週最後一天)"""
    key = [dt.date.fromisoformat(iso(d)).isocalendar()[:2] for d in days]
    no, last = [], []
    for i, k in enumerate(key):
        if not i or k != key[i - 1]:
            last.append(days[i])
        last[-1] = days[i]
        no.append(len(last) - 1)
    return np.array(no), last


def weekly(days, cols):
    """每天的對數變動加成每週。有缺的週不要。cols: {名稱: 每天的數值, ...}，利率用差，其他用對數報酬"""
    no, last = weeks(days)
    out = {}
    for k, v in cols.items():
        r = np.diff(v if k in ("y2", "y10") else np.log(v), prepend=np.nan)
        r[0] = 0 if v[0] == v[0] else np.nan
        out[k] = np.bincount(no, np.nan_to_num(r)) * np.where(np.bincount(no, np.isnan(r)) > 0, np.nan, 1)
    good = ~np.any([np.isnan(x) for x in out.values()], axis=0)
    return {k: x[good] for k, x in out.items()}, [d for d, g in zip(last, good) if g]


def lag(W):
    """台股每週比「最像的組合」多漲或少漲多少。權重只用那之前三年的資料，不偷看未來。"""
    X, y = np.column_stack([W[k] for k in PEER]), W["ix"]
    e, b = np.full(len(y), np.nan), None
    for i in range(WIN, len(y)):
        b = np.linalg.lstsq(np.c_[np.ones(WIN), X[i - WIN:i]], y[i - WIN:i], rcond=None)[0][1:]
        e[i] = y[i] - X[i] @ b
    return e, b


def spread(e, L):
    """最近 L 週合計差多少，和相當於幾個標準差"""
    out = np.full((len(e), 2), np.nan)
    for i in range(WIN + 52, len(e)):
        a = e[max(WIN, i - 155):i + 1]
        out[i] = e[i - L + 1:i + 1].sum(), e[i - L + 1:i + 1].sum() / (a.std(ddof=1) * math.sqrt(L))
    return out


def episodes(e, y, days, L, cut, H=13):
    """以前落後（或領先）超過 cut 個標準差的每一段。同一段 13 週內不重複算，之後 H 週怎樣。"""
    s, last, rows = spread(e, L), -99, []
    for i in range(len(e)):
        if s[i, 1] == s[i, 1] and (s[i, 1] <= cut if cut < 0 else s[i, 1] >= cut) and i - last > 13:
            last = i
            if i + H < len(e):
                rows.append([iso(days[i]), *(round(float(x) * 100, 1) for x in (s[i, 0], e[i + 1:i + 1 + H].sum(), y[i + 1:i + 1 + H].sum()))])
    side = -1 if cut < 0 else 1  # 落後要往上補才算
    half = int(sum(r[2] * -side >= abs(r[1]) / 2 for r in rows))
    return {"n": len(rows), "half": half, "back": int(sum(r[2] * -side > 0 for r in rows)), "rows": rows}


BUCKET = (0, .8, 1.2, 1.6, 2.2, 99)


def shake(s):
    """波動是平常的幾倍，以及以前這種時候隔天、20 天後怎樣"""
    d, v = [x[0] for x in s], np.array([x[1] for x in s], float)
    r = np.r_[np.nan, v[1:] / v[:-1] - 1]
    vol = np.array([r[i - 19:i + 1].std(ddof=1) if i >= 20 else np.nan for i in range(len(v))]) * math.sqrt(250) * 100
    usual = np.array([np.median(vol[max(20, i - 749):i + 1]) if i >= 270 else np.nan for i in range(len(v))])
    x, n = vol / usual, len(v)
    nxt = np.r_[r[1:], np.nan] * 100
    f20 = np.array([(v[i + 20] / v[i] - 1) * 100 if i + 20 < n else np.nan for i in range(n)])

    def row(m):
        a, b = nxt[m & ~np.isnan(nxt)], f20[m & ~np.isnan(f20)]
        return {"n": int(len(a)), "dn": round(float((a <= -3).mean() * 100), 1), "up": round(float((a >= 3).mean() * 100), 1), "w20": round(float((b > 0).mean() * 100)), "a20": round(float(b.mean()), 1), "bad": round(float(np.percentile(b, 5)), 1)}
    ok = ~np.isnan(x)
    rows = [{"a": a, "b": b, **row(ok & (x > a) & (x <= b))} for a, b in zip(BUCKET, BUCKET[1:])]
    ma = np.array([v[i - 239:i + 1].mean() if i >= 239 else np.nan for i in range(n)])
    return {"v": round(float(vol[-1]), 1), "usual": round(float(usual[-1]), 1), "x": round(float(x[-1]), 2), "from": iso(d[int(np.argmax(ok))]), "all": row(ok), "rows": rows,
            "above": row(~np.isnan(ma) & (v > ma)), "below": row(~np.isnan(ma) & (v <= ma)), "over": bool(v[-1] > ma[-1])}


def path(s, show=250):
    """走勢圖用的：最近一年的收盤價和年線，還有在年線同一邊待了幾天"""
    v = [x[1] for x in s]
    ma = [None if i < 239 else sum(v[i - 239:i + 1]) / 240 for i in range(len(v))]
    side, n = v[-1] > ma[-1], 0
    while n < len(v) and ma[-1 - n] is not None and (v[-1 - n] > ma[-1 - n]) == side:
        n += 1
    return {"d": [x[0] for x in s[-show:]], "c": [round(x, 1) for x in v[-show:]], "m": [None if x is None else round(x, 1) for x in ma[-show:]], "stay": n}


def rank(v, x, n=None):
    """x 比過去多少 % 的月份高"""
    a = np.array(v[-n:] if n else v)
    return round(float((a < x).mean() * 100))


def react(ev, ix, more):
    """一則消息前後台股怎麼走。ev: {tw: 台股第一個能反應的日子, side: 1 利多 -1 利空, w: 反應看幾天，預設 1}

    前 20 天就往那個方向走超過一個標準差，算「提早反應」；反應那天超過 1.5 個標準差，算「當天反應」；都沒有就是「看不出反應」。
    之後再看有沒有繼續走，或是走回來。標準差用消息之前 250 天的，和消息無關。
    """
    d, v = [x[0] for x in ix], np.array([x[1] for x in ix], float)
    k = bisect.bisect_left(d, day_no(ev["tw"]))
    if k >= len(d) or k < 260:
        return None
    r = v[1:] / v[:-1] - 1
    w = ev.get("w", 1)
    z = min(k + w - 1, len(v) - 1)  # 反應的最後一天
    sd = r[k - 251:k - 1].std(ddof=1)
    b, t, s, n = v[k - 1] / v[k - 21] - 1, v[z] / v[k - 1] - 1, v[-1] / v[z] - 1, len(v) - 1 - z
    side, zb, zt, zs = ev["side"], b / (sd * math.sqrt(20)), t / (sd * math.sqrt(w)), s / (sd * math.sqrt(n)) if n else 0
    first = "early" if side * zb >= 1 else "day" if side * zt >= 1.5 else "none"
    then = "new" if n < 3 else "go" if side * zs >= 1 else "back" if side * zs <= -1 else "flat"
    pc = lambda x: round(float(x) * 100, 1)
    out = {"b": pc(b), "t": pc(t), "s": pc(s), "n": n, "sd": pc(sd), "first": first, "then": then}
    for name, (s2, own) in more.items():  # 其他市場：own 為真代表用那個市場自己的日期
        dd, vv = [x[0] for x in s2], [x[1] for x in s2]
        j = bisect.bisect_left(dd, day_no(ev["us"] if own and ev.get("us") else ev["tw"]))
        if 21 <= j < len(dd):
            f = (lambda p, q: round(float(q - p) * 100)) if name == "y2" else (lambda p, q: round((q / p - 1) * 100, 1))
            m = min(j + (w - 1 if not own else 0), len(vv) - 1)
            out[name] = [f(vv[j - 21], vv[j - 1]), f(vv[j - 1], vv[m]), f(vv[m], vv[-1])]
    return out


WHEN = {"fed": ("America/New_York", 14, 0), "min": ("America/New_York", 14, 0), "cpi": ("America/New_York", 8, 30), "job": ("America/New_York", 8, 30), "ecb": ("Europe/Berlin", 14, 15), "tsm": ("Asia/Taipei", 14, 0)}  # 公布的當地時間。日本和台灣央行沒有固定幾點


def moment(c):
    """什麼時候公布（世界標準時間）。沒有固定幾點的是 None"""
    if c["k"] not in WHEN:
        return None
    zone, h, n = WHEN[c["k"]]
    return dt.datetime(*map(int, c["d"].split("-")), h, n, tzinfo=zoneinfo.ZoneInfo(zone)).astimezone(dt.timezone.utc)


def local(c):
    """同一件事，日期換成台灣的，說明前面加上台灣時間幾點"""
    at = moment(c)
    if not at:
        return c
    at = at.astimezone(zoneinfo.ZoneInfo("Asia/Taipei"))
    part = "凌晨" if at.hour < 6 else "早上" if at.hour < 12 else "下午" if at.hour < 18 else "晚上"
    clock = f"{part} {(at.hour - 1) % 12 + 1}" + (f":{at.minute:02} " if at.minute else " 點")
    return {**c, "d": at.date().isoformat(), "s": "，".join(x for x in (clock + ("開始" if c["k"] == "tsm" else "公布"), c.get("s")) if x)}


def enter(ix, tr, hold=250, step=21):
    """手上一筆錢，用不同方法買進大盤，一年後怎樣。分大盤在年線上面和下面。
    用加權報酬指數（含股利）。看到今天收盤，明天才買；還沒買進去的留現金，不算利息。
    每一列 [做法, 平均, 一年後賠錢的機會, 途中賠過一成以上的機會, 一年都沒買到的機會, 比一次買好的機會, 途中最慘]"""
    t = dict(map(tuple, tr))
    both = [(d, p, t[d]) for d, p in ix if d in t]
    d, p, v = [x[0] for x in both], np.array([x[1] for x in both], float), np.array([x[2] for x in both], float)
    s = np.cumsum(np.r_[0, p])
    ma = np.r_[np.full(239, np.nan), (s[240:] - s[:-240]) / 240]
    parts = lambda k: [(1 + j * step, 1 / k) for j in range(k)]
    first = lambda hit: [(int(np.argmax(hit)) + 2 if hit.any() else None, 1)]  # 符合的隔天才買
    ways = {"one": lambda i: parts(1), "m3": lambda i: parts(3), "m6": lambda i: parts(6), "m12": lambda i: parts(12),
            "line": lambda i: first(p[i + 1:i + hold] > ma[i + 1:i + hold]), "dip": lambda i: first(p[i + 1:i + hold] <= p[i] * .9)}
    out = {"from": iso(d[239]), "to": iso(d[-1])}
    for key, state in (("up", p >= ma), ("dn", p < ma)):
        days = [i for i in range(239, len(d) - hold) if state[i]]
        seg, last = 0, -hold * 9
        for i in days:
            if i - last > hold:
                seg, last = seg + 1, i
        rows, base = [], None
        for name, way in ways.items():
            if not days or key == "up" and name == "line":
                continue
            end, low, none = [], [], 0
            for i in days:
                w = np.zeros(hold)
                for k, q in way(i):
                    none += k is None
                    w += q * (np.ones(hold) if k is None else np.r_[np.ones(k - 1), v[i + k:i + hold + 1] / v[i + k]])
                end.append(w[-1])
                low.append(w.min())
            end, low = np.array(end), np.array(low)
            base = end if base is None else base
            rows.append([name, *(round(float(x), 3) for x in (end.mean() - 1, (end < 1).mean(), (low < .9).mean(), none / len(days), (end > base + 1e-12).mean(), low.min() - 1))])
        out[key] = {"n": len(days), "seg": seg, "rows": rows}
    return out


TOPIC = {"fed": "聯準會|FOMC|升息|降息|利率", "cpi": "物價|CPI|通膨", "job": "就業|非農|失業", "ecb": "歐洲央行", "boj": "日本央行|日銀", "cbc": "央行|理監事", "tsm": "台積電"}
MARKET = "台股|美股|費半|關稅|管制|台積電|輝達|聯準會|升息|國安基金|外資"


def titles(arch, days, want, n=3):
    """某幾天的標題裡，提到 want 的，最多 n 則"""
    return [x for d in days for x in (arch or {}).get(d, []) if re.search(want, x[1])][:n]


def hot(days, d, happen):
    """突然很多媒體在報的事：一天十則以上、四家以上，而且是前三天的兩倍以上。同一個話題七天內只列一次，人工整理過的不重複。
    days: news.py 每天記的 {日期: {話題: [幾則, 幾家, 開始的時間, 標題]}}；d: 台股交易日"""
    out, last, known = [], {}, dict(news.TOPICS)
    for i, day in enumerate(sorted(days)):
        for n, (c, m, start, rows) in days[day].items():
            before = [days[x].get(n, [0])[0] for x in sorted(days)[max(0, i - 3):i]]
            if c < 10 or m < 4 or not before or c < 2 * max(before) or (dt.date.fromisoformat(day) - last.get(n, dt.date.min)).days <= 7:
                continue
            last[n] = dt.date.fromisoformat(day)
            k = (bisect.bisect_left if start[11:] < "13:30" else bisect.bisect_right)(d, day_no(day))  # 台股收盤後才發生的，下一個交易日才反應
            word = known.get(n) or re.compile(re.escape(n))
            if k < len(d) and not any(abs(bisect.bisect_left(d, day_no(e["tw"])) - k) <= 3 and word.search(e["t"] + e["s"]) for e in happen.get("events", [])):
                out.append((k, day, n, c, m, rows))
    return out


def auto(h, happen, arch, today, seen=None):
    """不用人整理的三種：大漲大跌的日子、固定會公布而且日期已經過了的事，還有突然很多媒體在報的事。附近已經有人工整理過的就不重複"""
    ix = h["ix"]
    d, v = [x[0] for x in ix], np.array([x[1] for x in ix], float)
    r, at = v[1:] / v[:-1] - 1, lambda day: bisect.bisect_left(d, day_no(day))
    done, out = [at(e["tw"]) for e in happen.get("events", [])], []
    word = lambda x: f"{'漲' if x > 0 else '跌'} {abs(x):.1f}%"
    since = (today - dt.timedelta(days=60)).isoformat()
    for c in happen.get("calendar", []):
        if not since <= c["d"] < today.isoformat() or c.get("k") not in TOPIC:
            continue
        k = at(c["d"]) if c["k"] == "boj" else bisect.bisect_right(d, day_no(c["d"]))  # 日本央行中午公布，當天就反應；其他的隔天才反應
        if k >= len(d) or any(abs(k - j) <= 1 for j in done):
            continue
        near = [(dt.date.fromisoformat(c["d"]) + dt.timedelta(days=i)).isoformat() for i in (0, 1)]
        text = "結果看下面的標題。"
        if c["k"] == "fed":
            old, new = [x[1] for x in h["fed"] if x[0] < day_no(c["d"])], [x[1] for x in h["fed"] if x[0] >= day_no(c["d"])]
            if old and new:
                gap = new[-1] - old[-1]
                text = f"{'維持在' if abs(gap) < .01 else '升到' if gap > 0 else '降到'} {new[-1] - .25:.2f}% 到 {new[-1]:.2f}%。"
        done.append(k)
        out.append({"d": c["d"], "tw": iso(d[k]), "us": c["d"], "side": 1 if v[k] >= v[k - 1] else -1, "auto": "due", "t": c["t"], "s": text, "h": titles(arch, near, TOPIC[c["k"]]), "src": [["官方", c["src"]]] if c.get("src") else []})
    for k, day, n, c, m, rows in hot(seen or {}, d, happen):
        out.append({"d": day, "tw": iso(d[k]), "us": day, "side": 1 if v[k] >= v[k - 1] else -1, "auto": "hot", "t": max(rows, key=lambda x: x[4])[1], "s": f"「{n}」這個話題，一天內 {m} 家媒體報了 {c} 則。同一天可能還有別的事。", "h": [x[:4] for x in rows], "src": []})
    us = [x[0] for x in h["sp"]]
    for k in range(max(260, len(d) - 40), len(d)):
        if abs(r[k - 1]) < 2.5 * r[k - 251:k - 1].std(ddof=1) or any(abs(k - j) <= 1 for j in done):
            continue
        j = bisect.bisect_left(us, d[k]) - 1  # 前一晚的美股
        sp, sx = (h["sp"][j][1] / h["sp"][j - 1][1] - 1) * 100, next(((b[1] / a[1] - 1) * 100 for a, b in zip(h["sx"], h["sx"][1:]) if b[0] == us[j]), None)
        big = max(abs(sp) / 1, abs(sx or 0) / 2) >= 1.2 and (sp + (sx or 0)) * r[k - 1] > 0
        text = f"美股前一次收盤，標普 500 {word(sp)}" + (f"、費半{word(sx)}" if sx is not None else "") + ("，多半是跟著美股走。" if big else "，方向或幅度對不上，比較像台股自己的原因。")
        days = [(dt.date.fromisoformat(iso(d[k])) + dt.timedelta(days=i)).isoformat() for i in (0, -1)]
        out.append({"d": iso(d[k]), "tw": iso(d[k]), "us": iso(us[j]), "side": 1 if r[k - 1] > 0 else -1, "auto": "move", "t": f"台股大{word(r[k - 1] * 100)}", "s": text, "h": titles(arch, days, MARKET), "src": []})
    return out


def build(h, val, happen, today, arch=None, seen=None):
    ix = h["ix"]
    days = [x[0] for x in ix]
    usd = [[d, x[1] / f] for (d, _), x, f in zip(h["tr"], h["tr"], asof([x[0] for x in h["tr"]], h["fx"])) if f == f]
    mk = [{"k": "ix", "n": "台股加權", **stats(ix)}, {"k": "otc", "n": "櫃買", **stats(h["otc"])}, {"k": "usd", "n": "台股換成美元", **stats(usd)}]
    mk += [{"k": k, "n": n, **stats(h[k])} for k, n in (("sx", "費半"), ("nq", "那斯達克"), ("sp", "標普 500"), ("kr", "韓國"), ("jp", "日本"), ("cn", "中國"), ("eu", "歐洲")) if h.get(k)]

    a = max(bisect.bisect_left(days, h[k][0][0]) for k in PEER) + 1
    cols = {"ix": np.array([x[1] for x in ix], float)[a:], **{k: before(days[a:], h[k]) for k in PEER}}
    W, last = weekly(days[a:], cols)
    e, b = lag(W)
    gap = {str(L): [round(float(x) * 100, 1), round(float(z), 1)] for L in (4, 13, 26, 52) for x, z in [spread(e, L)[-1]]}
    lagging = {**{k: v for k, v in episodes(e, W["ix"], last, 4, -1.5).items()}, "from": iso(last[WIN + 52])}
    leading = episodes(e, W["ix"], last, 4, 1.5)

    # 什麼和台股一起動：最近三年每週的相關程度
    cols = {"ix": np.array([x[1] for x in ix], float), "fx": asof(days, h["fx"]), **{k: before(days, h[k]) for k in ("sx", "nq", "sp", "vx", "kr", "jp", "y2", "y10", "oil", "dx") if h.get(k)}}
    W3, _ = weekly(days[-800:], {k: v[-800:] for k, v in cols.items()})
    corr = {k: round(float(np.corrcoef(W3["ix"][-WIN:], v[-WIN:])[0, 1]), 2) for k, v in W3.items() if k != "ix"}
    now = {}
    for k in [k for k in ("fx", "dx", "sx", "vx", "y2", "y10", "oil") if len(h.get(k) or []) > 20]:
        s = [x[1] for x in h[k]]
        diff = k in ("y2", "y10", "vx")  # 利率和 VIX 看差多少點，其他看 %
        ch = lambda n: round((s[-1] - s[-1 - n]) * (100 if k != "vx" else 1), 1) if diff else round((s[-1] / s[-1 - n] - 1) * 100, 2)
        now[k] = {"d": iso(h[k][-1][0]), "v": round(s[-1], 3), "d1": ch(1), "m1": ch(20), "r": corr[k]}

    mo = sorted(val)
    m, base = mo[-1], [x for x in ix if x[0] // 100 <= int(mo[-1])][-1][1]
    k = ix[-1][1] / base
    pe, dy, pb = val[m]
    est = [round(pe * k, 1), round(dy / k, 2), round(pb * k, 2)]
    col = lambda i: [val[x][i] for x in mo]
    value = {"month": m, "from": mo[0], "raw": val[m], "est": est, "pct": [rank(col(i), est[i]) for i in range(3)], "pct10": [rank(col(i), est[i], 120) for i in range(3)],
             "mid": [round(float(np.median(col(i))), 2) for i in range(3)], "lo": [min(col(i)) for i in range(3)], "hi": [max(col(i)[24 if i == 0 else 0:]) for i in range(3)]}

    tail = lambda k, n: round(sum(x[1] for x in h[k][-n:])) if h.get(k) else None
    mg = [x[1] for x in h.get("mg", [])]
    flow = h.get("f") and h.get("t") and {"d": iso(h["f"][-1][0]), "f": [tail("f", n) for n in (1, 5, 20)], "t": [tail("t", n) for n in (1, 5, 20)], "mg": mg and [round(mg[-1]), round((mg[-1] / mg[-min(len(mg), 21)] - 1) * 100, 1)],
            "oi": h.get("oi") and [h["oi"][-1][1], h["oi"][-1][1] - h["oi"][-min(len(h["oi"]), 6)][1], min(len(h["oi"]), 6) - 1], "oit": h.get("oit") and h["oit"][-1][1]}
    fed = h["fed"][-1][1]  # 上限
    rate = {"fed": [round(fed - .25, 2), fed], "y2": h["y2"][-1][1], "more": round((h["y2"][-1][1] - (fed - .125)) / .25, 1)}

    more = {"sx": (h["sx"], True), "sp": (h["sp"], True), "fx": (h["fx"], False), "y2": (h["y2"], True)}
    every = sorted(happen.get("events", []) + auto(h, happen, arch, today, seen), key=lambda e: e["d"], reverse=True)[:14]
    news = [{**ev, "r": react(ev, ix, more)} for ev in every]
    soon = sorted((local(c) for c in happen.get("calendar", [])), key=lambda c: c["d"])  # 美國和歐洲的，換成台灣的日期和時間
    soon = [c for c in soon if c["d"] >= today.isoformat()][:9]
    return {"date": iso(days[-1]), "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "mk": mk,
            "gap": {"w": [round(float(x), 2) for x in b], "g": gap, "lag": lagging, "lead": {k: leading[k] for k in ("n", "half", "back")}},
            "vol": shake(ix), "line": path(ix), "vx": now["vx"], "now": now, "corr": corr, "val": value, "flow": flow, "rate": rate, "news": news, "soon": soon, "enter": enter(ix, h["tr"]), "facts": happen.get("facts", {}), "checked": happen.get("checked")}


def env(h, start=20050101):
    """回測用的歷史，兩個市場各自的日期"""
    ix = [x for x in h["ix"] if x[0] >= start]
    d = [x[0] for x in ix]
    clean = lambda a: [None if v != v else round(float(v), 4) for v in a]
    us = [x[0] for x in h["sp"] if x[0] >= start]
    at = {k: dict(map(tuple, h[k])) for k in ("sx", "vx", "sp")}
    return {"tw": {"d": d, "ix": [x[1] for x in ix], "fx": clean(asof(d, h["fx"]))}, "us": {"d": us, **{k: [at[k].get(n) for n in us] for k in at}}}


# ── 手機行事曆 ────────────────────────────────────────

def settles(off):
    """台指期每個月的結算日：第三個星期三，遇到休市往後延。只算已經公布休市日的年份"""
    out = []
    for y in sorted({d[:4] for d in off}):
        for m in range(1, 13):
            d = dt.date(int(y), m, 15)
            d += dt.timedelta(days=(2 - d.weekday()) % 7)
            while d.isoformat() in off or d.weekday() > 4:
                d += dt.timedelta(days=1)
            out.append((m, d.isoformat()))
    return out


def ics(cal, off, name, stamp, page):
    """做成手機可以訂閱的行事曆，之後有變動會跟著變。時間用世界標準時間寫，手機會換成當地時間。內容沒變，檔案就一個字都不變"""
    items = [(c["d"], c["k"], c["t"], c.get("s", ""), c.get("src", page)) for c in cal]
    items += [(d, "settle", f"台指期 {m} 月結算", "沒平倉的契約當天會用最後 30 分鐘的指數平均現金結清。", page) for m, d in settles(off)]
    safe = lambda t: t.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;").replace("\n", "\\n")
    rows = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Investing//Calendar//ZH", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", f"X-WR-CALNAME:{safe(name)}：重要日子", "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D"]
    for d, k, t, s, src in sorted(items):
        day, at = dt.date.fromisoformat(d), moment({"d": d, "k": k})
        if at:
            when, early = [f"DTSTART:{at:%Y%m%dT%H%M%SZ}", "DURATION:PT30M"], "-PT12H"
        else:
            when, early = [f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{day + dt.timedelta(days=1):%Y%m%d}"], "-PT4H"  # 前一天晚上八點
        rows += ["BEGIN:VEVENT", f"UID:{k}-{d}@investing", f"DTSTAMP:{stamp.replace('-', '')}T000000Z", *when, f"SUMMARY:{safe(t)}", f"DESCRIPTION:{safe(s)}", f"URL:{src}", "TRANSP:TRANSPARENT",
                 "BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{safe(t)}", f"TRIGGER:{early}", "END:VALARM", "END:VEVENT"]
    out = []
    for r in [*rows, "END:VCALENDAR"]:  # 規格：一行最多 75 個位元組，太長的折到下一行，開頭空一格
        line = ""
        for ch in r:
            if len((line + ch).encode()) > 74:
                out.append(line)
                line = " "
            line += ch
        out.append(line)
    return "\r\n".join(out) + "\r\n"


def main():
    today, errors = u.taipei(), {}
    read = lambda p, x: json.loads(p.read_text()) if p.exists() else x
    h, val = read(HIST, {}), read(VALUE, {})
    if not h:
        sys.exit("沒有歷史資料")
    if "--no-fetch" not in sys.argv:
        fetch(h, today, errors)
        val = valuation(val, today, errors)
        u.save(HIST, h)
        u.save(VALUE, val)
    arch = read(HEADS, {})
    if "--no-fetch" not in sys.argv:
        arch = heads(arch, today, errors)
        u.save(HEADS, arch)
    seen = {}
    if "--no-fetch" not in sys.argv:
        try:
            seen = json.loads(urllib.request.urlopen(news.OLD.replace("news.json", "days.json"), timeout=40).read())
        except Exception as e:
            errors["每天的話題"] = f"{type(e).__name__}: {e}"[:150]
    out = build(h, val, read(HAPPEN, {}), today, arch, seen)
    out["heads"] = [x for d in sorted(arch, reverse=True)[:3] for x in reversed(arch[d])][:12]
    out["errors"] = errors
    u.save(OUT, out)
    ver = u.DATA / "ver.json"
    u.save(ver, {**read(ver, {}), "m": out["updated"]})
    u.save(ENV, env(h))
    try:
        hap, fut = read(HAPPEN, {}), read(u.DATA / "futures.json", {})
        name = re.search(r"NAME = '([^']+)'", (u.ROOT / "config.js").read_text())[1]
        ICS.write_text(ics(hap["calendar"], set(fut.get("off") or []), name, hap["checked"], "https://kaikaiouo.github.io/Investing/#news"), newline="")
    except Exception as e:  # 做不出來就留著上次的
        print(f"[失敗] 行事曆：{type(e).__name__}: {e}", file=sys.stderr)
    print(f"大盤 {out['date']}，波動 {out['vol']['x']} 倍，四週落差 {out['gap']['g']['4']}，問題 {errors or '無'}")


if __name__ == "__main__":
    main()
