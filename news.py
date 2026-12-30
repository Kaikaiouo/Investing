"""最新消息：國際、美國和台股的標題，每小時整理一次，半夜和週末也跑。

只留標題、連結、媒體和時間，不改寫、不判斷利多利空。好幾家都在報的同一件事放在一起，越多家報的排越前面。
輸出 out/news.json，放在 news 分支，每次整個換掉。上一次的會先讀回來接著用，因為有些媒體只給最近幾小時的。
"""
import collections
import datetime as dt
import email.utils
import html
import json
import math
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

TW = dt.timezone(dt.timedelta(hours=8))
OUT = pathlib.Path(__file__).parent / "out" / "news.json"
OLD = "https://raw.githubusercontent.com/Kaikaiouo/Investing/news/news.json"
KEEP = 72  # 小時
FEEDS = (  # 媒體、網址、w 國際 t 台股
    ("中央社", "https://feeds.feedburner.com/rsscna/intworld", "w"),
    ("中央社", "https://feeds.feedburner.com/rsscna/finance", "t"),
    ("中央社", "https://feeds.feedburner.com/rsscna/technology", "w"),
    ("自由財經", "https://news.ltn.com.tw/rss/business.xml", "t"),
    ("自由時報", "https://news.ltn.com.tw/rss/world.xml", "w"),
    ("經濟日報", "https://money.udn.com/rssfeed/news/1001/5588?ch=money", "w"),
    ("經濟日報", "https://money.udn.com/rssfeed/news/1001/5590?ch=money", "t"),
    ("鉅亨網", "https://news.cnyes.com/rss/v1/news/category/wd_stock", "w"),
    ("鉅亨網", "https://news.cnyes.com/rss/v1/news/category/tw_stock", "t"),
    ("鉅亨網", "https://news.cnyes.com/rss/v1/news/category/headline", "t"),
    ("Yahoo 股市", "https://tw.stock.yahoo.com/rss?category=intl-markets", "w"),
    ("BBC 中文", "https://feeds.bbci.co.uk/zhongwen/trad/rss.xml", "w"),
    ("聯準會", "https://www.federalreserve.gov/feeds/press_monetary.xml", "w"),
    ("台灣央行", "https://www.cbc.gov.tw/tw/rss-302-1.xml", "t"),
)
RANK = {n: i for i, n in enumerate(("聯準會", "台灣央行", "中央社", "經濟日報", "自由財經", "自由時報", "BBC 中文", "鉅亨網", "Yahoo 股市"))}  # 同一件事好幾家報，標題用排前面的那家

# 會影響市場的事。前半是各國和戰爭，後半是利率、產業和公司
WORLD = "空襲|轟炸|襲擊|攻擊|遇襲|開戰|戰爭|停火|停戰|飛彈|軍事|制裁|封鎖|油輪|紅海|荷莫茲|胡塞|伊朗|以色列|古巴|委內瑞拉|烏克蘭|俄羅斯|俄烏|北韓|金正恩|台海|共軍|解放軍|關稅|管制|禁令|貿易|休戰|白宮|川普|彈劾|關門|大選|政變|斷交|地震|海嘯|疫情"
MONEY = ("聯準會|Fed|FOMC|央行|理監事|升息|降息|利率|通膨|物價|CPI|PCE|就業|非農|失業|GDP|經濟成長|衰退|殖利率|美債|公債|國債|標普|道瓊|那斯達克|那指|美股|費半|日股|日經|韓股|KOSPI|陸股|港股|歐股|台股|加權|熊市|死亡交叉|崩盤|熔斷|外資|三大法人|融資|"
         "輝達|台積|蘋果|微軟|Google|Alphabet|谷歌|亞馬遜|Meta|特斯拉|博通|超微|AMD|英特爾|美光|高通|甲骨文|三星|海力士|OpenAI|Anthropic|SpaceX|聯發科|鴻海|AI|人工智慧|晶片|半導體|記憶體|資料中心|算力|伺服器|矽光子|CPO|駭客|駭|資安|勒索|破產|違約|倒閉|裁員|財報|營收|併購|收購|"
         "油價|原油|石油|OPEC|天然氣|黃金|金價|銅價|匯率|匯市|新台幣|日圓|人民幣|美元|比特幣|國安基金|金管會|證交所|證交稅|ETF|monetary policy|federal funds|FOMC")
WANT = re.compile(f"{WORLD}|{MONEY}", re.I)
SKIP = re.compile("樂透|今彩|威力彩|頭獎|中獎|發票|星座|命理|運勢|紀念日|人事|標售|開標|餘額統計|定期存單|discount rate meetings|盤中速報|鉅亨速報|買幣速報|外匯速報|美股特報|主題週報|焦點股|熱門台股|爆紅|婚外情|不倫|幽會|緋聞|情婦|豪宅|尾牙|辣|網友|網喊|網笑|網轟|傻眼|驚呆|月光族|單身|養老|房價|房市|建案|外送|徵才|年終獎金|優利|定存|活存|自由觀點|自由說新聞|想想論壇|名師|老師|郭哲榮|內行|飆股|潛力股|補漲股|存股|點名.{0,3}檔|這.{0,2}檔|這族群|這國|這件事|這天|竟|曝光|爆料|致命傷|恐怖|超狂|韭菜|慘賠|致富|劇透|進場|下單|心頭好|台灣人最愛|海外投資|存糧|跟緊|出擊|卡位|必看|一次看|懶人包|不輸|董座|投顧|投信董|永續|減碳|治理|電影|演唱會|球員|NBA|世足|奧運", re.I)
HOME = re.compile("台股|大盤|加權指數|三大法人|新台幣|國安基金|金管會|證交所|證交稅|台指|期指|櫃買|上櫃|興櫃|台廠")  # 一定是台股
LOCAL = re.compile("外資|投信|融資|個股|法說|營收|ETF|聯電|聯發科|鴻海|日月光|京元電|廣達|緯創|緯穎|群創|友達|欣興|南電|台達電|國巨|華邦電|南亞科|力積電|封測|載板")
FAR = re.compile("美股|費半|聯準會|美債|道瓊|標普|那斯達克|日股|韓股|日經|KOSPI|川普|美國|中國|日本|韓國|南韓|歐洲|特斯拉|馬斯克|微軟|Google|谷歌|蘋果|Meta|SpaceX|OpenAI|Anthropic")
WRAP = re.compile("收盤|盤中|盤後|尾盤|開盤|早盤|夜盤|期指|午盤|封關|暫收|收漲|收跌|[漲跌]\\d|[漲跌].{0,3}點|收復|站回|站上|失守|月線|年線|本益比|目標價")  # 每天都有的行情報導，不算大消息
DAILY = set("美國 中國 台灣 日本 韓國 南韓 歐洲 川普 輝達 台積 積電 聯發 發科 聯準 準會 升息 降息 央行 利率 通膨 晶片 半導 導體 記憶 憶體 美股 台股 股市 市場 美元 人民 民幣 新台 台幣 日圓 投資 資人 外資 公司 全球 國際 今年 明年 去年 經濟 科技 分析 析師 專家 億美 億元 萬元 千億 百億 成長 創新 新高 新低 最大 最慘 攻擊 飛彈 軍事 戰爭 總統 政府 執行 行長 主管 資安 駭客 人工 工智 智慧 馬斯 斯克 微軟 谷歌 蘋果 特斯 斯拉 博通 三星 海力 力士 路透 外媒 報告 計畫 計劃 宣布 表示 可能 影響 需求 供應 應鏈 價格 上漲 下跌 大漲 大跌 收盤 盤中 指數 年底 年來 個月 季度 產品 產能 產業 企業 模型 資料 料中 中心 伺服 服器 關稅 貿易 管制 殖利 利率 美債 公債 油價 原油 石油 黃金 比特 特幣 法人 營收 財報 超過 首次 首度 正式 最新 推出 傳出 證實".split())


def side(title, kind):
    """這則算國際 w 還是台股 t。都看不出來就照媒體的分類"""
    return "t" if HOME.search(title) else "w" if FAR.search(title) else "t" if LOCAL.search(title) else "w" if re.search(WORLD, title) else kind


def parse(text, source, kind):
    """RSS 裡和市場有關的標題：[[台灣時間, 標題, 連結, 媒體, w 國際或 t 台股], ...]"""
    out = []
    for x in re.findall(r"<item[ >].*?</item>", text, re.S):
        g = lambda t: html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", (re.search(rf"<{t}[^>]*>(.*?)</{t}>", x, re.S) or ["", ""])[1])).strip()
        title, link = re.sub(r"^(影音?|圖|獨家)[／/]|\s+", lambda m: " " if m[0].isspace() else "", re.sub(r"<[^>]+>", "", g("title"))), g("link")
        if not (WANT.search(title) and link.startswith("http")) or SKIP.search(title):
            continue
        try:
            t = email.utils.parsedate_to_datetime(g("pubDate")).astimezone(TW)
        except (TypeError, ValueError):
            continue
        out.append([f"{t:%Y-%m-%d %H:%M}", title[:90], link, source, side(title, kind)])
    return out


def words(title):
    """兩個字兩個字切開，英文和數字整個算一個。譯名統一"""
    s = re.sub(r"^[〈《【\[（(].*?[〉》】\]）)]", "", title).replace("特朗普", "川普").replace("魯比歐", "盧比歐").replace("空襲", "襲").replace("轟炸", "襲")
    out = {w.lower() for w in re.findall(r"[A-Za-z][A-Za-z0-9.&-]+|\d[\d,.]*\d", s)}
    for part in re.findall(r"[\u4e00-\u9fff]+", s):
        out |= {part[i:i + 2] for i in range(len(part) - 1)}
    return out


def group(rows, near=.3):
    """同一件事放在一起。用標題共同的字詞比，越少見的字詞越重。每一組至少要和領頭的那則夠像，才不會一路串到別件事"""
    bag = [words(x[1]) for x in rows]
    df = collections.Counter(w for b in bag for w in b)
    idf = lambda w: math.log((len(rows) + 1) / df[w]) * (.4 if w in DAILY else 1)
    size = [math.sqrt(sum(idf(w) ** 2 for w in b)) or 1 for b in bag]
    out = []
    for i, x in enumerate(rows):
        best, at = near, None
        for g in out:
            s = sum(sum(idf(w) ** 2 for w in bag[i] & bag[j]) / size[i] / size[j] for j in g) / len(g)
            if s >= best:
                best, at = s, g
        at.append(i) if at else out.append([i])
    return [[rows[i] for i in g] for g in out], [set().union(*(bag[i] for i in g)) for g in out]


# 同一個話題常常一天十幾則、標題差很多，用裡面的名稱歸在一起。一則只算進排最前面的那個
TOPICS = [(n, re.compile(p, re.I)) for n, p in (
    ("古巴", "古巴|哈瓦那"), ("台海", "台海|共軍|解放軍|攻台|圍台|犯台|侵台"), ("中東", "伊朗|以色列|胡塞|紅海|荷莫茲|荷姆茲|沙烏地|沙國|沙特|葉門|伊拉克|敘利亞|黎巴嫩|卡達|阿聯|加薩|哈瑪斯"),
    ("俄烏", "俄羅斯|烏克蘭|俄烏|普丁|澤倫斯基|基輔|莫斯科"), ("北韓", "北韓|金正恩|平壤"), ("委內瑞拉", "委內瑞拉"), ("巴拿馬", "巴拿馬"), ("印巴", "印巴|巴基斯坦|克什米爾"), ("格陵蘭", "格陵蘭"),
    ("Google 遭駭", "(Google|Gemini|Alphabet|谷歌).*(駭|竊|偷|外洩)|(駭|竊|偷|外洩).*(Google|Gemini|Alphabet|谷歌)"),
    ("關稅和管制", "(晶片|半導體|AI|出口|輝達|稀土).*(管制|禁令|禁止|限制出口|受阻)|(管制|禁令).*(晶片|半導體|AI|稀土)|關稅|貿易戰|休戰|美中貿易"),
    ("聯準會和利率", "聯準會|\\bFed\\b|FOMC|鮑爾|federal funds|monetary policy|美國?.{0,6}[升降]息"), ("美國公債", "美債|殖利率|美國公債|公債.{0,4}賣壓"), ("美國經濟", "非農|(美國?).{0,6}(就業|失業|通膨|物價|GDP|CPI|PCE|衰退)"),
    ("油價", "油價|原油|石油|OPEC"), ("各國央行", "日本央行|日銀|歐洲央行|央行"), ("記憶體", "記憶體|海力士|美光|三星"),
)]
HEAVY = re.compile("襲|攻擊|轟炸|開戰|停火|封鎖|撤離|制裁|斷交|斷油|戒升溫|油價|油市|殖利率|升息|降息|股市|美股|生效|通過|否決|表決|竊|駭|警報")  # 話題裡挑哪幾則出來，有講到事情本身的優先


def topic(title, more=()):
    return next((n for n, p in (*TOPICS, *more) if p.search(title)), None)


def burst(groups, bags, least=10, media=5):
    """名單以外突然很多家在報的詞，例如平常不會上新聞的國家。兩個字兩個字算的，前後接得起來、又幾乎都一起出現的，就接回完整的名稱"""
    at = collections.defaultdict(set)
    for i, b in enumerate(bags):
        if not topic(groups[i][0][1]):
            for w in b:
                if w not in DAILY and re.fullmatch("[\u4e00-\u9fff]{2}", w):
                    at[w].add(i)
    hot = {w: s for w, s in at.items() if len(s) >= least and len({x[3] for i in s for x in groups[i]}) >= media}
    out, used = [], set()
    for w in sorted(hot, key=lambda w: -len(hot[w])):
        if w in used:
            continue
        name = w
        for _ in range(3):
            for v in hot:
                if v not in used and v != w and len(hot[v] & hot[w]) >= .8 * len(hot[w]):
                    if v[0] == name[-1]:
                        name, used = name + v[1], used | {v}
                    elif v[1] == name[0]:
                        name, used = v[0] + name, used | {v}
        used |= {w} | {v for v in hot if len(hot[v] & hot[w]) >= .8 * len(hot[v])}  # 「襲古」這種只是「古巴」的一部分
        out.append((name, re.compile(name)))
    return out


def log(rows, day):
    """某一天每個話題有幾則、幾家媒體、大約幾點開始：{話題: [幾則, 幾家, 開始的時間, [標題...]]}。macro.py 用來找突然爆出來的大消息"""
    rows = sorted((x for x in rows if x[0][:10] == day), reverse=True)
    groups, bags = group(rows)
    more, out = burst(groups, bags), collections.defaultdict(list)
    for g in groups:
        x = min(g, key=lambda x: (RANK.get(x[3], 99), x[0]))
        if (n := topic(x[1], more)) and x[4] == "w" and not WRAP.search(x[1]):
            out[n].append([min(y[0] for y in g), *x[1:4], len({y[3] for y in g}) - 1, {y[3] for y in g}])
    done = {}
    for n, gs in out.items():
        media = set().union(*(g[5] for g in gs))
        if len(gs) >= 3 and len(media) >= 3:
            top = sorted(gs, key=lambda g: (-g[4], g[0]))[:4]
            done[n] = [len(gs), len(media), sorted(g[0] for g in gs)[2], sorted(g[:5] for g in top)]  # 第三則出現的時候才算開始，前面零星的可能是別的事
    return done


def pick(rows, now, hours=24, top=4, each=3, long=14):
    """整理成網頁要的樣子
    big: 這 24 小時最多家在報的話題 [{n 話題, c 幾則, m 幾家媒體, h: [[時間, 標題, 連結, 媒體, 另外幾家], ...]}]
    w, t: 國際和美國、台股，最新的在前面"""
    rows = sorted(rows, reverse=True)
    lead = lambda g: min(g, key=lambda x: (RANK.get(x[3], 99), x[0]))
    show = lambda g: [min(x[0] for x in g), *lead(g)[1:4], len({x[3] for x in g}) - 1]
    since = f"{now - dt.timedelta(hours=hours):%Y-%m-%d %H:%M}"
    groups, bags = group(rows)
    more = burst([g for g in groups if g[0][0] >= since], [b for g, b in zip(groups, bags) if g[0][0] >= since])
    seen = collections.defaultdict(list)
    for g in groups:
        n = topic(lead(g)[1], more)
        if n and max(x[0] for x in g) >= since and not WRAP.search(lead(g)[1]) and lead(g)[4] == "w":
            seen[n].append(g)
    big = []
    for n, gs in seen.items():
        media = {x[3] for g in gs for x in g}
        if len(gs) >= 3 and len(media) >= 3:
            age = lambda g: (now - dt.datetime.strptime(show(g)[0], "%Y-%m-%d %H:%M").replace(tzinfo=TW)).total_seconds() / 3600
            best = sorted(gs, key=lambda g: len({x[3] for x in g}) + len(set(HEAVY.findall(lead(g)[1]))) - age(g) / 8, reverse=True)[:each]
            big.append({"n": n, "c": len(gs), "m": len(media), "h": sorted((show(g) for g in best), reverse=True)})
    big.sort(key=lambda b: (-b["c"], -b["m"]))
    out = {"big": big[:top]}
    for k in "wt":
        mine = [g for g in groups if lead(g)[4] == k]
        wraps = [g for g in mine if WRAP.search(lead(g)[1])]  # 收盤行情的報導一天幾十則，只留最多家報的兩則
        drop = {id(g) for g in sorted(wraps, key=lambda g: (show(g)[0] >= since, show(g)[4], show(g)[0]), reverse=True)[2:]}
        out[k] = sorted((show(g) for g in mine if id(g) not in drop), reverse=True)[:long]
    return out


def stale(at, now, minutes=20):
    """兩個排程可能差不多同時開始，二十分鐘內更新過就不用再抓"""
    return not at or now - dt.datetime.fromisoformat(at) > dt.timedelta(minutes=minutes)


def main():
    now, errors = dt.datetime.now(TW), {}

    def read(url):
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (invest-daily-update)"})
        return urllib.request.urlopen(req, timeout=30).read().decode("utf8", "replace")

    def last(name, empty):
        """上一次存的。第一次跑還沒有（404）才從空的開始；只是一時連不上就不能當成沒有，不然之前記的會被蓋掉"""
        for i in range(3):
            try:
                return json.loads(read(OLD.replace("news.json", name)))
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return empty
                wrong = e
            except (OSError, ValueError) as e:
                wrong = e
            time.sleep(5 * (i + 1))
        print(f"讀不到上一次的 {name}，這次先不更新：{wrong}")
        sys.exit(0)
    if os.environ.get("EVENT") == "schedule" and not stale(last("news.json", {}).get("at"), now):
        return print("剛剛才更新過，這次不用")
    pool, days = {x[2]: x for x in last("pool.json", [])}, last("days.json", {})
    fresh = 0
    for name, url, kind in FEEDS:
        try:
            got = parse(read(url), name, kind)
            fresh += len(got)
            pool.update({x[2]: x for x in got})
        except Exception as e:
            errors[f"{name} {url[-24:]}"] = f"{type(e).__name__}: {e}"[:120]
    if not fresh:
        sys.exit(f"每一家都抓不到：{errors}")
    lo, hi = (f"{now + dt.timedelta(hours=h):%Y-%m-%d %H:%M}" for h in (-KEEP, 1))
    rows = sorted((x for x in pool.values() if lo <= x[0] <= hi and WANT.search(x[1]) and not SKIP.search(x[1])), reverse=True)
    OUT.parent.mkdir(exist_ok=True)
    dump = lambda p, x: p.write_text(json.dumps(x, ensure_ascii=False, separators=(",", ":")))
    dump(OUT, {"at": now.astimezone(dt.timezone.utc).isoformat(timespec="seconds"), "n": len({x[3] for x in rows}), **pick(rows, now), "errors": errors})
    dump(OUT.with_name("pool.json"), rows)
    for i in (0, 1):  # 昨天深夜的也再算一次
        day = f"{now - dt.timedelta(days=i):%Y-%m-%d}"
        days[day] = log(rows, day)
    dump(OUT.with_name("days.json"), {d: days[d] for d in sorted(days)[-90:]})
    print(f"{now:%m-%d %H:%M} 標題 {len(rows)} 則，抓不到 {errors or '無'}")


if __name__ == "__main__":
    main()
