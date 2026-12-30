import json,urllib.request,re,html,email.utils,datetime as dt
out={'items':[],'n':{}}
F={'中央社':['finance','intworld','technology','mainland'],}
U=[('中央社','https://feeds.feedburner.com/rsscna/'+k) for k in ('finance','intworld','technology','mainland')]
U+=[('自由財經','https://news.ltn.com.tw/rss/business.xml'),('自由時報','https://news.ltn.com.tw/rss/world.xml'),('經濟日報','https://money.udn.com/rssfeed/news/1001/5588?ch=money'),('經濟日報','https://money.udn.com/rssfeed/news/1001/5588/5599?ch=money'),('經濟日報','https://money.udn.com/rssfeed/news/1001/5590?ch=money'),('鉅亨網','https://news.cnyes.com/rss/v1/news/category/wd_stock'),('鉅亨網','https://news.cnyes.com/rss/v1/news/category/tw_stock'),('鉅亨網','https://news.cnyes.com/rss/v1/news/category/headline'),('鉅亨網','https://news.cnyes.com/rss/v1/news/category/wd_macro'),('BBC 中文','https://feeds.bbci.co.uk/zhongwen/trad/rss.xml'),('Yahoo 股市','https://tw.stock.yahoo.com/rss?category=intl-markets'),('Yahoo 股市','https://tw.stock.yahoo.com/rss?category=tw-market'),('中央廣播電臺','https://www.rti.org.tw/rss'),('德國之聲','https://rss.dw.com/rdf/rss-chi-all')]
for s,u in U:
    try:
        b=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (invest-daily-update)'}),timeout=25).read().decode('utf8','replace'); k=0
        for x in re.findall(r'<item[ >].*?</item>',b,re.S):
            g=lambda n:html.unescape((re.search(rf'<{n}[^>]*>(.*?)</{n}>',x,re.S) or [0,''])[1].replace('<![CDATA[','').replace(']]>','')).strip()
            d=g('pubDate') or g('dc:date')
            try: t=email.utils.parsedate_to_datetime(d)
            except Exception:
                try: t=dt.datetime.fromisoformat(d.replace('Z','+00:00'))
                except Exception: continue
            t=t.astimezone(dt.timezone(dt.timedelta(hours=8))); out['items'].append([f'{t:%Y-%m-%d %H:%M}',re.sub(r'\s+',' ',g('title')),g('link'),s,g('source')]); k+=1
        out['n'][u[-40:]]=k
    except Exception as e: out['n'][u[-40:]]=repr(e)[:80]
json.dump(out,open('probe.json','w'),ensure_ascii=False)
