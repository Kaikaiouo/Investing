# 補 2025-12 到 2026-07-01 每天全部股票的收盤價（官方）
import urllib.request,json,time,re,datetime as dt
UA={"User-Agent":"invest-daily-update"}; T="https://www.twse.com.tw/rwd/zh"; P="https://www.tpex.org.tw/www/zh-tw"; out={}; bad=[]
def get(u):
    for i in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read())
        except Exception as e:
            if i==3: raise
            time.sleep(10*(i+1))
num=lambda v:(lambda s:float(s) if re.fullmatch(r"\d+(\.\d+)?",s) else None)(str(v).replace(",","").strip())
def rows(j,day):
    r={}
    if str(j.get("date") or "").replace("/","")!=f"{day:%Y%m%d}": return r
    for t in j.get("tables") or []:
        F=[re.sub(r"<.*|\s","",f) for f in t.get("fields") or []]; c=next((i for i,f in enumerate(F) if f in("證券代號","代號")),None); p=next((i for i,f in enumerate(F) if f in("收盤價","收盤")),None)
        if c is None or p is None: continue
        for x in t.get("data") or []:
            k=str(x[c]).strip(); v=num(x[p])
            if v and re.fullmatch(r"\d{4}|00\d{2,4}[A-Z]?",k): r[k]=v
    return r
cal=[x["date"] for x in get("https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=0050&start_date=2025-12-01&end_date=2026-07-01")["data"] if x["close"]>0]
for s in cal:
    d=dt.date.fromisoformat(s)
    try:
        a=rows(get(f"{T}/afterTrading/MI_INDEX?date={d:%Y%m%d}&type=ALLBUT0999&response=json"),d); time.sleep(3.2); b=rows(get(f"{P}/afterTrading/otc?date={d:%Y/%m/%d}&type=EW&response=json"),d); time.sleep(3.2)
        if len(a)>900 and len(b)>700: out[s]={**b,**a}
        else: bad.append([s,len(a),len(b)])
    except Exception as e: bad.append([s,repr(e)[:80]])
json.dump({"v":out,"bad":bad,"n":len(cal)},open("probe.json","w"),ensure_ascii=False,separators=(",",":"))
