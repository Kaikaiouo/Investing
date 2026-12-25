# 回測驗證用的歷史資料（一次性）。1 官方除權息與分割歷史 2 每年當時成交最熱的股票 3 股價與法人買賣超
import urllib.request,urllib.parse,urllib.error,time,json,re,os,subprocess,datetime as dt
import numpy as np
UA={"User-Agent":"invest-daily-update"}; T="https://www.twse.com.tw/rwd/zh"; P="https://www.tpex.org.tw/www/zh-tw"; log=[]
os.makedirs("in/h",exist_ok=True)
def get(u,n=4,wait=8):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read())
        except Exception as e:
            if i==n-1: raise
            time.sleep(wait*(i+1))
num=lambda v:(lambda s:float(s) if re.fullmatch(r"-?\d+(\.\d+)?",s) else None)(str(v).replace(",","").strip())
def iso(s):
    x=re.findall(r"\d+",str(s)); 
    if len(x)==1: s=x[0]; y,m,d=int(s[:-4]),int(s[-4:-2]),int(s[-2:])
    else: y,m,d=map(int,x[:3])
    return f"{y+1911 if y<1911 else y}-{m:02}-{d:02}"
def save(msg):
    json.dump(log,open("in/log.json","w"),ensure_ascii=False,indent=0)
    subprocess.run("git add -A in && git commit -qm '%s' && (git pull -q --rebase -X theirs; git push -q)"%msg,shell=True)
# 1
ev={}
def add(name,url,code,was,ref,day):
    try:
        j=get(url); t=j["tables"][0] if j.get("tables") else j; F=[re.sub(r"<.*|\s","",f) for f in t.get("fields") or []]; n=0
        for r in t.get("data") or []:
            r=dict(zip(F,r)); x,y=num(r[was]),num(r[ref])
            if x and y: ev.setdefault(str(r[code]).strip(),[]).append([iso(r[day]),round(y/x,6),name]); n+=1
        log.append([name,url[-60:],n])
    except Exception as e: log.append(["失敗",name,url[-60:],repr(e)[:120]])
    time.sleep(5)
if not os.path.exists("in/events.json"):
    for y in range(2003,2027): add("上市除權息",f"{T}/exRight/TWT49U?startDate={y}0101&endDate={y}1231&response=json","股票代號","除權息前收盤價","除權息參考價","資料日期")
    for y in range(2005,2027): add("上櫃除權息",f"{P}/bulletin/exDailyQ?startDate={y}/01/01&endDate={y}/12/31&response=json","代號","除權息前收盤價","除權息參考價","除權息日期")
    for a,b in((2005,2010),(2011,2026)): add("上市減資",f"{T}/reducation/TWTAUU?startDate={a}0101&endDate={b}1231&response=json","股票代號","停止買賣前收盤價格","恢復買賣參考價","恢復買賣日期")
    add("上市面額",f"{T}/change/TWTB8U?startDate=20140101&endDate=20261231&response=json","股票代號","停止買賣前收盤價格","恢復買賣參考價","恢復買賣日期")
    add("ETF分割",f"{T}/split/TWTCAU?startDate=20140101&endDate=20261231&response=json","ETF代號","停止買賣前收盤價格","恢復買賣參考價","恢復買賣日期")
    for a,b in((2008,2012),(2013,2019),(2020,2026)): add("上櫃減資",f"{P}/bulletin/revivt?startDate={a}/01/01&endDate={b}/12/31&response=json","股票代號","最後交易日之收盤價格","減資恢復買賣開始日參考價格","恢復買賣日期")
    json.dump(ev,open("in/events.json","w"),ensure_ascii=False); save("除權息歷史")
# 2
def day_value(d):
    out={}
    for mk,u in(("上市",f"{T}/afterTrading/MI_INDEX?date={d:%Y%m%d}&type=ALLBUT0999&response=json"),("上櫃",f"{P}/afterTrading/otc?date={d:%Y/%m/%d}&type=EW&response=json")):
        j=get(u); hit=0
        for t in j.get("tables") or []:
            F=[re.sub(r"<.*|\s","",f) for f in t.get("fields") or []]; c=next((i for i,f in enumerate(F) if f in("證券代號","代號")),None); m=next((i for i,f in enumerate(F) if f.startswith("成交金額")),None); nm=next((i for i,f in enumerate(F) if f in("證券名稱","名稱")),None)
            if c is None or m is None: continue
            for r in t.get("data") or []:
                k=str(r[c]).strip(); v=num(r[m])
                if v and re.fullmatch(r"\d{4}|00\d{2,4}[A-Z]?",k): out[k]=(v,str(r[nm]).strip(),mk); hit+=1
        time.sleep(4)
        if not hit: return None
    return out
if not os.path.exists("in/universe.json"):
    uni={}
    for y in range(2012,2027):
        tot,nm={},{}; used=[]
        for m,d0 in((11,20),(12,5),(12,18)):
            d=dt.date(y-1,m,d0)
            for _ in range(6):
                try: x=day_value(d) if d.weekday()<5 else None
                except Exception as e: log.append(["當日行情失敗",str(d),repr(e)[:100]]); x=None
                if x: break
                d+=dt.timedelta(days=1)
            if x:
                used.append(str(d))
                for k,(v,n,mk) in x.items(): tot[k]=tot.get(k,0)+v; nm[k]=[n,mk]
        top=sorted(tot,key=lambda k:-tot[k])[:150]; uni[y]={"days":used,"top":[[k,*nm[k],round(tot[k]/len(used)/1e8,2)] for k in top]}
    json.dump(uni,open("in/universe.json","w"),ensure_ascii=False); save("每年熱門股")
uni=json.load(open("in/universe.json"))
# 3
cnt={}
for y,v in uni.items():
    for k,*_ in v["top"]: cnt[k]=cnt.get(k,0)+1
ETF="0050 0056 006208 0051 0052 0053 0055 0057 006203 006204 00646 00662 00692 00701 00713 00730 00731 00733 00757 00850 00878 00881 00882 00885 00891 00892 00893 00895 00900 00905 00915 00918 00919 00929 00934 00936 00939 00940 00679B 00687B 00720B 00751B 00761B 00772B 00631L 00675L 00632R".split()
codes=ETF[:3]+[k for k in sorted(cnt,key=lambda k:-cnt[k]) if k not in ETF[:3]]; codes+=[k for k in ETF if k not in codes]
log.append(["檔數",len(codes)]); start=time.time()
def fm(ds,code,a):
    u="https://api.finmindtrade.com/api/v4/data?"+urllib.parse.urlencode({"dataset":ds,"data_id":code,"start_date":a,"end_date":"2026-12-24"})
    for i in range(14):
        try:
            t0=time.time(); d=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=90).read())["data"]; time.sleep(max(0,12.6-(time.time()-t0))); return d
        except urllib.error.HTTPError as e: log.append([ds,code,e.code]); time.sleep(300 if e.code in(402,403,429) else 20)
        except Exception as e: log.append([ds,code,repr(e)[:80]]); time.sleep(20)
    return None
done=0
for k in codes:
    if os.path.exists(f"in/h/{k}.npz"): continue
    if time.time()-start>5.2*3600: log.append(["時間到",k]); break
    p=fm("TaiwanStockPrice",k,"2005-01-01")
    if not p: log.append(["沒有股價",k]); continue
    f=fm("TaiwanStockInstitutionalInvestorsBuySell",k,"2005-01-01") or []
    net={}
    for r in f:
        w={"Foreign_Investor":0,"Investment_Trust":1,"Dealer_self":2,"Dealer_Hedging":2,"Dealer":2}.get(r["name"])
        if w is not None: net.setdefault(r["date"],[0.,0.,0.])[w]+=(r["buy"]-r["sell"])/1000
    D=[int(r["date"].replace("-","")) for r in p]; nan=[np.nan]*3
    np.savez_compressed(f"in/h/{k}.npz",d=np.array(D,np.int32),p=np.array([[r["open"],r["max"],r["min"],r["close"]] for r in p],np.float32),v=np.array([r["Trading_Volume"]/1000 for r in p],np.float32),a=np.array([r["Trading_money"] for r in p],np.float32),n=np.array([net.get(r["date"],nan) for r in p],np.float32))
    done+=1
    if done%50==0: save(f"歷史 {done}/{len(codes)}")
log.append(["完成",done,len(codes),round((time.time()-start)/60)]); save("歷史完成")
