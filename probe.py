import json, urllib.request, time, datetime as dt
T=dt.date.today(); S=T-dt.timedelta(days=50)
a,b=S.strftime('%Y%m%d'),T.strftime('%Y%m%d'); c,d=S.strftime('%Y/%m/%d'),T.strftime('%Y/%m/%d')
O='https://openapi.twse.com.tw/v1'; P='https://www.tpex.org.tw/openapi/v1'
U={'mi':'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261210&type=ALLBUT0999&response=json',
 'dq':'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/12/10&response=json',
 'dq2':'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=2026/12/10&type=EW&response=json',
 'term':P+'/tpex_margin_trading_term','adjust':P+'/tpex_margin_trading_adjust','tp_margin':P+'/tpex_mainboard_margin_balance',
 'x_margin':'https://www.tpex.org.tw/www/zh-tw/margin/balance?response=json','tw_stop':O+'/exchangeReport/BFI84U'}
out={}
for k,u in U.items():
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'invest-daily-update','Accept':'application/json'}),timeout=60)
        t=r.read().decode('utf-8-sig','replace')
        try: j=json.loads(t)
        except Exception: out[k]={'text':t[:600]}; continue
        if 'swagger' in k: out[k]={p:list(v.values())[0].get('summary') for p,v in j['paths'].items()}
        elif isinstance(j,list): out[k]={'n':len(j),'rows':j if k in('tw_notice','tw_notetrans','tw_punish','tp_info','tp_note','tp_disp') else j[:4]}
        else: out[k]=j
    except Exception as e: out[k]={'err':repr(e)}
    time.sleep(1)

def cut(v):
    if isinstance(v,list): return [cut(x) for x in (v[:4]+[f'...{len(v)}'] if len(v)>12 and isinstance(v[0],(list,dict)) else v)]
    if isinstance(v,dict): return {k:cut(x) for k,x in v.items()}
    return v
out=cut(out)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
