import urllib.request,json,re,time,html
UA={"User-Agent":"Mozilla/5.0"}; out={}
def raw(u,data=None):
    r=urllib.request.urlopen(urllib.request.Request(u,headers=UA,data=data),timeout=40); return r.read()
def text(b): return re.sub(r"\s+"," ",html.unescape(re.sub(r"<(script|style).*?</\1>|<[^>]+>"," ",b.decode("utf8","replace"),flags=re.S)))
B="https://twse-regulation.twse.com.tw/"
def law(k,u,pats,w=1500):
    try:
        t=text(raw(u)); out[k]={"長度":len(t),"標題":t[:120]}
        for p in pats:
            i=t.find(p); out[k][p]=t[max(0,i-30):i+w] if i>=0 else None
    except Exception as e: out[k]=repr(e)[:150]
    time.sleep(2)
law("操作辦法",B+"m/LawContent.aspx?FID=FL007121",["第 54 條","第 55 條","第 53 條"],1300)
for f in range(7215,7232):
    k=f"FL00{f}"
    try:
        t=text(raw(B+f"m/LawContent.aspx?FID={k}")); out[k]=t[:140]
        if "注意交易資訊" in t[:300] or "六個營業日" in t:
            for i in [m.start() for m in re.finditer("六個營業日",t)][:6]: out.setdefault(k+"_文",[]).append(t[max(0,i-200):i+500])
    except Exception as e: out[k]=repr(e)[:80]
    time.sleep(1)
def j(k,u):
    try: d=json.loads(raw(u)); out[k]=d
    except Exception as e: out[k]=repr(e)[:150]
    time.sleep(3)
j("注意上市","https://www.twse.com.tw/rwd/zh/announcement/notice?startDate=20261218&endDate=20261224&response=json")
j("注意上櫃","https://www.tpex.org.tw/www/zh-tw/bulletin/attention?startDate=2026/12/18&endDate=2026/12/24&response=json")
law("TDR稅","https://www.twse.com.tw/zh/products/securities/tdr/overview.html",["證券交易稅","千分之一","0.1%"],300)
law("TDR稅2","https://www.twse.com.tw/zh/page/products/securities/dr1.html",["證券交易稅","千分之一"],300)
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
