# 官方來源：近期利率決議與央行消息
import urllib.request,json,re,html,time
out={}
def raw(u,t=40): return urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (invest-daily-update)"}),timeout=t).read()
def text(b): return re.sub(r"\s+"," ",html.unescape(re.sub(r"<(script|style).*?</\1>|<[^>]+>"," ",b.decode("utf8","replace"),flags=re.S)))
def go(k,f):
    try: out[k]=f()
    except Exception as e: out[k]=repr(e)[:160]
    time.sleep(1.5)
def cut(u,pat,w=1800):
    t=text(raw(u)); i=t.find(pat); return t[max(0,i-60):i+w] if i>=0 else t[:900]
go("fed1209",lambda:cut("https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm","Federal Reserve issues FOMC statement"))
def rss(u,n=40):
    b=raw(u).decode("utf8","replace"); it=re.findall(r"<item.*?</item>",b,re.S)[:n]; g=lambda x,t:html.unescape(re.sub(r"<!\[CDATA\[|\]\]>","",(re.search(rf"<{t}[^>]*>(.*?)</{t}>",x,re.S) or [0,""])[1])).strip()
    return [[g(x,"title")[:90],g(x,"pubDate") or g(x,"dc:date"),g(x,"link")] for x in it]
go("cbc",lambda:rss("https://www.cbc.gov.tw/tw/rss-302-1.xml",40))
go("cna",lambda:rss("https://feeds.feedburner.com/rsscna/finance",40))
go("ecb",lambda:rss("https://www.ecb.europa.eu/rss/press.html",30))
go("boj",lambda:rss("https://www.boj.or.jp/en/rss/whatsnew.xml",40))
go("boj1218",lambda:cut("https://www.boj.or.jp/en/mopo/mpmdeci/state_2026/index.htm","Dec",1200))
go("bojlist",lambda:re.findall(r'href="([^"]*k26\d+[^"]*)"',raw("https://www.boj.or.jp/en/mopo/mpmdeci/state_2026/index.htm").decode("utf8","replace"))[:12])
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
