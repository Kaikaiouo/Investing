import json,re,time,urllib.request,urllib.parse
out={}
UA={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36","Accept":"*/*","Accept-Language":"zh-TW,en;q=0.8"}
def raw(u,to=25): 
    with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=to) as r: return r.read(),r.headers.get("Content-Type"),r.geturl()
def g(u,to=25): return raw(u,to)[0].decode("utf-8-sig","replace")
def txt(s): return re.sub(r"\s+"," ",re.sub(r"<[^>]+>"," ",re.sub(r"(?s)<(script|style).*?</\1>","",s)))
def t(n,f):
    try: out[n]=f()
    except Exception as e: out[n]="ERR "+repr(e)[:180]
    print(n,str(out[n])[:150]); time.sleep(1); json.dump(out,open("probe.json","w"),ensure_ascii=False,indent=1)
def near(u,*keys,w=700):
    s=txt(g(u)); r=[]
    for k in keys:
        i=s.find(k); r.append(s[max(0,i-60):i+w] if i>=0 else f"沒有 {k}")
    return [len(s)]+r
# 證交所的本益比歷史
t("twse_swagger",lambda:[ (p,list(v.values())[0].get("summary")) for p,v in json.loads(g("https://openapi.twse.com.tw/v1/swagger.json"))["paths"].items() if any(k in str(v) for k in("本益比","殖利率","市值","指數","統計","概況"))])
t("bwibbu_old",lambda:(lambda j:[j.get("title"),j.get("fields"),len(j.get("data",[])),j["data"][:2]])(json.loads(g("https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?date=20100104&selectType=ALL&response=json"))))
t("twse_stat_list",lambda:[g("https://www.twse.com.tw/rwd/zh/statistics/statisticsList?type=07&subType=224&response=json")[:900]])
t("twse_stat_page",lambda:re.findall(r'href="([^"]*(?:statis|inspection)[^"]*)"',g("https://www.twse.com.tw/zh/trading/statistics/index07.html"))[:40])
t("twse_month",lambda:[g("https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261201&response=json")[:500]])
for y,c in(("202611","07/224/202611_C07224"),("202611","04/001/202611_C04001"),("202611","04/003/202611_C04003")):
    t("file "+c,lambda:(lambda r:[len(r[0]),r[1],r[2]])(raw(f"https://www.twse.com.tw/staticFiles/inspection/inspection/{c}.zip")))
# MSCI 月報（各國用同一套方法算本益比）
for n,u in {"msci_tw":"https://www.msci.com/documents/10199/255599/msci-taiwan-index-usd-net.pdf","ishares_ewt":"https://www.ishares.com/us/products/239686/ishares-msci-taiwan-etf","ishares_ewy":"https://www.ishares.com/us/products/239681/ishares-msci-south-korea-etf","ishares_ewj":"https://www.ishares.com/us/products/239665/ishares-msci-japan-etf","ishares_ivv":"https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf","ishares_soxx":"https://www.ishares.com/us/products/239705/ishares-semiconductor-etf"}.items():
    t(n,lambda:near(u,"P/E Ratio","P/B Ratio",w=160) if "ishares" in u else [raw(u)[1],len(raw(u)[0])])
t("jpx_per",lambda:near("https://www.jpx.co.jp/english/markets/statistics-equities/misc/04.html","PER",w=300))
t("multpl",lambda:near("https://www.multpl.com/s-p-500-pe-ratio","Current S&P 500 PE Ratio",w=200))
# 官方行事曆
t("fomc",lambda:near("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm","2027 FOMC Meetings",w=900))
t("bls_cpi",lambda:near("https://www.bls.gov/schedule/news_release/cpi.htm","Schedule of Releases",w=900))
t("bls_jobs",lambda:near("https://www.bls.gov/schedule/news_release/empsit.htm","Schedule of Releases",w=700))
t("boj",lambda:near("https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm","2027",w=900))
t("ecb",lambda:near("https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html","2027",w=700))
t("cbc_rate",lambda:near("https://www.cbc.gov.tw/tw/lp-640-1.html","重貼現率",w=700))
t("cbc_meet",lambda:near("https://www.cbc.gov.tw/tw/np-1163-1.html","理監事",w=700))
t("eia",lambda:near("https://www.eia.gov/dnav/pet/pet_pri_spt_s1_d.htm","WTI",w=400))
t("treasury",lambda:g("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv").splitlines()[:3])
# 官方與可信媒體的 RSS
for n,u in {"rss_fed":"https://www.federalreserve.gov/feeds/press_all.xml","rss_fsc":"https://www.fsc.gov.tw/RSS/Messages?serno=201202290009&language=chinese","rss_cbc":"https://www.cbc.gov.tw/tw/rss-302-1.xml","rss_cna":"https://feeds.feedburner.com/rsscna/finance","rss_twse":"https://www.twse.com.tw/rwd/zh/news/newsList?response=json","twse_news":"https://openapi.twse.com.tw/v1/news/newsList","rss_boj":"https://www.boj.or.jp/en/rss/whatsnew.xml","rss_cnbc":"https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258","rss_bls":"https://www.bls.gov/feed/bls_latest.rss"}.items():
    t(n,lambda:g(u)[:900])
# 期交所：三大法人台指期未平倉
t("taifex_inst",lambda:[x for x in json.loads(g("https://openapi.taifex.com.tw/v1/MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate")) if "臺股期貨" in str(x)][:3])
t("taifex_large",lambda:json.loads(g("https://openapi.taifex.com.tw/v1/OpenInterestOfLargeTradersFutures"))[:2])
t("tw_index",lambda:[x for x in json.loads(g("https://openapi.twse.com.tw/v1/exchangeReport/MI_INDEX")) if any(k in x["指數"] for k in("發行量加權","未含","半導體類","臺灣50","中型100"))])
t("mi_5mins",lambda:g("https://openapi.twse.com.tw/v1/exchangeReport/FMSRFK_ALL")[:200])
