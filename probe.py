import json,re,time,urllib.request,urllib.parse,csv,io
out={}
UA={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36","Accept":"application/json, text/plain, */*","Accept-Language":"en-US,en;q=0.9"}
def g(u,h={},to=25):
    with urllib.request.urlopen(urllib.request.Request(u,headers={**UA,**h}),timeout=to) as r: return r.read().decode("utf-8-sig","replace")
def t(name,fn):
    try: out[name]=fn()
    except Exception as e: out[name]="ERR "+repr(e)[:300]
    time.sleep(1); json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=1)
L=json.load(open("in/latest.json")); us=L["us"]
N={"Origin":"https://www.nasdaq.com","Referer":"https://www.nasdaq.com/"}
def scr():
    j=json.loads(g("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=25&offset=0&download=true",N,60)); r=j["data"]["rows"]; d={x["symbol"].strip():x for x in r}
    json.dump({k:[v["lastsale"],v["netchange"],v["pctchange"],v["marketCap"]] for k,v in d.items()},open("in/nasdaq.json","w"))
    return [len(r),j["data"].get("asOf"),j["data"].get("asof"),{k:d.get(k) for k in("NVDA","AAPL","JPM","BRK/B")}]
t("nasdaq_screener",scr)
t("nasdaq_etf",lambda:(lambda j:[len(j["data"]["data"]["rows"]),j["data"].get("dataAsOf"),j["data"]["data"]["rows"][:2]])(json.loads(g("https://api.nasdaq.com/api/screener/etf?download=true",N,60))))
t("nasdaq_hist",lambda:json.loads(g("https://api.nasdaq.com/api/quote/NVDA/historical?assetclass=stocks&fromdate=2026-12-10&limit=20&todate=2026-12-26",N))["data"]["tradesTable"]["rows"][:4])
t("nasdaq_info",lambda:json.loads(g("https://api.nasdaq.com/api/quote/NVDA/info?assetclass=stocks",N))["data"]["primaryData"])
t("stooq",lambda:g("https://stooq.com/q/l/?s=nvda.us+aapl.us+jpm.us+voo.us&f=sd2t2ohlcv&h&e=csv")[:500])
t("src_commits",lambda:[c["commit"]["committer"]["date"]+" "+c["commit"]["message"][:50] for c in json.loads(g("https://api.github.com/repos/rreichel3/US-Stock-Symbols/commits?per_page=6"))])
