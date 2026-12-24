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

    def test_inst5(self):
        rows = [{"date": f"2026-12-{d}", "name": n, "buy": 3000, "sell": 1000}
                for d in range(15, 21) for n in ("Foreign_Investor", "Investment_Trust", "Dealer_self", "Dealer_Hedging")]
        self.assertEqual(u.inst5(rows), [10, 10, 20])
        self.assertIsNone(u.inst5(rows[:8]))


class Run(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        root = pathlib.Path(self.dir.name)
        (root / "watchlist.txt").write_text("2049 # 上銀\n")
        self.keep = {k: getattr(u, k) for k in ("ROOT", "DATA", "DAILY", "DAILY_US", "get")}
        u.ROOT, u.DATA, u.DAILY, u.DAILY_US = root, root / "data", root / "data/daily", root / "data/daily-us"
        (root / "watchlist-us.txt").write_text("VOO\n")
        self.down = set()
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
            return [{"Code": "2049", "Name": "上銀"}]
        if "punish" in url or "disposal" in url:
            return [{"SecuritiesCompanyCode": "8272"}] if "disposal" in url else []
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
        return json.loads((u.DATA / "latest.json").read_text())

    def test_full_run(self):
        u.main()
        d = self.latest()
        self.assertEqual((d["date"], d["errors"]), ("2026-12-21", {}))
        self.assertEqual(d["tw"]["2330"]["close"], 2200)
        self.assertIsNone(d["tw"]["2330"]["ma20"])
        self.assertEqual(d["tw"]["2049"]["ma20"], 311.5)
        self.assertEqual((d["tw"]["2049"]["flag"], d["tw"]["8272"]["flag"]), ("注意", "處置"))
        self.assertEqual((d["us"]["NVDA"]["close"], d["us"]["NVDA"]["d1"]), (119.13, -3.632))
        self.assertEqual(d["us"]["NVDA"]["date"], "2026-12-18")
        self.assertEqual((d["us"]["VOO"]["close"], d["us"]["VOO"]["ma20"], len(d["us"]["VOO"]["h"])), (621, 611.5, 21))
        self.assertEqual(d["fx"], {"date": "2026-12-21", "usd": 33.05})
        self.assertEqual((d["tw"]["2049"]["h0"], d["tw"]["2049"]["h"][-1]), ("2026-12-01", 321))

    def test_newer_twse_source_wins(self):
        self.csv = '"日期","證券代號","收盤價"\n"1151222","2330","2,300.00"\n'
        u.main()
        self.assertEqual((self.latest()["tw"]["2330"]["date"], self.latest()["tw"]["2330"]["close"]), ("2026-12-22", 2300))

    def test_finmind_down_keeps_old_history(self):
        u.main()
        self.down = {"finmind"}
        u.main()
        d = self.latest()
        self.assertEqual((d["tw"]["2049"]["ma20"], d["us"]["VOO"]["close"], d["fx"]["usd"]), (311.5, 621, 33.05))
        self.assertIn("台股追蹤清單", d["errors"])

    def test_rerun_same_day_does_not_double_count(self):
        u.main(); u.main()
        self.assertEqual((len(list(u.DAILY.glob('*'))), len(list(u.DAILY_US.glob('*')))), (1, 1))

    def test_one_source_down_keeps_the_rest(self):
        u.main()
        self.down = {"US-Stock-Symbols", "tpex"}
        u.main()
        d = self.latest()
        self.assertEqual(set(d["errors"]), {"上櫃收盤", "注意與處置", "美股收盤"})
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
