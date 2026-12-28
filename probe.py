import json,datetime as dt,traceback,urllib.request,time
out={}
try:
    import chips
    for mk in ('上市','上櫃'):
        try:
            q,full=chips.day_of(mk,dt.date(2026,12,28)); L=[v for v in q.values()]
            bad=[c for c,v in q.items() if not (v[8]<=min(v[0],v[6])+1e-9 and v[7]>=max(v[0],v[6])-1e-9 and v[8]<=v[1]+.011 and v[7]>=v[1]-.011)]
            out[mk]={'n':len(q),'full':full,'len':sorted({len(v) for v in L}),'bad':[(c,q[c]) for c in bad[:10]],'nbad':len(bad),'s':{c:q[c] for c in ('2330','0050','2317','6488','5274','6870','8299') if c in q}}
        except Exception: out[mk]=traceback.format_exc()[-800:]
except Exception: out['x']=traceback.format_exc()[-800:]
# 美股整包價格的來源還有沒有在更新、GitHub 排程的情況
for name,u in {'us':'https://api.github.com/repos/rreichel3/US-Stock-Symbols/commits?per_page=3'}.items():
    try: out[name]=[(c['commit']['committer']['date'],c['commit']['message'][:60]) for c in json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'x'}),timeout=30))]
    except Exception as e: out[name]=repr(e)
json.dump(out,open('probe.json','w'),ensure_ascii=False)
