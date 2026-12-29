import json,urllib.request,urllib.parse,traceback,time
out={}
def ask(u,data=None):
    for n in range(3):
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,data=data,headers={'User-Agent':'Mozilla/5.0'}),timeout=40); return r.status,r.read().decode('utf8','replace')
        except Exception as e: err=repr(e); time.sleep(4)
    return 0,err
try:
    T='https://www.twse.com.tw/rwd/zh/'
    for c in ('0050','3167'):
        s,t=ask(T+f'afterTrading/STOCK_DAY?date=20261229&stockNo={c}&response=json'); out[c]=json.loads(t)['data'][-2:] if s else t
    s,t=ask('https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?'+urllib.parse.urlencode({'code':'1815','date':'2026/12/01','response':'json'})); 
    try: out['1815']=json.loads(t)['tables'][0]['data'][-2:]
    except Exception: out['1815']=t[:300]
    for k,u in [('t86',T+'fund/T86?date=20261229&selectType=ALLBUT0999&response=json'),('margin',T+'marginTrading/MI_MARGN?date=20261229&selectType=ALL&response=json'),('bfi',T+'fund/BFI82U?dayDate=20261229&type=day&response=json')]:
        s,t=ask(u)
        try:
            j=json.loads(t); out[k]=[s,j.get('stat'),j.get('date'),len(j.get('data') or (j.get('tables') or [{}])[-1].get('data') or [])]
            if k=='t86': out['t86_x']=[r for r in j['data'] if r[0].strip() in('2330','3167')]
            if k=='bfi': out['bfi_x']=j['data']
        except Exception as e: out[k]=[s,repr(e),t[:200]]
except Exception: out['err']=traceback.format_exc()
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
