import urllib.request,time,json,os
UA={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36"}
os.makedirs("in",exist_ok=True); log=[]
def dl(u,f):
    try:
        with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30) as r:
            b=r.read()
            if "html" in (r.headers.get("Content-Type") or ""): log.append([f,"html",r.geturl()]); return
        open("in/"+f,"wb").write(b); log.append([f,len(b)])
    except Exception as e: log.append([f,repr(e)[:80]])
    time.sleep(1.5)
B="https://www.twse.com.tw/staticFiles/inspection/inspection/04/"
for sub,code in (("001","C04001"),("002","C04002"),("003","C04003"),("004","C04004"),("005","C04005"),("006","C04006")): dl(f"{B}{sub}/202611_{code}.zip",f"202611_{code}.zip")
for ym in ("200501","201001","201501","202001","202412"): dl(f"{B}001/{ym}_C04001.zip",f"{ym}_C04001.zip"); dl(f"{B}003/{ym}_C04003.zip",f"{ym}_C04003.zip")
for y in ("02","03","05"): dl(f"https://www.twse.com.tw/staticFiles/inspection/inspection/{y}/001/202611_C{y}001.zip",f"202611_C{y}001.zip")
json.dump(log,open("probe.json","w"))
