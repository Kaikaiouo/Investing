import json, urllib.request
out={}
for d in ('2026/12/28','2026/12/29','2026/12/27'):
    with urllib.request.urlopen(urllib.request.Request(f'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date={d}&type=EW&response=json',headers={'User-Agent':'invest-daily-update'}),timeout=60) as r: j=json.loads(r.read())
    t=(j.get('tables') or [{}])[0]; out[d]={**{k:v for k,v in j.items() if k!='tables'},'表':{k:(v if k not in('data',) else len(v)) for k,v in t.items() if k in('title','date','data','fields','totalCount')},'第一列':(t.get('data') or [None])[0]}
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
