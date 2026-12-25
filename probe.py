import json,re,time,urllib.request,urllib.parse,http.cookiejar
out={}
UA={"User-Agent":"Mozilla/5.0 (invest-daily-update)","Accept":"*/*"}
def g(u,data=None,op=urllib.request.build_opener(),h={}):
    r=op.open(urllib.request.Request(u,data=data,headers={**UA,**h}),timeout=60); return r.read().decode("utf-8-sig","replace")
def t(name,fn):
    try: out[name]=fn()
    except Exception as e: out[name]="ERR "+repr(e)[:300]
    time.sleep(3)
def tab(j):
    j=json.loads(j); ts=j.get("tables") or [j]
    return [{"title":x.get("title"),"fields":x.get("fields"),"n":len(x.get("data") or []),"rows":(x.get("data") or [])[:2],"hit":[r for r in (x.get("data") or []) if any(str(c).strip() in("2330","8069","7765","8272") for c in r[:2])]} for x in ts if x]+[{k:v for k,v in j.items() if k in("stat","date","selectType")}]
W="https://www.twse.com.tw/rwd/zh"; P="https://www.tpex.org.tw/www/zh-tw"
t("t86",lambda:tab(g(W+"/fund/T86?date=20261224&selectType=ALLBUT0999&response=json")))
t("t86old",lambda:tab(g(W+"/fund/T86?date=20260701&selectType=ALLBUT0999&response=json"))[0]["n"])
t("mi",lambda:tab(g(W+"/afterTrading/MI_INDEX?date=20261224&type=ALLBUT0999&response=json"))[-3:])
t("pinst",lambda:tab(g(P+"/insti/dailyTrade?type=Daily&sect=EW&date=2026/12/24&response=json")))
t("pinstold",lambda:tab(g(P+"/insti/dailyTrade?type=Daily&sect=EW&date=2026/07/01&response=json")))
t("potc",lambda:tab(g(P+"/afterTrading/otc?date=2026/12/24&type=EW&response=json")))
t("qfiis",lambda:tab(g(W+"/fund/MI_QFIIS?date=20261224&selectType=ALLBUT0999&response=json")))
t("margn",lambda:tab(g(W+"/marginTrading/MI_MARGN?date=20261224&selectType=ALL&response=json")))
t("pmarg",lambda:tab(g(P+"/margin/balance?date=2026/12/24&response=json")))
t("pqfii",lambda:tab(g(P+"/insti/qfii?date=2026/12/24&response=json")))
def td():
    s=g("https://opendata.tdcc.com.tw/getOD.ashx?id=1-5"); L=s.splitlines(); return [len(L),L[:3],[l for l in L if ",2330  ," in l or re.search(r",2330\s*,",l)]]
t("tdcc",td)
def q():
    op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    u="https://www.tdcc.com.tw/portal/zh/smWeb/qryStock"; s=g(u,op=op)
    form=dict(re.findall(r'<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"',s)); dates=re.findall(r'<option value="(\d{8})"',s)
    d={**form,"method":"submit","firDate":dates[0],"scaDate":dates[10],"sqlMethod":"StockNo","stockNo":"7765","stockName":""}
    t0=time.time(); r=g(u,urllib.parse.urlencode(d).encode(),op,{"Referer":u,"Content-Type":"application/x-www-form-urlencoded"})
    i=r.find("持股/單位數分級"); return {"form":form,"n":len(dates),"dates":dates[:3]+dates[-1:],"sec":time.time()-t0,"body":re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",r[i:i+9000]))[:1500]}
t("tdq",q)
for ds in ("TaiwanStockHoldingSharesPer","TaiwanStockInstitutionalInvestorsBuySell","TaiwanStockShareholding"):
    t("fm_"+ds,lambda:json.loads(g("https://api.finmindtrade.com/api/v4/data?"+urllib.parse.urlencode({"dataset":ds,"data_id":"7765","start_date":"2026-10-01"})))["data"][-3:])
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=1)
