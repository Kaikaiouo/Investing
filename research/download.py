"""下載驗證用的歷史資料到 research/h。中斷了再跑一次會接著抓。

先決定每一年要看哪些股票：用前一年 11、12 月三天的成交金額挑最大的 150 檔，當時還不知道後來誰會漲，
也包含後來下市的。結果存在 universe.json，已經有就不重抓。
再抓每檔的股價和法人買賣超。FinMind 沒有金鑰時每小時約 300 次，全部約 650 檔要四個半小時。
"""
import datetime as dt
import json
import pathlib
import re
import sys
import time

import numpy as np

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
import update as u  # noqa: E402

UNI, OUT = HERE / "universe.json", HERE / "h"
ETF = ("0050 0056 006208 0051 0052 0053 0055 0057 006203 006204 00646 00662 00692 00701 00713 00730 00731 00733 00757 00850 00878 "
       "00881 00882 00885 00891 00892 00893 00895 00900 00905 00915 00918 00919 00929 00934 00936 00939 00940").split()
SIDE = {"Foreign_Investor": 0, "Investment_Trust": 1, "Dealer_self": 2, "Dealer_Hedging": 2, "Dealer": 2}


def number(v):
    s = str(v).replace(",", "").strip()
    return float(s) if re.fullmatch(r"-?\d+(\.\d+)?", s) else None


def turnover(day):
    """那一天每檔的成交金額，上市加上櫃。休市回傳空的"""
    urls = {"上市": f"https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={day:%Y%m%d}&type=ALLBUT0999&response=json",
            "上櫃": f"https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date={day:%Y/%m/%d}&type=EW&response=json"}
    out = {}
    for market, url in urls.items():
        seen = 0
        for t in u.get(url).get("tables") or []:
            f = [re.sub(r"<.*|\s", "", x) for x in t.get("fields") or []]
            at = [next((i for i, x in enumerate(f) if ok(x)), None) for ok in (lambda x: x in ("證券代號", "代號"), lambda x: x in ("證券名稱", "名稱"), lambda x: x.startswith("成交金額"))]
            if None in at:
                continue
            for r in t.get("data") or []:
                c, v = str(r[at[0]]).strip(), number(r[at[2]])
                if v and re.fullmatch(r"\d{4}|00\d{2,4}[A-Z]?", c):
                    out[c], seen = (v, str(r[at[1]]).strip(), market), seen + 1
        time.sleep(4)
        if not seen:
            return {}
    return out


def universe(last):
    uni = {}
    for y in range(2012, last + 1):
        total, name, used = {}, {}, []
        for m, d in ((11, 20), (12, 5), (12, 18)):
            day = dt.date(y - 1, m, d)
            for _ in range(6):
                got = turnover(day) if day.weekday() < 5 else {}
                if got:
                    break
                day += dt.timedelta(days=1)
            if got:
                used.append(str(day))
                for c, (v, n, k) in got.items():
                    total[c], name[c] = total.get(c, 0) + v, [n, k]
        top = sorted(total, key=lambda c: -total[c])[:150]
        uni[y] = {"days": used, "top": [[c, *name[c], round(total[c] / len(used) / 1e8, 2)] for c in top]}
        print(y, used, top[:5], flush=True)
    UNI.write_text(json.dumps(uni, ensure_ascii=False))


def stock(code):
    px = u.finmind("TaiwanStockPrice", code, "2005-01-01")
    if not px:
        return False
    net = {}
    for r in u.finmind("TaiwanStockInstitutionalInvestorsBuySell", code, "2005-01-01") or []:
        if r["name"] in SIDE:
            net.setdefault(r["date"], [0.0, 0.0, 0.0])[SIDE[r["name"]]] += (r["buy"] - r["sell"]) / 1000
    np.savez_compressed(OUT / f"{code}.npz", d=np.array([int(r["date"].replace("-", "")) for r in px], np.int32),
                        p=np.array([[r["open"], r["max"], r["min"], r["close"]] for r in px], np.float32),
                        v=np.array([r["Trading_Volume"] / 1000 for r in px], np.float32),
                        n=np.array([net.get(r["date"], [np.nan] * 3) for r in px], np.float32))
    return True


def main():
    OUT.mkdir(exist_ok=True)
    if not UNI.exists():
        universe(dt.date.today().year)
    years = {}
    for v in json.loads(UNI.read_text()).values():
        for c, *_ in v["top"]:
            years[c] = years.get(c, 0) + 1
    codes = [*sorted(years, key=lambda c: -years[c]), *(c for c in ETF if c not in years)]
    for i, c in enumerate(codes, 1):
        if not (OUT / f"{c}.npz").exists():
            print(f"{i}/{len(codes)} {c}", "" if stock(c) else "沒有股價", flush=True)
            time.sleep(24)


if __name__ == "__main__":
    main()
