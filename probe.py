import json, time, traceback, urllib.request
out={}
def one(d):
    with urllib.request.urlopen(urllib.request.Request(f'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date={d}&type=EW&response=json',headers={'User-Agent':'invest-daily-update'}),timeout=25) as r: j=json.loads(r.read())
    t=(j.get('tables') or [{}])[0]; return {**{k:v for k,v in j.items() if k!='tables'},'表':{k:(v if k!='data' else len(v)) for k,v in t.items() if k in('title','date','data','fields','totalCount')},'第一列':(t.get('data') or [None])[0]}
for d in ('2026/12/28','2026/12/29','2026/12/27'):
    for n in range(3):
        try: out[d]=one(d); break
        except Exception as x: out[d]=f'{type(x).__name__}: {x}'[:120]; time.sleep(4)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
