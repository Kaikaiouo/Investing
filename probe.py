import urllib.request,json,re,html
out={}
def text(u): 
    b=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (invest-daily-update)"}),timeout=40).read(); return re.sub(r"\s+"," ",html.unescape(re.sub(r"<(script|style).*?</\1>|<[^>]+>"," ",b.decode("utf8","replace"),flags=re.S)))
for k,u,p,w in (("boj","https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm","Table : 2027",900),("ecb",'https://www.ecb.europa.eu//press/pr/date/2026/html/ecb.mp261217~97b834c192.en.html',"The Governing Council",900),("fed0916","https://www.federalreserve.gov/newsevents/pressreleases/monetary20260916a.htm","target range",500),("fed1209","https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm","target range",500),("cna1123","https://www.cna.com.tw/news/afe/202611230142.aspx","120%",700),("ecbcal","https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html","2027",900)):
    try:
        t=text(u); i=t.find(p); out[k]=t[max(0,i-350):i+w] if i>=0 else ["沒找到",t[:300]]
    except Exception as e: out[k]=repr(e)[:120]
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
