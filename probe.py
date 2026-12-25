import json,time,urllib.request,urllib.parse
F="https://api.finmindtrade.com/api/v4/data?"; o={}
for c in ["^IXIC","^GSPC","^SOX","EWY","EWJ","EWT","SPY","QQQ","SOXX"]:
    try: o[c]=[[x["date"],x["Adj_Close"]] for x in json.load(urllib.request.urlopen(F+urllib.parse.urlencode({"dataset":"USStockPrice","data_id":c,"start_date":"2004-01-01"}),timeout=60))["data"]]
    except Exception as e: o[c]=repr(e)
    time.sleep(1)
json.dump(o,open("probe.json","w"))
