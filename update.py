"""每日更新台股、美股收盤資料。只用 Python 標準函式庫。

資料來源
  上市收盤                ：證交所 OpenAPI 與開放資料 CSV，哪個日期新就用哪個
  上櫃收盤                ：櫃買中心 OpenAPI
  注意股、處置股          ：證交所、櫃買中心官網的公告查詢，再用 OpenAPI 的預警名單核對
  月營收、本益比、重大訊息：證交所、櫃買中心 OpenAPI
  可不可以融資融券        ：證交所、櫃買中心 OpenAPI
  缺漏的歷史收盤          ：證交所、櫃買中心官網，一天一天補
  除權息、減資、分割      ：證交所、櫃買中心公布的參考價，用來還原漲跌幅和均線
  除權息預告              ：證交所、櫃買中心已經公告、還沒到的
  公司名稱、市場、產業別  ：證交所、櫃買中心的公司基本資料
  美股收盤與歷史          ：FinMind（逐檔查，有額度，所以是 watchlist-us 加上輪流更新的 S&P 500）
  其他美股                ：GitHub 上的 US-Stock-Symbols。它有時會停更，超過一週的價格不使用
  美元匯率                ：FinMind

輸出
  data/daily/YYYY-MM-DD.json  當天全市場收盤，{代號: 收盤價}
  data/daily-us/              美股，同上
  data/exright.json           除權息、減資、分割的調整比例 {代號: {日期: 參考價 ÷ 前一日收盤}}
  data/latest.json            給網頁讀的整理結果
  data/us-h.json              美股最近 60 天的收盤 {代號: [第一天, [收盤…]]}。佔一半大小，多數頁面用不到，所以分開放
  data/news.json              公司重大訊息，累積 14 天
  data/bench.json             0050 每天的收盤（沒有還原）
  data/futures.json           台指期和個股期貨的保證金、結算價，還有休市日（期交所 OpenAPI、證交所）
"""
import csv
import datetime as dt
import gzip
import io
import json
import os
import re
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
TWSE_WEB = "https://www.twse.com.tw/rwd/zh"
TPEX_WEB = "https://www.tpex.org.tw/www/zh-tw"
PAUSE = 3  # 補歷史時每次間隔幾秒，不要給官網太大負擔
KEEP_DAYS = 260  # 保留的交易日數。全市場掃描要用一年的收盤價
EXTRA = {"flag", "w", "p", "tr", "cr", "adj", "st", "new", "inst5", "x"}  # 每天重算的欄位，沿用舊價格時不要帶過去
CHART_DAYS = 60  # 走勢圖的交易日數


SPENT = {}  # 每個來源：[問幾次, 花幾秒, 失敗幾次]。存在 data/took.json，哪個來源變慢一看就知道


def get(url, tries=3, text=False):
    headers = {"User-Agent": "invest-daily-update", "Accept": "application/json", "Accept-Encoding": "gzip"}  # 壓縮以後，櫃買的收盤從 5.4 MB 變 0.4 MB，比較不會傳一半斷掉
    if url.startswith("https://api.github.com/") and os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
    req = urllib.request.Request(url, headers=headers)
    log = SPENT.setdefault(url.split("/")[2], [0, 0, 0])
    if log[2] >= 4:  # 這個來源今天一直斷，後面每一項只試一次，不要拖到整個更新超過時間
        tries = 1
    for n in range(tries):
        at = time.monotonic()
        log[0] += 1
        try:
            with urllib.request.urlopen(req, timeout=45 if log[2] < 4 else 20) as r:
                body = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                body = body.decode("utf-8-sig")
                return body if text else json.loads(body)
        except Exception:
            log[2] += 1
            if n == tries - 1:
                raise
            time.sleep(5 * (n + 1))
        finally:
            log[1] = round(log[1] + time.monotonic() - at, 1)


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
CHG = {}    # {(日期, 代號): 官方公布的漲跌價差}，用來核對自己算的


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
            CHG[day, c] = num(r.get("Change", r.get("漲跌價差")))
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
    """先問官網的當日表：當天下午就有，檔案也小。從今天往回找最近有資料的一天。
    官網斷線才用開放資料：常常晚好幾個小時，檔案有 5 MB，慢的時候要一分鐘（12/29 量的）"""
    got, why = ("", {}), None
    for back in range(1 if early() else 0, 7):
        try:
            d, px = day_tpex(taipei() - dt.timedelta(days=back))
            if d and len(px) >= OTC_MIN:
                got = d, px
                break
        except Exception as e:
            why = e
            print(f"[換來源] 上櫃收盤改用開放資料：{type(e).__name__}: {e}"[:200], file=sys.stderr)
            break
        time.sleep(PAUSE)
    if not got[0]:
        try:
            got = quotes(get(f"{TPEX}/tpex_mainboard_daily_close_quotes"),
                         ["SecuritiesCompanyCode", "Code"], ["Close", "ClosingPrice"], ["Date"])
        except Exception as e:
            raise why or e
    print("上櫃來源日期", got[0], len(got[1]))
    return got


NUMERAL = {c: i for i, c in enumerate("零一二三四五六七八九十")}


def clauses(text):
    """「…﹝第一款﹞…(第十一款)」-> {1, 11}"""
    out = set()
    for w in re.findall(r"第([一二三四五六七八九十]+)款", text):
        out.add(NUMERAL[w] if len(w) == 1 else 10 + NUMERAL[w[1]])
    return out


def stock(code):
    return len(code) == 4 or code.startswith("00")


def table(j):
    """官網查詢頁的回傳。上市直接是 fields/data，上櫃包在 tables 裡。"""
    t = j["tables"][0] if "tables" in j else j
    if "fields" not in t:
        raise ValueError(f"官網回傳格式不對：{str(j)[:120]}")
    names = [f.split("<")[0].strip() for f in t["fields"]]
    return [dict(zip(names, r)) for r in t.get("data") or []]


def warned(today):
    """最近 60 天的注意公告：{市場: (公告日集合, {代號: {日期: (款次, 說明)}})}。抓不到的市場不會出現。"""
    a, out, why = today - dt.timedelta(days=60), {}, []
    for mk, url in (("上市", f"{TWSE_WEB}/announcement/notice?startDate={a:%Y%m%d}&endDate={today:%Y%m%d}&response=json"),
                    ("上櫃", f"{TPEX_WEB}/bulletin/attention?startDate={a:%Y/%m/%d}&endDate={today:%Y/%m/%d}&response=json")):
        try:
            days, hits = set(), {}
            for r in table(get(url)):
                c = str(r["證券代號"]).strip()
                if not c:
                    continue
                day = iso(pick(r, "日期", "公告日期"))
                days.add(day)
                if stock(c):
                    text = re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>", "；", r["注意交易資訊"])).strip()
                    old = hits.setdefault(c, {}).get(day, (set(), ""))
                    hits[c][day] = (old[0] | clauses(text), "；".join(x for x in (old[1], text) if x))
            if not days:
                raise ValueError("60 天內一筆都沒有，來源應該有問題")
            out[mk] = (days, hits)
        except Exception as e:
            why.append(f"{mk} {type(e).__name__}: {e}"[:200])
    return out, why


def jailed(today, mk):
    """某個市場的處置公告：{代號: [{on 公布日, f 起, t 迄, m 幾分鐘撮合, full 每筆都要預收, again 再次處置}]}"""
    a, out = today - dt.timedelta(days=60), {}
    url = (f"{TWSE_WEB}/announcement/punish?startDate={a:%Y%m%d}&endDate={today:%Y%m%d}&response=json" if mk == "上市" else
           f"{TPEX_WEB}/bulletin/disposal?startDate={a:%Y/%m/%d}&endDate={today:%Y/%m/%d}&response=json")
    for r in table(get(url)):
        c = str(r["證券代號"]).strip()
        if not c or not stock(c):
            continue
        f, t = re.split(r"[～~]", pick(r, "處置起迄時間", "處置起訖時間"))
        body = r["處置內容"]
        m = re.search(r"約每([\d一二三四五六七八九十]+)分鐘", body)
        mins = m and (int(m[1]) if m[1].isdigit() else {"二": 2, "五": 5, "十": 10, "二十": 20, "二十五": 25}.get(m[1]))
        out.setdefault(c, []).append({"on": iso(r["公布日期"]), "f": iso(f), "t": iso(t), "m": mins,
                                      "full": "單筆達" not in body, "again": "第一次" not in r["處置措施"]})
    return out


def official():
    """交易所公布「再一次就可能處置」的名單，用來核對自己的計算。"""
    a = {r["Code"].strip() for r in get(f"{TWSE}/announcement/notetrans")}
    b = {r["SecuritiesCompanyCode"].strip() for r in get(f"{TPEX}/tpex_trading_warning_note")}
    return {c for c in a | b if stock(c)}


def progress(hits, days):
    """四條處置路徑各累計幾天，以及最快再幾天會被處置。

    hits: {日期: 款次}，days: 交易日由舊到新，要先去掉上次處置公布日（含）以前的日子。
    連續三天第一款；或第一到八款連續五天、十天內六天、三十天內十二天。
    """
    one = [1 in hits.get(d, ()) for d in days]
    any8 = [any(1 <= x <= 8 for x in hits.get(d, ())) for d in days]

    def tail(v):
        n = 0
        while n < len(v) and v[-1 - n]:
            n += 1
        return n
    last = lambda k: sum(any8[-k:]) if k > 0 else 0
    a, b = tail(one), tail(any8)
    near = next(k for k in range(1, 4) if a + k >= 3 or b + k >= 5 or last(10 - k) + k >= 6 or last(30 - k) + k >= 12)
    return {"a": a, "b": b, "c": last(10), "d": last(30), "k": near}


def moves(closes):
    return [(y / x - 1) * 100 for x, y in zip(closes, closes[1:])]


def triggers(series, group, market=None, pe=None):
    """估明天收盤到多少，會碰到第一款：六天漲跌幅相加超過 35%，而且比全體和同類平均都多 30 個百分點。

    series: {代號: 收盤由舊到新}，group: {代號: 產業}，market: {代號: 上市或上櫃}，pe: {代號: 本益比}。
    全體和同類都只算同一個市場。本益比是負的（沒有本益比）或 60 倍以上、同類不到五檔，就不必和同類比。
    明天大盤和同類的漲跌不知道，先當成 0。回傳 {代號: [往上的價格或 None, 往下的價格或 None]}，漲跌停碰不到就是 None。
    條文：證交所「公布或通知注意交易資訊暨處置作業要點第四條異常標準之詳細數據及除外情形」第 2 條（2026-12-17）
    """
    market, five = market or {}, {c: sum(moves(s[-6:])) for c, s in series.items() if len(s) >= 6}
    plain = {c: v for c, v in five.items() if len(c) == 4}
    mean, whole, kin = lambda v: sum(v) / len(v), {}, {}
    for c, v in plain.items():
        whole.setdefault(market.get(c), []).append(v)
        kin.setdefault((market.get(c), group.get(c)), []).append(v)
    whole, size, kin = {k: mean(v) for k, v in whole.items()}, {k: len(v) for k, v in kin.items()}, {k: mean(v) for k, v in kin.items()}
    out = {}
    for c, v in plain.items():
        p, k = series[c][-1], (market.get(c), group.get(c))
        if p < 5:
            continue
        free = pe is not None and not (pe.get(c) and 0 < pe[c] < 60)
        avg = [whole[k[0]]] + ([kin[k]] if group.get(c) and size[k] >= 5 and not free else [])
        up, dn = max([35] + [30 + x for x in avg]) - v, min([-35] + [x - 30 for x in avg]) - v
        both = [round(p * (1 + max(up, -10) / 100), 2) if up <= 10 else None,
                round(p * (1 + min(dn, 10) / 100), 2) if dn >= -10 else None]
        if any(both):
            out[c] = both
    return out


def credit(tw):
    """在 tw 加上：cr=0 不能信用交易、adj=1 融資成數被調降、st=[起, 迄] 停止融券的期間。
    三項分開抓，斷了一項不影響另外兩項。回傳 {沒抓到的欄位: 原因}"""
    today, miss = taipei().isoformat(), {}

    def able():
        a = {r["股票代號"].strip() for r in get(f"{TWSE}/exchangeReport/MI_MARGN")}
        b = {r["SecuritiesCompanyCode"].strip() for r in get(f"{TPEX}/tpex_mainboard_margin_balance")}
        if len(a) < 500 or len(b) < 300:
            raise ValueError(f"名單不完整：上市 {len(a)}，上櫃 {len(b)}")
        return {c: 0 for c in tw if c not in a and c not in b}

    def cut():
        return {r["SecuritiesCompanyCode"].strip(): 1 for r in get(f"{TPEX}/tpex_margin_trading_adjust")
                if not r["TradeResumptionDate"].strip() or iso(r["TradeResumptionDate"]) > today}

    def stop():
        rows = [(r["Code"], r["StartDate"], r["EndDate"]) for r in get(f"{TWSE}/exchangeReport/BFI84U")]
        rows += [(r["SecuritiesCompanyCode"], r["ShortSaleSuspensionStartDate"], r["ShortSaleSuspensionEndDate"])
                 for r in get(f"{TPEX}/tpex_margin_trading_term")]
        return {c.strip(): [iso(f), iso(t)] for c, f, t in rows if f.strip() and iso(t) >= today}

    for key, fn in (("cr", able), ("adj", cut), ("st", stop)):
        try:
            got = fn()
        except Exception as e:
            miss[key] = f"{type(e).__name__}: {e}"
            print(f"[失敗] 信用交易 {key}：{miss[key]}"[:300], file=sys.stderr)
            continue
        for c in got.keys() & tw.keys():
            tw[c][key] = got[c]
    return miss


def growth(now, base):
    """年增率。去年同月是零或負的就沒有意義，回傳 None。"""
    return round((now / base - 1) * 100, 1) if now is not None and base and base > 0 else None


def revenue():
    """最新一個月的營收：{代號: [年月, 千元, 年增%, 月增%, 今年累計年增%]}"""
    out = {}
    for url in (f"{TWSE}/opendata/t187ap05_L", f"{TPEX}/mopsfin_t187ap05_O"):
        rows = get(url)
        if len(rows) < 300:
            raise ValueError(f"營收只有 {len(rows)} 檔，不完整")
        for r in rows:
            v = {k: num(r[f"營業收入-{k}"]) for k in ("當月營收", "上月營收", "去年當月營收")}
            if v["當月營收"] is None:
                continue
            ym = str(r["資料年月"])
            out[r["公司代號"].strip()] = [
                f"{int(ym[:-2]) + 1911}-{ym[-2:]}", round(v["當月營收"]),
                growth(v["當月營收"], v["去年當月營收"]), growth(v["當月營收"], v["上月營收"]),
                growth(num(r["累計營業收入-當月累計營收"]), num(r["累計營業收入-去年累計營收"]))]
    return out


def ratios():
    """{代號: [本益比, 殖利率%, 股價淨值比]}，虧損的公司沒有本益比"""
    out = {}
    for r in get(f"{TWSE}/exchangeReport/BWIBBU_ALL"):
        out[r["Code"].strip()] = [num(r["PEratio"]), num(r["DividendYield"]), num(r["PBratio"])]
    for r in get(f"{TPEX}/tpex_mainboard_peratio_analysis"):
        out[r["SecuritiesCompanyCode"].strip()] = [num(r["PriceEarningRatio"]), num(r["YieldRatio"]), num(r["PriceBookRatio"])]
    if len(out) < 1000:
        raise ValueError(f"本益比只有 {len(out)} 檔，不完整")
    return out


NEWS_DAYS = 14


def news(today):
    """公司自己發的重大訊息，累積 14 天，存成 data/news.json。澄清媒體報導的會多留一段說明。"""
    f = DATA / "news.json"
    items = json.loads(f.read_text())["items"] if f.exists() else {}
    for url in (f"{TWSE}/opendata/t187ap04_L", f"{TPEX}/mopsfin_t187ap04_O"):
        for r in get(url):
            r = {k.strip(): v for k, v in r.items()}
            c, title = str(pick(r, "公司代號", "SecuritiesCompanyCode")).strip(), " ".join(r["主旨"].split())
            t = str(r["發言時間"]).zfill(6)
            row = [iso(r["發言日期"]), f"{t[:2]}:{t[2:4]}", title[:120]]
            if "澄清" in title or "媒體" in title:
                m = re.search(r"發生緣由[:：](.*?)(?:\n\s*\d+\.|$)", r["說明"].replace("\r", ""), re.S)
                row.append("".join(m[1].split())[:160] if m else "")
            old = items.setdefault(c, [])
            if row[:3] not in [x[:3] for x in old]:
                old.append(row)
    first = (today - dt.timedelta(days=NEWS_DAYS)).isoformat()
    items = {c: sorted((x for x in v if x[0] >= first), reverse=True) for c, v in items.items()}
    save(f, {"upto": max((v[0][0] for v in items.values() if v), default=None), "items": {c: v for c, v in items.items() if v}})


TAIFEX = "https://openapi.taifex.com.tw/v1"
INDEX_FUT = {"臺股期貨": "TX", "小型臺指": "MTX", "微型臺指期貨": "TMF"}


def holidays():
    """證交所公布的休市日。名稱帶「交易日」的是有開市的提醒，不算。"""
    rows = table(get(f"{TWSE_WEB}/holidaySchedule/holidaySchedule?response=json"))
    return sorted({r["日期"] for r in rows if not re.search(r"(開始|最後)交易日", r["名稱"])})


def futures():
    """台指期和個股期貨的保證金、結算價，存成 data/futures.json。

    idx: {代號: {im 原始, mm 維持, m: [[月份, 結算價, 收盤, 漲跌%, 未平倉]]}}，保證金是一口的金額
    stk: {代號: {c 股票, n 名稱, u 一口幾股, im, mm, m}}，保證金是契約價值的百分比
    chg: 最近 14 天保證金有調整的 {代號: [哪天, 舊原始, 新原始]}
    """
    f = DATA / "futures.json"
    old = json.loads(f.read_text()) if f.exists() else {}
    months, date = {}, None
    for r in get(f"{TAIFEX}/DailyMarketReportFut"):
        p = num(r["SettlementPrice"])
        if r["TradingSession"] == "一般" and p and re.fullmatch(r"\d{6}", r["ContractMonth(Week)"].strip()):
            date = max(date or "", iso(r["Date"]))
            pc = num(r["%"].replace("%", ""))
            months.setdefault(r["Contract"].strip(), []).append([r["ContractMonth(Week)"].strip(), p, num(r["Last"]), pc, num(r["OpenInterest"])])
    idx, stk, chg = {}, {}, {}
    for r in get(f"{TAIFEX}/IndexFuturesAndOptionsMargining"):
        k = INDEX_FUT.get(r["Contract"].strip())
        if k and k in months:
            idx[k] = {"im": num(r["InitialMargin"]), "mm": num(r["MaintenanceMargin"]), "m": sorted(months[k])}
    if set(idx) != set(INDEX_FUT.values()):
        raise ValueError(f"台指期資料不完整，只有 {sorted(idx)}")
    for r in get(f"{TAIFEX}/SingleStockFuturesMargining"):
        k, code, name = r["Contract"].strip(), r["UnderlyingSecurityCode"].strip(), r["ContractName"].strip()
        if k in months and len(code) == 4 and not code.startswith("00") and k.endswith("F"):
            stk[k] = {"c": code, "n": name, "u": 100 if name.startswith("小型") else 2000,
                      "im": num(r["InitialMarginRate"].replace("%", "")), "mm": num(r["MaintenanceMarginRate"].replace("%", "")), "m": sorted(months[k])}
    first = (taipei() - dt.timedelta(days=14)).isoformat()
    for group, now in (("idx", idx), ("stk", stk)):
        for k, v in now.items():
            was, note = old.get(group, {}).get(k), old.get("chg", {}).get(k)
            if was and was["im"] != v["im"]:
                chg[k] = [date, was["im"], v["im"]]
            elif note and note[0] >= first:
                chg[k] = note
    free = [r["TickerSymbol"].strip() for r in get(f"{TAIFEX}/productsExemptedAH")
            if r["IsProductsExemptedFromLiquidationOnBehalfOfAPrincipalInTheAfterHourSession"] == "是"]
    off = sorted(set(old.get("off", [])) | set(holidays()))
    save(f, {"date": date, "idx": idx, "stk": stk, "chg": chg, "free": free, "off": off})


def taipei():
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=8)).date()


def early():
    """今天還沒收盤。這時候就算查得到今天的表，也不能當成收盤價"""
    t = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=8)
    return (t.hour, t.minute) < (13, 40)


def day_twse(day):
    j = get(f"{TWSE_WEB}/afterTrading/MI_INDEX?date={day:%Y%m%d}&type=ALLBUT0999&response=json")
    t = next(t for t in j["tables"] if "每日收盤行情" in (t.get("title") or ""))
    return closes_of(t)


OTC_MIN = 500  # 上櫃股票有八百多檔，比這個少就是還沒收盤或沒開盤


def day_tpex(day):
    """回傳 (表上寫的日期, {代號: 收盤價})"""
    t = get(f"{TPEX_WEB}/afterTrading/otc?date={day:%Y/%m/%d}&type=EW&response=json")["tables"][0]
    return iso(t["date"]) if t.get("date") else None, closes_of(t)


def closes_of(t):
    names = [f.strip() for f in t["fields"]]
    i, k = next(names.index(x) for x in ("證券代號", "代號") if x in names), next(names.index(x) for x in ("收盤價", "收盤") if x in names)
    return {r[i].strip(): num(r[k]) for r in t["data"] if stock(r[i].strip()) and num(r[k])}


def backfill(days, limit=60):
    """缺哪一天的收盤就補哪一天。第一次會補一個多月，之後只在排程漏跑時才會用到。"""
    left = limit
    for day in reversed(days):
        f = DAILY / f"{day}.json"
        old = json.loads(f.read_text())["close"] if f.exists() else {}
        d = dt.date.fromisoformat(day)
        # 台積電和元太每天都有成交，拿來判斷那個市場有沒有存到
        for probe, fetch in (("2330", day_twse), ("8069", lambda d: day_tpex(d)[1])):
            if probe in old or left <= 0:
                continue
            left -= 1
            old = {**fetch(d), **old}
            time.sleep(PAUSE)
        if old:
            save(f, {"date": day, "close": old})


EX_SOURCES = (  # 名稱, 網址, 代號欄, 之前的收盤, 參考價
    ("上市除權息", TWSE_WEB + "/exRight/TWT49U?startDate={a:%Y%m%d}&endDate={b:%Y%m%d}&response=json", "股票代號", "除權息前收盤價", "除權息參考價"),
    ("上市減資", TWSE_WEB + "/reducation/TWTAUU?startDate={a:%Y%m%d}&endDate={b:%Y%m%d}&response=json", "股票代號", "停止買賣前收盤價格", "恢復買賣參考價"),
    ("上市變更面額", TWSE_WEB + "/change/TWTB8U?startDate={a:%Y%m%d}&endDate={b:%Y%m%d}&response=json", "股票代號", "停止買賣前收盤價格", "恢復買賣參考價"),
    ("ETF 分割", TWSE_WEB + "/split/TWTCAU?startDate={a:%Y%m%d}&endDate={b:%Y%m%d}&response=json", "ETF代號", "停止買賣前收盤價格", "恢復買賣參考價"),
    ("上櫃除權息", TPEX_WEB + "/bulletin/exDailyQ?startDate={a:%Y/%m/%d}&endDate={b:%Y/%m/%d}&response=json", "代號", "除權息前收盤價", "除權息參考價"),
    ("上櫃減資", TPEX_WEB + "/bulletin/revivt?startDate={a:%Y/%m/%d}&endDate={b:%Y/%m/%d}&response=json", "股票代號", "最後交易日之收盤價格", "減資恢復買賣開始日參考價格"),
    ("上櫃變更面額", TPEX_WEB + "/bulletin/pvChgRslt?startDate={a:%Y/%m/%d}&endDate={b:%Y/%m/%d}&response=json", "證券代號", "最後交易日之收盤價格", "恢復買賣開始參考價"),
    ("上櫃 ETF 分割", TPEX_WEB + "/bulletin/etfSplitRslt?startDate={a:%Y/%m/%d}&endDate={b:%Y/%m/%d}&response=json", "證券代號", "最後交易日之收盤價格", "恢復買賣開始參考價"),
    ("上櫃 ETF 反分割", TPEX_WEB + "/bulletin/etfRvsRslt?startDate={a:%Y/%m/%d}&endDate={b:%Y/%m/%d}&response=json", "證券代號", "最後交易日之收盤價格", "恢復買賣開始參考價"))


def exright(today, errors):
    """除權息、減資、分割的調整比例。抓不到的就沿用之前存的。

    exright.json {代號: {日期: 參考價÷前一天收盤}}        最近 420 天，算漲跌和成本用
    events.json  {代號: [[日期, 比例, 種類, 每股現金]]}     最近 800 天，持股換算用。c 只配現金、s 分割或減資、r 有配股或增資
    adjust.json  {代號: [[日期, 比例]]}                    2004 年起全部，回測用
    """
    f, g, h = DATA / "exright.json", DATA / "events.json", DATA / "adjust.json"
    read = lambda p: json.loads(p.read_text()) if p.exists() else {}
    out, more, whole, why = read(f), read(g), read(h), []
    span = {"a": today - dt.timedelta(days=200 if not out else 45 if more else 800), "b": today}
    for name, url, code, was, ref in EX_SOURCES:
        try:
            j = get(url.format(**span))
            t = j["tables"][0] if j.get("tables") else j
            if not t.get("data"):  # 那段期間沒有
                continue
            for r in table(j):
                x, y = num(r[was]), num(r[ref])
                if x and y and x != y:
                    day, c = iso(pick(r, "資料日期", "除權息日期", "恢復買賣日期")), str(r[code]).strip()
                    kind = kind_of(name, r.get("權/息") or r.get("減資原因") or "")
                    out.setdefault(c, {})[day] = round(y / x, 6)
                    if stock(c):
                        more[c] = sorted([e for e in more.get(c, []) if e[0] != day] + [[day, round(y / x, 6), kind, round(x - y, 6) if kind == "c" else 0]])
                        n = int(day.replace("-", ""))
                        whole[c] = sorted([e for e in whole.get(c, []) if e[0] != n] + [[n, round(y / x, 5)]])
        except Exception as e:
            why.append(f"{name} {type(e).__name__}: {e}"[:150])
        time.sleep(PAUSE)
    if why:
        errors["除權息"] = "；".join(why)
    ago = lambda n: (today - dt.timedelta(days=n)).isoformat()
    out = {c: {d: k for d, k in v.items() if d >= ago(420)} for c, v in out.items()}
    more = {c: [e for e in v if e[0] >= ago(800)] for c, v in more.items()}
    for p, v in ((f, out), (g, more), (h, whole)):
        save(p, {c: x for c, x in sorted(v.items()) if x})
    return out


def kind_of(name, text):
    """c 只配現金；s 股數照比例換（分割、變更面額、彌補虧損的減資）；r 股數要看配股或增資，只能估"""
    if "除權息" in name:
        return "c" if text.replace("除", "").strip() == "息" else "r"
    return "r" if "退還" in text or "現金" in text else "s"


def restore(points, factors):
    """points: [(日期, 價格)] 由舊到新。把除權息之前的價格乘上調整比例，算出來的漲跌才不會把配息當成下跌。"""
    out, k = [], 1.0
    left = sorted(((d, f) for d, f in (factors or {}).items()), reverse=True)
    for d, p in reversed(points):
        while left and left[0][0] > d:
            ex, f = left.pop(0)
            if ex <= points[-1][0]:
                k *= f
        out.append((d, p * k))
    return out[::-1]


def series_tw(factors):
    """{代號: [(日期, 還原後的收盤)]}。收盤來自每天存的檔案，更早的用籌碼那份補。"""
    days = {}
    for f in (DATA / "chips").glob("*.json"):
        days[f.stem] = {c: v[0] for c, v in json.loads(f.read_text())["rows"].items()}
    for f in DAILY.glob("*.json"):
        days[f.stem] = {**days.get(f.stem, {}), **json.loads(f.read_text())["close"]}
    raw = {}
    for d in sorted(days)[-KEEP_DAYS:]:
        for c, p in days[d].items():
            raw.setdefault(c, []).append((d, p))
    out = {}
    for c, pts in raw.items():
        pts = restore(pts, factors.get(c))
        out[c] = pts[len(pts) - len(unbroken(c, [p for _, p in pts])):]
    return out


def check(tw, factors, errors):
    """每天拿自己算的漲跌幅，和交易所公布的漲跌價差核對。不同就用官方的，並且留下紀錄。"""
    bad, n = [], 0
    for c, v in tw.items():
        chg = CHG.get((v["date"], c))
        if chg is None or v["date"] in factors.get(c, {}) or chg == 0 or v["close"] == chg:
            continue  # 除權息當天官網的價差是 0 或文字，沒辦法比
        n += 1
        real = round(chg / (v["close"] - chg) * 100, 1)
        if v.get("d1") is None or abs(real - v["d1"]) > 0.15:
            if v.get("d1") is not None:
                bad.append(f"{c} {v['d1']}→{real}")
            v["d1"] = real
    print(f"漲跌核對 {n} 檔，不同 {len(bad)}：{bad[:20]}")
    if len(bad) > 10:
        errors["漲跌核對"] = f"{len(bad)} 檔和官方不同，已改用官方：{' '.join(bad[:5])}"


IND = {"01": "水泥", "02": "食品", "03": "塑膠", "04": "紡織纖維", "05": "電機機械", "06": "電器電纜", "08": "玻璃陶瓷", "09": "造紙",
       "10": "鋼鐵", "11": "橡膠", "12": "汽車", "14": "建材營造", "15": "航運", "16": "觀光餐旅", "17": "金融保險", "18": "貿易百貨",
       "20": "其他", "21": "化學", "22": "生技醫療", "23": "油電燃氣", "24": "半導體", "25": "電腦及週邊設備", "26": "光電", "27": "通信網路",
       "28": "電子零組件", "29": "電子通路", "30": "資訊服務", "31": "其他電子", "32": "文化創意", "33": "農業科技", "35": "綠能環保",
       "36": "數位雲端", "37": "運動休閒", "38": "居家生活"}


def refresh():
    """公司改名、換產業、上櫃轉上市、新上市，都跟著官方的公司基本資料改。題材是人工整理的，不動。"""
    f = DATA / "catalog.json"
    cat = json.loads(f.read_text())
    rows = [(r["公司代號"], r["公司簡稱"], r["產業別"], 0) for r in get(f"{TWSE}/opendata/t187ap03_L")]
    rows += [(r["SecuritiesCompanyCode"], r["CompanyAbbreviation"], r["SecuritiesIndustryCode"], 1) for r in get(f"{TPEX}/mopsfin_t187ap03_O")]
    if len(rows) < 1500:
        raise ValueError(f"公司名單只有 {len(rows)} 檔，不完整")
    now = {str(c).strip(): (str(n).strip().replace("*", ""), "創新板" if "創" in str(n).split("-")[-1] and "-" in str(n) else IND.get(str(i).strip().zfill(2), "其他"), mk)
           for c, n, i, mk in rows}
    ind = {g: [[p for p in part if p[0] not in now] for part in v] for g, v in cat["tw"]["ind"].items()}
    for c, (n, g, mk) in sorted(now.items()):
        if len(c) == 4:
            ind.setdefault(g, [[], []])[mk].append([c, n])
    for v in ind.values():
        for part in v:
            part.sort(key=lambda p: p[0])
    if ind != cat["tw"]["ind"]:
        cat["tw"]["ind"], cat["asof_tw"] = ind, taipei().isoformat()
        save(f, cat)


def unbroken(code, closes):
    """遇到分割、減資這種價格基準改變，只留改變之後的，免得算出假的漲跌。"""
    top = 30 if code.startswith("00") else 10.6
    for i in range(len(closes) - 1, 0, -1):
        if abs(closes[i] / closes[i - 1] - 1) * 100 > top:
            return closes[i:]
    return closes


def finmind(dataset, code, start):
    q = {"dataset": dataset, "start_date": start, **({"data_id": code} if code else {})}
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


def watch_us(c, start):
    return series_of(finmind("USStockPrice", c.replace(".", "-"), start), "Close")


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
            except ValueError as e:  # 這檔本來就沒有資料，不是額度用完
                print(f"[沒有] {label} {c}: {e}", file=sys.stderr)
            except Exception as e:
                row += 1
                print(f"[失敗] {label} {c}: {e}", file=sys.stderr)
        bad.append(c)
        if "h" in old.get(c, {}):
            out[c] = {k: v for k, v in old[c].items() if k not in EXTRA}
    if bad:
        errors[label] = f"{len(bad)} 檔沒有更新：{' '.join(bad[:8])}"
    return out


def fx():
    start = (dt.date.today() - dt.timedelta(days=14)).isoformat()
    rows = [r for r in finmind("TaiwanExchangeRate", "USD", start) if r["spot_buy"] > 0]
    last = max(rows, key=lambda r: r["date"])
    return {"date": last["date"], "usd": round((last["spot_buy"] + last["spot_sell"]) / 2, 3)}


def ahead(today, errors):
    """已經公告、還沒到的除權息。{代號: [日期, 每股現金, 每股配幾股, 每股可以認幾股]}，金額還沒公告是 None"""
    out, first = {}, today.isoformat()

    def put(code, day, kind, cash, stock, buy):
        code, day = str(code).strip(), iso(day)
        if day >= first and (code not in out or day < out[code][0]):  # 有好幾次的，記最近的一次
            out[code] = [day, num(cash) or (None if "息" in kind else 0), num(stock) or 0, num(buy) or 0]

    def listed_():
        j = get(f"{TWSE_WEB}/exRight/TWT48U?response=json")
        f = j.get("fields") or []
        if [f[i] if len(f) > i else "" for i in (0, 1, 3, 4, 5, 7)] != ["除權除息日期", "股票代號", "除權息", "無償配股率", "現金增資配股率", "現金股利"]:
            raise ValueError(f"欄位變了 {f[:8]}")
        for r in j["data"]:
            put(r[1], r[0], r[3], r[7], r[4], r[5])

    def otc():
        for r in get(f"{TPEX}/tpex_exright_prepost"):
            put(r["SecuritiesCompanyCode"], r["ExRrightsExDividendDate"], r["ExRrightsExDividend"], r["CashDividend"], r["StockDividendRatio"], r["SubscriptionRatioToNewSharesIssued"])
    for name, fn in (("上市", listed_), ("上櫃", otc)):
        try:
            fn()
        except Exception as e:
            errors[f"{name}除權息預告"] = f"{type(e).__name__}: {e}"[:200]
    return out


def bench():
    """0050 每天的收盤（沒有還原），讓使用者拿自己的每一筆和「同一天改買 0050」比。只會越存越長"""
    f = DATA / "bench.json"
    keep = json.loads(f.read_text()) if f.exists() else {}
    for folder, pick in ((DATA / "chips", lambda j: j["rows"].get("0050", [None])[0]), (DAILY, lambda j: j["close"].get("0050"))):
        for p in folder.glob("*.json"):
            v = pick(json.loads(p.read_text()))
            if v:
                keep[p.stem] = v
    save(f, dict(sorted(keep.items())))


TURN = 110  # 每次最多更新幾檔 S&P 500


def sp500():
    """watchlist-us 以外的 S&P 500"""
    f, own = DATA / "catalog.json", set(listed("watchlist-us.txt"))
    return sorted(p[0] for v in json.loads(f.read_text())["us"]["ind"].values() for p in v[0] if p[0] not in own) if f.exists() else []


def due_us(old, hurry):
    """這次要抓哪些美股。已經是最新一天的不用再抓；其他的從最舊的開始，一次最多 TURN 檔。
    hurry：這次有新的台股收盤，先讓它趕快出去，S&P 500 留給下一次。"""
    try:
        last = watch_us("SPY", (dt.date.today() - dt.timedelta(days=14)).isoformat())["date"]
    except Exception:  # 不知道最新是哪一天，就當成全部都要抓
        last = "9999"
    age = lambda c: old.get(c, {}).get("date", "") if "h" in old.get(c, {}) else ""
    todo = lambda codes: [c for c in codes if age(c) < last]
    return todo(listed("watchlist-us.txt")) + ([] if hurry else sorted(todo(sp500()), key=age)[:TURN])


def us():
    """回傳 (交易日, 清單)。來源沒有附日期，用它最後更新的時間推算，因為它有時會停更。"""
    at = dt.datetime.fromisoformat(get(US_COMMITS)[0]["commit"]["committer"]["date"].replace("Z", "+00:00"))
    day = (at - dt.timedelta(hours=14)).date()  # 收盤是 21:00 UTC，隔天 14:00 UTC 前更新的算前一天
    while day.weekday() > 4:
        day -= dt.timedelta(days=1)
    if (taipei() - day).days > 5:
        raise RuntimeError(f"來源停在 {day}，沒有再更新")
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


def industries():
    """({代號: 產業}, {代號: 上市或上櫃})"""
    f, kind, side = DATA / "catalog.json", {}, {}
    for g, v in (json.loads(f.read_text())["tw"]["ind"].items() if f.exists() else ()):
        for mk, part in zip(("上市", "上櫃"), v):
            for x in part:
                kind[x[0]], side[x[0]] = g, mk
    return kind, side


def mark(tw, series, days, day, today, errors, old={}, was={}):
    """把注意累計 w、處置 p、觸發價 tr 寫進 tw，回傳 {市場: 注意公告到哪一天}，抓不到的市場不會出現。

    was 是每個市場上次成功讀到哪一天的公告。這次斷線時，差不超過一個交易日就沿用上次的標記，不要因為斷線就少了提醒；
    上次讀到的已經是最新一天，資料就是一樣的，照常算有抓到。"""
    seen, why = warned(today)
    jail = {}
    for mk in list(seen):
        try:  # 沒有處置日期就不知道次數要從哪天重算，所以整個市場都不顯示，不要給錯的
            jail.update(jailed(today, mk))
        except Exception as e:
            why.append(f"{mk}處置 {type(e).__name__}: {e}"[:200])
            del seen[mk]
    if why:
        errors["注意與處置"] = "；".join(why)
    # 交易日以 0050 為準，抓不到才用公告日湊
    days = days or sorted(set().union(*(v[0] for v in seen.values())) if seen else [])
    mine = set()
    for c, v in tw.items():
        terms = jail.get(c, [])
        now = [x for x in terms if x["t"] >= today.isoformat()]
        if now:
            v["p"], v["flag"] = max(now, key=lambda x: x["on"]), "處置"
        found = next(((max(d), h[c]) for d, h in seen.values() if c in h), None)
        if not found:
            continue
        upto, hits = found  # 公告比收盤晚出來，只算到公告出來的那天，不要把還沒公告當成沒有
        since = max((x["on"] for x in terms), default="")
        w = progress({d: h[0] for d, h in hits.items()}, [d for d in days if since < d <= upto][-30:])
        last = max(hits)
        if not w["d"] and last != upto:
            continue
        v["w"] = {**w, "on": last, "why": hits[last][1][:160]}
        if last == upto:
            v.setdefault("flag", "注意")
        if w["k"] == 1:
            mine.add(c)
    kind, side = industries()
    back = days[-2] if len(days) > 1 else day
    for c, v in old.items():  # 這次抓不到的市場，還沒結束的處置和最近的注意沿用上次的
        if c not in tw or side.get(c) in seen:
            continue
        if v.get("p") and v["p"]["t"] >= today.isoformat():
            tw[c].update(p=v["p"], flag="處置")
        if was.get(side.get(c), "") >= back:
            if v.get("w"):
                tw[c]["w"] = {**v["w"], **({} if was[side[c]] >= day else {"at": was[side[c]]})}  # at：天數只算到那一天
            if v.get("flag") == "注意":
                tw[c].setdefault("flag", "注意")
    for c, both in triggers({c: s for c, s in series.items() if tw.get(c, {}).get("date") == day}, kind, side, {c: v["pe"][0] for c, v in tw.items() if v.get("pe")}).items():
        tw[c]["tr"] = both

    try:  # 官方名單只用來核對。官方有而自己沒算到的，以官方為準
        real = official()
        for c in real & set(tw):
            tw[c].setdefault("w", {"a": 0, "b": 0, "c": 0, "d": 0, "on": day, "why": ""})["k"] = 1
            tw[c]["w"]["off"] = 1
        print(f"再一次就處置：自己算 {len(mine)}，官方 {len(real)}，只有自己 {sorted(mine - real)}，只有官方 {sorted(real - mine)}")
    except Exception as e:
        errors["官方處置預警"] = f"{type(e).__name__}: {e}"[:200]
    return {**{m: d for m, d in was.items() if d >= day}, **{m: max(seen[m][0]) for m in seen}}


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
    for c, (h0, h) in (json.loads((DATA / "us-h.json").read_text()) if (DATA / "us-h.json").exists() else {}).items():
        if c in old.get("us", {}):
            old["us"][c].update(h=h, h0=h0)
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
    today = taipei()

    def trading_days():
        rows = finmind("TaiwanStockPrice", "0050", (today - dt.timedelta(days=70)).isoformat())
        return sorted({x["date"] for x in rows if x["close"] > 0 and x["date"] <= day} | {day})
    days = attempt("交易日", trading_days, [])
    attempt("補歷史收盤", lambda: backfill(days[-26:]), None)
    attempt("公司名單", refresh, None)
    factors = exright(today, errors)
    dated, old_tw = series_tw(factors), old.get("tw", {})
    series = {c: [round(p, 4) for _, p in v] for c, v in dated.items()}
    # 有一個市場抓不到時，先沿用上次的價格（每檔都帶著自己的日期）
    tw = {} if a and b else {c: {k: x for k, x in v.items() if k not in EXTRA} for c, v in old_tw.items()}
    for got in (a, b):
        for c, p in (got[1] if got else {}).items():
            tw[c] = {"date": got[0], "close": p, **stats(series[c])}
    for c, (seen, p) in last_seen(DAILY).items():
        tw.setdefault(c, {"date": seen, "close": p, **stats(series[c])})
    check(tw, factors, errors)
    for c in listed("watchlist.txt"):
        if c in tw and len(series.get(c, [])) > 1:
            tw[c].update(h=[round(p, 2) for p in series[c][-CHART_DAYS:]], h0=dated[c][-CHART_DAYS:][0][0])
    have, otc = known(), set(b[1]) if b else set()
    for c in tw:
        if c not in have:
            was = old_tw.get(c, {}).get("new")
            tw[c]["new"] = [NAMES[c], "上櫃" if c in otc else "上市"] if c in NAMES else was or [c, "上市"]
    miss = credit(tw)
    if miss:  # 抓不到的就沿用上次的，不要因為一次斷線就少了提醒
        errors["信用交易名單"] = "；".join(f"{k} {v}" for k, v in miss.items())[:300]
        for c in tw:
            tw[c].update({k: v for k, v in old_tw.get(c, {}).items() if k in miss and (k != "st" or v[1] >= today.isoformat())})
    soon = ahead(today, errors)
    for c in tw:
        v = soon.get(c) or old_tw.get(c, {}).get("x")  # 抓不到就先用上次的
        if v and v[0] >= today.isoformat():
            tw[c]["x"] = v
    f, year = DATA / "events.json", (today - dt.timedelta(days=370)).isoformat()
    bonus = {c for c, v in (json.loads(f.read_text()) if f.exists() else {}).items() if any(e[0] >= year and e[2] == "r" and e[1] < .95 for e in v)}
    for key, name, fn in (("rv", "月營收", revenue), ("pe", "本益比", ratios)):
        got = attempt(name, fn, None)
        for c in tw:  # 抓不到就先用上次的，資料裡帶著月份
            v = got.get(c) if got else old_tw.get(c, {}).get(key)
            if key == "pe" and v and v[1] and c in bonus:
                v = [*v[:3], 1]  # 交易所的殖利率把股票股利也算進去，有配股的要標出來
            if v:
                tw[c][key] = v
    was = {**old.get("seen", {}), **old.get("seen0", {})}  # seen0 是上次成功讀到哪一天，抓不到的那幾次也會留著
    upto = attempt("注意與處置", lambda: mark(tw, series, days, day, today, errors, old_tw, was), {})  # 要先有本益比
    attempt("重大訊息", lambda: news(today), None)
    attempt("0050 收盤", bench, None)
    attempt("期貨", futures, None)

    series, usa = history(DAILY_US), {}
    old_us = {c: v for c, v in old.get("us", {}).items() if isinstance(v, dict)}
    for c, (p, ch) in (got_us[1] if got_us else {}).items():
        usa[c] = {"date": got_us[0], "close": p, **stats(series[c]), "d1": ch}
    fresh = watch(due_us(old_us, day > old.get("date", "9999")), watch_us, old_us, "美股追蹤清單", errors)
    for c, v in [*old_us.items(), *fresh.items()]:
        if v["date"] >= usa.get(c, {}).get("date", ""):
            usa[c] = v
    # 太舊的價格不留，免得拿來算錢
    last = max((v["date"] for v in usa.values()), default="2000-01-01")
    limit = (dt.date.fromisoformat(last) - dt.timedelta(days=7)).isoformat()
    usa = {c: v for c, v in usa.items() if v["date"] >= limit}
    save(DATA / "us-h.json", {c: [v["h0"], v["h"]] for c, v in usa.items() if v.get("h")})
    usa = {c: {k: x for k, x in v.items() if k not in ("h", "h0")} for c, v in usa.items()}
    stamp = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    ver = DATA / "ver.json"  # 開著的網頁每幾分鐘看一次這個小檔案，就知道有沒有新的。t 是行情，m 是大盤（macro.py 寫的）
    save(ver, {**(json.loads(ver.read_text()) if ver.exists() else {}), "t": stamp})
    save(DATA / "took.json", SPENT)
    save(DATA / "latest.json", {
        "date": day, "updated": stamp,
        "errors": errors, "seen": upto, "seen0": {**was, **upto}, "fx": attempt("美元匯率", fx, old.get("fx")), "tw": tw, "us": usa})
    print(f"{day}：台股 {len(tw)} 檔，美股 {len(usa)} 檔，失敗來源 {list(errors) or '無'}")


if __name__ == "__main__":
    main()
