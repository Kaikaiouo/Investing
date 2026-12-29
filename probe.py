import json,urllib.request,urllib.error,traceback
out={}
def ask(u,h={},m='GET'):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Origin':'https://kaikaiouo.github.io',**h},method=m),timeout=25); return r.status,dict(r.headers),r.read()[:600].decode('utf8','replace')
    except urllib.error.HTTPError as e: return e.code,dict(e.headers),e.read()[:600].decode('utf8','replace')
    except Exception as e: return 0,{},repr(e)
try:
    b='https://api.fugle.tw/marketdata/v1.0/stock/intraday/'
    for k,u,h in [('badkey',b+'quote/2330',{'X-API-KEY':'not-a-key'}),('nokey',b+'quote/2330',{}),('index',b+'quote/IX0001',{'X-API-KEY':'not-a-key'}),('tickers',b+'tickers?type=INDEX&exchange=TWSE',{'X-API-KEY':'not-a-key'})]:
        s,H,t=ask(u,h); out[k]=[s,{a:v for a,v in H.items() if a.lower().startswith('access') or a.lower() in('content-type','server')},t[:200]]
except Exception: out['err']=traceback.format_exc()
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
