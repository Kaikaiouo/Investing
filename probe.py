import json,re,time,urllib.request,urllib.parse,random,concurrent.futures as cf
out={}
UA={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36","Accept":"*/*","Accept-Language":"zh-TW"}
def g(u,enc="utf-8-sig",h={}):
    for i in range(1 if 'yahoo' in u else 3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={**UA,**h}),timeout=25) as r: return r.read().decode(enc,"replace")
        except Exception as e:
            err=e; time.sleep(3*(i+1))
    raise err
import os
ONLY=set(os.environ.get('ONLY','').split())
def t(name,fn):
    if ONLY and name not in ONLY: return
    t0=time.time()
    try: out[name]=fn()
    except Exception as e: out[name]="ERR "+repr(e)[:300]
    print(name, str(out[name])[:120]); out['_'+name]=round(time.time()-t0)
M="https://raw.githubusercontent.com/Kaikaiouo/Investing/main/data/"
L=json.loads(g(M+"latest.json")); C=json.loads(g(M+"catalog.json")); F=json.loads(g(M+"futures.json"))
W="https://www.twse.com.tw/rwd/zh"; P="https://www.tpex.org.tw/www/zh-tw"
n=lambda v: float(re.sub(r"<[^>]+>|[,\s+]","",str(v))) if re.fullmatch(r"-?[\d.]+",re.sub(r"<[^>]+>|[,\s+]","",str(v))) else None
def official(day):
    y=day.replace("-",""); r={}
    j=json.loads(g(f"{W}/afterTrading/MI_INDEX?date={y}&type=ALLBUT0999&response=json"))
    tb=next(x for x in j["tables"] if "每日收盤行情" in (x.get("title") or ""))
    for a in tb["data"]:
        s=re.sub(r"<[^>]+>","",a[9]).strip(); d=n(a[10]); r[a[0].strip()]=["上市",n(a[8]),None if s=="X" or d is None else -d if s=="-" else d,s]
    b=json.loads(g(f"{P}/afterTrading/otc?date={day.replace('-','/')}&type=EW&response=json"))["tables"][0]
    for a in b["data"]: r[a[0].strip()]=["上櫃",n(a[2]),n(a[3]),str(a[3]).strip()]
    return r,[x for x in j["tables"] if "漲跌證券數" in (x.get("title") or "")][0]["data"]
def prices():
    r,cnt=official(L["date"]); tw=L["tw"]; bad=[];d1=[];miss=[];num=0;ud=[0,0,0]
    for c,(mk,p,ch,s) in r.items():
        if not(len(c)==4 or c.startswith("00")): continue
        q=tw.get(c)
        if p is None: continue
        if not q: miss.append(c); continue
        num+=1
        if abs(q["close"]-p)>1e-6: bad.append([c,q["close"],p,q["date"]])
        if ch is not None and q.get("d1") is not None:
            o=round(ch/(p-ch)*100,1)
            if abs(o-q["d1"])>.15: d1.append([c,q["d1"],o,s])
        elif s not in("","-","+","0.00"): d1.append([c,q.get("d1"),None,s])
        if mk=="上市" and len(c)==4 and ch is not None: ud[0 if ch>0 else 1 if ch<0 else 2]+=1
    return {"比對":num,"收盤不同":bad[:30],"漲跌不同":[len(d1),d1[:40]],"我沒有":miss[:20],"官方漲跌家數":cnt,"上市普通股漲跌平":ud}
t("tw_price",prices)
def exdiv():
    # 最近每一天，官方漲跌反推的前一日參考價，和前一天實際收盤差多少
    days=[x["name"][:-5] for x in json.loads(g("https://api.github.com/repos/Kaikaiouo/Investing/contents/data/daily?ref=main"))][-22:]
    prev=None; res={}
    for d in days:
        r,_=official(d); time.sleep(3)
        if prev:
            res[d]=[[c,round(v[1]-v[2],2),prev[c][1],v[3]] for c,v in r.items() if v[1] and v[2] is not None and c in prev and prev[c][1] and (len(c)==4 or c.startswith("00")) and abs((v[1]-v[2])/prev[c][1]-1)>.0015]
            res[d]=[len(res[d]),res[d][:12]]+[[c for c,v in r.items() if v[3]=="X"][:10]]
        prev=r
    return res

def yh(s,rng="3mo"):
    j=json.loads(g(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(s)}?range={rng}&interval=1d"))["chart"]["result"][0]
    q=j["indicators"]["quote"][0]["close"]; off=j["meta"].get("gmtoffset",0)
    return {time.strftime("%Y-%m-%d",time.gmtime(a+off)):v for a,v in zip(j["timestamp"],q) if v}
def ytw():
    themes=[c for x in C["tw"]["theme"].values() for y in x.values() for c in y]; pool=[c for c in L["tw"] if len(c)==4]; random.seed(3)
    codes=list(dict.fromkeys(themes+["0050","0056","00878","00919","006208"]+random.sample(pool,60))); bad=[];ok=0;no=[];hist=[]
    otc={p[0] for g_ in C["tw"]["ind"].values() for p in g_[1]}
    for c in codes:
        try:
            h=yh(c+(".TWO" if c in otc else ".TW")); q=L["tw"][c]; v=h.get(q["date"])
            if v is None: no.append(c); continue
            ok+=1
            if abs(v/q["close"]-1)>.001: bad.append([c,q["close"],round(v,2)])
            if "h" in q:
                y=[x for d,x in sorted(h.items()) if d>=q["h0"]]; 
                if len(y)==len(q["h"]):
                    m=[[i,a,round(b,2)] for i,(a,b) in enumerate(zip(q["h"],y)) if abs(a/b-1)>.002]
                    if m: hist.append([c,len(m),m[:3]])
                else: hist.append([c,"天數",len(q["h"]),len(y)])
        except Exception as e:
            no.append(c+" "+repr(e)[:60])
            if len(no)>10 and ok<3: break
        time.sleep(.25)
    return {"相符或比對":ok,"不同":bad,"查不到":no[:20],"走勢不同":hist[:20]}
t("yahoo_tw",ytw)
def yus():
    us=L["us"]; themes=[c for x in C["us"]["theme"].values() for y in x.values() for c in y]; random.seed(5)
    codes=list(dict.fromkeys(themes+["VOO","QQQ","SPY","AAPL","JPM","IBIT","TLT","TQQQ"]+random.sample(sorted(us),80))); bad=[];d1=[];ok=0;no=[]
    for c in codes:
        if c not in us: no.append(c+" 沒有"); continue
        try:
            h=yh(c.replace(".","-"),"1mo"); q=us[c]; v=h.get(q["date"]); ds=sorted(h)
            if v is None: no.append(c+" "+q["date"]); continue
            ok+=1
            if abs(v/q["close"]-1)>.003: bad.append([c,q["date"],q["close"],round(v,2)])
            i=ds.index(q["date"]); r=round((v/h[ds[i-1]]-1)*100,1)
            if q.get("d1") is not None and abs(r-q["d1"])>.2: d1.append([c,q["d1"],r])
        except Exception as e:
            no.append(c+" "+repr(e)[:60])
            if len(no)>10 and ok<3: break
        time.sleep(.25)
    return {"比對":ok,"收盤不同":bad,"漲跌不同":d1,"查不到":no[:20],"dates":{d:sum(1 for q in us.values() if q["date"]==d) for d in sorted({q["date"] for q in us.values()})[-6:]}}
t("yahoo_us",yus)
t("bot_fx",lambda:[l for l in g("https://rate.bot.com.tw/xrt/flcsv/0/day").splitlines()[:2]]+[L["fx"]])
t("yahoo_fx",lambda:sorted(yh("TWD=X","1mo").items())[-3:])
FM="https://api.finmindtrade.com/api/v4/data?"
fm=lambda ds,c,s:json.loads(g(FM+urllib.parse.urlencode({"dataset":ds,"data_id":c,"start_date":s})))["data"]
CH="https://raw.githubusercontent.com/Kaikaiouo/Investing/chips/"
S=json.loads(g(CH+"chips.json"))
def inst():
    r=[]; bad=[]
    for c in ["2330","2317","2454","2049","7765","8272","8069","6488","5274","6669","2891","3081","1101","0050","6442"]:
        z={}
        for x in fm("TaiwanStockInstitutionalInvestorsBuySell",c,"2026-11-20"):
            k="f" if x["name"].startswith("Foreign") else "t" if x["name"]=="Investment_Trust" else None
            if k: z.setdefault(k,{}); z[k][x["date"]]=z[k].get(x["date"],0)+x["buy"]-x["sell"]
        for k in "ft":
            v=[z.get(k,{}).get(d,0)/1000 for d in sorted(set().union(*z.values())) if d<=S["date"]]; o=S["tw"][c][k]
            for m,i in((1,4),(5,5),(20,6)):
                if abs(sum(v[-m:])-o[i])>1.1: bad.append([c,k,m,o[i],round(sum(v[-m:]),1)])
                r.append(1)
        time.sleep(.5)
    return {"比對":len(r),"不同":bad}
t("inst",inst)
def marg():
    bad=[]
    for c in ["2330","7765","2049","8069","8272"]:
        x=[y for y in fm("TaiwanStockMarginPurchaseShortSale",c,"2026-12-20") if y["date"]==S["date"]][0]; 
        if x["MarginPurchaseTodayBalance"]!=S["tw"][c]["m"][0]: bad.append([c,x["MarginPurchaseTodayBalance"],S["tw"][c]["m"][0]])
    return {"不同":bad}
t("margin",marg)
def rev():
    bad=[];k=0
    for c in ["2330","2317","2049","7765","8272","6488","1101","3081","2603","6442"]:
        z={(x["revenue_year"],x["revenue_month"]):x["revenue"] for x in fm("TaiwanStockMonthRevenue",c,"2025-01-01")}
        rv=L["tw"][c].get("rv"); 
        if not rv: bad.append([c,"沒有"]); continue
        y,m=map(int,rv[0].split("-")); a=z.get((y,m)); b=z.get((y-1,m)); k+=1
        yo=round((a/b-1)*100,1) if a and b else None
        ty=sum(z.get((y,i),0) for i in range(1,m+1)); ly=sum(z.get((y-1,i),0) for i in range(1,m+1))
        if a is None or abs(a/1000-rv[1])>1 or (yo is not None and abs(yo-rv[2])>.15) or abs(round((ty/ly-1)*100,1)-rv[4])>.6: bad.append([c,rv,a,yo,round((ty/ly-1)*100,1)])
        time.sleep(.5)
    return {"比對":k,"不同":bad}
t("revenue",rev)
def per():
    bad=[]
    for c in ["2330","2049","7765","8272","1101","6488"]:
        x=[y for y in fm("TaiwanStockPER",c,"2026-12-20")][-1]; bad.append([c,x["date"],x["PER"],x["dividend_yield"],x["PBR"],L["tw"][c].get("pe")])
    return bad
t("per",per)
def text(u,a,b): 
    s=re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",re.sub(r"(?s)<(script|style).*?</\1>","",g(u)))); i=s.find(a); return s[i:i+b] if i>=0 else s[:600]
t("taifex_idx",lambda:text("https://www.taifex.com.tw/cht/5/indexMarging","臺股期貨",900))
t("taifex_stk",lambda:text("https://www.taifex.com.tw/cht/5/stockMargining","股票期貨契約代碼",900))
t("our_fut",lambda:[F["date"],F["idx"],{k:F["stk"][k] for k in list(F["stk"])[:4]},F["off"][-14:],F["free"][:60],F["chg"]])
def lst():
    IND={}; bad=[]; names=[]; k=0
    mine={p[0]:(g_,i,p[1]) for g_,v in C["tw"]["ind"].items() for i,part in enumerate(v) for p in part}
    a=json.loads(g("https://openapi.twse.com.tw/v1/opendata/t187ap03_L")); b=json.loads(g("https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"))
    rows=[(x["公司代號"].strip(),x["產業別"].strip(),x["公司簡稱"].strip(),0) for x in a]+[(x["SecuritiesCompanyCode"].strip(),x["SecuritiesIndustryCode"].strip(),x["CompanyAbbreviation"].strip(),1) for x in b]
    m={}
    for c,i,nm,o in rows:
        if c in mine: m.setdefault((i),{}).setdefault(mine[c][0],[]).append(c); k+=1
        if c in mine and mine[c][1]!=o: bad.append([c,nm,"市場不同"])
        if c in mine and mine[c][2].replace("*","")!=nm.replace("*",""): names.append([c,mine[c][2],nm])
    return {"比對":k,"官方有我沒有":[[c,nm] for c,i,nm,o in rows if c not in mine][:20],"我有官方沒有":[[c,mine[c][2]] for c in mine if c not in {r[0] for r in rows}][:30],"市場":bad,"名稱不同":[len(names),names[:25]],"產業":{i:{h:len(v) if len(v)>3 else v for h,v in z.items()} for i,z in m.items()}}
t("listing",lst)
def ex():
    z=lambda u:[{"title":x.get("title"),"fields":x.get("fields"),"n":len(x.get("data") or []),"rows":(x.get("data") or [])[:3]} for x in (lambda j:j.get("tables") or [j])(json.loads(g(u)))]
    r={}
    for k,u in {"twse":f"{W}/exRight/TWT49U?startDate=20261101&endDate=20261226&response=json","tpex":f"{P}/bulletin/exDailyQ?startDate=2026/11/01&endDate=2026/12/26&response=json","red":f"{W}/reducation/TWTAUU?startDate=20261001&endDate=20261226&response=json","par":f"{W}/change/TWTB8U?startDate=20260901&endDate=20261226&response=json","etf":f"{W}/split/TWTCAU?startDate=20260901&endDate=20261226&response=json","tred":f"{P}/bulletin/revivt?startDate=2026/10/01&endDate=2026/12/26&response=json"}.items():
        try: r[k]=z(u)
        except Exception as e: r[k]=repr(e)[:200]
        time.sleep(3)
    return r
t("ex",ex)
t("csvhead",lambda:[g("https://www.twse.com.tw/exchangeReport/STOCK_DAY_ALL?response=open_data").splitlines()[:2],json.loads(g("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes"))[:1]])
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=1)
