import json,urllib.request,traceback,time,gzip
out={}
def ask(k,u,to=70):
    t=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept':'application/json','Accept-Encoding':'gzip'}),timeout=to); b=r.read(); n=len(b)
        if r.headers.get('Content-Encoding')=='gzip': b=gzip.decompress(b)
        out[k]=[round(time.time()-t,1),r.status,n,len(b),b[:160].decode('utf8','replace')]
    except Exception as e: out[k]=[round(time.time()-t,1),repr(e)]
try:
    A='https://www.tpex.org.tw/openapi/v1/'; W='https://www.tpex.org.tw/www/zh-tw/'
    for rnd in (1,2):
        for k in ('tpex_mainboard_margin_balance','tpex_margin_trading_adjust','tpex_margin_trading_term','mopsfin_t187ap05_O','tpex_mainboard_daily_close_quotes','tpex_mainboard_peratio_analysis'): ask(f'{rnd} {k}',A+k)
        ask(f'{rnd} web margin',W+'margin/balance?date=2026/12/29&response=json'); ask(f'{rnd} web otc',W+'afterTrading/otc?date=2026/12/29&type=EW&response=json')
        ask(f'{rnd} web attention',W+'bulletin/attention?startDate=2026/12/20&endDate=2026/12/29&response=json')
except Exception: out['err']=traceback.format_exc()
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
