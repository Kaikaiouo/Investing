# 一次性：證交所月報裡的「大盤」本益比、殖利率、股價淨值比，2005/01 起每個月
import urllib.request,time,json,io,zipfile,datetime as dt
import xlrd
UA={"User-Agent":"invest-daily-update"}; out={}; bad=[]
y,m=2005,1
def num(v):
    try: return float(str(v).replace(",","").strip())
    except ValueError: return None
while (y,m)<=(2026,11):
    ym=f"{y}{m:02}"
    for n in range(3):
        try:
            b=urllib.request.urlopen(urllib.request.Request(f"https://www.twse.com.tw/staticFiles/inspection/inspection/04/001/{ym}_C04001.zip",headers=UA),timeout=30).read()
            z=zipfile.ZipFile(io.BytesIO(b)); s=xlrd.open_workbook(file_contents=z.read(z.namelist()[0]))
            got=None
            for sh in s.sheets():
                for r in range(sh.nrows):
                    v=[str(x).strip() for x in sh.row_values(r)]
                    if v and v[0].replace(" ","").replace("\u3000","") in("大盤","大盤指數","發行量加權股價指數","合計","總計"):
                        got=[x for x in v if x]; break
                if got: break
            out[ym]=got; break
        except Exception as e:
            if n==2: bad.append([ym,repr(e)[:80]])
            time.sleep(3)
    time.sleep(1.2); m+=1
    if m>12: y,m=y+1,1
json.dump({"v":out,"bad":bad},open("probe.json","w"),ensure_ascii=False,indent=0)
