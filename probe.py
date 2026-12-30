import json,urllib.request,re,time,traceback
out={}
F={'cna_fin':'https://feeds.feedburner.com/rsscna/finance','cna_world':'https://feeds.feedburner.com/rsscna/intworld','cna_china':'https://feeds.feedburner.com/rsscna/mainland','cna_pol':'https://feeds.feedburner.com/rsscna/politics','cna_tech':'https://feeds.feedburner.com/rsscna/technology',
'yahoo_intl':'https://tw.stock.yahoo.com/rss?category=intl-markets','yahoo_news':'https://tw.stock.yahoo.com/rss?category=news','yahoo_tw':'https://tw.stock.yahoo.com/rss?category=tw-market','yahoo_us':'https://tw.stock.yahoo.com/rss?category=us-market',
'cnbc_top':'https://www.cnbc.com/id/100003114/device/rss/rss.html','cnbc_mkt':'https://www.cnbc.com/id/20910258/device/rss/rss.html','cnbc_world':'https://www.cnbc.com/id/100727362/device/rss/rss.html',
'mw_top':'https://feeds.content.dowjones.io/public/rss/mw_topstories','bbc_biz':'https://feeds.bbci.co.uk/news/business/rss.xml','bbc_zh':'https://feeds.bbci.co.uk/zhongwen/trad/rss.xml','npr':'https://feeds.npr.org/1001/rss.xml',
'ltn_biz':'https://news.ltn.com.tw/rss/business.xml','ltn_world':'https://news.ltn.com.tw/rss/world.xml','udn_money':'https://money.udn.com/rssfeed/news/1001/5588?ch=money','udn_intl':'https://money.udn.com/rssfeed/news/1001/5588/5599?ch=money','cnyes':'https://news.cnyes.com/rss/v1/news/category/wd_stock','anue_api':'https://api.cnyes.com/media/api/v1/newslist/category/wd_stock?limit=5','rti':'https://www.rti.org.tw/rss','dw_zh':'https://rss.dw.com/rdf/rss-chi-all','wsj_mkt':'https://feeds.a.dj.com/rss/RSSMarketsMain.xml','fed':'https://www.federalreserve.gov/feeds/press_monetary.xml'}
for k,u in F.items():
    t=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (invest-daily-update)'}),timeout=25); b=r.read().decode('utf8','replace')
        it=re.findall(r'<item[ >].*?</item>',b,re.S); g=lambda x,n:(re.search(rf'<{n}[^>]*>(.*?)</{n}>',x,re.S) or [0,''])[1].replace('<![CDATA[','').replace(']]>','').strip()
        out[k]=[r.status,round(time.time()-t,1),len(it),[[g(x,'pubDate') or g(x,'dc:date'),g(x,'title')[:70]] for x in it[:4]], [g(x,'pubDate') for x in it[-1:]]] if it else [r.status,len(b),b[:150]]
    except Exception as e: out[k]=repr(e)[:120]
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
