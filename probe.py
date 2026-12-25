import json,urllib.request,urllib.parse,time
out={}
def fm(ds,code,a='2026-12-10'):
    u='https://api.finmindtrade.com/api/v4/data?'+urllib.parse.urlencode({'dataset':ds,'data_id':code,'start_date':a})
    try: d=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30))['data']; return [len(d),d[-2:]]
    except Exception as e: return repr(e)[:200]
for c in ['DX-Y.NYB','DXY','^DXY','UUP','^N225','N225','^KS11','KS11','^KOSPI','^HSI','^DJI','^STOXX50E','^FTSE','000001.SS','^TNX','JPY=X','CL=F','GC=F','BZ=F']:
    out[c]=fm('USStockPrice',c); time.sleep(.4)
for ds,c in [('TaiwanExchangeRate','JPY'),('TaiwanExchangeRate','KRW'),('TaiwanExchangeRate','CNY'),('InterestRate','FED'),('CrudeOilPrices','WTI'),('GoldPrice','')]:
    out[ds+c]=fm(ds,c); time.sleep(.4)
for s in ['NIKKEI225','DTWEXBGS','DEXJPUS','DEXKOUS']:
    try: t=urllib.request.urlopen(urllib.request.Request(f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={s}&cosd=2026-12-01',headers={'User-Agent':'Mozilla/5.0'}),timeout=40).read().decode(); out[s]=t.strip().split('\n')[-4:]
    except Exception as e: out[s]=repr(e)[:200]
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
