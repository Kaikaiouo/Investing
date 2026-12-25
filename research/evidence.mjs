// 每個條件在很多檔股票上到底有沒有用。
// 進場：條件從不成立變成立的隔天開盤。只算那一年年初成交最熱的 150 檔，含後來下市的，避免只挑到贏家。
// 比較 1：同一檔股票、同一段資格期間，隨便一天買（看這個時機好不好）
// 比較 2：同一天買其他熱門股（看挑這檔好不好）
// 誤差用「同一個月的訊號算一組」來估，因為同一天很多檔會一起出現訊號。
import fs from 'node:fs'; import * as bt from '../bt.js'; import {codes,stock,years,R} from './stock.mjs';
const H=[5,20,60], GRID=[]; const add=(...l)=>GRID.push(l); const C=(k,o)=>({k,...o});
for(const n of [5,10,20,60,120,240]) add(C('above',{n})); for(const n of [20,60,240]) add(C('below',{n}));
for(const [a,b] of [[5,20],[20,60],[60,240]]) add(C('cross',{a,b})); for(const n of [20,60,120,240]) add(C('high',{n})); for(const n of [20,60,240]) add(C('low',{n}));
for(const x of [10,20,30,40,50]) add(C('drop',{x})); for(const x of [10,20,30]) add(C('over',{n:20,x})); for(const x of [10,15,20]) add(C('under',{n:20,x})); for(const x of [20,30]) add(C('kdup',{x})); for(const x of [70,80]) add(C('kddn',{x}));
for(const n of [1,2,3,5,8,10]) add(C('fbuy',{n})); for(const n of [1,2,3,5,8,10]) add(C('tbuy',{n})); for(const n of [3,5,10]) add(C('fsell',{n})); for(const n of [3,5,10]) add(C('tsell',{n}));
for(const x of [5,10,15,20]) add(C('fbig',{x})); for(const x of [1,2,3,5,10]) add(C('tbig',{x}));
for(const [n,x] of [[20,1],[20,2],[60,2],[60,3]]) { add(C('twdup',{n,x})); add(C('twddn',{n,x})); }
for(const n of [20,60,240]) { add(C('ixup',{n})); add(C('ixdn',{n})); } for(const x of [25,30,40]) add(C('vxup',{x})); for(const n of [20,60,240]) { add(C('sxup',{n})); add(C('sxdn',{n})); }
// 組合
const M60=C('above',{n:60}), M20=C('above',{n:20}); for(const n of [2,3,5]) { add(C('tbuy',{n}),M60); add(C('fbuy',{n}),M60); add(C('tbuy',{n}),C('fbuy',{n})); add(C('tbuy',{n}),C('fbuy',{n}),M60); }
for(const x of [2,3,5]) { add(C('tbig',{x}),M60); add(C('tbig',{x}),C('high',{n:60})); } for(const x of [10,15]) add(C('fbig',{x}),M60);
add(M60,C('ixup',{n:60})); add(M60,C('ixdn',{n:60})); add(C('high',{n:60}),C('ixup',{n:60})); add(C('high',{n:60}),C('tbuy',{n:3})); add(C('high',{n:240}),C('ixup',{n:60}));
add(C('twdup',{n:20,x:1}),M20); add(C('twdup',{n:20,x:1}),M60); add(C('twddn',{n:20,x:1}),M60); add(C('twdup',{n:20,x:1}),C('fbuy',{n:3}));
for(const x of [20,30,40]) { add(C('drop',{x}),M20); add(C('drop',{x}),C('tbuy',{n:3})); add(C('drop',{x}),C('fbuy',{n:3})); add(C('drop',{x}),C('ixup',{n:60}),M20); } add(C('vxup',{x:30}),M20); add(C('under',{n:20,x:10}),C('ixup',{n:240})); add(C('kdup',{x:30}),C('ixup',{n:60}));
const only=process.argv[2]||'stock', list=codes.filter(c=>only==='etf'?c.startsWith('00')&&!/[LRB]$/.test(c):!c.startsWith('00'));
const T=new Map(), dayAvg=H.map(()=>new Map()); const S_=[];
const elig=(S,i,y)=>only==='etf'||y.has(+S.d[i].slice(0,4));
// 第一輪：每檔的平常表現、每天全部股票的平均
for(const c of list){ const S=stock(c); if(!S||S.d.length<300) continue; const y=years[c]||new Set(), lock=bt.locks(S), n=S.d.length, F=H.map(()=>new Float64Array(n).fill(NaN)), ok=new Uint8Array(n), base=H.map(()=>[0,0]);
  for(let i=0;i<n-1;i++){ if(S.d[i]<'2012-01-01'||!elig(S,i,y)) continue; ok[i]=1; if(lock[i+1]===1) continue; H.forEach((h,k)=>{ if(i+h<n){ const r=S.c[i+h]/S.o[i+1]-1; F[k][i]=r; base[k][0]+=r; base[k][1]++; const m=dayAvg[k].get(S.d[i])||[0,0]; m[0]+=r; m[1]++; dayAvg[k].set(S.d[i],m); } }); }
  S_.push({c,S,ok,F,base:base.map(b=>b[1]?b[0]/b[1]:NaN)}); }
const stat=(X)=>{ const n=X.length; if(n<30) return {n}; let s=0; for(const x of X) s+=x[1]; const m=s/n, g=new Map(); for(const x of X) g.set(x[0],(g.get(x[0])||0)+x[1]-m); let v=0; for(const z of g.values()) v+=z*z; return {n,m:+(m*100).toFixed(2),t:+(m/Math.sqrt(v)*n).toFixed(1),g:g.size}; };
const out=[];
for(const rule of GRID){ const A=H.map(()=>[]), B=H.map(()=>[]), W=H.map(()=>[0,0]); let sig=0;
  for(const {S,ok,F,base} of S_){ const {a}=bt.ready(S,rule); for(let i=1;i<a.length;i++) if(a[i]===1&&a[i-1]===0&&ok[i]){ sig++; H.forEach((h,k)=>{ const r=F[k][i]; if(r!==r) return; const q=S.d[i].slice(0,7), g=h>=60?S.d[i].slice(0,4)+Math.floor((+S.d[i].slice(5,7)-1)/3):q, da=dayAvg[k].get(S.d[i]); A[k].push([g,r-base[k],S.d[i]]); if(da[1]>20) B[k].push([g,r-da[0]/da[1],S.d[i]]); W[k][0]+=r>0; W[k][1]++; }); } }
  const half=(X,a,b)=>stat(X.filter(x=>x[2]>=a&&x[2]<b)); const o={rule,say:rule.map(bt.sayOf).join('，而且'),sig};
  H.forEach((h,k)=>{ o['h'+h]={...stat(A[k]),a:half(A[k],'2012','2020').m,b:half(A[k],'2020','2099').m,ta:half(A[k],'2012','2020').t,tb:half(A[k],'2020','2099').t,up:+(W[k][0]/W[k][1]*100).toFixed(0),x:stat(B[k]).m,xt:stat(B[k]).t,xa:half(B[k],'2012','2020').m,xb:half(B[k],'2020','2099').m,xta:half(B[k],'2012','2020').t,xtb:half(B[k],'2020','2099').t}; }); out.push(o); }
const all=H.map((h,k)=>{ let s=0,n=0,u=0; for(const {F} of S_) for(const r of F[k]) if(r===r){s+=r;n++;u+=r>0;} return {h,n,avg:+(s/n*100).toFixed(2),up:+(u/n*100).toFixed(0)}; });
fs.writeFileSync(R+`evidence-${only}.json`,JSON.stringify({stocks:S_.length,all,out}));
console.log(S_.length,'檔',JSON.stringify(all)); const p=v=>(v==null?'':String(v)).padStart(6);
console.log('條件'.padEnd(30),'次數 | 20天：比同股平常 t 前半 後半 | 比同一天別檔 t 前半 後半 | 60天：比同股 t | 比別檔 t');
for(const o of out.sort((a,b)=>(b.h20.x||-9)-(a.h20.x||-9))) console.log(o.say.padEnd(30,'　').slice(0,34),p(o.sig),'|',p(o.h20.m),p(o.h20.t),p(o.h20.a),p(o.h20.b),'|',p(o.h20.x),p(o.h20.xt),p(o.h20.xa),p(o.h20.xb),'|',p(o.h60.m),p(o.h60.t),'|',p(o.h60.x),p(o.h60.xt));
