// 研究結果 -> 網站用的 data/evidence.json
import fs from 'node:fs'; import { keyOf, wide } from '../sets.js'; import { R, E } from './stock.mjs';
// 個股和同一天的別檔比（x），ETF 和大盤類的條件和平常比（m）。每個數列是：平均差距、t，前半段和後半段的差距，前半段和後半段的 t
const one=n=>{ const d=JSON.parse(fs.readFileSync(R+`evidence-${n}.json`)), rules={}; for(const o of d.out){ const f=(h,k)=>(k==='x'?[h.x,h.xt,h.xa,h.xb,h.xta,h.xtb]:[h.m,h.t,h.a,h.b,h.ta,h.tb]).map(v=>v??null); const k=n==='etf'||o.rule.every(wide)?'m':'x'; if(!(o.h20.n>=100)||o['h20'][k]==null){ rules[keyOf(o.rule)]={n:o.sig}; continue; } rules[keyOf(o.rule)]={n:o.sig,[k+20]:f(o.h20,k),[k+60]:f(o.h60,k)}; } return {n:d.stocks,...(n==='stock'&&d.stocks<560?{part:1}:{}),all:d.all,rules}; };
const X=JSON.parse(fs.readFileSync(R+'exits.json'));
const out={from:'2012',to:String(E.tw.d.at(-1)).replace(/(\d{4})(\d\d)(\d\d)/,'$1-$2-$3'),stock:one('stock'),etf:one('etf'),exits:Object.fromEntries(['創一年新高','比月線低20%'].map(k=>[k,X.res[k]])),trade:X.trade,cost:JSON.parse(fs.readFileSync(R+'costs.json'))}; fs.writeFileSync(R+'../data/evidence.json',JSON.stringify(out)); console.log(Object.keys(out.stock.rules).length,Object.keys(out.etf.rules).length,JSON.stringify(out).length);
