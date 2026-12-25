import json, urllib.request, time, datetime as dt
T=dt.date.today(); S=T-dt.timedelta(days=50)
a,b=S.strftime('%Y%m%d'),T.strftime('%Y%m%d'); c,d=S.strftime('%Y/%m/%d'),T.strftime('%Y/%m/%d')
O='https://openapi.twse.com.tw/v1'; P='https://www.tpex.org.tw/openapi/v1'
F='https://openapi.taifex.com.tw/v1'
U={'exempt':F+'/productsExemptedAH','margin':F+'/IndexFuturesAndOptionsMargining','smargin':F+'/SingleStockFuturesMargining','adj':F+'/SSFAdjustedInfo','daily':F+'/DailyMarketReportFut',
 'swagger_g':'https://openapi.taifex.com.tw/swagger.json','holiday':'https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&queryYear=2026'}
out={}
for k,u in U.items():
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept':'application/json'}),timeout=60)
        t=r.read().decode('utf-8-sig','replace')
        try: j=json.loads(t)
        except Exception: out[k]={'text':t[:200000] if 'web' in k else t[:600]}; continue
        if 'swagger' in k and 'paths' in j: out[k]={p:list(v.values())[0].get('summary') for p,v in j['paths'].items()}
        elif isinstance(j,list): out[k]={'n':len(j),'rows':j if 1 else j[:4]}
        else: out[k]=j
    except Exception as e: out[k]={'err':repr(e)}
    time.sleep(1)

if 'rows' in out['daily']:
    d=out['daily']['rows']; from collections import Counter
    out['codes']={'c':dict(Counter(r['Contract'] for r in d))}
    out['tx']={'rows2':[json.dumps(r) for r in d if r['Contract'] in('TX','MTX','TMF','CDF','QFF')]}
    out['small']={'t':' '.join(r['Contract']+'='+r['UnderlyingSecurityCode']+r['ContractName']+r['InitialMarginRate'] for r in out['smargin']['rows'])}
    out['all']={'t':json.dumps(out['swagger_g'],ensure_ascii=False)}
    out['m']={'t':json.dumps(out['margin']['rows'],ensure_ascii=False)}
    out['h']={'t':json.dumps(out['holiday'].get('data'),ensure_ascii=False)}
    out['tx']['t']='\\n'.join(out['tx'].pop('rows2'))
def cut(v):
    if isinstance(v,list): return [cut(x) for x in (v[:12]+[f'...{len(v)}'] if len(v)>12 and isinstance(v[0],(list,dict)) else v)]
    if isinstance(v,dict): return {k:cut(x) for k,x in v.items()}
    return v
out=cut(out)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
