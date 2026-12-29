import json,time,urllib.request,datetime as dt
out={'時間':str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))[:19]}
for k,u in {'IND':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261229&type=IND&response=json','IND昨':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261228&type=IND&response=json','FMTQIK':'https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261229&response=json','5秒指數':'https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date=20261229&response=json'}.items():
    for n in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Origin':'https://kaikaiouo.github.io'}),timeout=30) as r: b=r.read().decode('utf-8-sig','replace'); c=r.headers.get('Access-Control-Allow-Origin')
            j=json.loads(b); o={'cors':c,'長度':len(b),'stat':j.get('stat'),'date':j.get('date')}
            if 'tables' in j: t=j['tables'][0]; o['title']=t.get('title'); o['fields']=t.get('fields'); o['列']=[x for x in t['data'] if '發行量加權' in x[0]]
            else: o['title']=j.get('title'); o['fields']=j.get('fields'); o['最後']=j.get('data',[])[-1:]
            out[k]=o; break
        except Exception as x: out[k]=f'{type(x).__name__}: {x}'[:120]; time.sleep(3)
    time.sleep(1)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
