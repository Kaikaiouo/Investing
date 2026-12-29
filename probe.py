import gzip, json, time, urllib.request
U={'櫃買收盤 openapi':'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes','櫃買融資 openapi':'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_margin_balance','櫃買官網當日':'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=2026/12/28&type=EW&response=json','證交所收盤 openapi':'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL','證交所融資':'https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN','集保':'https://opendata.tdcc.com.tw/getOD.ashx?id=1-5'}
out={}
for name,u in U.items():
    for z in (0,1,0,1):
        t=time.time(); h={'User-Agent':'invest-daily-update','Accept':'application/json'}
        if z: h['Accept-Encoding']='gzip'
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=60) as r:
                b=r.read(); e=r.headers.get('Content-Encoding'); n=len(b)
                if e=='gzip': b=gzip.decompress(b)
            out.setdefault(name,[]).append([('壓縮' if z else '一般'),e,n,len(b),round(time.time()-t,1)])
        except Exception as x: out.setdefault(name,[]).append([('壓縮' if z else '一般'),f'{type(x).__name__}: {x}'[:90],round(time.time()-t,1)])
        time.sleep(2)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
