import json
import pathlib
import tempfile
import unittest

import chips as c


def day(date, rows, ok=(1, 1)):
    return {"date": date, "ok": {"上市": ok[0], "上櫃": ok[1]}, "rows": rows}


class Cost(unittest.TestCase):
    def test_average_sell_and_restart(self):
        got = c.costs([100, 100, -50, -150, 40], [10, 20, 30, 30, 50])
        self.assertEqual(got, [(10, 100), (15, 200), (15, 150), (None, 0), (50, 40)])

    def test_selling_old_shares_does_not_make_a_cost(self):
        self.assertEqual(c.costs([-100, 10, 0, 5], [10, 20, 99, None]), [(None, 0), (20, 10), (20, 10), (20, 10)])

    def test_streak(self):
        self.assertEqual([c.streak(x) for x in ([1, -1, 2, 3], [5, -1, -2], [3, 0], [])], [2, -2, 0, 0])


class Build(unittest.TestCase):
    def test_summary_and_detail(self):
        days = [day(f"2026-12-{d}", {"2330": [p, p, 10, f, 0, 100 + f]}) for d, p, f in ((21, 100, 5), (22, 110, 5), (23, 105, -4), (24, 108, 0))]
        w = [{"date": "2026-12-21", "rows": {"2330": [500, 300, 1000]}}, {"date": "2026-12-24", "rows": {"2330": [520, 300, 1000]}}]
        s, d = c.build(days, w)
        v = s["tw"]["2330"]
        self.assertEqual(v["f"], [105, 6, .6, 0, 0, 6, 6, .6, 6])
        self.assertEqual(v["t"][:4], [None, 0, 0, 0])
        self.assertEqual(v["b"], [400, 52.0, 2.0, None, 107.67, 20, 2.0, 2, 1])
        self.assertEqual(d["2330"]["fc"], [100, 105, 105, 105])
        self.assertEqual(d["2330"]["b"], [["2026-12-21", 50.0, None], ["2026-12-24", 52.0, 107.67]])
        self.assertEqual(d["2330"]["bc"], [None, None, None, 107.67])

    def test_split_starts_over(self):
        days = [day("2026-12-23", {"2330": [1000, 1000, 1, 5, 5, 1]}), day("2026-12-24", {"2330": [100, 100, 1, 5, 0, 1]})]
        s, d = c.build(days, [])
        self.assertEqual((s["tw"]["2330"]["f"][:3], s["tw"]["2330"]["t"][0], d["2330"]["c"]), ([100, 5, None], None, [100]))
        self.assertNotIn("b", s["tw"]["2330"])

    def test_dividend_lowers_the_cost(self):
        days = [day("2026-12-23", {"2330": [100, 100, 1, 5, 0, 1]}), day("2026-12-24", {"2330": [96, 96, 1, 0, 0, 1]})]
        s, d = c.build(days, [], {"2330": {"2026-12-24": .95}})
        self.assertEqual((s["tw"]["2330"]["f"][0], d["2330"]["c"]), (95, [95, 96]))
        s, d = c.build(days, [], {"2330": {"2026-12-24": .5}})  # 分割，張數不能接著算
        self.assertEqual((s["tw"]["2330"]["f"][0], d["2330"]["c"]), (None, [96]))

    def test_bonus_shares_are_not_purchases(self):
        """6669 那一週配股，總張數變 2.76 倍，大戶比例沒變，就不算買進"""
        days = [day(f"2026-10-{n:02}", {"6669": [p, p, 10, 0, 0, 1]}) for n, p in ((2, 1900), (9, 1950), (16, 1900))]
        w = [{"date": f"2026-10-{n:02}", "rows": {"6669": r}} for n, r in ((2, [100000, 90000, 200000]), (9, [102000, 90000, 200000]), (16, [204000, 180000, 400000]))]
        b = c.build(days, w, {"6669": {"2026-09-02": .3625}})[0]["tw"]["6669"]["b"]
        self.assertEqual((b[4], b[5], b[8]), (1950, 4000, 0))  # 只有第一週買的 2,000 張，新股發下來後變 4,000 張

    def test_recent_flows_follow_trading_days(self):
        """沒成交的日子不能往前多抓；分割前的張數要換算；從起算日起的合計要附上"""
        rows = [("2026-12-21", [100, 100, 1, 9, 0, 1]), ("2026-12-22", None), ("2026-12-23", [25, 25, 1, 2, 0, 1]), ("2026-12-24", [25, 25, 1, -1, 0, 1])]
        days = [day(d, {"1101": [1, 1, 1, 1, 1, 1], **({"2330": r} if r else {})}) for d, r in rows]
        f = c.build(days, [], {"2330": {"2026-12-23": .25}})[0]["tw"]["2330"]["f"]
        self.assertEqual((f[4], f[5], f[6], f[8]), (-1, 37, 37, 1))

    def test_cost_does_not_move_without_trades(self):
        flat = [day(f"2026-{m:02}-{d:02}", {"2330": [100 + d % 2, 100 + d % 2, 1, 5 if (m, d) == (7, 2) else 0, 0, 1]}) for m in (7, 8, 9, 10, 11) for d in range(1, 29)]
        self.assertEqual({tuple(c.build(flat[:n], [])[0]["tw"]["2330"]["f"][:2]) for n in (30, 100, 121, 140)}, {(100, 5)})

    def test_missing_week_cuts_history(self):
        days = [day(f"2026-12-{n:02}", {"2330": [40, 40, 1, 0, 0, 1]}) for n in (4, 11, 18, 24)]
        w = [{"date": f"2026-12-{n:02}", "rows": r} for n, r in ((4, {"2330": [9, 1, 10]}), (11, {}), (18, {"2330": [9, 2, 10]}), (24, {"2330": [9, 3, 10]}))]
        v = c.build(days, w)[0]["tw"]["2330"]["b"]
        self.assertEqual((v[0], v[1], v[7]), (1000, 30.0, 2))  # 50 元以下看 1000 張


class Parse(unittest.TestCase):
    def row(self, *x):
        return "<tr>" + "".join(f"<td>{v}</td>" for v in x) + "</tr>"

    def test_tdcc_page(self):
        body = "資料日期：115年12月18日" + "".join(self.row(i, "1-999", "3", "1,000,000", "1") for i in range(1, 16)) + self.row(16, "合　計", "45", "15,000,000", "100")
        self.assertEqual(c.parse_week(body, "20261218"), [4000, 1000, 15000])
        with self.assertRaises(ValueError):
            c.parse_week(body, "20261211")
        self.assertIsNone(c.parse_week("查無此資料", "20261211"))

    def test_wrong_day_or_moved_column_is_refused(self):
        import datetime as dt
        j = {"date": "20261224", "fields": ["代號", "資餘額"], "data": [["2330", "1"], ["030001", "1"]]}
        self.assertEqual(len(c.rows_of(j, dt.date(2026, 12, 24), {0: "代號", 1: "資餘額"})), 1)
        for d, need in ((23, {0: "代號"}), (24, {1: "代號"})):
            with self.assertRaises(ValueError):
                c.rows_of(j, dt.date(2026, 12, d), need)


class Fill(unittest.TestCase):
    def test_margin_late_is_filled_next_time(self):
        with tempfile.TemporaryDirectory() as t:
            c.RAW, c.u.PAUSE, asked, full = pathlib.Path(t), 0, [], [False]
            c.day_of = lambda mk, d: (asked.append((mk, str(d))) or {"2330": [1, 1, 1, 1, 1, 9 if full[0] else None]}, full[0])
            for ready in (False, True, True):
                full[0] = ready
                c.fill_days("上市", ["2026-12-24"], 9e18, {})
            self.assertEqual(len(asked), 2)
            self.assertEqual(json.loads((c.RAW / "2026-12-24.json").read_text())["rows"]["2330"][5], 9)


if __name__ == "__main__":
    unittest.main()
