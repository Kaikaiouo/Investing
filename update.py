"""每日更新台股、美股收盤資料。只用 Python 標準函式庫。

資料來源
  上市收盤                ：證交所 OpenAPI 與開放資料 CSV，哪個日期新就用哪個
  注意股、處置股          ：證交所 OpenAPI
  上櫃收盤、處置股        ：櫃買中心 OpenAPI
  追蹤清單的歷史價與法人  ：FinMind（逐檔查，免費額度有限，所以只查兩份 watchlist）
  美元匯率                ：FinMind
  美股收盤                ：GitHub 上的 US-Stock-Symbols（每晚更新）

輸出
  data/daily/YYYY-MM-DD.json  當天全市場收盤，{代號: 收盤價}
  data/daily-us/              美股，同上
  data/latest.json            給網頁讀的整理結果
"""
import csv
import datetime as dt
import io
import json
import os
import pathlib
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
DATA = ROOT / "data"
DAILY = DATA / "daily"
DAILY_US = DATA / "daily-us"
TWSE = "https://openapi.twse.com.tw/v1"
TPEX = "https://www.tpex.org.tw/openapi/v1"
FINMIND = "https://api.finmindtrade.com/api/v4/data"
US = "https://raw.githubusercontent.com/rreichel3/US-Stock-Symbols/main/{0}/{0}_full_tickers.json"
TWSE_CSV = "https://www.twse.com.tw/exchangeReport/STOCK_DAY_ALL?response=open_data"
US_COMMITS = "https://api.github.com/repos/rreichel3/US-Stock-Symbols/commits?per_page=1"
KEEP_DAYS = 70  # 保留的交易日數
CHART_DAYS = 60  # 走勢圖的交易日數


def get(url, tries=3, text=False):
    headers = {"User-Agent": "invest-daily-update", "Accept": "application/json"}
    if url.startswith("https://api.github.com/") and os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
    req = urllib.request.Request(url, headers=headers)
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read().decode("utf-8-sig")
                return body if text else json.loads(body)
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(5 * (n + 1))


def num(v):
    """'1,630.00' -> 1630.0；沒有成交的 '--'、空白 -> None"""
    try:
        return float(str(v).replace(",", "").replace("+", "").strip())
    except ValueError:
        return None


def iso(v):
    """民國 1151221 或西元 20261221、2026-12-21 -> 2026-12-21"""
    d = "".join(c for c in str(v) if c.isdigit())
    if len(d) == 7:
        d = str(int(d[:3]) + 1911) + d[3:]
    if len(d) != 8:
        raise ValueError(f"看不懂的日期：{v!r}")
    return f"{d[:4]}-{d[4:6]}-{d[6:]}"


def pick(row, *names):
    for n in names:
        if n in row:
            return row[n]
    raise KeyError(f"找不到欄位 {names}，實際欄位是 {list(row)}")


NAMES = {}  # {代號: 名稱}，給分類表裡還沒有的新股票用


def quotes(rows, code, close, date):
    """回傳 (交易日, {代號: 收盤價})。只留個股和 ETF，不要權證。"""
    if not rows:
        raise ValueError("來源回傳空清單")
    day = iso(pick(rows[0], *date))
    out = {}
    for r in rows:
        c, p = str(pick(r, *code)).strip(), num(pick(r, *close))
        if p and (len(c) == 4 or c.startswith("00")):
            out[c] = p
            NAMES[c] = str(r.get("Name") or r.get("CompanyName") or r.get("證券名稱") or c).strip()
    return day, out


def twse():
    """同一份資料有兩個公開出口，更新時間不同，取日期比較新的。"""
    got, why = [], []
    for fetch in (lambda: get(f"{TWSE}/exchangeReport/STOCK_DAY_ALL"),
                  lambda: list(csv.DictReader(io.StringIO(get(TWSE_CSV, text=True))))):
        try:
            got.append(quotes(fetch(), ["Code", "證券代號"], ["ClosingPrice", "收盤價"], ["Date", "日期"]))
            print("上市來源日期", got[-1][0], len(got[-1][1]))
        except Exception as e:
            why.append(f"{type(e).__name__}: {e}")
            print("上市來源失敗", why[-1][:300], file=sys.stderr)
    if not got:
        raise RuntimeError("；".join(why))
    return max(got, key=lambda g: g[0])


def tpex():
    return quotes(get(f"{TPEX}/tpex_mainboard_daily_close_quotes"),
                  ["SecuritiesCompanyCode", "Code"], ["Close", "ClosingPrice"], ["Date"])


def flags():
    """{代號: '處置' 或 '注意'}"""
    out = {}
    for url, name in [(f"{TWSE}/announcement/notice", "注意"),
                      (f"{TWSE}/announcement/punish", "處置"),
                      (f"{TPEX}/tpex_disposal_information", "處置")]:
        for r in get(url):
            c = str(r.get("Code") or r.get("SecuritiesCompanyCode") or "").strip()
            if len(c) == 4 or c.startswith("00"):
                out[c] = name
    return out


def finmind(dataset, code, start):
    q = {"dataset": dataset, "data_id": code, "start_date": start}
    if os.environ.get("FINMIND_TOKEN"):
        q["token"] = os.environ["FINMIND_TOKEN"]
    r = get(f"{FINMIND}?{urllib.parse.urlencode(q)}")
    if r.get("status") != 200:
        raise RuntimeError(r.get("msg"))
    return r["data"]


def stats(closes):
    """closes 由舊到新。資料不夠就不給數字，不用估的。"""
    n = len(closes)
    mean = lambda k: round(sum(closes[-k:]) / k, 2) if n >= k else None
    chg = lambda k: round((closes[-1] / closes[-1 - k] - 1) * 100, 1) if n > k else None
    return {"ma5": mean(5), "ma20": mean(20), "d1": chg(1), "d5": chg(5), "d20": chg(20)}


def inst5(rows):
    """最近五個交易日的外資、投信、自營商買賣超（張）"""
    days = sorted({r["date"] for r in rows})[-5:]
    if len(days) < 5:
        return None
    s = [0, 0, 0]
    for r in rows:
        if r["date"] in days:
            i = 0 if r["name"].startswith("Foreign") else 1 if r["name"] == "Investment_Trust" else 2
            s[i] += r["buy"] - r["sell"]
    return [round(v / 1000) for v in s]


def listed(name):
    lines = (ROOT / name).read_text().splitlines()
    return [x for x in (l.split("#")[0].strip() for l in lines) if x]


def series_of(rows, key):
    rows = sorted((r for r in rows if r[key] and r[key] > 0), key=lambda r: r["date"])
    if not rows:
        raise ValueError("沒有歷史價")
    closes = [round(r[key], 2) for r in rows]
    return {"date": rows[-1]["date"], "close": closes[-1], **stats(closes),
            "h": closes[-CHART_DAYS:], "h0": rows[-CHART_DAYS:][0]["date"]}


def watch_tw(c, start):
    return {**series_of(finmind("TaiwanStockPrice", c, start), "close"),
            "inst5": inst5(finmind("TaiwanStockInstitutionalInvestorsBuySell", c, start))}


def watch_us(c, start):
    return series_of(finmind("USStockPrice", c, start), "Close")


def watch(codes, one, old, label, errors):
    """一檔失敗就沿用舊資料。連續失敗五次多半是額度用完，直接停。"""
    start = (dt.date.today() - dt.timedelta(days=100)).isoformat()
    out, bad, row = {}, [], 0
    for c in codes:
        if row < 5:
            try:
                out[c] = one(c, start)
                row = 0
                time.sleep(0.4)
                continue
            except Exception as e:
                row += 1
                print(f"[失敗] {label} {c}: {e}", file=sys.stderr)
        bad.append(c)
        if "h" in old.get(c, {}):
            out[c] = {k: v for k, v in old[c].items() if k != "flag"}
    if bad:
        errors[label] = f"{len(bad)} 檔沒有更新：{' '.join(bad[:8])}"
    return out


def fx():
    start = (dt.date.today() - dt.timedelta(days=14)).isoformat()
    rows = [r for r in finmind("TaiwanExchangeRate", "USD", start) if r["spot_buy"] > 0]
    last = max(rows, key=lambda r: r["date"])
    return {"date": last["date"], "usd": round((last["spot_buy"] + last["spot_sell"]) / 2, 3)}


def us():
    """回傳 (交易日, 清單)。來源沒有附日期，用它最後更新的時間推算，因為它有時會停更。"""
    at = dt.datetime.fromisoformat(get(US_COMMITS)[0]["commit"]["committer"]["date"].replace("Z", "+00:00"))
    day = (at - dt.timedelta(hours=14)).date()  # 收盤是 21:00 UTC，隔天 14:00 UTC 前更新的算前一天
    while day.weekday() > 4:
        day -= dt.timedelta(days=1)
    out = {}
    for ex in ("nasdaq", "nyse", "amex"):
        for r in get(US.format(ex)):
            p = num(r["lastsale"].replace("$", ""))
            if p and (num(r["marketCap"]) or 0) >= 2e9:
                out[r["symbol"].replace("/", ".")] = [p, num(r["pctchange"].replace("%", ""))]
    return day.isoformat(), out


def history(folder):
    """全市場每天累積的收盤，滿 20 個交易日才會有月線。"""
    series = {}
    for f in sorted(folder.glob("*.json")):
        for c, p in json.loads(f.read_text())["close"].items():
            series.setdefault(c, []).append(p)
    return series


def last_seen(folder):
    """{代號: (最後有成交的日期, 收盤)}。當天沒成交的股票，保留上一次的價格和日期。"""
    out = {}
    for f in sorted(folder.glob("*.json"))[-20:]:
        for c, p in json.loads(f.read_text())["close"].items():
            out[c] = (f.stem, p)
    return out


def known():
    """分類表裡已經有的台股代號"""
    f = DATA / "catalog.json"
    if not f.exists():
        return set()
    tw = json.loads(f.read_text())["tw"]
    return ({x[0] for g in tw["ind"].values() for part in g for x in part}
            | {x[0] for g in tw["etf"].values() for x in g})


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(path)


def main():
    errors = {}

    def attempt(name, fn, default):
        try:
            return fn()
        except Exception as e:  # 一個來源壞掉不影響其他來源，但要留下紀錄
            errors[name] = f"{type(e).__name__}: {e}"[:300]
            print(f"[失敗] {name}: {errors[name]}", file=sys.stderr)
            return default

    old = json.loads((DATA / "latest.json").read_text()) if (DATA / "latest.json").exists() else {}
    a, b = attempt("上市收盤", twse, None), attempt("上櫃收盤", tpex, None)
    if not a and not b:
        sys.exit("上市和上櫃都抓不到，保留昨天的資料不動。")
    for got in (a, b):  # 兩個市場的日期可能不同步，各自寫進自己的交易日
        if got:
            f = DAILY / f"{got[0]}.json"
            prev = json.loads(f.read_text())["close"] if f.exists() else {}
            save(f, {"date": got[0], "close": {**prev, **got[1]}})
    got_us = attempt("美股收盤", us, None)
    if got_us:
        save(DAILY_US / f"{got_us[0]}.json", {"close": {c: v[0] for c, v in got_us[1].items()}})
    for folder in (DAILY, DAILY_US):
        for f in sorted(folder.glob("*.json"))[:-KEEP_DAYS]:
            f.unlink()

    day = max(g[0] for g in (a, b) if g)
    series, old_tw = history(DAILY), old.get("tw", {})
    # 有一個市場抓不到時，先沿用上次的價格（每檔都帶著自己的日期）
    tw = {} if a and b else {c: {k: x for k, x in v.items() if k != "flag"} for c, v in old_tw.items()}
    for got in (a, b):
        for c, p in (got[1] if got else {}).items():
            tw[c] = {"date": got[0], "close": p, **stats(series[c])}
    for c, (seen, p) in last_seen(DAILY).items():
        tw.setdefault(c, {"date": seen, "close": p, **stats(series[c])})
    for c, v in watch(listed("watchlist.txt"), watch_tw, old_tw, "台股追蹤清單", errors).items():
        tw[c] = {**tw.get(c, {}), **v} if v["date"] >= tw.get(c, {}).get("date", "") else {**v, **{k: x for k, x in tw[c].items() if x is not None}}
    have, otc = known(), set(b[1]) if b else set()
    for c in tw:
        if c not in have:
            was = old_tw.get(c, {}).get("new")
            tw[c]["new"] = [NAMES[c], "上櫃" if c in otc else "上市"] if c in NAMES else was or [c, "上市"]
    for c, name in attempt("注意與處置", flags, {}).items():
        if c in tw:
            tw[c]["flag"] = name

    series, usa = history(DAILY_US), {}
    old_us = {c: v for c, v in old.get("us", {}).items() if isinstance(v, dict)}
    for c, (p, ch) in (got_us[1] if got_us else {}).items():
        usa[c] = {"date": got_us[0], "close": p, **stats(series[c]), "d1": ch}
    if not got_us:
        usa = dict(old_us)
    usa.update(watch(listed("watchlist-us.txt"), watch_us, old_us, "美股追蹤清單", errors))
    save(DATA / "latest.json", {
        "date": day, "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "errors": errors, "fx": attempt("美元匯率", fx, old.get("fx")), "tw": tw, "us": usa})
    print(f"{day}：台股 {len(tw)} 檔，美股 {len(usa)} 檔，失敗來源 {list(errors) or '無'}")


if __name__ == "__main__":
    main()
