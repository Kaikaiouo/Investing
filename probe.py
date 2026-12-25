import urllib.request,re,json,html
UA={"User-Agent":"Mozilla/5.0"}; out={}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read().decode('utf-8','ignore')
    except Exception as e: return 'ERR '+repr(e)[:120]
text=lambda h:re.sub(r'\s+',' ',html.unescape(re.sub(r'<script.*?</script>|<style.*?</style>|<[^>]+>',' ',h,flags=re.S)))
h=get('https://www.twse.com.tw/zh/products/securities/tdr.html'); out['tdr']=[text(h)[:500],re.findall(r'(?:src|href|data-[a-z]+)="([^"]+)"',h)[:60]]
h=get('https://www.twse.com.tw/zh/products/system/trading.html'); t=text(h); out['trading']=[t[:300],[t[max(0,m.start()-60):m.end()+120] for m in re.finditer('稅|存託憑證',t)][:12]]
h=get('https://investoredu.twse.com.tw/pages/TWSE_PRO3.aspx'); t=text(h); out['edu']=[t[:200],[t[max(0,m.start()-60):m.end()+120] for m in re.finditer('稅|存託憑證',t)][:12]]
for p in ('G0340081','G0340082','G0340038','G0340039','G0340040','G0340006','G0340028','G0340091'):
    h=get('https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode='+p); t=text(h); m=re.search(r'<title>(.*?)</title>',h,re.S); out[p]=[m and m[1].strip()[:60],[t[max(0,x.start()-120):x.end()+160] for x in re.finditer('其他經政府核准之有價證券',t)][:3]]
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=0)
