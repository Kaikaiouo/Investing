import json,urllib.request,traceback,time
out={}
def ask(k,u,w=2):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Origin':'https://kaikaiouo.github.io'}),timeout=40); t=r.read().decode('utf8','replace'); H=dict(cors=r.headers.get('Access-Control-Allow-Origin'),at=r.headers.get('Date'),size=len(t))
        try:
            j=json.loads(t); d=j.get('data') or []; out[k]=dict(H,stat=j.get('stat'),date=j.get('date'),n=len(d),first=d[0][:2] if d else None,last=d[-1][:2] if d else None)
        except Exception: out[k]=dict(H,head=t[:160])
    except Exception as e: out[k]=repr(e)
    time.sleep(w)
try:
    T='https://www.twse.com.tw/rwd/zh/'
    for i in range(2):
        for k,u in [('ix',T+'TAIEX/MI_5MINS_INDEX?response=json'),('ix30',T+'TAIEX/MI_5MINS_INDEX?date=20261230&response=json'),('mi30',T+'afterTrading/MI_5MINS?date=20261230&response=json'),('hist',T+'TAIEX/MI_5MINS_HIST?date=20261230&response=json'),('all',T+'afterTrading/STOCK_DAY_ALL?response=json')]: ask(f'{i}{k}',u)
        if i==0: time.sleep(60)
except Exception: out['err']=traceback.format_exc()
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
