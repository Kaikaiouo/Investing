"""每日更新台股、美股收盤資料。只用 Python 標準函式庫。

資料來源
  上市收盤、注意股、處置股：證交所 OpenAPI
  上櫃收盤、處置股        ：櫃買中心 OpenAPI
  追蹤清單的歷史價與法人  ：FinMind（逐檔查，免費額度有限，所以只查 watchlist.txt）
  美股收盤                ：GitHub 上的 US-Stock-Symbols（每晚更新）

輸出
  data/daily/YYYY-MM-DD.json  當天全市場收盤，{代號: 收盤價}
  data/latest.json            給網頁讀的整理結果
"""
import datetime as dt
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
TWSE = "https://openapi.twse.com.tw/v1"
TPEX = "https://www.tpex.org.tw/openapi/v1"
FINMIND = "https://api.finmindtrade.com/api/v4/data"
US = "https://raw.githubusercontent.com/rreichel3/US-Stock-Symbols/main/{0}/{0}_full_tickers.json"
KEEP_DAYS = 70  # 保留的交易日數


def get(url, tries=3):
    req = urllib.request.Request(url, headers={"User-Agent": "invest-daily-update", "Accept": "application/json"})
    for n in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8-sig"))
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
    return day, out


def twse():
    return quotes(get(f"{TWSE}/exchangeReport/STOCK_DAY_ALL"), ["Code"], ["ClosingPrice"], ["Date"])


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


def watch(codes, today):
    start = (dt.date.fromisoformat(today) - dt.timedelta(days=60)).isoformat()
    out = {}
    for c in codes:
        rows = sorted(finmind("TaiwanStockPrice", c, start), key=lambda r: r["date"])
        rows = [r for r in rows if r["close"] > 0]
        if not rows:
            continue
        out[c] = {"date": rows[-1]["date"], "close": rows[-1]["close"], **stats([r["close"] for r in rows]),
                  "inst5": inst5(finmind("TaiwanStockInstitutionalInvestorsBuySell", c, start))}
        time.sleep(0.5)
    return out


def us():
    out = {}
    for ex in ("nasdaq", "nyse", "amex"):
        for r in get(US.format(ex)):
            p = num(r["lastsale"].replace("$", ""))
            if p and (num(r["marketCap"]) or 0) >= 2e9:
                out[r["symbol"].replace("/", ".")] = [p, num(r["pctchange"].replace("%", ""))]
    return out


def history():
    """全市場每天累積的收盤，滿 20 個交易日才會有月線。"""
    series = {}
    for f in sorted(DAILY.glob("*.json")):
        for c, p in json.loads(f.read_text())["close"].items():
            series.setdefault(c, []).append(p)
    return series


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
    for f in sorted(DAILY.glob("*.json"))[:-KEEP_DAYS]:
        f.unlink()

    day = max(g[0] for g in (a, b) if g)
    series = history()
    tw = {}
    for got in (a, b):
        for c, p in (got[1] if got else {}).items():
            tw[c] = {"date": got[0], "close": p, **stats(series[c])}
    codes = [x for x in (l.split("#")[0].strip() for l in (ROOT / "watchlist.txt").read_text().splitlines()) if x]
    for c, v in attempt("追蹤清單", lambda: watch(codes, day), {}).items():
        tw[c] = {**tw.get(c, {}), **v}
    for c, name in attempt("注意與處置", flags, {}).items():
        if c in tw:
            tw[c]["flag"] = name
    save(DATA / "latest.json", {
        "date": day, "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "days": len(list(DAILY.glob("*.json"))), "errors": errors,
        "tw": tw, "us": attempt("美股收盤", us, old.get("us", {}))})
    print(f"{day}：台股 {len(tw)} 檔，失敗來源 {list(errors) or '無'}")


if __name__ == "__main__":
    main()
