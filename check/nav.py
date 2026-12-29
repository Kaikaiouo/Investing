"""上線前的檢查：在同一個分頁裡亂換頁一千次，每次都要看得到內容、沒有錯誤。

一頁一頁分開打開都正常，不代表換頁也正常（2026-12-29 就這樣壞過五分鐘）。
要先在專案資料夾開 python3 -m http.server 8123，並裝好 playwright。有錯就用 1 結束。
"""
import random,sys,json
from playwright.sync_api import sync_playwright
V=['live','today','news','map','cat','test','score','calc','fut','hold','myfut','log','stock/2330','stock/AAPL','stock/0050','calc/2454','test/0050']
S={'v':1,'capital':900000,'limit':40,'risk':20000,'stars':['2454'],'px':{},'logs':[{'id':'1','code':'7765','n':100,'cost':500,'stop':450,'why':'營收','fx':1,'date':'2026-12-22','bench':91},{'id':'2','code':'NVDA','n':10,'cost':180,'stop':150,'why':'AI','fx':32.5,'date':'2026-12-21','bench':None}]}
U=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8123/'
with sync_playwright() as p:
    b=p.chromium.launch(); bad=[]; n=0; rnd=random.Random(7)
    for k,(vp,mine) in enumerate([((390,844),0),((390,844),1),((1360,900),0),((1360,900),1)]):
        c=b.new_context(viewport={'width':vp[0],'height':vp[1]}); c.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url else r.abort())
        if mine: c.add_init_script("localStorage.setItem('invest.live','x')")
        if mine: c.add_init_script(f"if(!localStorage.getItem('invest.v1'))localStorage.setItem('invest.v1',{json.dumps(json.dumps(S))})")
        pg=c.new_page(); cur=['']; pg.on('pageerror',lambda e:bad.append((cur[0],str(e)[:120])))
        seq=[(a,z) for a in V for z in V if a!=z]; rnd.shuffle(seq); pg.goto(U+'#today'); pg.wait_for_selector('main'); pg.wait_for_timeout(600)
        for a,z in seq[:130]:
            for v in (a,z):
                was=cur[0]; cur[0]=f'{was.split(">")[-1]}>{v}'; pg.evaluate(f"location.hash='#{v}'"); pg.wait_for_timeout(rnd.choice([15,60,160])); n+=1
            if len(pg.inner_text('main'))<20: bad.append((cur[0],'空白'))
            if bad: break
        c.close()
        if bad: break
    print('換頁', n, '次，錯誤', bad[:4]); b.close(); sys.exit(1 if bad else 0)
