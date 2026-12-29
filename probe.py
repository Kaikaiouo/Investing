import json,urllib.request,time,gzip
U={'twse':'https://www.twse.com.tw/rwd/zh/exRight/TWT48U?response=json','twse_open':'https://openapi.twse.com.tw/v1/exchangeReport/TWT48U_ALL','tpex_open':'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost','tpex_web':'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?response=json'}
out={}
for k,u in U.items():
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept-Encoding':'gzip'}),timeout=40); b=r.read(); raw=gzip.decompress(b) if r.headers.get('Content-Encoding')=='gzip' else b
        try: j=json.loads(raw)
        except Exception: j=None
        rows=j if isinstance(j,list) else (j or {}).get('data') or ((j or {}).get('tables') or [{}])[0].get('data')
        out[k]={'cors':r.headers.get('Access-Control-Allow-Origin'),'len':len(raw),'keys':list(j)[:12] if isinstance(j,dict) else None,'fields':(j or {}).get('fields') if isinstance(j,dict) else None,'tfields':((j or {}).get('tables') or [{}])[0].get('fields') if isinstance(j,dict) else None,'n':len(rows or []),'rows':(rows or [])[:4]+(rows or [])[-2:],'head':raw[:200].decode('utf8','replace') if not rows else ''}
    except Exception as e: out[k]=repr(e)[:200]
    time.sleep(3)
json.dump(out,open('probe.json','w'),ensure_ascii=False)
