import json,time,urllib.request,urllib.parse
out={}
def g(u,to=30):
    with urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"invest-daily-update"}),timeout=to) as r: return r.read().decode("utf-8-sig","replace")
def t(n,f):
    try: out[n]=f()
    except Exception as e: out[n]="ERR "+repr(e)[:160]
    time.sleep(1); json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=1)
for i in ["DGS10","DGS2","DFEDTARU","DCOILWTICO","DCOILBRENTEU","NASDAQCOM","SP500","NIKKEI225","DEXTAUS","DEXJPUS","DEXKOUS","DTWEXBGS","VIXCLS"]:
    t("FRED "+i,lambda:(lambda L:[len(L),L[-2:]])([l for l in g(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={i}&cosd=2016-01-01").splitlines() if not l.endswith((",",".",))]))
F="https://api.finmindtrade.com/api/v4/data?"
for ds,c in [("USStockPrice","^IXIC"),("USStockPrice","^GSPC"),("USStockPrice","^SOX"),("USStockPrice","^N225"),("USStockPrice","^KS11"),("USStockPrice","EWY"),("USStockPrice","EWJ"),("USStockPrice","EWT"),("CrudeOilPrices","WTI"),("InterestRate","FED"),("GovernmentBondsYield","United States 10-Year"),("TaiwanStockPrice","TAIEX"),("TaiwanStockTotalReturnIndex","TAIEX")]:
    t(ds+" "+c,lambda:(lambda d:[len(d),d[:1],d[-1:]])(json.loads(g(F+urllib.parse.urlencode({"dataset":ds,"data_id":c,"start_date":"2016-01-01"})))["data"]))
t("TWSE 大盤本益比",lambda:json.loads(g("https://openapi.twse.com.tw/v1/exchangeReport/FMTQIK"))[-1:])
t("TWSE 指數",lambda:[x for x in json.loads(g("https://openapi.twse.com.tw/v1/exchangeReport/MI_INDEX")) if "發行量加權" in str(x)][:2])
