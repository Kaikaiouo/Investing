import urllib.request,json,re,html
out={}
def text(u): 
    b=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (invest-daily-update)"}),timeout=40).read(); return re.sub(r"\s+"," ",html.unescape(re.sub(r"<(script|style).*?</\1>|<[^>]+>"," ",b.decode("utf8","replace"),flags=re.S)))
for k,u,p in(("boj","https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm","2027"),("ecb","https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.mp261217~0.en.html","deposit facility")):
    try:
        t=text(u); i=t.find(p); out[k]=t[max(0,i-300):i+1100]
    except Exception as e: out[k]=repr(e)[:120]
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
