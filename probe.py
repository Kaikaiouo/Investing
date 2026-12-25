# TDR 的證券交易稅率：找證交所官網的說明
import urllib.request,re,json,html
UA={"User-Agent":"Mozilla/5.0"}; out={}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read().decode('utf-8','ignore')
    except Exception as e: return 'ERR '+repr(e)[:120]
text=lambda h:re.sub(r'\s+',' ',html.unescape(re.sub(r'<script.*?</script>|<style.*?</style>|<[^>]+>',' ',h,flags=re.S)))
home=get('https://www.twse.com.tw/zh/index.html'); links=sorted(set(re.findall(r'href="([^"]*(?:tdr|TDR)[^"]*)"',home))); out['首頁連結']=links[:30]
urls=[u if u.startswith('http') else 'https://www.twse.com.tw'+u for u in links]+['https://www.twse.com.tw/zh/products/securities/tdr.html','https://www.twse.com.tw/zh/products/securities/tdr/overview.html','https://www.twse.com.tw/zh/products/securities/tdr/introduction.html','https://www.twse.com.tw/zh/products/securities/tdr/trading.html','https://www.twse.com.tw/zh/products/system/trading.html','https://www.twse.com.tw/zh/products/securities/tdr/faq.html','https://www.twse.com.tw/zh/page/products/securities/tdr.html','https://investoredu.twse.com.tw/pages/TWSE_PRO3.aspx','https://www.tpex.org.tw/zh-tw/product/tdr.html','https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=G0340039']
seen=set()
for u in urls:
    if u in seen: continue
    seen.add(u); h=get(u); t=text(h); hit=[t[max(0,m.start()-90):m.end()+90] for m in re.finditer(r'交易稅|千分之|0\.1%|0\.3%',t)][:8]; out[u]=[len(h),h[:60] if h.startswith('ERR') else '',hit]; 
    for v in re.findall(r'href="([^"]*(?:tdr|TDR)[^"]*)"',h):
        v=v if v.startswith('http') else 'https://www.twse.com.tw'+v if v.startswith('/') else ''
        if v and v not in seen and len(urls)<45: urls.append(v)
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
