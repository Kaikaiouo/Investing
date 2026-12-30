import json
import pathlib
import tempfile
import unittest

import update as u


class Parse(unittest.TestCase):
    def test_num(self):
        self.assertEqual(u.num("1,630.00"), 1630)
        self.assertEqual(u.num("+12.5"), 12.5)
        self.assertIsNone(u.num("--"))
        self.assertIsNone(u.num(""))

    def test_iso(self):
        self.assertEqual(u.iso("1151221"), "2026-12-21")
        self.assertEqual(u.iso("20261221"), "2026-12-21")
        self.assertEqual(u.iso("2026-12-21"), "2026-12-21")
        with self.assertRaises(ValueError):
            u.iso("")

    def test_quotes_drop_warrants_and_untraded(self):
        rows = [{"Date": "1151221", "Code": c, "ClosingPrice": p} for c, p in
                [("2049", "382.50"), ("0050", "100"), ("00981A", "20"), ("030001", "1.2"), ("1234", "--")]]
        self.assertEqual(u.quotes(rows, ["Code"], ["ClosingPrice"], ["Date"]),
                         ("2026-12-21", {"2049": 382.5, "0050": 100, "00981A": 20}))

    def test_changed_field_name_is_reported(self):
        with self.assertRaisesRegex(KeyError, "Closing"):
            u.quotes([{"Date": "1151221", "Code": "2049", "Closing": "1"}], ["Code"], ["ClosingPrice"], ["Date"])

    def test_stats_never_guess(self):
        s = u.stats([100] * 19 + [110])
        self.assertEqual((s["ma5"], s["ma20"], s["d1"], s["d20"]), (102, 100.5, 10, None))
        self.assertIsNone(u.stats([1, 2, 3])["ma5"])

    def test_restore_dividend_and_split(self):
        pts = [("D1", 100), ("D2", 95), ("D3", 19)]
        self.assertEqual([round(p, 2) for _, p in u.restore(pts, {"D2": .95, "D3": .2, "D9": .5})], [19, 19, 19])
        self.assertEqual(u.restore(pts, None), pts)


class Fetch(unittest.TestCase):
    def test_gzip(self):
        """壓縮過的和沒壓縮的都要讀得懂"""
        import gzip, http.server, threading
        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                b, z = "[{\"名稱\": \"台積電\"}]".encode(), "gzip" in self.headers.get("Accept-Encoding", "") and self.path == "/z"
                b = gzip.compress(b) if z else b
                self.send_response(200)
                if z:
                    self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def log_message(self, *a):
                pass
        s = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        try:
            for p in ("z", "plain"):
                self.assertEqual(u.get(f"http://127.0.0.1:{s.server_port}/{p}", tries=1), [{"名稱": "台積電"}])
        finally:
            s.shutdown()
            s.server_close()


class Disposal(unittest.TestCase):
    days = [f"D{i:02d}" for i in range(30)]

    def run_on(self, back, clause=1):
        return u.progress({self.days[-1 - i]: {clause} for i in back}, self.days)

    def test_clauses(self):
        self.assertEqual(u.clauses("甲﹝第一款﹞乙(第十一款)丙(第十款)丁(第八款)"), {1, 11, 10, 8})

    def test_paths(self):
        self.assertEqual(self.run_on([0, 1])["k"], 1)          # 第一款已經連續兩天
        self.assertEqual(self.run_on([0, 1], 4)["k"], 3)       # 不是第一款，最快靠之後連三天第一款
        self.assertEqual(self.run_on([0, 1, 2, 3], 4)["k"], 1)  # 連續四天第一到八款
        self.assertEqual(self.run_on([0, 2, 4, 6, 8])["k"], 1)  # 九天內五次
        self.assertEqual(self.run_on([1, 3, 5, 7, 9], 4)["k"], 2)  # 第十天的那次明天就滾出去了
        self.assertEqual(self.run_on([0, 1, 2, 3], 11), {"a": 0, "b": 0, "c": 0, "d": 0, "k": 3})  # 第十一款不算

    def test_trigger_price(self):
        flat = {str(1000 + i): [100] * 6 for i in range(50)}
        up = [100, 107, 114.49, 122.5043, 131.0796, 131.0796]  # 五天相加 28%
        t = u.triggers({**flat, "9999": up}, {})
        self.assertAlmostEqual(t["9999"][0], 131.0796 * 1.07, delta=.8)
        self.assertIsNone(t["9999"][1])
        self.assertNotIn("1000", t)

    def test_unbroken(self):
        self.assertEqual(u.unbroken("2330", [100, 25, 26]), [25, 26])
        self.assertEqual(u.unbroken("2330", [100, 110, 99]), [100, 110, 99])


class Run(unittest.TestCase):
    raise_ = 1
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        root = pathlib.Path(self.dir.name)
        (root / "watchlist.txt").write_text("2049 # 上銀\n")
        self.keep = {k: getattr(u, k) for k in ("ROOT", "DATA", "DAILY", "DAILY_US", "get")}
        self.keep.update(PAUSE=u.PAUSE, taipei=u.taipei, early=u.early)
        u.PAUSE, u.taipei, u.early = 0, lambda: u.dt.date(2026, 12, 21), lambda: False
        u.ROOT, u.DATA, u.DAILY, u.DAILY_US = root, root / "data", root / "data/daily", root / "data/daily-us"
        (root / "watchlist-us.txt").write_text("VOO\n")
        self.down, self.ex = set(), []
        (root / "data").mkdir()
        (root / "data/catalog.json").write_text(json.dumps({"tw": {"ind": {"電機機械": [[], [["2049", "舊名"]]], "其他": [[["9999", "下市的"]], []]}, "etf": {}}, "us": {"ind": {"科技": [["AAPL"] and [["AAPL", "Apple"]], []]}}}))
        self.csv = '"日期","證券代號","證券名稱","收盤價"\n"1151218","2330","台積電","1.00"\n'
        u.get = self.fake

    def tearDown(self):
        for k, v in self.keep.items():
            setattr(u, k, v)
        self.dir.cleanup()

    def fake(self, url, tries=3, text=False):
        for d in self.down:
            if d in url:
                raise OSError("斷線")
        if text:
            return self.csv
        if "STOCK_DAY_ALL" in url:
            return [{"Date": "1151221", "Code": "2049", "ClosingPrice": "382.5"}, {"Date": "1151221", "Code": "2330", "ClosingPrice": "2,200"}]
        if "daily_close_quotes" in url:
            return [{"Date": "1151221", "SecuritiesCompanyCode": "8272", "Close": "150"}]
        if "announcement/notice" in url:
            return {"fields": ["證券代號", "注意交易資訊", "日期"], "data": [["2049", "漲幅達36%﹝第一款﹞", "115.12.20"], ["2049", "漲幅達36%﹝第一款﹞", "115.12.21"]]}
        if "bulletin/attention" in url:
            return {"tables": [{"fields": ["證券代號", "注意交易資訊", "公告日期"], "data": [["8272", "價差(第十一款)", "115/12/18"]]}]}
        if "announcement/punish" in url:
            return {"fields": ["公布日期", "證券代號", "處置起迄時間", "處置措施", "處置內容"], "data": []}
        if "bulletin/disposal" in url:
            return {"tables": [{"fields": ["公布日期", "證券代號", "處置起訖時間", "處置措施", "處置內容"], "data": [
                ["115/12/18", "8272", "115/12/21~115/12/28", "再次處置", "約每2分鐘撮合一次"], ["115/12/21", "", "", "", "本日無處置資料"]]}]}
        if "notetrans" in url:
            return [{"Code": "2049"}]
        if "warning_note" in url:
            return []
        if "MI_INDEX" in url:
            return {"tables": [{"title": "大盤"}, {"title": "每日收盤行情", "fields": ["證券代號", "收盤價"], "data": [["2330", "2,100"], ["2049", "380"], ["030001", "1"]]}]}
        if "afterTrading/otc" in url:
            return {"tables": [{"date": url.split("date=")[1][:10], "fields": ["代號", "收盤 "], "data": [["8069", "200"], ["8272", "140"]]}]}
        if "DailyMarketReportFut" in url:
            row = lambda k, m, p, s="一般": {"Date": "20261221", "Contract": k, "ContractMonth(Week)": m, "SettlementPrice": p, "Last": "38306", "%": "2.52%", "OpenInterest": "9", "TradingSession": s}
            return [row("TX", "202701", "38287"), row("TX", "202701", "NULL", "盤後"), row("TX", "202612W4", "38200"), row("MTX", "202701", "38287"),
                    row("TMF", "202702", "38434"), row("TMF", "202701", "38287"), row("CDF", "202701", "2070"), row("QFF", "202701", "2070"), row("CD1", "202701", "1")]
        if "IndexFuturesAnd" in url:
            return [{"Contract": n, "InitialMargin": str(im * self.raise_), "MaintenanceMargin": str(mm)} for n, im, mm in (("臺股期貨", 701000, 538000), ("小型臺指", 175250, 134500), ("微型臺指期貨", 35050, 26900), ("電子期貨", 1, 1))]
        if "SingleStockFutures" in url:
            return [{"Contract": k, "UnderlyingSecurityCode": "2330", "ContractName": n, "InitialMarginRate": "13.50%", "MaintenanceMarginRate": "10.35%"} for k, n in (("CDF", "台積電期貨"), ("QFF", "小型台積電期貨"), ("ZZF", "沒有行情期貨"))]
        if "productsExempted" in url:
            return [{"TickerSymbol": "TX", "IsProductsExemptedFromLiquidationOnBehalfOfAPrincipalInTheAfterHourSession": "是"}, {"TickerSymbol": "UDF", "IsProductsExemptedFromLiquidationOnBehalfOfAPrincipalInTheAfterHourSession": "否"}]
        if "holidaySchedule" in url:
            return {"fields": ["日期", "名稱", "說明"], "data": [["2027-01-01", "開國紀念日", "放假"], ["2027-01-04", "國曆新年開始交易日", ""], ["2027-02-02", "市場無交易，僅辦理結算交割作業。", ""]]}
        if "t187ap05" in url:
            row = {"資料年月": "11511", "公司代號": "2049" if "_L" in url else "8272", "營業收入-當月營收": "120", "營業收入-上月營收": "100",
                   "營業收入-去年當月營收": "150" if "_L" in url else "0", "累計營業收入-當月累計營收": "1100", "累計營業收入-去年累計營收": "1000"}
            return [row] * 300
        if "t187ap04" in url:
            return [{"主旨 ": "澄清媒體\r\n報導", "公司代號": "2049", "發言日期": "1151220", "發言時間": "5500", "說明": "6.報導內容:甲\n7.發生緣由:並無\n此事。\n8.因應措施:無"}] if "_L" in url else [
                {"主旨": "太舊了", "SecuritiesCompanyCode": "8272", "發言日期": "1151101", "發言時間": "100000", "說明": ""}]
        if "t187ap03" in url:
            return ([{"公司代號": "2049", "公司簡稱": "上銀*", "產業別": "05"}] if "_L" in url else [{"SecuritiesCompanyCode": "8272", "CompanyAbbreviation": "全景軟體", "SecuritiesIndustryCode": "30"}]) * 800
        if "TWT48U" in url:
            return {"fields": ["除權除息日期", "股票代號", "名稱", "除權息", "無償配股率", "現金增資配股率", "現金增資認購價", "現金股利"], "data": [
                ["116年01月07日", "2330", "台積電", "息", "0.00000000", "0.00000000", "0.00000000", "<p>待公告實際收益分配金額</p>"], ["115年12月30日", "2049", "上銀", "權息", "0.05000000", "0", "0", "3.50000000"],
                ["116年03月30日", "2049", "上銀", "息", "0", "0", "0", "9"], ["115年12月18日", "2330", "台積電", "息", "0", "0", "0", "6"]]}
        if "exright_prepost" in url:
            return [{"ExRrightsExDividendDate": "1151229", "SecuritiesCompanyCode": "8272", "ExRrightsExDividend": "除權", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0.1", "CashDividend": "0.00"}]
        if "TWT49U" in url:
            return {"fields": ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價"], "data": self.ex}
        if any(x in url for x in ("TWTAUU", "TWTB8U", "TWTCAU")):
            return {"stat": "很抱歉，沒有符合條件的資料!"}
        if any(x in url for x in ("exDailyQ", "revivt", "pvChgRslt", "etfSplitRslt", "etfRvsRslt")):
            return {"tables": [{"fields": [], "data": []}]}
        if "BWIBBU" in url or "peratio" in url:
            return []
        if any(x in url for x in ("MARGN", "margin", "BFI84U")):
            return []
        if "InstitutionalInvestors" in url:
            return {"status": 200, "data": []}
        if "api.github.com" in url:
            return [{"commit": {"committer": {"date": "2026-12-20T00:19:00Z"}}}]
        if "ExchangeRate" in url:
            return {"status": 200, "data": [{"date": "2026-12-21", "spot_buy": 33.0, "spot_sell": 33.1}]}
        if "USStockPrice" in url:
            return {"status": 200, "data": [{"date": f"2026-12-{d:02d}", "Close": 600.0 + d} for d in range(1, 22)]}
        if "TaiwanStockPrice" in url:
            return {"status": 200, "data": [{"date": f"2026-12-{d:02d}", "close": 300 + d} for d in range(1, 22)]}
        return [{"symbol": "NVDA", "lastsale": "$119.13", "pctchange": "-3.632%", "marketCap": "2859120000000.00"}]

    def latest(self):
        d, h = json.loads((u.DATA / "latest.json").read_text()), json.loads((u.DATA / "us-h.json").read_text())
        self.assertFalse(any("h" in v for v in d["us"].values()))  # 走勢另外放，主檔才不會太大
        for c, (h0, x) in h.items():
            d["us"][c].update(h=x, h0=h0)
        return d

    def test_full_run(self):
        u.main()
        d = self.latest()
        self.assertEqual((d["date"], set(d["errors"]), set(d["seen"])), ("2026-12-21", {"信用交易名單", "本益比"}, {"上市", "上櫃"}))
        self.assertEqual(d["tw"]["2330"]["close"], 2200)
        self.assertEqual(d["tw"]["2330"]["ma20"], 2105)  # 前 19 天是補回來的 2,100
        self.assertEqual((d["tw"]["2049"]["w"]["a"], d["tw"]["2049"]["w"]["k"], d["tw"]["2049"]["w"]["off"]), (2, 1, 1))
        self.assertEqual({k: d["tw"]["8272"]["p"][k] for k in ("t", "m", "full", "again")}, {"t": "2026-12-28", "m": 2, "full": True, "again": True})
        self.assertEqual((d["tw"]["8272"]["w"]["d"], d["tw"]["8272"]["flag"]), (0, "處置"))  # 第十一款不列入累計
        self.assertEqual(d["tw"]["2049"]["ma20"], 380.12)
        self.assertEqual((d["tw"]["2049"]["flag"], d["tw"]["8272"]["flag"]), ("注意", "處置"))
        self.assertEqual((d["us"]["NVDA"]["close"], d["us"]["NVDA"]["d1"]), (119.13, -3.632))
        self.assertEqual(d["us"]["NVDA"]["date"], "2026-12-18")
        self.assertEqual((d["us"]["VOO"]["close"], d["us"]["VOO"]["ma20"], len(d["us"]["VOO"]["h"])), (621, 611.5, 21))
        self.assertEqual(d["fx"], {"date": "2026-12-21", "usd": 33.05})
        self.assertEqual((d["tw"]["2049"]["h0"], d["tw"]["2049"]["h"][-1]), ("2026-12-01", 382.5))

    def test_dividends_ahead(self):
        """還沒到的除權息：最近的一次、金額沒公告的是 None、已經過了的不要；抓不到就用上次的"""
        u.main()
        tw = self.latest()["tw"]
        self.assertEqual((tw["2330"]["x"], tw["2049"]["x"], tw["8272"]["x"]), (["2027-01-07", None, 0, 0], ["2026-12-30", 3.5, .05, 0], ["2026-12-29", 0, 0, .1]))
        self.down = {"TWT48U"}
        u.main()
        d = self.latest()
        self.assertEqual((d["tw"]["2049"]["x"][1], "上市除權息預告" in d["errors"]), (3.5, True))

    def test_otc_has_a_second_source(self):
        """開放資料傳到一半斷掉的時候，改用官網的當日表；表是空的（還沒收盤）就往前一天找"""
        keep, u.OTC_MIN = u.OTC_MIN, 1
        fake, self.down = self.fake, {"tpex_mainboard_daily_close_quotes"}
        u.get = lambda url, tries=3, text=False: {"tables": [{"date": "115/12/21", "fields": ["代號", "收盤 "], "data": []}]} if "afterTrading/otc?date=2026/12/21" in url and self.shut else fake(url, tries, text)
        try:
            self.shut = False
            u.main()
            d = self.latest()
            self.assertEqual((d["tw"]["8272"]["date"], d["tw"]["8272"]["close"], "上櫃收盤" in d["errors"]), ("2026-12-21", 140, False))
            self.shut = True
            self.assertEqual(u.tpex(), ("2026-12-20", {"8069": 200.0, "8272": 140.0}))
            self.down.clear()
            real = u.get
            u.get = lambda url, tries=3, text=False: [{**r, "Date": "1151218"} for r in real(url)] if "tpex_mainboard_daily_close_quotes" in url else real(url, tries, text)
            self.assertEqual(u.tpex()[0], "2026-12-20")  # 開放資料比官網舊，用官網的
            self.shut = False
            self.assertEqual(u.tpex()[0], "2026-12-21")
            u.early = lambda: True  # 還沒收盤，查得到今天的也不能用
            self.assertEqual(u.tpex()[0], "2026-12-20")
            u.early = lambda: False
            self.down.add("afterTrading/otc")
            self.assertEqual(u.tpex()[0], "2026-12-18")  # 官網斷線，就先用開放資料的
            u.get = real
            self.down.add("tpex_mainboard_daily_close_quotes")
            with self.assertRaises(OSError):
                u.tpex()
        finally:
            u.OTC_MIN = keep

    def test_us_skips_what_is_already_new(self):
        """已經是最新一天的美股不重抓；有新的台股收盤時，S&P 500 先不抓，讓收盤價早點出去"""
        seen = []
        u.get = lambda url, tries=3, text=False: (seen.append(url), self.fake(url, tries, text))[1]
        us = lambda: sorted({x.split("data_id=")[1].split("&")[0] for x in seen if "USStockPrice" in x})
        u.main()
        first = us()
        self.assertTrue({"SPY", "VOO"} < set(first))
        seen.clear(); u.main()
        self.assertEqual(us(), ["SPY"])
        old = {c: {**v, "date": "2026-12-18"} for c, v in self.latest()["us"].items()}
        self.assertEqual((u.due_us(old, True), u.due_us(old, False)[0]), (["VOO"], "VOO"))
        self.assertGreater(len(u.due_us(old, False)), 1)
        self.down = {"USStockPrice"}
        self.assertGreater(len(u.due_us(self.latest()["us"], False)), 1)  # 不知道最新是哪一天，就全部都抓

    def test_warnings_survive_one_bad_run(self):
        """不能融資融券、停止融券、處置中：斷線一次還是要提醒；已經過期的就不要再提醒"""
        keep, u.credit = u.credit, lambda tw: tw["2049"].update(cr=0) or tw["8272"].update(st=["2026-12-20", "2026-12-28"]) or tw["2330"].update(st=["2026-12-01", "2026-12-21"], adj=1) or {}
        try:
            u.main()
        finally:
            u.credit = keep
        self.assertEqual(self.latest()["tw"]["8272"]["flag"], "處置")
        self.down, u.taipei = {"MARGN", "margin_trading_adjust", "BFI84U", "bulletin/disposal"}, lambda: u.dt.date(2026, 12, 22)
        u.main()
        d = self.latest()
        tw = d["tw"]
        self.assertTrue({"信用交易名單", "注意與處置"} <= set(d["errors"]))
        self.assertEqual((tw["2049"]["cr"], tw["8272"]["st"], tw["2330"]["adj"], "st" in tw["2330"]), (0, ["2026-12-20", "2026-12-28"], 1, False))
        self.assertEqual((tw["8272"]["flag"], tw["8272"]["p"]["t"]), ("處置", "2026-12-28"))
        u.taipei = lambda: u.dt.date(2026, 12, 29)
        u.main()
        self.assertFalse({"p", "st"} & set(self.latest()["tw"]["8272"]))

    def test_attention_survives_one_bad_run(self):
        """列為注意的股票，斷線一次還是要標出來；隔天還斷線就寫明算到哪一天；再久就不留"""
        u.main()
        good = self.latest()["tw"]["2049"]
        self.assertEqual((good["flag"], self.latest()["seen0"]["上市"]), ("注意", "2026-12-21"))
        self.down = {"announcement/notice", "notetrans"}
        u.main()
        d = self.latest()
        self.assertEqual((d["tw"]["2049"]["flag"], d["tw"]["2049"]["w"], d["seen"]["上市"], "注意與處置" in d["errors"]), ("注意", good["w"], "2026-12-21", True))
        f = u.DATA / "latest.json"
        for was, want in (("2026-12-20", ("注意", "2026-12-20")), ("2026-12-01", (None, None))):
            u.save(f, {**d, "seen": {}, "seen0": {"上市": was}})
            u.main()
            n = self.latest()
            v = n["tw"]["2049"]
            self.assertEqual(((v.get("flag"), v.get("w", {}).get("at")), "上市" in n["seen"], n["seen0"]["上市"]), (want, False, was))

    def test_credit_lists_fail_one_by_one(self):
        """三份名單分開抓，只有斷線的那一份沿用上次的"""
        fake = lambda url, tries=3, text=False: ([{"股票代號": str(1000 + i)} for i in range(600)] if "MI_MARGN" in url else [{"SecuritiesCompanyCode": str(8000 + i)} for i in range(400)] if "margin_balance" in url
            else [{"Code": "1001", "StartDate": "1151220", "EndDate": "1151231"}] if "BFI84U" in url else [{"SecuritiesCompanyCode": "8001", "ShortSaleSuspensionStartDate": "", "ShortSaleSuspensionEndDate": ""}] if "trading_term" in url else self.boom())
        keep, u.get, u.taipei = u.get, fake, lambda: u.dt.date(2026, 12, 21)
        try:
            tw = {"1001": {}, "8001": {}, "9999": {}}
            miss = u.credit(tw)
        finally:
            u.get = keep
        self.assertEqual((list(miss), tw), (["adj"], {"1001": {"st": ["2026-12-20", "2026-12-31"]}, "8001": {}, "9999": {"cr": 0}}))

    def boom(self):
        raise OSError("斷線")

    def test_dividend_is_not_a_fall(self):
        self.ex = [["115年12月21日", "2049", "400.00", "380.00"]]
        u.main()
        d = self.latest()["tw"]["2049"]  # 前一天 380，除息後的基準是 361，收 382.5 是漲
        self.assertEqual((d["d1"], d["h"][-2:]), (6.0, [361, 382.5]))

    def test_official_change_wins(self):
        real = u.twse
        u.twse = lambda: (lambda got: (u.CHG.update({("2026-12-21", "2330"): 200.0}), got)[1])(real())
        try:
            u.main()
        finally:
            u.twse = real
            u.CHG.clear()
        self.assertEqual(self.latest()["tw"]["2330"]["d1"], 10.0)

    def test_company_list_follows_official(self):
        u.main()
        ind = json.loads((u.DATA / "catalog.json").read_text())["tw"]["ind"]
        self.assertEqual((ind["電機機械"], ind["資訊服務"], ind["其他"]), ([[["2049", "上銀"]], []], [[], [["8272", "全景軟體"]]], [[["9999", "下市的"]], []]))

    def test_us_source_that_stopped_is_not_used(self):
        u.taipei = lambda: u.dt.date(2026, 12, 26)
        u.main()
        d = self.latest()
        self.assertIn("停在 2026-12-18", d["errors"]["美股收盤"])
        self.assertNotIn("NVDA", d["us"])
        self.assertEqual(sorted(d["us"]), ["AAPL", "VOO"])

    def test_futures(self):
        u.main()
        read = lambda: json.loads((u.DATA / "futures.json").read_text())
        f = read()
        self.assertEqual(f["idx"]["TMF"], {"im": 35050, "mm": 26900, "m": [["202701", 38287, 38306, 2.52, 9], ["202702", 38434, 38306, 2.52, 9]]})
        self.assertEqual(len(f["idx"]["TX"]["m"]), 1)  # 不要盤後，也不要週契約
        self.assertEqual({k: (v["u"], v["im"], v["mm"]) for k, v in f["stk"].items()}, {"CDF": (2000, 13.5, 10.35), "QFF": (100, 13.5, 10.35)})
        self.assertEqual((f["off"], f["free"], f["chg"], f["date"]), (["2027-01-01", "2027-02-02"], ["TX"], {}, "2026-12-21"))
        self.raise_ = 2
        u.main()
        self.assertEqual(read()["chg"]["TMF"], ["2026-12-21", 35050, 70100])
        u.main()
        self.assertIn("TMF", read()["chg"])  # 14 天內都還提醒

    def test_revenue_and_news(self):
        u.main(); u.main()
        d, n = self.latest()["tw"], json.loads((u.DATA / "news.json").read_text())
        self.assertEqual(d["2049"]["rv"], ["2026-11", 120, -20.0, 20.0, 10.0])
        self.assertIsNone(d["8272"]["rv"][2])  # 去年同月是零，不能算年增
        self.assertEqual(n["items"], {"2049": [["2026-12-20", "00:55", "澄清媒體 報導", "並無此事。"]]})
        self.down = {"t187ap05"}
        u.main()
        self.assertEqual(self.latest()["tw"]["2049"]["rv"][0], "2026-11")

    def test_notice_not_out_yet_does_not_reset_the_count(self):
        # 收盤價已經是 12/22，注意公告還停在 12/21，連續兩天不能被當成中斷
        self.csv = '"日期","證券代號","收盤價"\n"1151222","2330","2,300.00"\n'
        u.main()
        w = self.latest()["tw"]["2049"]["w"]
        self.assertEqual((w["a"], w["k"], self.latest()["seen"]["上市"]), (2, 1, "2026-12-21"))

    def test_newer_twse_source_wins(self):
        self.csv = '"日期","證券代號","收盤價"\n"1151222","2330","2,300.00"\n'
        u.main()
        self.assertEqual((self.latest()["tw"]["2330"]["date"], self.latest()["tw"]["2330"]["close"]), ("2026-12-22", 2300))

    def test_finmind_down_keeps_old_history(self):
        u.main()
        self.down = {"finmind"}
        u.main()
        d = self.latest()
        self.assertEqual((d["tw"]["2049"]["ma20"], d["us"]["VOO"]["close"], d["fx"]["usd"]), (380.12, 621, 33.05))
        self.assertIn("美股追蹤清單", d["errors"])

    def test_rerun_same_day_does_not_double_count(self):
        u.main(); u.main()
        self.assertEqual((len(list(u.DAILY.glob('*'))), len(list(u.DAILY_US.glob('*')))), (21, 1))

    def test_one_source_down_keeps_the_rest(self):
        u.main()
        self.down = {"US-Stock-Symbols", "tpex"}
        u.main()
        d = self.latest()
        self.assertEqual(set(d["errors"]), {"上櫃收盤", "注意與處置", "除權息", "公司名單", "美股收盤", "官方處置預警", "信用交易名單", "月營收", "本益比", "重大訊息", "上櫃除權息預告"})
        self.assertEqual(set(d["seen"]), {"上市"})
        self.assertEqual((d["tw"]["8272"]["p"]["t"], "w" in d["tw"]["8272"]), ("2026-12-28", False))  # 還沒結束的處置照樣提醒，累計次數會算錯所以不顯示
        self.assertIn("NVDA", d["us"])
        self.assertIn("2330", d["tw"])
        self.assertEqual(d["tw"]["8272"]["close"], 150)

    def test_both_exchanges_down_changes_nothing(self):
        u.main()
        before = self.latest()
        self.down = {"openapi", "www.twse"}
        with self.assertRaises(SystemExit):
            u.main()
        self.assertEqual(self.latest(), before)


if __name__ == "__main__":
    unittest.main()
