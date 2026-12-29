import json,time,urllib.request,datetime as dt
U={'大盤':'https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261229&response=json','全部收盤':'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json','MI_INDEX':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261229&type=ALLBUT0999&response=json','櫃買當日':'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=2026/12/29&type=EW&response=json'}
out={'時間':str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))[:19]}
for k,u in U.items():
    for n in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update'}),timeout=30) as r: b=r.read().decode('utf-8-sig','replace'); h=dict(r.headers)
            o={'最後修改':h.get('Last-Modified'),'cors':h.get('Access-Control-Allow-Origin'),'長度':len(b)}
            if k=='全部收盤': L=b.splitlines(); o['開頭']=L[:2]; o['樣本']=[x for x in L if any(f'"{c}"' in x for c in ('2330','0050','2454'))][:3]
            else:
                j=json.loads(b); o['stat']=j.get('stat'); o['date']=j.get('date')
                if k=='大盤': o['最後']=j.get('data',[])[-2:]
                if k=='MI_INDEX': o['表']=[(t.get('title','')[:30],len(t.get('data') or [])) for t in j.get('tables',[])]; o['樣本']=[r for t in j.get('tables',[]) for r in (t.get('data') or []) if r and r[0] in('2330','0050','2454')]
                if k=='櫃買當日': t=j['tables'][0]; o['筆數']=len(t.get('data') or []); o['樣本']=[r[:6] for r in t.get('data') or [] if r[0] in('1815','3167')]
            out[k]=o; break
        except Exception as x: out[k]=f'{type(x).__name__}: {x}'[:120]; time.sleep(3)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
