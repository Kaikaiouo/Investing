# 上櫃股票面額變更：找官方資料的網址
import urllib.request,re,json
UA={"User-Agent":"Mozilla/5.0"}; out={}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read().decode('utf-8','ignore')
    except Exception as e: return 'ERR '+repr(e)[:100]
P='https://www.tpex.org.tw'
h=get(P+'/zh-tw/index.html'); L=sorted(set(re.findall(r'href="(/zh-tw/[^"]+)"',h))); out['連結']=[x for x in L if re.search('announce|market|change|denom|par|exright|ex-',x)][:80]; out['連結數']=len(L)
for x in L:
    if re.search('denom|par|split|resum|capital|reduc|ex-|exr',x):
        t=get(P+x); out[x]=[re.findall(r'<title>(.*?)</title>',t,re.S)[:1],sorted(set(re.findall(r'/www/zh-tw/[A-Za-z/]+|bulletin/[A-Za-z]+',t)))[:10]]
for n in ('pvChgRslt','pvChg','parValueChg','parvaluechg','parChg','pvChange','revivtPv','rslt','parValue','stkSplit','split','chgPar','parvalue','denomination','pvchg','pvChgRsm','pvrivt'):
    t=get(f'{P}/www/zh-tw/bulletin/{n}?startDate=2022/01/01&endDate=2022/12/31&response=json'); out['try '+n]=t[:160]
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
