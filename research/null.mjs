// 完全沒用的情況下（把真實股票的每日漲跌打亂），各種做法被說「有效」「可能有幫助」的比例
import * as bt from '../bt.js'; import { SETS } from '../sets.js'; import { codes, stock } from './stock.mjs';
let seed=12345; const rnd=()=>{ seed=(seed*1103515245+12345)%2147483648; return seed/2147483648; };
const cost={buy:bt.FEE,sell:bt.FEE+.003}, T={}, extra=[['tponly','',[{k:'high',n:60}],[{k:'take',x:10}]],['trail','',[{k:'above',n:20}],[{k:'trail',x:15}]],['hold','',[{k:'cross',a:20,b:60}],[{k:'days',n:60}]]];
let any=0,anyM=0,N=0; for(const c of codes.filter(c=>/^\d{4}$/.test(c)).slice(0,90)) { const S=stock(c); if(!S||S.d.length<2000) continue; for(let rep=0;rep<3;rep++){ const n=S.d.length, idx=Array.from({length:n-1},(_,i)=>i+1); for(let i=n-2;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [idx[i],idx[j]]=[idx[j],idx[i]]; }
  const Q={...S,o:new Float64Array(n),h:new Float64Array(n),l:new Float64Array(n),c:new Float64Array(n)}; Q.c[0]=Q.o[0]=Q.h[0]=Q.l[0]=100; for(let i=1;i<n;i++){ const k=idx[i-1], p=Q.c[i-1]/S.c[k-1]; Q.o[i]=S.o[k]*p; Q.h[i]=S.h[k]*p; Q.l[i]=S.l[k]*p; Q.c[i]=S.c[k]*p; }
  for(const a of ['f','t','v']) { const b=Float64Array.from(S[a]); for(let i=1;i<n;i++) b[i]=S[a][idx[i-1]]; Q[a]=b.map(v=>v!==v?0:v); }
  let g=0,m=0; N++; for(const [k,,buy,sell] of [...SETS,...extra]){ const R=bt.run(Q,{buy,sell},cost), v=bt.verdict(R); T[k]=T[k]||{}; T[k][v]=(T[k][v]||0)+1; if(SETS.some(s=>s[0]===k)){ g+=v==='good'; m+=v==='good'||v==='maybe'; } } any+=g>0; anyM+=m>0; } }
console.log(N,'條打亂的走勢'); for(const k in T) console.log(k.padEnd(8),JSON.stringify(T[k])); console.log('八種都試，至少一個「有效」',(any/N*100).toFixed(0)+'%','至少一個「可能有幫助」以上',(anyM/N*100).toFixed(0)+'%');
