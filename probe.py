import urllib.request,json,re,html,time
L=["https://www.cbc.gov.tw/tw/cp-302-197354-6795d-1.html", "https://www.cbc.gov.tw/tw/cp-302-197347-b0c83-1.html", "https://www.cna.com.tw/news/afe/202612250165.aspx", "https://www.cna.com.tw/news/afe/202612250074.aspx", "https://www.cna.com.tw/news/afe/202612250032.aspx", "https://www.cna.com.tw/news/afe/202612250006.aspx", "https://www.cna.com.tw/news/afe/202612250002.aspx"]
out={}
def text(b): return re.sub(r"\s+"," ",html.unescape(re.sub(r"<(script|style).*?</\1>|<[^>]+>"," ",b.decode("utf8","replace"),flags=re.S)))
for u in L+["https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2026/k261218a.pdf"]:
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (invest-daily-update)"}),timeout=40); b=r.read()
        if b[:4]==b"%PDF":
            import io,pypdf; t=" ".join(p.extract_text() for p in pypdf.PdfReader(io.BytesIO(b)).pages[:2]); t=re.sub(r"\s+"," ",t)
        else: t=text(b)
        k=max([t.find(x) for x in("決議","中央社","理事會","115年12月17日")]+[0]); out[u]=[r.geturl(),t[max(0,k-200):k+2600]]
    except Exception as e: out[u]=repr(e)[:150]
    time.sleep(2)
json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=0)
