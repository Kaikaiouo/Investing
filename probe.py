import json,time,urllib.request,gzip,datetime as dt
out={'時間':str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))[:19]}
def g(u):
    with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept-Encoding':'gzip'}),timeout=45) as r: b=r.read(); b=gzip.decompress(b) if r.headers.get('Content-Encoding')=='gzip' else b
    return json.loads(b.decode('utf-8-sig'))
T={'openapi 上市收盤':lambda:[(x.get('Date'),x['ClosingPrice']) for x in g('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL') if x['Code']=='2330'],
'openapi 上櫃收盤':lambda:[(x.get('Date'),x['Close']) for x in g('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes') if x['SecuritiesCompanyCode'] in('1815','8069')],
'FinMind 1815':lambda:g('https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=1815&start_date=2026-12-28')['data'],
'FinMind 0050':lambda:g('https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=0050&start_date=2026-12-28')['data'],
'FinMind 大盤':lambda:g('https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=TAIEX&start_date=2026-12-28')['data'],
'融資':lambda:[x for x in g('https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN')][:1],
'三大法人':lambda:g('https://www.twse.com.tw/rwd/zh/fund/T86?date=20261229&selectType=ALL&response=json').get('stat')}
for k,f in T.items():
    for n in range(2):
        try: out[k]=f(); break
        except Exception as x: out[k]=f'{type(x).__name__}: {x}'[:120]; time.sleep(3)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
