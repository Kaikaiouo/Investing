import json,urllib.request,time
out={}
for k,u in (('csv','https://www.twse.com.tw/exchangeReport/STOCK_DAY_ALL?response=open_data'),('api','https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'),('tpexapi','https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes')):
    t=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update'}),timeout=60); b=r.read().decode('utf8','replace'); out[k]=[round(time.time()-t,1),len(b),b[:260]]
    except Exception as e: out[k]=[round(time.time()-t,1),repr(e)]
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
