import datetime as dt
import unittest

import news as n

NOW = dt.datetime(2026, 12, 30, 15, 0, tzinfo=n.TW)
rss = lambda *items: "<rss>" + "".join(f"<item><title><![CDATA[{t}]]></title><link>{u}</link><pubDate>{d}</pubDate></item>" for t, u, d in items) + "</rss>"
row = lambda at, t, src="中央社", k="w": [f"2026-12-30 {at}", t, f"https://x/{src}{t}{at}", src, k]


class News(unittest.TestCase):
    def test_parse(self):
        got = n.parse(rss(("影／美國空襲古巴 &amp;  斷交", "https://a/1", "Mon, 28 Dec 2026 07:10:00 GMT"), ("台股漲301點", "https://a/2", "Wed, 30 Dec 2026 13:50:00 +0800"), ("月光族別灰心", "https://a/3", "Wed, 30 Dec 2026 13:50:00 +0800"),
                          ("盤中速報 - 築間股價拉至漲停 AI", "https://a/4", "Wed, 30 Dec 2026 13:50:00 +0800"), ("聯準會升息", "javascript:alert(1)", "Wed, 30 Dec 2026 13:50:00 +0800"), ("聯準會降息", "https://a/6", "壞掉的時間")), "中央社", "w")
        self.assertEqual(got, [["2026-12-28 15:10", "美國空襲古巴 & 斷交", "https://a/1", "中央社", "w"], ["2026-12-30 13:50", "台股漲301點", "https://a/2", "中央社", "t"]])

    def test_side(self):
        for t, k in (("美股費半跌近2％ 台積電ADR下跌", "w"), ("台股開低走高 無懼美股連黑", "t"), ("外資提款164億", "t"), ("胡塞襲擊油輪", "w"), ("川普證實轟炸古巴", "w")):
            self.assertEqual(n.side(t, "t" if k == "w" else "w"), k, t)

    def test_group(self):
        rows = [row("14:55", "台股收復39000點 台積電撐盤、資安股多檔漲停", "經濟日報", "t"), row("14:46", "【台股盤後】台股收復39000點 台積電撐盤 資安股多檔漲停", "Yahoo 股市", "t"), row("02:30", "Google聖誕節遭駭！兩款Gemini 4模型程式碼遭竊", "鉅亨網"),
                row("02:04", "Google資料外洩 駭客竊取兩款Gemini模型程式碼"), row("12:14", "中俄在聯合國譴責美國空襲古巴"), row("11:00", "胡塞稱襲沙烏地能源設施"), row("10:00", "聯準會會議紀要將出爐")]
        self.assertEqual(sorted(len(g) for g in n.group(rows)[0]), [1, 1, 1, 2, 2])

    def test_pick(self):
        cuba = [row("13:47", "美國空襲古巴引發民眾恐慌"), row("13:52", "美國空襲古巴引發民眾恐慌", "經濟日報"), row("12:14", "中俄在聯合國譴責美方轟炸哈瓦那港", "BBC 中文"), row("10:27", "民主黨議員提案阻川普再攻古巴"), row("09:00", "古巴前領導人囑咐家人", "鉅亨網")]
        lone = [row(f"0{i}:00", t, "鉅亨網") for i, t in enumerate(("普丁談能源布局", "烏克蘭電網受損", "俄羅斯央行按兵不動"), 1)]  # 只有一家媒體在報，不算大消息
        wraps = [row(f"14:0{i}", t, s, "t") for i, (t, s) in enumerate((("台股收漲301點 資安族群領軍", "Yahoo 股市"), ("加權指數盤中翻紅 成交量急凍", "鉅亨網"), ("1月台股期指漲126點", "中央社"), ("1月台股期指漲126點", "經濟日報"), ("封關前夕新台幣午盤量縮", "自由財經")))]
        out = n.pick(cuba + lone + wraps, NOW)
        self.assertEqual([(b["n"], b["c"], b["m"]) for b in out["big"]], [("古巴", 4, 4)])
        self.assertEqual(len(out["big"][0]["h"]), 3)
        self.assertIn(["2026-12-30 13:47", "美國空襲古巴引發民眾恐慌", "https://x/中央社美國空襲古巴引發民眾恐慌13:47", "中央社", 1], out["big"][0]["h"])
        self.assertEqual(len(out["t"]), 2)  # 收盤行情的報導只留兩則，最多家報的一定在
        self.assertIn("1月台股期指漲126點", [x[1] for x in out["t"]])
        self.assertEqual([x[0] for x in out["w"]], sorted((x[0] for x in out["w"]), reverse=True))
        self.assertEqual(n.pick([], NOW), {"big": [], "w": [], "t": []})
        self.assertEqual(n.pick(cuba, NOW + dt.timedelta(days=2))["big"], [])  # 超過一天就不算最新的

    def test_topics(self):
        for t, want in (("胡塞稱襲沙烏地能源設施 喊撤離紅海7港", "中東"), ("聯準會會議紀要將出爐", "聯準會和利率"), ("Google AI程式碼遭駭", "Google 遭駭"), ("美債標售需求疲弱", "美國公債"), ("蒙古認定11歲男童為活佛", None)):
            self.assertEqual(n.topic(t), want, t)


if __name__ == "__main__":
    unittest.main()
