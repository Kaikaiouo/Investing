import json,time,urllib.request,datetime as dt
out={'時間':str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))[:19]}
O='https://kaikaiouo.github.io'
U={'證交所即時 個股+大盤':'https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_t00.tw%7Ctse_2330.tw%7Cotc_1815.tw&json=1&delay=0',
'證交所 每5秒指數':'https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_INDEX?response=json','證交所 每5秒委託成交':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_5MINS?response=json',
'富果 REST':'https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/2330','期交所即時':'https://mis.taifex.com.tw/futures/api/getQuoteList','FinMind 即時':'https://api.finmindtrade.com/api/v4/taiwan_stock_tick_snapshot?data_id=2330'}
for k,u in U.items():
    for m in ('GET','OPTIONS'):
        h={'User-Agent':'Mozilla/5.0','Origin':O}
        if m=='OPTIONS': h.update({'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'x-api-key'})
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers=h,method=m),timeout=20); st=r.status; b=r.read(500).decode('utf-8','replace')
        except urllib.error.HTTPError as e: r=e; st=e.code; b=e.read(300).decode('utf-8','replace')
        except Exception as e: out[f'{k} {m}']=f'{type(e).__name__}: {e}'[:120]; continue
        out[f'{k} {m}']={'狀態':st,'允許網頁讀':r.headers.get('Access-Control-Allow-Origin'),'允許標頭':r.headers.get('Access-Control-Allow-Headers'),'內容':b[:260] if m=='GET' else ''}
        time.sleep(.5)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
