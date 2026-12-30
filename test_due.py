import datetime as dt
import unittest

import due


def at(text):
    return dt.datetime.fromisoformat(text + "+08:00")


class Due(unittest.TestCase):
    def test_slot(self):
        for now, want in (("2026-12-28 14:29", "2026-12-26 08:20"), ("2026-12-28 16:19", "2026-12-28 14:30"), ("2026-12-28 16:20", "2026-12-28 16:20"), ("2026-12-28 23:59", "2026-12-28 21:40"), ("2026-12-29 02:28", "2026-12-28 21:40"),
                          ("2026-12-29 07:00", "2026-12-29 06:20"), ("2026-12-26 09:00", "2026-12-26 08:20"), ("2026-12-27 12:00", "2026-12-26 08:20")):  # 週六早上有美股，週日沒有
            self.assertEqual(due.slot(at(now)), at(want), now)
        self.assertEqual(due.slot(dt.datetime(2026, 12, 28, 8, 25, tzinfo=dt.timezone.utc)), at("2026-12-28 16:20"))  # GitHub 給的是 UTC

    def test_due(self):
        ok = at("2026-12-28 16:45")
        self.assertTrue(due.due(at("2026-12-29 02:28"), at("2026-12-26 09:57"), at("2026-12-26 09:58")))  # 週一整天沒更新
        self.assertFalse(due.due(at("2026-12-28 17:10"), ok, ok))
        self.assertTrue(due.due(at("2026-12-28 18:25"), ok, ok))
        self.assertFalse(due.due(at("2026-12-27 12:00"), at("2026-12-26 08:40"), at("2026-12-26 08:41")))  # 週日不用
        # 沒抓齊的再試，但不會一直試，也不會連續撞
        self.assertTrue(due.due(at("2026-12-28 17:10"), ok, ok, ["上市行情"]))
        self.assertFalse(due.due(at("2026-12-28 17:00"), ok, ok, ["上市行情"]))
        self.assertFalse(due.due(at("2026-12-28 17:10"), ok, ok, ["美股收盤"]))
        self.assertTrue(due.due(at("2026-12-28 17:10"), ok, at("2026-12-26 09:58")))
        late = at("2026-12-26 08:40")
        self.assertFalse(due.due(at("2026-12-27 12:00"), late, late, ["上市行情"]))


if __name__ == "__main__":
    unittest.main()
