# 第一輪：總經與各國指數，看免費資料拿得到多長、到哪一天
import json,time,urllib.request,urllib.parse
out={}; F="https://api.finmindtrade.com/api/v4/data?"
def fm(ds,c,s="2004-01-01",k=None):
    q={"dataset":ds,"start_date":s}
    if c: q["data_id"]=c
    d=json.load(urllib.request.urlopen(urllib.request.Request(F+urllib.parse.urlencode(q),headers={"User-Agent":"invest-daily-update"}),timeout=90))["data"]
    return [[x["date"],x[k]] for x in d] if k else d
def t(n,f):
    try: out[n]=f()
    except Exception as e: out[n]="ERR "+repr(e)[:200]
    v=out[n]; print(n, len(v) if isinstance(v,list) else v, (v[0],v[-1]) if isinstance(v,list) and v else '')
    time.sleep(.8)
t("TAIEX",lambda:fm("TaiwanStockPrice","TAIEX",k="close")); t("TAIEX_TR",lambda:fm("TaiwanStockTotalReturnIndex","TAIEX",k="price"))
t("TPEx",lambda:fm("TaiwanStockPrice","TPEx",k="close"))
for c in ["^IXIC","^GSPC","^SOX","^VIX","^DJI","^RUT","^TNX","^FVX","^NDX","EWT","EWY","EWJ","EWH","FXI","MCHI","INDA","EWG","EWU","VGK","ACWI","EEM","SPY","QQQ","SOXX","SMH","DXJ","UUP","GLD","USO","TLT","SHY","HYG"]:
    t(c,lambda:fm("USStockPrice",c,k="Adj_Close"))
for c in ["USD","JPY","KRW","CNY","EUR"]: t("FX_"+c,lambda:[[x["date"],x["spot_buy"],x["spot_sell"],x["cash_sell"]] for x in fm("TaiwanExchangeRate",c)])
for c in ["United States 2-Year","United States 10-Year","United States 3-Month","United States 5-Year","United States 30-Year","Japan 10-Year","Taiwan 10-Year"]: t("Y_"+c,lambda:fm("GovernmentBondsYield",c,k="value"))
for c in ["WTI","Brent"]: t("OIL_"+c,lambda:fm("CrudeOilPrices",c,k="price"))
for c in ["FED","ECB","BOJ","BOE","CBC","PBOC","RBA","BOC","RBNZ","SNB"]: t("RATE_"+c,lambda:[[x["date"],x["interest_rate"]] for x in fm("InterestRate",c)])
t("GOLD",lambda:fm("GoldPrice","")[-3:])
t("INST_TOTAL",lambda:fm("TaiwanStockTotalInstitutionalInvestors","","2024-01-01")[-6:])
t("MARGIN_TOTAL",lambda:fm("TaiwanStockTotalMarginPurchaseShortSale","","2026-12-15")[-6:])
json.dump(out,open("probe.json","w"),ensure_ascii=False)
