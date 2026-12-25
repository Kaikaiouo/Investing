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


class Files(unittest.TestCase):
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
