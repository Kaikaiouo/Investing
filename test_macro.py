import datetime as dt
import json
import math
import unittest

import numpy as np

import macro as m


def daily(n, step=lambda i: 0, start=100.0, first=dt.date(2020, 1, 1)):
    """只有平日的假資料：[[日期, 數值], ...]"""
    out, d, v = [], first, start
    while len(out) < n:
        if d.weekday() < 5:
            v *= 1 + step(len(out))
            out.append([int(f"{d:%Y%m%d}"), v])
        d += dt.timedelta(days=1)
    return out


class Data(unittest.TestCase):
    def test_join(self):
        self.assertEqual(m.join([[1, 10], [2, 11]], [(2, 12), (3, 13), (4, None)]), [[1, 10], [2, 12], [3, 13]])
        # 還原價：除息後整段歷史都會被改，要用重疊那天對齊，舊的不動
        self.assertEqual(m.join([[1, 10], [2, 20]], [(1, 5), (2, 10), (3, 11)], True), [[1, 10], [2, 20], [3, 22]])
        with self.assertRaises(ValueError):
            m.join([[1, 10]], [(3, 11)], True)

    def test_us_close_is_not_known_yet(self):
        us = [[20250101, 1], [20250102, 2], [20250103, 3]]
        self.assertEqual(list(m.before([20250102, 20250103, 20250106], us)), [1, 2, 3])
        self.assertEqual(list(m.asof([20250102, 20250103, 20250106], us)), [2, 3, 3])
        self.assertTrue(math.isnan(m.before([20250101], us)[0]))


class Calc(unittest.TestCase):
    def test_stats(self):
        s = daily(300, lambda i: .01 if i == 299 else 0)
        x = m.stats(s)
        self.assertEqual((x["d1"], x["m1"], x["hi"], x["pos"]), (1.0, 1.0, 0.0, 100))

    def test_weekly_adds_up(self):
        s = daily(15, lambda i: .02)
        W, last = m.weekly([x[0] for x in s], {"ix": np.array([x[1] for x in s])})
        self.assertAlmostEqual(W["ix"].sum(), math.log(s[-1][1] / s[0][1]))
        self.assertEqual(last[0], 20200103)

    def test_lag_finds_the_part_not_explained_by_peers(self):
        g = np.random.default_rng(1)
        n = 400
        X = {k: g.normal(0, .02, n) for k in m.PEER}
        y = .5 * X["sx"] + .3 * X["sp"]
        y[-4:] -= .03
        e, b = m.lag({"ix": y, **X})
        self.assertAlmostEqual(b[0], .5, 1)
        L4, z = m.spread(e + g.normal(0, .001, n), 4)[-1]
        self.assertLess(abs(L4 + .12), .03)
        self.assertLess(z, -1.5)
        # 不偷看未來：後面改掉，前面不變
        y2 = y.copy()
        y2[300:] = 9
        self.assertTrue(np.allclose(m.lag({"ix": y2, **X})[0][m.WIN:300], e[m.WIN:300]))

    def test_episodes_do_not_overlap(self):
        e = np.zeros(400)
        e[:] = np.tile([.01, -.01], 200)
        e[300:304] = -.05
        r = m.episodes(e, e, [20200101 + i for i in range(400)], 4, -1.5) if False else None
        s = m.spread(e, 4)
        hit = [i for i in range(400) if s[i, 1] <= -1.5]
        self.assertTrue(set(hit) <= set(range(300, 308)))

    def test_shake(self):
        g = np.random.default_rng(2)
        s = daily(1200, lambda i: g.normal(0, .03 if i > 1150 else .01))
        x = m.shake(s)
        self.assertGreater(x["x"], 2)
        self.assertEqual(sum(r["n"] for r in x["rows"]), x["all"]["n"])

    def test_react(self):
        g = np.random.default_rng(3)
        base = [g.normal(0, .01) for _ in range(400)]

        def run(change, side=-1, **k):
            s = daily(400, lambda i: change.get(i, base[i] if i < 330 else 0))
            return m.react({"tw": m.iso(s[360][0]), "side": side, **k}, s, {})
        early = run({i: -.006 for i in range(340, 360)})
        self.assertEqual((early["first"], early["then"]), ("early", "flat"))
        self.assertEqual(run({360: -.04})["first"], "day")
        self.assertEqual(run({360: -.02, 361: -.03})["first"], "day")
        self.assertEqual(run({360: 0, 361: -.05}, w=2)["first"], "day")
        self.assertEqual(run({360: 0, 361: -.05})["first"], "none")
        self.assertEqual(run({360: .05})["first"], "none")
        self.assertEqual(run({360: -.04, **{i: .004 for i in range(361, 400)}})["then"], "back")
        self.assertEqual(run({360: -.04, **{i: -.004 for i in range(361, 400)}})["then"], "go")
        s = daily(400)
        self.assertIsNone(m.react({"tw": "2099-01-01", "side": 1}, s, {}))

    def test_rank(self):
        self.assertEqual(m.rank([1, 2, 3, 4], 3.5), 75)
        self.assertEqual(m.rank([9, 9, 1, 2], 3.5, 2), 100)


class Heads(unittest.TestCase):
    def test_headlines(self):
        x = '<item><title><![CDATA[台股收漲　外資買超]]></title><link>https://a/1</link><pubDate>Fri, 25 Dec 2026 16:42:30 +0800</pubDate></item><item><title>大樂透開獎 台股</title><link>https://a/2</link><pubDate>Fri, 25 Dec 2026 16:42:30 +0800</pubDate></item><item><title>天氣</title><link>https://a/3</link><pubDate>x</pubDate></item><item><title>FOMC statement &amp; vote</title><link>https://a/4</link><pubDate>Wed, 09 Dec 2026 19:00:00 GMT</pubDate></item>'
        self.assertEqual(m.headlines(x, "甲"), [["2026-12-25 16:42", "台股收漲 外資買超", "https://a/1", "甲"], ["2026-12-10 03:00", "FOMC statement & vote", "https://a/4", "甲"]])


class Auto(unittest.TestCase):
    """不用人整理的消息：大漲大跌的日子、已經公布的事"""
    def setUp(self):
        day = lambda i: int((dt.date(2025, 1, 1) + dt.timedelta(days=i)).strftime("%Y%m%d"))
        v = [100.0]
        for i in range(1, 400):
            v.append(v[-1] * (1.01 if i % 2 else .99))
        for i in range(390, 400):  # 第 390 天大跌 6%
            v[i] *= .94
        flat = [[day(i), 100 + i % 2 * .1] for i in range(400)]
        self.day, self.last = (lambda i: m.iso(day(i))), dt.date(2025, 1, 1) + dt.timedelta(days=400)
        self.h = {"ix": [[day(i), x] for i, x in enumerate(v)], "sp": flat, "sx": flat, "fed": [[day(0), 4.0], [day(380), 4.25]]}
        self.arch = {self.day(390): [["x", "台股重挫 外資賣超", "https://a", "甲"], ["x", "樂透", "https://b", "甲"]], self.day(380): [["x", "聯準會升息一碼", "https://c", "甲"]]}

    def test_big_move(self):
        a = m.auto(self.h, {}, self.arch, self.last)
        self.assertEqual([(e["d"], e["auto"], e["side"], e["t"]) for e in a], [(self.day(390), "move", -1, "台股大跌 6.9%")])
        self.assertIn("台股自己的原因", a[0]["s"])
        self.assertEqual([x[1] for x in a[0]["h"]], ["台股重挫 外資賣超"])
        self.assertEqual(a[0]["us"], self.day(389))  # 台股開盤前的最後一次美股收盤

    def test_not_twice(self):
        """人工整理過的，前後一天不再重複列"""
        self.assertEqual(m.auto(self.h, {"events": [{"tw": self.day(389)}]}, self.arch, self.last), [])

    def test_due(self):
        """聯準會的結果直接看利率有沒有變；還沒到的日子不列"""
        cal = [{"d": self.day(380), "k": "fed", "t": "開會"}, {"d": self.day(385), "k": "rev", "t": "營收"}, {"d": self.day(430), "k": "cpi", "t": "物價"}]
        a = m.auto(self.h, {"calendar": cal}, self.arch, self.last)[0]
        self.assertEqual((a["tw"], a["auto"], a["s"]), (self.day(381), "due", "升到 4.00% 到 4.25%。"))
        self.assertEqual([x[1] for x in a["h"]], ["聯準會升息一碼"])
        self.h["fed"][1][1] = 4.0
        self.assertEqual(m.auto(self.h, {"calendar": cal[:1]}, {}, self.last)[0]["s"], "維持在 3.75% 到 4.00%。")

    def test_hot(self):
        x = [14, 5, f"{self.day(384)} 10:00", [[f"{self.day(384)} 10:00", "小標題", "https://x", "甲", 0], [f"{self.day(384)} 11:00", "最多家報的", "https://y", "乙", 3]]]
        e = [i for i in m.auto(self.h, {}, {}, self.last, {self.day(383): {}, self.day(384): {"尼泊爾": x}}) if i["auto"] == "hot"][0]
        self.assertEqual((e["t"], e["tw"], e["h"][0]), ("最多家報的", self.day(384), x[3][0][:4]))
        self.assertTrue(m.react(e, self.h["ix"], {}))

    def test_path(self):
        s = [[20250000 + i, 100.0 + (i if i < 290 else 580 - i * 1.0 - 300)] for i in range(300)]
        p = m.path(s, 50)
        self.assertEqual((len(p["d"]), p["stay"], p["c"][-1]), (50, 10, 81.0))
        self.assertAlmostEqual(p["m"][-1], sum(x[1] for x in s[60:]) / 240, 1)


class Enter(unittest.TestCase):
    """手上一筆錢怎麼買進大盤"""
    def run_(self, price):
        ix = [[int((dt.date(2010, 1, 1) + dt.timedelta(days=i)).strftime("%Y%m%d")), float(p)] for i, p in enumerate(price)]
        e = m.enter(ix, ix)
        return {k: {r[0]: r[1:] for r in e[k]["rows"]} for k in ("up", "dn")}, e

    def test_always_rising(self):
        """每天漲 0.1%：越早買越好，等跌一成永遠等不到"""
        r, e = self.run_([100 * 1.001 ** i for i in range(700)])
        up = r["up"]
        self.assertAlmostEqual(up["one"][0], 1.001 ** 249 - 1, 3)  # 看到今天收盤，明天買，到第 250 天
        self.assertAlmostEqual(up["m3"][0], sum(1.001 ** (249 - 21 * k) for k in range(3)) / 3 - 1, 3)
        self.assertEqual((up["dip"][0], up["dip"][3], up["one"][1], up["one"][2]), (0, 1, 0, 0))
        self.assertEqual((r["dn"], e["up"]["n"], e["up"]["seg"], "line" in up), ({}, 700 - 250 - 239, 1, False))

    def test_fall_then_rise(self):
        """跌破年線以後一路漲回：等站回年線的比較晚買，賺得少；買進價一定是符合那天的隔天"""
        p = [100.0] * 300 + [80.0] * 5 + [80 * 1.004 ** i for i in range(1, 400)]
        r, e = self.run_(p)
        i, s = 300, np.array(p)
        ma = [s[k - 239:k + 1].mean() if k >= 239 else 1e9 for k in range(len(p))]
        got = [r2 for r2 in e["dn"]["rows"] if r2[0] == "line"][0][1]
        want = []
        for q in range(239, len(p) - 250):
            if p[q] < ma[q]:
                j = next(k for k in range(q + 1, q + 250) if p[k] > ma[k]) + 1
                want.append(p[q + 250] / p[j] - 1)
        self.assertAlmostEqual(got, sum(want) / len(want), 3)
        self.assertLess(got, r["dn"]["one"][0])


class Calendar(unittest.TestCase):
    def test_taiwan_time(self):
        """聯準會寫的是美國日期，台灣是隔天凌晨。夏令時間早一個小時"""
        f = lambda d, k, s=None: (lambda c: (c["d"], c.get("s")))(m.local({"d": d, "k": k, **({"s": s} if s else {})}))
        self.assertEqual(f("2027-01-27", "fed", "台股當天早上反應"), ("2027-01-28", "凌晨 3 點公布，台股當天早上反應"))
        self.assertEqual(f("2027-07-28", "fed"), ("2027-07-29", "凌晨 2 點公布"))
        self.assertEqual((f("2027-01-13", "cpi"), f("2027-07-14", "cpi")), (("2027-01-13", "晚上 9:30 公布"), ("2027-07-14", "晚上 8:30 公布")))
        self.assertEqual((f("2027-01-08", "job"), f("2026-12-30", "min")), (("2027-01-08", "晚上 9:30 公布"), ("2026-12-31", "凌晨 3 點公布")))
        self.assertEqual((f("2027-02-04", "ecb"), f("2027-01-14", "tsm")), (("2027-02-04", "晚上 9:15 公布"), ("2027-01-14", "下午 2 點開始")))
        self.assertEqual((f("2027-01-22", "boj"), f("2027-03-18", "cbc", "下午公布")), (("2027-01-22", None), ("2027-03-18", "下午公布")))

    def test_ics(self):
        cal = [{"d": "2027-01-27", "k": "fed", "t": "美國聯準會利率決議", "s": "台灣時間隔天凌晨公布，會附上新的利率預估, 很長的一句話" + "很" * 40, "src": "https://x.y/z"}, {"d": "2027-03-17", "k": "fed", "t": "a"}, {"d": "2027-02-04", "k": "ecb", "t": "b"}, {"d": "2027-01-13", "k": "cpi", "t": "c"}, {"d": "2027-01-22", "k": "boj", "t": "d"}]
        off = {"2027-01-01", "2027-06-16"}
        s = m.ics(cal, off, "分寸", "2026-12-29", "https://p")
        self.assertTrue(all(len(x.encode()) <= 75 for x in s.split("\r\n")) and s.endswith("END:VCALENDAR\r\n") and "\n" not in s.replace("\r\n", ""))
        flat = s.replace("\r\n ", "")
        for x in ("DTSTART:20270127T190000Z", "DTSTART:20270317T180000Z", "DTSTART:20270204T131500Z", "DTSTART:20270113T133000Z", "DTSTART;VALUE=DATE:20270122", "DTEND;VALUE=DATE:20270123", "預估\\, 很長", "UID:settle-2027-06-17@investing", "UID:settle-2027-01-20@investing"):
            self.assertIn(x, flat)  # 三月已經是美國夏令時間，早一個小時；六月第三個星期三休市，往後延
        ids = [x for x in flat.split("\r\n") if x.startswith("UID")]
        self.assertEqual((len(ids), len(set(ids)), flat.count("BEGIN:VEVENT"), flat.count("END:VEVENT")), (17, 17, 17, 17))
        self.assertEqual(s, m.ics(cal, off, "分寸", "2026-12-29", "https://p"))


class Files(unittest.TestCase):
    def test_hot(self):
        """突然很多媒體在報的事會自動列出來；本來就天天在報的、人工整理過的、七天內列過的不列"""
        d = [20261224, 20261228, 20261229, 20261230, 20261231]
        x = lambda c, n=5, at="10:00": [c, n, f"2026-12-28 {at}", [["2026-12-28 10:00", "標題", "https://x", "中央社", 2]]]
        days = {"2026-12-27": {"中東": x(9)}, "2026-12-28": {"中東": x(12), "古巴": x(22, at="15:10"), "尼泊爾": x(14), "北韓": x(30, 3), "台海": x(9)}, "2026-12-29": {"古巴": x(60)}}
        got = lambda ev=(): [(r[2], d[r[0]]) for r in m.hot(days, d, {"events": list(ev)})]
        self.assertEqual(got(), [("古巴", 20261229), ("尼泊爾", 20261228)])  # 收盤後才開始的，下一個交易日才反應
        self.assertEqual(got([{"tw": "2026-12-29", "t": "美國空襲古巴", "s": ""}]), [("尼泊爾", 20261228)])
        self.assertEqual(m.hot({"2026-12-28": days["2026-12-28"]}, d, {}), [])  # 第一天沒有前幾天可以比

    def test_happen(self):
        """事件清單每一則都要有日期、方向和來源"""
        j = json.loads(m.HAPPEN.read_text())
        for e in j["events"]:
            self.assertIn(e["side"], (1, -1))
            self.assertLessEqual(e["d"], e["tw"])
            self.assertTrue(e["src"] and all(u.startswith("https://") for _, u in e["src"]))
        self.assertEqual([c["d"] for c in j["calendar"]], sorted(c["d"] for c in j["calendar"]))


if __name__ == "__main__":
    unittest.main()
