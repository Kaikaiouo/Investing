// 股價和外資、投信估計成本的差距，之後 20、60 天比同一天的其他熱門股好還是差。成本算法和網站一樣：買超平均進去，賣超只減張數，歸零重來。
import * as bt from '../bt.js'; import {codes,stock,years,R} from './stock.mjs';
const H=[20,60], S_=[], day=H.map(()=>new Map());
for(const c of codes.filter(c=>!c.startsWith('00'))){ const S=stock(c); if(!S||S.d.length<300) continue; const y=years[c]||new Set(), n=S.d.length, lock=bt.locks(S), p=S.c.map((v,i)=>(S.h[i]+S.l[i]+v)/3), F=H.map(()=>new Float64Array(n).fill(NaN)), v20=bt.sma(S.v,20), G={};
  for(const k of ['f','t']){ let pos=0,avg=0; const g=new Float64Array(n).fill(NaN); for(let i=0;i<n;i++){ const q=S[k][i]; if(q===q&&q){ if(q>0){ avg=pos?(pos*avg+q*p[i])/(pos+q):p[i]; pos+=q; } else { pos+=q; if(pos<=0){pos=0;avg=0;} } } if(pos>v20[i]*(k==='t'?.3:1)) g[i]=S.c[i]/avg-1; } G[k]=g; }
  const ok=i=>S.d[i]>='2012-09-01'&&y.has(+S.d[i].slice(0,4))&&i+1<n&&lock[i+1]!==1; const O=new Uint8Array(n);
  for(let i=0;i<n;i++) if(ok(i)){ O[i]=1; H.forEach((h,k)=>{ if(i+h<n){ const r=S.c[i+h]/S.o[i+1]-1; F[k][i]=r; const m=day[k].get(S.d[i])||[0,0]; m[0]+=r; m[1]++; day[k].set(S.d[i],m); } }); }
  S_.push({S,G,F,O}); }
import fs from 'node:fs';
const Z={under:[-.2,-.03],near:[-.03,.03],over:[.1,.4]}, out={n:S_.length}; // 網頁用的三段
for(const k of ['f','t']){ out[k]={}; for(const z in Z){ out[k][z]={}; for(const h of [0,1]){ const X=[]; for(const {S,G,F,O} of S_) for(let i=0;i<S.d.length;i++) if(O[i]&&G[k][i]>Z[z][0]&&G[k][i]<=Z[z][1]){ const r=F[h][i], m=day[h].get(S.d[i]); if(r===r&&m[1]>20) X.push([h?S.d[i].slice(0,4)+Math.floor((+S.d[i].slice(5,7)-1)/3):S.d[i].slice(0,7),r-m[0]/m[1],S.d[i]]); }
  const n=X.length, M=X.reduce((s,x)=>s+x[1],0)/n, g=new Map(); for(const x of X) g.set(x[0],(g.get(x[0])||0)+x[1]-M); let v=0; for(const q of g.values()) v+=q*q; const half=(a,b)=>{const Y=X.filter(x=>x[2]>=a&&x[2]<b); return +(Y.reduce((s,x)=>s+x[1],0)/Y.length*100).toFixed(2);};
  out[k][z]['x'+H[h]]=[+(M*100).toFixed(2),+(M/Math.sqrt(v)*n).toFixed(1),half('2012','2020'),half('2020','2099')]; } } }
fs.writeFileSync(R+'costs.json',JSON.stringify(out)); console.log(JSON.stringify(out));
const B=[-9,-.2,-.1,-.03,.03,.1,.2,.4,9];
for(const k of ['f','t']) for(const h of [0,1]){ console.log(k==='f'?'外資':'投信',H[h]+'天'); for(let b=0;b<B.length-1;b++){ const X=[]; for(const {S,G,F,O} of S_) for(let i=0;i<S.d.length;i++) if(O[i]&&G[k][i]>B[b]&&G[k][i]<=B[b+1]){ const r=F[h][i], m=day[h].get(S.d[i]); if(r===r&&m[1]>20) X.push([S.d[i].slice(0,7),r-m[0]/m[1],S.d[i]]); }
  const n=X.length; if(n<200) continue; let s=0; for(const x of X) s+=x[1]; const M=s/n,g=new Map(); for(const x of X) g.set(x[0],(g.get(x[0])||0)+x[1]-M); let v=0; for(const z of g.values()) v+=z*z; const half=(a,b)=>{const Y=X.filter(x=>x[2]>=a&&x[2]<b); return (Y.reduce((s,x)=>s+x[1],0)/Y.length*100).toFixed(2);};
  console.log(`  股價比成本 ${(B[b]*100).toFixed(0)}~${(B[b+1]*100).toFixed(0)}%`.padEnd(24),String(n).padStart(7),'比別檔',(M*100).toFixed(2).padStart(6),'t',(M/Math.sqrt(v)*n).toFixed(1).padStart(5),'前',half('2012','2020'),'後',half('2020','2099')); } }
