// 每個條件在很多檔股票上到底有沒有用。
// 進場：條件從不成立變成立的隔天開盤。只算那一年年初成交最熱的 150 檔，含後來下市的，避免只挑到贏家。
// 比較 1：同一檔股票、同一段資格期間，隨便一天買（看這個時機好不好）
// 比較 2：同一天買其他熱門股（看挑這檔好不好）
// 誤差用「同一個月的訊號算一組」來估，因為同一天很多檔會一起出現訊號。
import fs from 'node:fs'; import * as bt from '../bt.js'; import {keyOf,SETS,ETF_GOOD} from '../sets.js'; import {codes,stock,years,R} from './stock.mjs';
const H=[5,20,60], GRID=[], seenRule=new Set(), add=(...l)=>{ const k=keyOf(l); if(!seenRule.has(k)){ seenRule.add(k); GRID.push(l); } }, C=(k,o)=>({k,...o});
// 單一條件：網頁上每個可以選的數字都算
for(const k in bt.COND){ let L=[{}]; for(const [p,opts] of bt.COND[k].p) L=L.flatMap(o=>opts.map(v=>({...o,[p]:v}))); for(const o of L) if(!(o.a&&o.a>=o.b)) add(C(k,o)); }
// 組合：均線、跌深、籌碼、匯率和大盤，兩兩配對，再加上大盤的三個一組
const LINE=[C('above',{n:20}),C('above',{n:60}),C('above',{n:240}),C('high',{n:60}),C('high',{n:240})], DIP=[C('under',{n:20,x:10}),C('under',{n:20,x:20}),C('drop',{x:20}),C('drop',{x:30}),C('drop',{x:40}),C('kdup',{x:30})];
const CHIP=[C('fbuy',{n:3}),C('fbuy',{n:5}),C('tbuy',{n:2}),C('tbuy',{n:3}),C('tbuy',{n:5}),C('fbig',{x:10}),C('tbig',{x:3})], WIDE=[C('twdup',{n:20,x:1}),C('twddn',{n:20,x:1}),C('ixup',{n:60}),C('ixdn',{n:60}),C('ixup',{n:240}),C('ixdn',{n:240}),C('vxup',{x:25}),C('vxdn',{x:20}),C('sxup',{n:60})];
for(const a of [...LINE,...DIP]) for(const b of [...CHIP,...WIDE]) add(a,b); for(const a of CHIP) for(const b of WIDE) add(a,b); for(const a of DIP) add(a,LINE[0]); for(const a of CHIP.slice(0,2)) for(const b of CHIP.slice(2,5)) add(a,b);
for(const a of LINE) for(const b of CHIP) add(a,b,C('ixup',{n:60})); for(const a of LINE) for(const b of [2,3,5]) add(a,C('tbuy',{n:b}),C('fbuy',{n:b})); for(const a of DIP) add(a,LINE[0],C('ixup',{n:60}));
for(const s of [...SETS,...ETF_GOOD]) for(const w of [C('ixup',{n:240}),C('ixdn',{n:240})]) add(...s[2],w); // 現成的買法，分大盤在年線上面和下面
const only=process.argv[2]||'stock', list=codes.filter(c=>only==='etf'?c.startsWith('00')&&!/[LRB]$/.test(c):!c.startsWith('00'));
const T=new Map(), dayAvg=H.map(()=>new Map()); const S_=[];
const elig=(S,i,y)=>only==='etf'||y.has(+S.d[i].slice(0,4));
// 第一輪：每檔的平常表現、每天全部股票的平均
for(const c of list){ const S=stock(c); if(!S||S.d.length<300) continue; const y=years[c]||new Set(), lock=bt.locks(S), n=S.d.length, F=H.map(()=>new Float64Array(n).fill(NaN)), ok=new Uint8Array(n), base=H.map(()=>[0,0]);
  for(let i=0;i<n-1;i++){ if(S.d[i]<'2012-01-01'||!elig(S,i,y)) continue; ok[i]=1; if(lock[i+1]===1) continue; H.forEach((h,k)=>{ if(i+h<n){ const r=S.c[i+h]/S.o[i+1]-1; F[k][i]=r; base[k][0]+=r; base[k][1]++; const m=dayAvg[k].get(S.d[i])||[0,0]; m[0]+=r; m[1]++; dayAvg[k].set(S.d[i],m); } }); }
  S_.push({c,S,ok,F,base:base.map(b=>b[1]?b[0]/b[1]:NaN)}); }
// 訊號要分散在 8 個月（或 8 季）以上才算。集中在一兩個月的，等於只發生過一兩次，算出來的 t 會假的很高
const stat=(X)=>{ const n=X.length; if(n<30) return {n}; let s=0; for(const x of X) s+=x[1]; const m=s/n, g=new Map(); for(const x of X) g.set(x[0],(g.get(x[0])||0)+x[1]-m); if(g.size<8) return {n,g:g.size}; let v=0; for(const z of g.values()) v+=z*z; return {n,m:+(m*100).toFixed(2),t:+(m/Math.sqrt(v)*n).toFixed(1),g:g.size}; };
const out=[];
for(const rule of GRID){ const A=H.map(()=>[]), B=H.map(()=>[]), W=H.map(()=>[0,0]); let sig=0;
  for(const {S,ok,F,base} of S_){ const {a}=bt.ready(S,rule); for(let i=1;i<a.length;i++) if(a[i]===1&&a[i-1]===0&&ok[i]){ sig++; H.forEach((h,k)=>{ const r=F[k][i]; if(r!==r) return; const q=S.d[i].slice(0,7), g=h>=60?S.d[i].slice(0,4)+Math.floor((+S.d[i].slice(5,7)-1)/3):q, da=dayAvg[k].get(S.d[i]); A[k].push([g,r-base[k],S.d[i]]); if(da[1]>20) B[k].push([g,r-da[0]/da[1],S.d[i]]); W[k][0]+=r>0; W[k][1]++; }); } }
  const half=(X,a,b)=>stat(X.filter(x=>x[2]>=a&&x[2]<b)); const o={rule,say:rule.map(bt.sayOf).join('，而且'),sig};
  H.forEach((h,k)=>{ o['h'+h]={...stat(A[k]),a:half(A[k],'2012','2020').m,b:half(A[k],'2020','2099').m,ta:half(A[k],'2012','2020').t,tb:half(A[k],'2020','2099').t,up:+(W[k][0]/W[k][1]*100).toFixed(0),x:stat(B[k]).m,xt:stat(B[k]).t,xa:half(B[k],'2012','2020').m,xb:half(B[k],'2020','2099').m,xta:half(B[k],'2012','2020').t,xtb:half(B[k],'2020','2099').t}; }); out.push(o); }
const all=H.map((h,k)=>{ let s=0,n=0,u=0; for(const {F} of S_) for(const r of F[k]) if(r===r){s+=r;n++;u+=r>0;} return {h,n,avg:+(s/n*100).toFixed(2),up:+(u/n*100).toFixed(0)}; });
fs.writeFileSync(R+`evidence-${only}.json`,JSON.stringify({stocks:S_.length,all,out}));
console.log(S_.length,'檔',GRID.length,'種條件',JSON.stringify(all)); const p=v=>(v==null?'':String(v)).padStart(6);
console.log('條件'.padEnd(30),'次數 | 20天：比同股平常 t 前半 後半 | 比同一天別檔 t 前半 後半 | 60天：比同股 t | 比別檔 t');
for(const o of out.sort((a,b)=>(b.h20.x||-9)-(a.h20.x||-9))) console.log(o.say.padEnd(30,'　').slice(0,34),p(o.sig),'|',p(o.h20.m),p(o.h20.t),p(o.h20.a),p(o.h20.b),'|',p(o.h20.x),p(o.h20.xt),p(o.h20.xa),p(o.h20.xb),'|',p(o.h60.m),p(o.h60.t),'|',p(o.h60.x),p(o.h60.xt));
