// 同一天好幾檔都符合，先看哪一檔？把同一種買法的訊號，照當天就知道的特徵分成高低兩半，看哪一半後來比較好。
// 分界用「過去這種訊號的中位數」，不偷看未來。前半段 2012–2019、後半段 2020 以後都要同方向，而且差距夠明顯才算。
import fs from 'node:fs'; import * as bt from '../bt.js'; import {GOOD} from '../sets.js'; import {codes,stock,years,R,E} from './stock.mjs';
const iso=n=>`${String(n).slice(0,4)}-${String(n).slice(4,6)}-${String(n).slice(6)}`, H=[20,60];
const ixAt=new Map(E.tw.d.map((d,i)=>[iso(d),E.tw.ix[i]]));
const sum=(a,i,n)=>{ let s=0; for(let k=i-n+1;k<=i;k++){ if(!(k>=0)||a[k]!==a[k]||a[k]==null) return NaN; s+=a[k]; } return s; };
const F={ // 名字: [說明, (S,i,tmp)=>值]
 mom240:['過去一年漲得多',(S,i)=>S.c[i]/S.c[i-240]-1], mom60:['過去三個月漲得多',(S,i)=>S.c[i]/S.c[i-60]-1], mom20:['過去一個月漲得多',(S,i)=>S.c[i]/S.c[i-20]-1], day:['當天漲得多',(S,i)=>S.c[i]/S.c[i-1]-1],
 far60:['離季線遠',(S,i,M)=>S.c[i]/M.m60[i]-1], far240:['離年線遠',(S,i,M)=>S.c[i]/M.m240[i]-1], vol:['成交量比平常大',(S,i)=>S.v[i]/(sum(S.v,i-1,20)/20)], money:['成交金額大',(S,i)=>S.c[i]*sum(S.v,i,20)/20],
 f20:['外資這一個月買得多',(S,i)=>sum(S.f,i,20)/sum(S.v,i,20)], t20:['投信這一個月買得多',(S,i)=>sum(S.t,i,20)/sum(S.v,i,20)], f5:['外資這五天買得多',(S,i)=>sum(S.f,i,5)/sum(S.v,i,5)], t5:['投信這五天買得多',(S,i)=>sum(S.t,i,5)/sum(S.v,i,5)],
 calm:['平常上下跳動大',(S,i)=>{ let s=0; for(let k=i-59;k<=i;k++){ const r=S.c[k]/S.c[k-1]-1; s+=r*r; } return Math.sqrt(s/60); }], wait:['上次創新高是很久以前',(S,i)=>{ let k=i-1,h=-Infinity; for(let j=i-240;j<i;j++) if(S.c[j]>=h){h=S.c[j];k=j;} return i-k; }], up240:['在年線上面',(S,i,M)=>S.c[i]>M.m240[i]?1:0],
 rel60:['三個月比大盤強',(S,i)=>S.c[i]/S.c[i-60]-(ixAt.get(S.d[i])/ixAt.get(S.d[i-60]))] };
const P=[]; // 同一天所有熱門股的平均，拿來扣掉大盤
const L=codes.filter(c=>!c.startsWith('00')).map(c=>({c,S:stock(c)})).filter(s=>s.S&&s.S.d.length>300), avg=Object.fromEntries(H.map(h=>[h,new Map()]));
for(const s of L){ const {S,c}=s; s.lock=bt.locks(S); s.y=years[c]||new Set(); s.fw=Object.fromEntries(H.map(h=>[h,i=>i+h<S.d.length&&s.lock[i+1]!==1?S.c[i+h]/S.o[i+1]-1:NaN])); for(let i=1;i+1<S.d.length;i++) if(S.d[i]>='2012'&&s.y.has(+S.d[i].slice(0,4))) for(const h of H){ const v=s.fw[h](i); if(v===v){ const o=avg[h].get(S.d[i])||[0,0]; o[0]+=v;o[1]++; avg[h].set(S.d[i],o); } } }
const f=v=>v==null||v!==v?'    –':(v*100).toFixed(2).padStart(6);
function T(list,key){ const n=list.length; if(n<30) return [NaN,NaN,n]; const m=list.reduce((s,o)=>s+o.v,0)/n, g=new Map(); for(const o of list) g.set(key(o.d),(g.get(key(o.d))||0)+o.v-m); return [m,m/(Math.sqrt([...g.values()].reduce((s,v)=>s+v*v,0))/n),n]; }
for(const [id,name,buy] of GOOD){ const sig=[]; for(const s of L){ const {S}=s,{a}=bt.ready(S,buy), M={m60:bt.sma(S.c,60),m240:bt.sma(S.c,240)}; for(let i=241;i+1<S.d.length;i++) if(a[i]===1&&a[i-1]===0&&S.d[i]>='2012'&&s.y.has(+S.d[i].slice(0,4))){ const o={d:S.d[i],c:s.c}; for(const h of H){ const v=s.fw[h](i),b=avg[h].get(S.d[i]); o['r'+h]=v===v&&b&&b[1]>20?v-b[0]/b[1]:NaN; } for(const k in F) o[k]=F[k][1](S,i,M); sig.push(o); } }
  sig.sort((x,y)=>x.d<y.d?-1:x.d>y.d?1:0); console.log('\n##',name,sig.length,'次');
  for(const k in F){ const past=[]; let line=(F[k][0]).padEnd(14); const hi={},lo={}; const vals=sig.filter(o=>Number.isFinite(o[k])); // 用以前同一種訊號的中位數分兩半
    let srt=[], j=0; const ins=v=>{ let a=0,b=srt.length; while(a<b){const m=(a+b)>>1; if(srt[m]<v)a=m+1; else b=m;} srt.splice(a,0,v); }; for(const o of vals){ while(j<vals.length&&vals[j].d<o.d) ins(vals[j++][k]); o._=srt.length>=100?(k==='up240'?o[k]>.5:o[k]>srt[srt.length>>1])?1:0:null; }
    for(const h of H){ const key=h===20?d=>d.slice(0,7):d=>d.slice(0,4)+Math.floor((+d.slice(5,7)-1)/3); const U=vals.filter(o=>o._!=null&&o['r'+h]===o['r'+h]); const D=(l)=>{ const a=l.filter(o=>o._===1),b=l.filter(o=>o._===0); if(a.length<40||b.length<40) return [NaN,NaN]; const ma=a.reduce((s,o)=>s+o['r'+h],0)/a.length, mb=b.reduce((s,o)=>s+o['r'+h],0)/b.length, g=new Map(); for(const o of a) g.set(key(o.d),(g.get(key(o.d))||0)+(o['r'+h]-ma)/a.length); for(const o of b) g.set(key(o.d),(g.get(key(o.d))||0)-(o['r'+h]-mb)/b.length); return [ma-mb,(ma-mb)/Math.sqrt([...g.values()].reduce((s,v)=>s+v*v,0)),ma,mb,a.length,b.length]; };
      const A=D(U),B=D(U.filter(o=>o.d<'2020')),C=D(U.filter(o=>o.d>='2020')); line+=` | ${h}天 高${f(A[2])} 低${f(A[3])} 差${f(A[0])} t ${(A[1]).toFixed(1).padStart(4)} 前${f(B[0])}(${B[1].toFixed(1)}) 後${f(C[0])}(${C[1].toFixed(1)})`; const good=Math.abs(A[1])>=2.5&&B[0]*A[0]>0&&C[0]*A[0]>0&&Math.abs(B[1])>1&&Math.abs(C[1])>1; if(good) line+=' ★'; } console.log(line); } }
