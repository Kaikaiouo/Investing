import json,urllib.request
out={}
for k,u in [('ix','TAIEX/MI_5MINS_INDEX?date=20261230&response=json'),('mi','afterTrading/MI_5MINS?date=20261230&response=json')]:
    try:
        r=urllib.request.urlopen(urllib.request.Request('https://www.twse.com.tw/rwd/zh/'+u,headers={'User-Agent':'Mozilla/5.0'}),timeout=40); j=json.loads(r.read()); out[k]=[r.headers.get('Date'),j.get('stat'),len(j.get('data') or [])]
    except Exception as e: out[k]=repr(e)
json.dump(out,open('probe.json','w'),ensure_ascii=False)
