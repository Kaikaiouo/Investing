# 歷史股價與法人買賣超：抽幾天和官方比對
import urllib.request,json,re,time
UA={"User-Agent":"invest-daily-update"}; T="https://www.twse.com.tw/rwd/zh"; P="https://www.tpex.org.tw/www/zh-tw"; uni={c for v in json.load(open("in/universe.json")).values() for c,*_ in v["top"]}
def get(u):
    for i in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read())
        except Exception as e:
            if i==3: raise
            time.sleep(8*(i+1))
out={}
for d in ["20130417","20150824","20161110","20180206","20190619","20200319","20210512","20221025","20240805","20250407"]:
    s=f"{d[:4]}/{d[4:6]}/{d[6:]}"; out[d]={}
    for k,u in (("tq",f"{T}/afterTrading/MI_INDEX?date={d}&type=ALLBUT0999&response=json"),("tf",f"{T}/fund/T86?date={d}&selectType=ALLBUT0999&response=json"),("pq",f"{P}/afterTrading/otc?date={s}&type=EW&response=json"),("pf",f"{P}/insti/dailyTrade?type=Daily&sect=EW&date={s}&response=json")):
        try:
            j=get(u); best=None
            for t in j.get("tables") or [j]:
                rows=[r for r in t.get("data") or [] if str(r[0]).strip() in uni]
                if rows and (best is None or len(rows)>len(best[1])): best=[[re.sub(r"<.*?>|\s","",f) for f in t.get("fields") or []],rows]
            out[d][k]={"date":j.get("date"),"f":best and best[0],"r":best and best[1]}
        except Exception as e: out[d][k]=repr(e)[:150]
        time.sleep(4)
json.dump(out,open("probe.json","w"),ensure_ascii=False,separators=(",",":"))
