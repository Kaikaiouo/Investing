import json,urllib.request,traceback,time
out={}
def ask(k,u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Origin':'https://kaikaiouo.github.io'}),timeout=40); t=r.read().decode('utf8','replace'); j=json.loads(t); d=j.get('data') or []
        out[k]=dict(cors=r.headers.get('Access-Control-Allow-Origin'),cache=r.headers.get('Cache-Control'),at=r.headers.get('Date'),stat=j.get('stat'),date=j.get('date'),title=j.get('title'),fields=(j.get('fields') or [])[:4],n=len(d),first=d[0][:4] if d else None,last=d[-1][:4] if d else None,size=len(t))
    except Exception as e: out[k]=repr(e)
    time.sleep(4)
try:
    T='https://www.twse.com.tw/rwd/zh/'
    for k,u in [('ix',T+'TAIEX/MI_5MINS_INDEX?response=json'),('ix29',T+'TAIEX/MI_5MINS_INDEX?date=20261229&response=json'),('ix30',T+'TAIEX/MI_5MINS_INDEX?date=20261230&response=json'),('mi',T+'afterTrading/MI_5MINS?response=json'),('mi30',T+'afterTrading/MI_5MINS?date=20261230&response=json')]: ask(k,u)
except Exception: out['err']=traceback.format_exc()
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
