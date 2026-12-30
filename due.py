"""現在要不要更新。

GitHub 的排程常常晚好幾個小時才開始（量過，晚 4 到 10 小時），只排幾次的話，收盤資料會拖到半夜。
所以每小時排一次，由這裡決定要不要真的跑：每個交易日有幾個時間點之後會有新資料，
上次更新比最近的時間點還早，就要跑；不需要的那幾次，幾秒鐘就結束。
"""
import datetime as dt
import json
import os
import pathlib

TPE = dt.timezone(dt.timedelta(hours=8))
WEEK, NEXT = range(0, 5), range(1, 6)  # 週一到週五；美股收盤是台灣的週二到週六早上
SLOTS = (((14, 30), WEEK),  # 收盤價。兩個交易所的官網兩點半以前就有（12/29、12/30 量的）
         ((16, 20), WEEK),  # 本益比、大盤，和兩點半還沒齊的
         ((18, 20), WEEK),  # 外資投信、注意和處置公告
         ((21, 40), WEEK),  # 融資融券
         ((6, 20), NEXT), ((8, 20), NEXT))  # 美股收盤，資料源有時比較晚，所以兩次
RETRY = dt.timedelta(hours=3)  # 沒抓齊的，在這段時間內每次都再試
USUAL = ("美股收盤",)  # 來源已經停更的，不算沒抓齊


def slot(now):
    """最近一個已經過了的時間點"""
    now = now.astimezone(TPE)
    for back in range(9):
        day = now.date() - dt.timedelta(days=back)
        past = [t for (h, m), days in SLOTS if day.weekday() in days and (t := dt.datetime(day.year, day.month, day.day, h, m, tzinfo=TPE)) <= now]
        if past:
            return max(past)
    raise ValueError("一個星期都沒有時間點")


def due(now, stock, macro, errors=()):
    """stock 和 macro 是上次更新的時間，errors 是上次沒抓齊的項目"""
    last = slot(now)
    if stock < last:
        return True
    short = macro < last or any(e not in USUAL for e in errors)
    return short and now - last < RETRY and now - stock > dt.timedelta(minutes=20)


def main():
    data = pathlib.Path(__file__).parent / "data"
    read = lambda n: json.loads((data / n).read_text())
    a, b = read("latest.json"), read("macro.json")
    go = os.environ.get("EVENT") != "schedule" or due(dt.datetime.now(dt.timezone.utc), dt.datetime.fromisoformat(a["updated"]), dt.datetime.fromisoformat(b["updated"]), a.get("errors") or ())
    print("要更新" if go else "還不用更新", "，上次", a["updated"])
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"go={'true' if go else 'false'}\n")


if __name__ == "__main__":
    main()
