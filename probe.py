import json,urllib.request,urllib.error,time,gzip
U={'twse_all':'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL','twse_idx':'https://openapi.twse.com.tw/v1/exchangeReport/MI_INDEX','tpex_all':'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes',
'rwd_idx':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261228&type=IND&response=json','rwd_day':'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json','rwd_t86':'https://www.twse.com.tw/rwd/zh/fund/T86?date=20261228&selectType=ALLBUT0999&response=json',
'rwd_fmtqik':'https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261228&response=json','tpex_otc':'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=2026/12/28&type=EW&response=json','fin':'https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=TAIEX&start_date=2026-12-24'}
out={}
for k,u in U.items():
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Origin':'https://kaikaiouo.github.io','Accept-Encoding':'gzip'}),timeout=60); b=r.read(); raw=gzip.decompress(b) if r.headers.get('Content-Encoding')=='gzip' else b
        out[k]={'cors':r.headers.get('Access-Control-Allow-Origin'),'type':r.headers.get('Content-Type'),'wire':len(b),'len':len(raw),'mod':r.headers.get('Last-Modified'),'head':raw[:420].decode('utf8','replace')}
    except Exception as e: out[k]=repr(e)[:300]
    time.sleep(3)
json.dump(out,open('probe.json','w'),ensure_ascii=False)
