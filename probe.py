import json,time,urllib.request,gzip,datetime as dt
out={'時間':str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))[:19]}
def g(u):
    with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept-Encoding':'gzip'}),timeout=45) as r: b=r.read(); b=gzip.decompress(b) if r.headers.get('Content-Encoding')=='gzip' else b
    return json.loads(b.decode('utf-8-sig'))
W='https://www.twse.com.tw/rwd/zh'; X='https://www.tpex.org.tw/www/zh-tw'
T={'上市 openapi':lambda:[(x.get('Date'),x['ClosingPrice']) for x in g('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL') if x['Code']=='2330'],
'上櫃 openapi':lambda:[(x.get('Date'),x['Close']) for x in g('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes') if x['SecuritiesCompanyCode'] in('1815','6488')],
'上櫃官網':lambda:[r[:5] for r in g(X+'/afterTrading/otc?date=2026/12/29&type=EW&response=json')['tables'][0]['data'] if r[0] in('1815','6488')],
'上市除權息':lambda:[r[:6] for r in g(W+'/exRight/TWT49U?startDate=20261229&endDate=20261229&response=json').get('data',[])][:4],
'上櫃除權息':lambda:str(g(X+'/bulletin/exDailyQ?startDate=2026/12/29&endDate=2026/12/29&response=json'))[:500],
'本益比 openapi':lambda:[x for x in g('https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL') if x['Code']=='2330'],
'三大法人':lambda:g(W+'/fund/T86?date=20261229&selectType=ALL&response=json').get('stat'),
'FinMind 1815':lambda:[(r['date'],r['close']) for r in g('https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=1815&start_date=2026-12-28')['data']]}
for k,f in T.items():
    for n in range(2):
        try: out[k]=f(); break
        except Exception as x: out[k]=f'{type(x).__name__}: {x}'[:120]; time.sleep(3)
    time.sleep(1)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
