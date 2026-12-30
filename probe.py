import json,urllib.request,urllib.parse,csv,io,time
out={}
def get(u):
    r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Origin':'https://kaikaiouo.github.io'}),timeout=60); return r.read().decode('utf8','replace')
T='https://www.twse.com.tw/rwd/zh/'; P='https://www.tpex.org.tw/www/zh-tw/'
try: out['ix']=json.loads(get(T+'TAIEX/MI_5MINS_HIST?date=20261230&response=json'))['data'][-2:]
except Exception as e: out['ix']=repr(e)
try:
    t=get(T+'afterTrading/STOCK_DAY_ALL?response=json'); out['all']=[r for r in csv.reader(io.StringIO(t)) if len(r)>5 and r[1] in('2330','2454','0050','3167')]
except Exception as e: out['all']=repr(e)
try:
    j=json.loads(get(P+'afterTrading/otc?'+urllib.parse.urlencode({'date':'2026/12/30','type':'EW','response':'json'}))); t=j['tables'][0]; out['otc']=[t.get('date'),len(t['data']),[r[:4] for r in t['data'] if r[0].strip() in('6690','1815','7765','6488')]]
except Exception as e: out['otc']=repr(e)
try:
    out['fin']=json.loads(get('https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=6690&start_date=2026-12-29'))['data']
except Exception as e: out['fin']=repr(e)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
