import urllib.request,json,time
out={}
def g(u): return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"invest-daily-update"}),timeout=40).read())
def t(k,f):
    try: out[k]=f()
    except Exception as e: out[k]=repr(e)[:150]
    time.sleep(2)
t("期交所",lambda:[r for r in g("https://openapi.taifex.com.tw/v1/MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate") if r.get("ContractCode") in("臺股期貨","小型臺指期貨","微型臺指期貨")])
t("FM期貨",lambda:g("https://api.finmindtrade.com/api/v4/data?dataset=TaiwanFuturesInstitutionalInvestors&data_id=TX&start_date=2026-12-14")["data"][-9:])
t("證交所三大法人",lambda:g("https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261224&response=json"))
t("融資",lambda:[x for x in g("https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date=20261224&selectType=MS&response=json")["tables"][:1]])
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
