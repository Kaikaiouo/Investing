# 回測資料來源：瀏覽器能不能直接讀、各資料集不用金鑰拿不拿得到、官方除權息與分割歷史
import urllib.request,urllib.parse,time,json
O="https://kaikaiouo.github.io"; out={}
def get(u,origin=False,t=40):
    h={"User-Agent":"Mozilla/5.0 (invest-daily-update)"}
    if origin: h["Origin"]=O
    r=urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=t); return r,r.read()
F="https://api.finmindtrade.com/api/v4/data?"
def fm(ds,code=None,a="2010-01-01",b=None,origin=False):
    q={"dataset":ds,"start_date":a}
    if code: q["data_id"]=code
    if b: q["end_date"]=b
    t0=time.time()
    try:
        r,raw=get(F+urllib.parse.urlencode(q),origin); d=json.loads(raw); x=d.get("data",[])
        return {"狀態":r.status,"cors":{k:v for k,v in r.headers.items() if k.lower().startswith("access-control") or k.lower() in("vary","content-encoding")},"筆":len(x),"大小":len(raw),"秒":round(time.time()-t0,1),"頭":x[:2],"尾":x[-2:],"msg":d.get("msg")}
    except urllib.error.HTTPError as e: return {"錯":e.code,"內容":e.read()[:200].decode("utf8","replace")}
    except Exception as e: return {"錯":repr(e)[:150]}
out["price0050"]=fm("TaiwanStockPrice","0050","2003-01-01",origin=True)
out["inst2330"]=fm("TaiwanStockInstitutionalInvestorsBuySell","2330","2005-01-01",origin=True)
out["margin2330"]=fm("TaiwanStockMarginPurchaseShortSale","2330","2005-01-01")
out["div2330"]=fm("TaiwanStockDividendResult","2330","2003-01-01")
out["div0056"]=fm("TaiwanStockDividendResult","0056","2003-01-01")
out["split0050"]=fm("TaiwanStockSplitPrice",None,"2010-01-01")
out["capred"]=fm("TaiwanStockCapitalReductionReferencePrice",None,"2010-01-01")
out["par"]=fm("TaiwanStockParValueChange",None,"2010-01-01")
out["adj2330"]=fm("TaiwanStockPriceAdj","2330","2020-01-01")
out["fx"]=fm("TaiwanExchangeRate","USD","2003-01-01",origin=True)
out["us"]=fm("USStockPrice","NVDA","2010-01-01",origin=True)
out["hold"]=fm("TaiwanStockHoldingSharesPer","2330","2020-01-01")
out["foreignhold"]=fm("TaiwanStockShareholding","2330","2020-01-01")
out["ti"]=fm("TaiwanStockPrice","TAIEX","2003-01-01")
def j(u,cut=600,origin=False):
    t0=time.time()
    try:
        r,raw=get(u,origin); 
        try: d=json.loads(raw)
        except Exception: return {"狀態":r.status,"不是json":raw[:cut].decode("utf8","replace"),"大小":len(raw)}
        o={"狀態":r.status,"大小":len(raw),"秒":round(time.time()-t0,1),"cors":{k:v for k,v in r.headers.items() if k.lower().startswith("access-control")}}
        if isinstance(d,dict):
            o["鍵"]=list(d)[:12]
            for k in("fields","title","stat","total"): 
                if k in d: o[k]=d[k]
            x=d.get("data") or (d.get("tables") or [{}])[0].get("data")
            if (d.get("tables") or [{}])[0].get("fields"): o["fields"]=d["tables"][0]["fields"]
            if isinstance(x,list): o["筆"]=len(x); o["頭"]=x[:2]; o["尾"]=x[-1:]
        elif isinstance(d,list): o["筆"]=len(d); o["頭"]=d[:2]
        return o
    except urllib.error.HTTPError as e: return {"錯":e.code}
    except Exception as e: return {"錯":repr(e)[:150]}
T="https://www.twse.com.tw/rwd/zh/"
for n,u in {"twse除權息2024":T+"exRight/TWT49U?startDate=20240101&endDate=20241231&response=json","twse除權息2010":T+"exRight/TWT49U?startDate=20100101&endDate=20101231&response=json","twse除權息2005":T+"exRight/TWT49U?startDate=20050101&endDate=20051231&response=json",
 "twse減資":T+"reducation/TWTAUU?startDate=20110101&endDate=20261225&response=json","twse面額":T+"change/TWTB8U?startDate=20140101&endDate=20261225&response=json","twseETF分割":T+"split/TWTCAU?startDate=20140101&endDate=20261225&response=json",
 "tpex除權息2024":"https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2024/01/01&endDate=2024/12/31&response=json","tpex除權息2010":"https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2010/01/01&endDate=2010/12/31&response=json",
 "tpex減資":"https://www.tpex.org.tw/www/zh-tw/bulletin/revivt?startDate=2013/01/01&endDate=2026/12/25&response=json"}.items(): out[n]=j(u); time.sleep(4)
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
