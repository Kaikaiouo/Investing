import urllib.request,re,json,time
UA={"User-Agent":"invest-daily-update"}; out={}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read().decode('utf-8','ignore')
    except Exception as e: return 'ERR '+repr(e)[:100]
P='https://www.tpex.org.tw/www/zh-tw/bulletin/'
for a,b in ((2013,2018),(2019,2022),(2023,2026)):
    out[f'{a}']=json.loads(get(f'{P}pvChgRslt?startDate={a}/01/01&endDate={b}/12/31&response=json')); time.sleep(4)
for n in ('etfSplitRslt','etfRvsRslt','etfSplit','etfRslt','splitRslt','etfSplRslt','etfRvsSplitRslt','beneficiarySplit','etfspltRslt'):
    out['try '+n]=get(f'{P}{n}?startDate=2022/01/01&endDate=2026/12/31&response=json')[:300]; time.sleep(1)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
