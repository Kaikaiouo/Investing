import json, urllib.request, time, datetime as dt
T=dt.date.today(); S=T-dt.timedelta(days=50)
a,b=S.strftime('%Y%m%d'),T.strftime('%Y%m%d'); c,d=S.strftime('%Y/%m/%d'),T.strftime('%Y/%m/%d')
O='https://openapi.twse.com.tw/v1'; P='https://www.tpex.org.tw/openapi/v1'
U={ 'tw_notice':O+'/announcement/notice','tw_notetrans':O+'/announcement/notetrans','tw_punish':O+'/announcement/punish',
 'tw_stop':O+'/exchangeReport/BFI84U','tw_margin':O+'/exchangeReport/MI_MARGN',
 'w_notice':f'https://www.twse.com.tw/rwd/zh/announcement/notice?startDate={a}&endDate={b}&response=json',
 'w_punish':f'https://www.twse.com.tw/rwd/zh/announcement/punish?startDate={a}&endDate={b}&response=json',
 'w_notetrans':'https://www.twse.com.tw/rwd/zh/announcement/notetrans?response=json',
 'tp_info':P+'/tpex_trading_warning_information','tp_note':P+'/tpex_trading_warning_note','tp_disp':P+'/tpex_disposal_information',
 'tp_margin':P+'/tpex_mainboard_margin_balance',
 'x_attention':f'https://www.tpex.org.tw/www/zh-tw/bulletin/attention?startDate={c}&endDate={d}&response=json',
 'x_disposal':f'https://www.tpex.org.tw/www/zh-tw/bulletin/disposal?startDate={c}&endDate={d}&response=json',
 'x_warning':'https://www.tpex.org.tw/www/zh-tw/bulletin/warning?response=json',
 'tp_swagger':'https://www.tpex.org.tw/openapi/swagger.json','tw_swagger':O+'/swagger.json'}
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
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
